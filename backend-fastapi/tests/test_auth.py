def test_register_login_and_me(server, new_user):
    u = new_user(name="Asha")
    me = u.http.get("/auth/me").json()
    assert me["name"] == "Asha" and me["email"] == u.email and me["skill_credits"] == 100
    assert "password" not in me
    r = server.http.post(f"{server.url}/api/auth/login", json={"identifier": u.email.upper(), "password": "secret1"})
    assert r.status_code == 200


def test_bad_input_is_rejected(server, new_user):
    u = new_user()
    url = f"{server.url}/api/auth"
    assert server.http.post(f"{url}/register", json={"name": "x", "email": u.email, "password": "secret1"}).status_code == 409
    assert server.http.post(f"{url}/register", json={"name": "x", "password": "secret1"}).status_code == 422
    assert server.http.post(f"{url}/register", json={"name": "x", "email": "a@b.co", "password": "123"}).status_code == 422
    # A database operator in place of text
    assert server.http.post(f"{url}/login", json={"identifier": {"$ne": ""}, "password": "x"}).status_code == 422
    r = server.http.post(f"{url}/login", json={"identifier": u.email, "password": "wrong"})
    assert r.status_code == 401 and r.json()["error"] == "Invalid credentials"


def test_login_needs_valid_token(server):
    url = f"{server.url}/api/auth/me"
    assert server.http.get(url).status_code == 401
    assert server.http.get(url, headers={"Authorization": "Bearer nope"}).status_code == 401


def test_repeated_wrong_passwords_are_blocked(server, new_user):
    u = new_user()
    codes = [server.http.post(f"{server.url}/api/auth/login", json={"identifier": u.email, "password": "no"}).status_code
             for _ in range(11)]
    assert codes == [401] * 10 + [429]


def test_password_reset(server, new_user):
    u = new_user()
    url = f"{server.url}/api/auth"
    known = server.http.post(f"{url}/forgot-password", json={"identifier": u.email})
    unknown = server.http.post(f"{url}/forgot-password", json={"identifier": "nobody@example.com"})
    assert known.json() == unknown.json(), "must not reveal the code or who has an account"
    otp = server.otp(u.email)
    body = {"identifier": u.email, "otp": otp, "new_password": "changed1"}
    assert server.http.post(f"{url}/reset-password", json=body).status_code == 200
    assert server.http.post(f"{url}/reset-password", json=body).status_code == 400, "code works once"
    assert u.http.get("/auth/me").status_code == 401, "old logins are signed out"
    assert server.http.post(f"{url}/login", json={"identifier": u.email, "password": "changed1"}).status_code == 200


def test_otp_cannot_be_guessed(server, new_user):
    u = new_user()
    url = f"{server.url}/api/auth"
    server.http.post(f"{url}/forgot-password", json={"identifier": u.email})
    otp = server.otp(u.email)
    wrong = "000000" if otp != "000000" else "111111"
    for _ in range(5):
        assert server.http.post(f"{url}/reset-password", json={
            "identifier": u.email, "otp": wrong, "new_password": "changed1"}).status_code == 400
    r = server.http.post(f"{url}/reset-password", json={"identifier": u.email, "otp": otp, "new_password": "changed1"})
    assert r.status_code == 400, "even the right code is refused after 5 wrong tries"
