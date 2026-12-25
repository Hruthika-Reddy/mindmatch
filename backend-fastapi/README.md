# MindMatch API (FastAPI)

The server behind the MindMatch website in `../frontend`.

## Run it

MongoDB must be running. In PowerShell, from this folder:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
copy .env.example .env      # then set SECRET_KEY
.venv\Scripts\python -m uvicorn app.main:app --port 5000 --reload
```

- API docs you can try in the browser: http://localhost:5000/docs
- Password-reset codes are printed in this window while `ENVIRONMENT=development`.
- Tests (they use a temporary database): `.venv\Scripts\python -m pytest`

The first start downloads a 34 MB AI model. Until it is ready, matching uses words only;
`http://localhost:5000/api/health` shows `ai_matching: true` once it is on.

## Try it on your own

Chat, calls and the study space need two people. This adds a practice partner to your account
and prints a login for a second, private window (add `--remove` to delete it again):

```powershell
.venv\Scripts\python -m app.demo you@example.com
```

## Where things are

| File | Purpose |
|---|---|
| `app/main.py` | Creates the app |
| `app/config.py` | Settings from `.env` |
| `app/schemas.py` | Checks incoming data |
| `app/security.py` | Passwords, login tokens, rate limits |
| `app/realtime.py` | Live chat, notifications and calls (Socket.IO) |
| `app/matching_engine.py` | Match scores |
| `app/embeddings.py` | AI model that compares skills by meaning |
| `app/focus_rooms.py` | Study rooms: shared timer, who is in, study time |
| `evaluation/` | How well matching works, and the results |
| `app/routers/` | One file per feature |

## Before deploying

Set `ENVIRONMENT=production`, `SECRET_KEY`, `MONGO_URI`, `FRONTEND_URL` and the `SMTP_*` values.
Run one server process: live connections, study rooms and rate limits are kept in memory.
Uploaded files are stored on local disk, which hosts such as Render clear on redeploy.

Reports from members are saved in the `reports` collection. There is no admin page yet, so check it yourself.
