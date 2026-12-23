# DayPilot
A study planner that stays realistic when your day goes wrong.

## Run locally
    cd backend
    python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    cp .env.example .env
    uvicorn main:app --reload
Open http://127.0.0.1:8000

Folders: `backend/` (API), `frontend/` (web app), `tests/`.

## Test
    pip install pytest
    pytest tests

## Deploy
Any host that runs a Dockerfile and offers **HTTPS and a persistent disk** will work.
1. Push this folder to a Git repository. Check that no `.env` or `.db` file is included.
2. Create a service from the Dockerfile and attach a disk at `/data`. Without it, accounts are lost on each redeploy.
   The disk must be writable by user id 10001.
3. Set `JWT_SECRET`. Add `GEMINI_API_KEY` only if you want AI tips.
4. Set `FORWARDED_ALLOW_IPS` (see `.env.example`), or all visitors may share one rate limit.
5. Open the site on a phone: add a task, tap "1 hour", tap Done, create an account, sign in again.
6. Back up the database file regularly.

## Design decisions
- **Guests first.** Guest data stays in the browser. Guest planning never calls the paid AI service.
- **Plan from now.** Finished blocks are kept; only remaining minutes are scheduled.
- **History in its own table**, so the 256 KB workspace limit is not used up over time.
- **One-tap time feedback** instead of a timer. Estimates adjust after 5 answers (median of the last 20).

## Known limits
- Two devices editing at once: the last save wins.
- Reminders only work while the tab is open.
- Logging out clears the cookie but does not revoke an already issued token (24 h lifetime).
- Registration reveals whether an email already has an account. There is no password reset or account deletion.

## Trying it with 5 people
Give them the link and nothing else. Watch, and write down where they pause or ask a question.
Ask them not to enter anything private. After two weeks, count who still uses it.