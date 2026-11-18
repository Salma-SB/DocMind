import time

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app

client = TestClient(app)


def _wait(job_id, timeout=300):
    end = time.time() + timeout
    while time.time() < end:
        job = client.get(f"/v1/jobs/{job_id}").json()
        if job["status"] in {"completed", "failed"}:
            return job
        time.sleep(0.5)
    raise TimeoutError(job_id)


def test_health():
    body = client.get("/health").json()
    assert body["status"] == "ok" and body["vector_store"] == "ChromaDB"


def test_ingest_job_and_query_roundtrip(text_doc, fake_llm):
    fake_llm("A summary.", "Answer [Document 1].")
    with text_doc.open("rb") as f:
        r = client.post(
            "/v1/ingest",
            data={"project_id": "apiP", "document_id": "apiD"},
            files={"file": ("notes.txt", f, "text/plain")},
        )
    assert r.status_code == 202, r.text
    job = _wait(r.json()["job_id"])
    assert job["status"] == "completed", job["trace"]["error"]
    assert job["result"]["chunk_count"] >= 1

    chunks = client.get("/v1/projects/apiP/documents/apiD/chunks").json()["chunks"]
    emb = client.get(f"/v1/projects/apiP/chunks/{chunks[0]['id']}/embedding").json()
    assert emb["dimensions"] == 384 and "vector" not in emb
    assert len(client.get(f"/v1/projects/apiP/chunks/{chunks[0]['id']}/embedding?full=true").json()["vector"]) == 384

    q = client.post("/v1/query", json={"project_id": "apiP", "question": "GPUs?"}).json()
    assert q["status"] == "completed" and q["citations"]
    assert client.delete("/v1/projects/apiP/documents/apiD").json()["deleted_vectors"] == len(chunks)


def test_rejects_bad_input(tmp_path):
    p = tmp_path / "a.exe"
    p.write_bytes(b"x")
    with p.open("rb") as f:
        r = client.post("/v1/ingest", data={"project_id": "p", "document_id": "d"}, files={"file": ("a.exe", f)})
    assert r.status_code == 415
    with p.open("rb") as f:
        r = client.post("/v1/ingest", data={"project_id": "../x", "document_id": "d"}, files={"file": ("a.txt", f)})
    assert r.status_code == 422
    assert client.post("/v1/query", json={"project_id": "p", "question": ""}).status_code == 422
    assert client.get("/v1/jobs/nope").status_code == 404


def test_service_key_enforced(monkeypatch):
    monkeypatch.setattr(get_settings(), "service_api_key", "secret")
    assert client.get("/v1/config").status_code == 401
    assert client.get("/v1/config", headers={"X-Service-Key": "secret"}).status_code == 200
