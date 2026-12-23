import json
import os
import re
import sqlite3
from pathlib import Path

DB_PATH = Path(os.getenv("DB_PATH") or Path(__file__).parent / "habitflow.db")

MAX_STATE_BYTES = 256_000
MAX_DAY_BYTES = 40_000  # non-English notes take up to 6 bytes per character
MAX_HISTORY_DAYS = 4000
DAY_PATTERN = re.compile(r"\d{4}-\d{2}-\d{2}")


def get_db():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        yield conn
    finally:
        conn.close()


def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS user_state (
            user_id INTEGER PRIMARY KEY,
            state_json TEXT NOT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS day_history (
            user_id INTEGER NOT NULL,
            day TEXT NOT NULL,
            entry_json TEXT NOT NULL,
            PRIMARY KEY (user_id, day),
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        )
        """
    )
    conn.commit()
    conn.close()


def _day_json(day: str, entry: dict) -> str:
    if not DAY_PATTERN.fullmatch(str(day)) or not isinstance(entry, dict):
        raise ValueError("Invalid history entry.")
    text = json.dumps(entry)
    if len(text.encode("utf-8")) > MAX_DAY_BYTES:
        raise ValueError("One day's history is too large.")
    return text


def save_workspace(conn, user_id: int, state: dict, history_changes: dict) -> None:
    """Save state and changed history days in one transaction. A None entry deletes that day."""
    state = {k: v for k, v in state.items() if k != "history"}
    serialized = json.dumps(state)
    if len(serialized.encode("utf-8")) > MAX_STATE_BYTES:
        raise ValueError("Workspace data exceeds the 256 KB limit.")
    if len(history_changes) > MAX_HISTORY_DAYS:
        raise ValueError("Too many history days in one request.")

    with conn:  # commits on success, rolls back on any error
        conn.execute(
            """
            INSERT INTO user_state (user_id, state_json, updated_at)
            VALUES (?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id) DO UPDATE SET
                state_json = excluded.state_json,
                updated_at = CURRENT_TIMESTAMP
            """,
            (user_id, serialized),
        )
        for day, entry in history_changes.items():
            if entry is None:
                conn.execute("DELETE FROM day_history WHERE user_id = ? AND day = ?", (user_id, day))
                continue
            conn.execute(
                """
                INSERT INTO day_history (user_id, day, entry_json) VALUES (?, ?, ?)
                ON CONFLICT(user_id, day) DO UPDATE SET entry_json = excluded.entry_json
                """,
                (user_id, day, _day_json(day, entry)),
            )
        count = conn.execute("SELECT COUNT(*) FROM day_history WHERE user_id = ?", (user_id,)).fetchone()[0]
        if count > MAX_HISTORY_DAYS:
            raise ValueError("History limit reached.")


def load_workspace(conn, user_id: int) -> tuple[dict | None, dict]:
    """Return (state, history). Moves history stored by older versions into its own table."""
    row = conn.execute("SELECT state_json FROM user_state WHERE user_id = ?", (user_id,)).fetchone()
    state = json.loads(row[0]) if row else None

    if state and "history" in state:
        legacy = state.pop("history")
        with conn:
            for day, entry in (legacy.items() if isinstance(legacy, dict) else []):
                if DAY_PATTERN.fullmatch(day) and isinstance(entry, dict):
                    conn.execute(
                        "INSERT OR IGNORE INTO day_history (user_id, day, entry_json) VALUES (?, ?, ?)",
                        (user_id, day, json.dumps(entry)),
                    )
            conn.execute("UPDATE user_state SET state_json = ? WHERE user_id = ?", (json.dumps(state), user_id))

    rows = conn.execute("SELECT day, entry_json FROM day_history WHERE user_id = ?", (user_id,)).fetchall()
    return state, {r[0]: json.loads(r[1]) for r in rows}