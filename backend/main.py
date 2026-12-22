import json
import os
import sqlite3
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field

load_dotenv()

from auth import (
    APP_ENV,
    clear_session_cookie,
    create_access_token,
    get_current_user,
    hash_password,
    set_session_cookie,
    verify_password,
)
from database import get_db, init_db
from scheduler import generate_schedule

MAX_STATE_BYTES = 256_000
TIME_PATTERN = r"^([01]\d|2[0-3]):[0-5]\d$"

app = FastAPI(
    title="HabitFlow & DayPilot API",
    docs_url=None if APP_ENV == "production" else "/docs",
    redoc_url=None if APP_ENV == "production" else "/redoc",
)
init_db()

# Lightweight sliding-window IP rate limiter for auth endpoints
_auth_hits: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(key: str, limit: int, window_sec: int = 60) -> None:
    now = time.monotonic()
    q = _auth_hits[key]
    while q and now - q[0] > window_sec:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(
            status_code=429,
            detail="Too many attempts. Please wait a minute and try again.",
        )
    q.append(now)


def verify_csrf(request: Request) -> None:
    """Require custom header + matching Origin (if present) on state-changing API routes."""
    if request.headers.get("X-Requested-With") != "HabitFlow":
        raise HTTPException(status_code=403, detail="Missing security header.")
    origin = request.headers.get("origin")
    if origin:
        parsed_origin = urlparse(origin)
        if parsed_origin.netloc != request.url.netloc:
            raise HTTPException(status_code=403, detail="Cross-origin request blocked.")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and request.url.path.startswith("/api/"):
        try:
            verify_csrf(request)
        except HTTPException as exc:
            return Response(
                content=json.dumps({"detail": exc.detail}),
                status_code=exc.status_code,
                media_type="application/json",
            )

    response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self'; "
        "style-src 'self' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com; "
        "img-src 'self' data:; "
        "connect-src 'self'; "
        "frame-ancestors 'none'; "
        "base-uri 'self'; "
        "form-action 'self'"
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if APP_ENV == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


class RegisterPayload(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)


class LoginPayload(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)


class SlotItem(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    start: str = Field(pattern=TIME_PATTERN)
    end: str = Field(pattern=TIME_PATTERN)
    label: str = Field(default="", max_length=80)


class TaskItem(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=140)
    duration: int = Field(ge=10, le=720)
    priority: Literal["High", "Med", "Low"] = "Med"
    linkedHabitId: str = Field(default="", max_length=64)


class ScheduleRequest(BaseModel):
    slots: list[SlotItem] = Field(max_length=50)
    tasks: list[TaskItem] = Field(max_length=50)


class StatePayload(BaseModel):
    state: dict


@app.post("/api/auth/register")
def register(
    payload: RegisterPayload,
    request: Request,
    response: Response,
    db: sqlite3.Connection = Depends(get_db),
):
    ip = request.client.host if request.client else "unknown"
    check_rate_limit(f"reg:{ip}", limit=6, window_sec=60)

    email = payload.email.lower()
    try:
        cur = db.execute(
            "INSERT INTO users (email, password_hash) VALUES (?, ?)",
            (email, hash_password(payload.password)),
        )
        db.commit()
        user_id = cur.lastrowid
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    token = create_access_token(user_id, email)
    set_session_cookie(response, token)
    return {"email": email}


@app.post("/api/auth/login")
def login(
    payload: LoginPayload,
    request: Request,
    response: Response,
    db: sqlite3.Connection = Depends(get_db),
):
    ip = request.client.host if request.client else "unknown"
    check_rate_limit(f"login:{ip}", limit=10, window_sec=60)

    email = payload.email.lower()
    row = db.execute(
        "SELECT id, email, password_hash FROM users WHERE email = ?",
        (email,),
    ).fetchone()
    if not row or not verify_password(payload.password, row["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    token = create_access_token(row["id"], row["email"])
    set_session_cookie(response, token)
    return {"email": row["email"]}


@app.post("/api/auth/logout")
def logout(response: Response):
    clear_session_cookie(response)
    return {"status": "signed_out"}


@app.get("/api/auth/me")
def me(user: dict = Depends(get_current_user)):
    return {"email": user["email"]}


@app.get("/api/state")
def get_state(user: dict = Depends(get_current_user), db: sqlite3.Connection = Depends(get_db)):
    row = db.execute("SELECT state_json FROM user_state WHERE user_id = ?", (user["id"],)).fetchone()
    return {
        "email": user["email"],
        "state": json.loads(row["state_json"]) if row else None,
    }


@app.put("/api/state")
def save_state(
    payload: StatePayload,
    user: dict = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
):
    serialized = json.dumps(payload.state)
    if len(serialized.encode("utf-8")) > MAX_STATE_BYTES:
        raise HTTPException(status_code=413, detail="Workspace data exceeds the 256 KB limit.")

    db.execute(
        """
        INSERT INTO user_state (user_id, state_json, updated_at)
        VALUES (?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(user_id) DO UPDATE SET
            state_json = excluded.state_json,
            updated_at = CURRENT_TIMESTAMP
        """,
        (user["id"], serialized),
    )
    db.commit()
    return {"status": "saved"}


@app.post("/api/schedule/generate")
async def create_schedule(
    payload: ScheduleRequest,
    user: dict = Depends(get_current_user),
):
    return await generate_schedule(
        [s.model_dump() for s in payload.slots],
        [t.model_dump() for t in payload.tasks],
    )


FRONTEND_DIR = Path(__file__).parent.parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
