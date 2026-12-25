"""Runs the real server against a temporary database, which is dropped afterwards.

Needs MongoDB on localhost. Your own "mindmatch" database is never touched.
"""
import os
import re
import socket
import ssl
import subprocess
import sys
import time
import uuid
from pathlib import Path

os.environ["SECRET_KEY"] = "test-only-key-" + "x" * 32

import httpx
import pytest
import socketio
from pymongo import MongoClient

ROOT = Path(__file__).resolve().parent.parent
MONGO = "mongodb://localhost:27017"
SSL = ssl.create_default_context()  # slow to build, so shared


class Server:
    def __init__(self, url, db, log):
        self.url, self.db, self.log = url, db, log
        self.http = httpx.Client(verify=SSL, timeout=15)

    def otp(self, email):
        for _ in range(50):
            found = re.findall(rf"OTP for {re.escape(email)}: (\d{{6}})", self.log.read_text("utf-8"))
            if found:
                return found[-1]
            time.sleep(0.1)
        raise AssertionError("no OTP was sent")


@pytest.fixture(scope="session")
def server(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("server")
    name = f"mindmatch_test_{uuid.uuid4().hex[:10]}"
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    env = {**os.environ, "ENVIRONMENT": "development", "MONGO_URI": f"{MONGO}/{name}",
           "BCRYPT_ROUNDS": "4", "UPLOAD_DIR": str(tmp / "uploads"), "MAX_UPLOAD_MB": "1",
           "SMTP_HOST": "", "PYTHONIOENCODING": "utf-8"}
    log = tmp / "server.log"
    mongo = MongoClient(MONGO, serverSelectionTimeoutMS=3000)
    with log.open("wb") as out:
        process = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(port)],
            cwd=ROOT, env=env, stdout=out, stderr=subprocess.STDOUT)
        url = f"http://127.0.0.1:{port}"
        try:
            for _ in range(150):
                try:
                    httpx.get(f"{url}/api/health", verify=SSL).raise_for_status()
                    break
                except httpx.HTTPError:
                    assert process.poll() is None, log.read_text("utf-8")
                    time.sleep(0.1)
            else:
                raise AssertionError(log.read_text("utf-8"))
            yield Server(url, mongo[name], log)
        finally:
            process.terminate()
            process.wait(10)
            mongo.drop_database(name)
            mongo.close()
    assert "Traceback" not in log.read_text("utf-8"), log.read_text("utf-8")


def socket_client(origin="http://localhost:3000"):
    return socketio.Client(reconnection=False, websocket_extra_options={"origin": origin})


class User:
    def __init__(self, server, **fields):
        self.server = server
        self.email = f"{uuid.uuid4().hex[:10]}@example.com"
        body = {"name": "Test", "email": self.email, "password": "secret1", **fields}
        self.http = httpx.Client(base_url=f"{server.url}/api", timeout=15, verify=SSL)
        r = self.http.post("/auth/register", json=body)
        assert r.status_code == 201, r.text
        self.token, self.id = r.json()["token"], r.json()["user"]["id"]
        self.http.headers["Authorization"] = f"Bearer {self.token}"
        self.sockets = []

    def match(self, other):
        r = self.http.post(f"/match-requests/send/{other.id}")
        assert r.status_code == 201, r.text
        r = other.http.post(f"/match-requests/respond/{r.json()['request_id']}", json={"action": "accept"})
        assert r.status_code == 200, r.text

    def session_with(self, other, at="2026-01-01T10:00:00.000Z"):
        return self.http.post("/sessions/", json={
            "partner_id": other.id, "subject": "Graphs",
            "scheduled_at": at, "duration": "60"})

    def live(self):
        """Open a live connection. Returns the client; events are in client.seen."""
        client = socket_client()
        client.seen = []
        client.on("*", lambda event, data=None: client.seen.append((event, data)))
        client.connect(self.server.url, auth={"token": self.token},
                       transports=["websocket"], wait_timeout=10)  # as the frontend does
        self.sockets.append(client)
        return client


def wait_for(client, event):
    for _ in range(50):
        for name, data in client.seen:
            if name == event:
                return data
        time.sleep(0.1)
    raise AssertionError(f"{event} not received; got {[e for e, _ in client.seen]}")


@pytest.fixture
def new_user(server):
    made = []

    def make(**fields):
        made.append(User(server, **fields))
        return made[-1]

    yield make
    for user in made:
        for client in user.sockets:
            client.disconnect()
        user.http.close()
