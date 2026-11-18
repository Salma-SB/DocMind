import os
import tempfile

_TMP = tempfile.mkdtemp(prefix="docmind-backend-tests-")
os.environ["DATA_DIR"] = _TMP
os.environ["JWT_SECRET"] = "test-secret-value-that-is-32-bytes-long"
os.environ["RAG_POLL_INTERVAL_SECONDS"] = "0.01"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlmodel import SQLModel  # noqa: E402

from app.core.db import get_engine, init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def fresh_db():
    init_db()
    yield
    SQLModel.metadata.drop_all(get_engine())


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def register(client, email="alice@example.com", password="password123"):
    r = client.post("/api/auth/register", json={"email": email, "password": password, "full_name": "Alice"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def auth(client):
    return register(client)


@pytest.fixture
def other_auth(client):
    return register(client, email="bob@example.com")
