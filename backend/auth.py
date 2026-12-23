import logging
import os
import secrets
from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
from fastapi import HTTPException, Request, Response, status

logger = logging.getLogger("habitflow.auth")

APP_ENV = os.getenv("APP_ENV", "development").lower()
COOKIE_NAME = "habitflow_session"
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true" if APP_ENV == "production" else "false").lower() == "true"
JWT_ALGO = "HS256"
JWT_ISSUER = "habitflow"
JWT_AUDIENCE = "habitflow-web"
TOKEN_EXPIRE_HOURS = 24
MAX_PASSWORD_BYTES = 72

_raw_secret = os.getenv("JWT_SECRET", "").strip()
if len(_raw_secret) < 32:
    if APP_ENV == "production":
        raise RuntimeError("JWT_SECRET must be set and at least 32 characters long in production.")
    logger.warning("JWT_SECRET missing or shorter than 32 chars; using an ephemeral secret for this session.")
    JWT_SECRET = secrets.token_urlsafe(48)
else:
    JWT_SECRET = _raw_secret


def hash_password(password: str) -> str:
    pw_bytes = password.encode("utf-8")
    if len(pw_bytes) > MAX_PASSWORD_BYTES:
        raise HTTPException(status_code=400, detail="Password must be 72 bytes or fewer.")
    return bcrypt.hashpw(pw_bytes, bcrypt.gensalt(rounds=12)).decode("utf-8")


# Checked when an email is unknown, so response time does not reveal which accounts exist.
DUMMY_HASH = bcrypt.hashpw(secrets.token_bytes(32), bcrypt.gensalt(rounds=12)).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    pw_bytes = password.encode("utf-8")
    if len(pw_bytes) > MAX_PASSWORD_BYTES:
        return False
    try:
        return bcrypt.checkpw(pw_bytes, password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(user_id: int, email: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "email": email,
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=TOKEN_EXPIRE_HOURS)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        path="/",
        max_age=TOKEN_EXPIRE_HOURS * 3600,
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=COOKIE_NAME, path="/", samesite="lax", secure=COOKIE_SECURE)


def get_current_user(request: Request) -> dict:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Please sign in.")
    try:
        payload = jwt.decode(
            token,
            JWT_SECRET,
            algorithms=[JWT_ALGO],
            issuer=JWT_ISSUER,
            audience=JWT_AUDIENCE,
        )
        return {"id": int(payload["sub"]), "email": str(payload["email"])}
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired. Please sign in again.")


def get_optional_user(request: Request) -> dict | None:
    try:
        return get_current_user(request)
    except HTTPException:
        return None