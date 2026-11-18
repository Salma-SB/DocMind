"""Backend <-> RAG service integration (against the in-memory contract stand-in)."""


def _setup(client, auth, name="Project A"):
    pid = client.post("/api/projects", json={"name": name}, headers=auth).json()["id"]
    cid = client.post(f"/api/projects/{pid}/conversations", json={}, headers=auth).json()["id"]
    return pid, cid


def _upload(client, auth, pid, *names):
    r = client.post(f"/api/projects/{pid}/documents", files=[("files", (n, b"some text", "text/plain")) for n in names], headers=auth)
    assert r.status_code == 201, r.text
    return [d["id"] for d in r.json()["accepted"]]


def test_upload_is_processed_in_background(client, auth, fake_rag):
    pid, _ = _setup(client, auth)
    ok, bad = _upload(client, auth, pid, "good.txt", "fail.txt")
    good = client.get(f"/api/documents/{ok}", headers=auth).json()
    assert good["status"] == "completed" and good["chunk_count"] == 2 and good["summary"] == "Summary of good.txt"
    failed = client.get(f"/api/documents/{bad}", headers=auth).json()
    assert failed["status"] == "failed" and "No text could be extracted" in failed["error"]


def test_rag_unavailable_marks_document_failed(client, auth, fake_rag):
    pid, _ = _setup(client, auth)
    fake_rag.down = True
    (did,) = _upload(client, auth, pid, "a.txt")
    doc = client.get(f"/api/documents/{did}", headers=auth).json()
    assert doc["status"] == "failed" and "unreachable" in doc["error"]
    fake_rag.down = False
    assert client.post(f"/api/documents/{did}/reprocess", headers=auth).status_code == 202
    assert client.get(f"/api/documents/{did}", headers=auth).json()["status"] == "completed"


def test_chat_answers_with_citations_and_history(client, auth, fake_rag):
    pid, cid = _setup(client, auth)
    _upload(client, auth, pid, "paper.txt")
    r = client.post(f"/api/conversations/{cid}/messages", json={"content": "What is it?"}, headers=auth)
    assert r.status_code == 200, r.text
    a = r.json()["assistant_message"]
    assert a["status"] == "completed" and a["content"] == "Answer [Document 1]."
    assert a["citations"][0]["filename"] == "paper.txt"
    assert fake_rag.queries[-1]["project_id"] == str(pid)

    msgs = client.get(f"/api/conversations/{cid}/messages", headers=auth).json()
    assert [m["role"] for m in msgs] == ["user", "assistant"]
    assert client.get(f"/api/conversations/{cid}", headers=auth).json()["title"] == "What is it?"


def test_questions_are_scoped_to_the_conversation_project(client, auth, fake_rag):
    pa, ca = _setup(client, auth, "A")
    pb, cb = _setup(client, auth, "B")
    _upload(client, auth, pa, "a-secret.txt")
    rb = client.post(f"/api/conversations/{cb}/messages", json={"content": "secret?"}, headers=auth).json()
    assert fake_rag.queries[-1]["project_id"] == str(pb)
    assert rb["assistant_message"]["citations"] == []
    assert "don't have enough information" in rb["assistant_message"]["content"]
    # A document of project A cannot be used to filter a question in project B
    (did,) = [d["id"] for d in client.get(f"/api/projects/{pa}/documents", headers=auth).json()]
    r = client.post(f"/api/conversations/{cb}/messages", json={"content": "x", "document_ids": [did]}, headers=auth)
    assert r.status_code == 422


def test_chat_when_rag_down_stores_failed_answer(client, auth, fake_rag):
    _, cid = _setup(client, auth)
    fake_rag.down = True
    a = client.post(f"/api/conversations/{cid}/messages", json={"content": "hi"}, headers=auth).json()["assistant_message"]
    assert a["status"] == "failed" and "could not be generated" in a["content"]


def test_deletes_propagate_to_rag(client, auth, fake_rag):
    pid, _ = _setup(client, auth)
    (did,) = _upload(client, auth, pid, "a.txt")
    client.delete(f"/api/documents/{did}", headers=auth)
    client.delete(f"/api/projects/{pid}", headers=auth)
    assert f"/v1/projects/{pid}/documents/{did}" in fake_rag.deleted
    assert f"/v1/projects/{pid}" in fake_rag.deleted
