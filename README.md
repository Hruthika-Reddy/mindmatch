# MindMatch

MindMatch is a real-time peer-learning app. It finds you a study partner who can teach what
you want to learn, and gives the two of you a place to study together.

## What it does

- **Partner matching:** compares skills by meaning, so "ML" matches "Machine Learning"
- **Shared study space:** a live board, flashcards and chat, with voice or video calls beside them
- **Swap timer:** splits the time evenly between teaching and learning. The learner then explains
  the idea back, and the teacher confirms it
- **Study rooms:** a shared focus and break timer, with chat only during breaks
- **Ask:** post a question, and people who know the topic are told
- **Planning:** sessions, tasks, a weekly goal and a streak that survives one missed day
- **Safety:** only accepted partners can message or call, and anyone can be blocked or reported

## Built with

| Part | Technology |
| --- | --- |
| Website | React 19, TypeScript, Vite, Tailwind CSS, TanStack Query |
| API | Python, FastAPI, Pydantic, JWT |
| Database | MongoDB |
| Live features | Socket.IO, WebRTC |
| AI matching | gte-small embedding model on ONNX Runtime, running on the server |
| Tests | Pytest, Vitest, Testing Library |

## Run it

You need Python 3.11 or newer, Node.js and MongoDB running on your computer.

**1. The API** (PowerShell, from `backend-fastapi`):

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
copy .env.example .env      # then set SECRET_KEY
.venv\Scripts\python -m uvicorn app.main:app --port 5000 --reload
```

**2. The website** (in a second window, from `frontend`):

```powershell
npm install
npm start
```

Open http://localhost:3000. The API docs are at http://localhost:5000/docs.

Most features need two people. To add a practice partner to your account, see
[backend-fastapi/README.md](backend-fastapi/README.md#try-it-on-your-own).

## Tests

```powershell
.venv\Scripts\python -m pytest    # from backend-fastapi
npm test                          # from frontend
```

## Folders

| Folder | What it is |
| --- | --- |
| `frontend/` | The website |
| `backend-fastapi/` | The API |
| `backend-fastapi/evaluation/` | How well the matching works, and how it was measured |
