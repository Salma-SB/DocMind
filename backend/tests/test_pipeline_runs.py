"""Stored RAG execution traces."""


def _project_with_doc(client, auth, name="a.txt"):
    pid = client.post("/api/projects", json={"name": "P"}, headers=auth).json()["id"]
    r = client.post(f"/api/projects/{pid}/documents", files=[("files", (name, b"text", "text/plain"))], headers=auth)
    return pid, r.json()["accepted"][0]["id"]


def test_ingestion_trace_is_stored_and_linked(client, auth):
    pid, did = _project_with_doc(client, auth)
    doc = client.get(f"/api/documents/{did}", headers=auth).json()
    assert doc["latest_run_id"] is not None
    assert doc["progress"]["stages_done"] == doc["progress"]["stages_total"] == 5

    runs = client.get(f"/api/documents/{did}/runs", headers=auth).json()
    assert len(runs) == 1 and runs[0]["kind"] == "ingestion" and runs[0]["status"] == "completed"
    run = client.get(f"/api/pipeline-runs/{runs[0]['id']}", headers=auth).json()
    assert [s["name"] for s in run["trace"]["stages"]] == ["ingestion", "chunking", "summarization", "embeddings", "vector_storage"]

    # Reprocessing keeps the previous run for inspection
    client.post(f"/api/documents/{did}/reprocess", headers=auth)
    assert len(client.get(f"/api/documents/{did}/runs", headers=auth).json()) == 2


def test_failed_ingestion_trace_keeps_error(client, auth):
    _, did = _project_with_doc(client, auth, "fail.txt")
    run_id = client.get(f"/api/documents/{did}", headers=auth).json()["latest_run_id"]
    run = client.get(f"/api/pipeline-runs/{run_id}", headers=auth).json()
    assert run["status"] == "failed" and "No text could be extracted" in run["error"]


def test_query_trace_linked_to_answer(client, auth):
    pid, _ = _project_with_doc(client, auth)
    cid = client.post(f"/api/projects/{pid}/conversations", json={}, headers=auth).json()["id"]
    a = client.post(f"/api/conversations/{cid}/messages", json={"content": "q?"}, headers=auth).json()["assistant_message"]
    run = client.get(f"/api/pipeline-runs/{a['pipeline_run_id']}", headers=auth).json()
    assert run["kind"] == "query" and run["trace"]["stages"][0]["name"] == "retrieval"
    kinds = {r["kind"] for r in client.get(f"/api/projects/{pid}/pipeline-runs", headers=auth).json()}
    assert kinds == {"ingestion", "query"}
    assert len(client.get(f"/api/projects/{pid}/pipeline-runs?kind=query", headers=auth).json()) == 1


def test_runs_chunks_and_embeddings_are_owner_only(client, auth, other_auth):
    pid, did = _project_with_doc(client, auth)
    run_id = client.get(f"/api/documents/{did}", headers=auth).json()["latest_run_id"]
    assert client.get(f"/api/documents/{did}/chunks", headers=auth).status_code == 200
    assert client.get(f"/api/documents/{did}/chunks/{did}-0000/embedding", headers=auth).status_code == 200
    assert client.get(f"/api/documents/{did}/chunks/999-0000/embedding", headers=auth).status_code == 404
    for url in [f"/api/pipeline-runs/{run_id}", f"/api/projects/{pid}/pipeline-runs", f"/api/documents/{did}/runs",
                f"/api/documents/{did}/chunks", f"/api/documents/{did}/chunks/{did}-0000/embedding"]:
        assert client.get(url, headers=other_auth).status_code == 404, url
