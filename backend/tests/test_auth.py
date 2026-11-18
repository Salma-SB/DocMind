from app.core.security import hash_password, verify_password


def test_password_hashing():
    h = hash_password("s3cret-pass")
    assert h != "s3cret-pass" and verify_password("s3cret-pass", h)
    assert not verify_password("wrong", h)


def test_register_login_me_logout(client):
    r = client.post("/api/auth/register", json={"email": "Alice@Example.com", "password": "password123"})
    assert r.status_code == 201
    assert r.json()["user"]["email"] == "alice@example.com"

    assert client.post("/api/auth/register", json={"email": "alice@example.com", "password": "password123"}).status_code == 409

    r = client.post("/api/auth/login", json={"email": "alice@example.com", "password": "password123"})
    assert r.status_code == 200
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get("/api/auth/me", headers=h).json()["email"] == "alice@example.com"

    assert client.post("/api/auth/logout", headers=h).status_code == 204
    assert client.get("/api/auth/me", headers=h).status_code == 401


def test_login_failures_and_validation(client):
    client.post("/api/auth/register", json={"email": "a@example.com", "password": "password123"})
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": "nope"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "x@example.com", "password": "nope"}).status_code == 401
    assert client.post("/api/auth/register", json={"email": "bad", "password": "password123"}).status_code == 422
    assert client.post("/api/auth/register", json={"email": "b@example.com", "password": "short"}).status_code == 422


def test_protected_routes_require_valid_token(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401
    import jwt

    forged = jwt.encode({"sub": "1", "exp": 9999999999, "jti": "x"}, "another-secret-value-also-32-bytes-long!", algorithm="HS256")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
