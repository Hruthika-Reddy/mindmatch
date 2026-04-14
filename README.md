# MindMatch — Complete Guide

## Bugs Fixed
1. SocketContext token bug — socket never connected — FIXED
2. Credit history blank names (other_user.name was string) — FIXED
3. Missing /api/skills/request-credits endpoint — FIXED
4. Hardcoded localhost URLs in 5 files — FIXED with env vars
5. prompt() for credits — replaced with proper modal — FIXED
6. CORS insecure wildcard — now uses FRONTEND_URL env var — FIXED
7. Missing gunicorn in requirements.txt — FIXED

## Run Locally
Terminal 1 (Backend):
  cd backend && python -m venv venv
  Windows: venv\Scripts\activate | Mac/Linux: source venv/bin/activate
  pip install -r requirements.txt
  python app.py

Terminal 2 (Frontend):
  cd frontend && npm install && npm start

## Free Hosting

### Step 1 — GitHub
  git init && git add . && git commit -m "init"
  git remote add origin https://github.com/YOUR/mindmatch.git
  git push -u origin main

### Step 2 — MongoDB Atlas (Free DB)
  1. mongodb.com/atlas → Sign Up → Create Free M0 Cluster
  2. Database Access → Add User (save password)
  3. Network Access → Allow 0.0.0.0/0
  4. Connect → Drivers → Copy URI:
     mongodb+srv://user:password@cluster0.xxxxx.mongodb.net/mindmatch

### Step 3 — Render.com (Free Backend)
  1. render.com → New Web Service → Connect GitHub repo
  2. Root Directory: backend
  3. Build Command: pip install -r requirements.txt
  4. Start Command: gunicorn --worker-class eventlet -w 1 --bind 0.0.0.0:$PORT app:app
  5. Environment Variables:
     MONGO_URI     = <your Atlas URI>
     SECRET_KEY    = <random 32 char string>
     FRONTEND_URL  = https://your-app.vercel.app
  6. Deploy → note your URL: https://mindmatch-xxxx.onrender.com
  7. IMPORTANT: Sign up at uptimerobot.com → ping /api/health every 14 min
     (prevents free tier sleep)

### Step 4 — Vercel (Free Frontend)
  1. vercel.com → New Project → Import GitHub repo
  2. Root Directory: frontend
  3. Environment Variables:
     REACT_APP_API_URL    = https://mindmatch-xxxx.onrender.com/api
     REACT_APP_SOCKET_URL = https://mindmatch-xxxx.onrender.com
  4. Deploy → your site: https://mindmatch.vercel.app

### Step 5 — Final CORS update
  On Render.com → Environment → update FRONTEND_URL = https://mindmatch.vercel.app
  → Render redeploys automatically

## All Features Work in Real-Time After Hosting
- Chat: WebSocket via Socket.io on Render
- Video calls: WebRTC with Google STUN + openrelay TURN
- Notifications: Socket.io push to user rooms
- AI matching: scikit-learn cosine similarity on backend
