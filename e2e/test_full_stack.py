"""End-to-end test of the complete DocMind stack (frontend proxy → backend → RAG service).

Requires the three services to be running (see README "Run the complete
application"). Every request goes through the Vite dev server proxy, exactly
like the browser. Real document parsing (hi_res) and the real LLM are used.

    E2E_BASE_URL=http://localhost:5173 pytest e2e -s

Tests run in file order and share state (one user, projects A/B/C).
"""

import os
import time
import uuid
from pathlib import Path

import httpx
import pytest

BASE = os.environ.get("E2E_BASE_URL", "http://localhost:5173").rstrip("/")
ROOT = Path(__file__).resolve().parents[1]
PAPER = ROOT / "docs" / "NIPS-2017-attention-is-all-you-need-Paper.pdf"
INGEST_TIMEOUT = float(os.environ.get("E2E_INGEST_TIMEOUT", "1800"))

NOTES_A = (
    "Project Atlas Notes\n\n"
    "The Atlas team decided to deploy the Transformer translation model on 4 GPUs in the Frankfurt region.\n\n"
    "Budget\n\nThe approved Atlas budget for 2026 is 42,000 euros.\n"
)
RECIPES_B = (
    "Grandmother's Recipes\n\n"
    "The lemon tart needs 3 lemons, 200 g of sugar and 4 eggs. Bake for 25 minutes at 180 degrees.\n\n"
    "Bread\n\nThe sourdough bread rises overnight for 12 hours.\n"
)

S: dict = {}  # shared state between ordered tests
client = httpx.Client(base_url=f"{BASE}/api", timeout=600)


def auth():
    return {"Authorization": f"Bearer {S['token']}"}


def wait_document(doc_id: int, timeout: float = INGEST_TIMEOUT) -> dict:
    end = time.time() + timeout
    seen_stages = set()
    while time.time() < end:
        d = client.get(f"/documents/{doc_id}", headers=auth()).json()
        if d.get("current_stage"):
            seen_stages.add(d["current_stage"])
        if d["status"] in {"completed", "failed"}:
            d["_seen_stages"] = seen_stages
            return d
        time.sleep(2)
    raise TimeoutError(f"document {doc_id} still {d['status']}")


def ask(conversation_id: int, question: str, **extra) -> dict:
    r = client.post(f"/conversations/{conversation_id}/messages", json={"content": question, **extra}, headers=auth())
    assert r.status_code == 200, r.text
    return r.json()["assistant_message"]


# 1 ------------------------------------------------------------------------------
def test_01_stack_is_up():
    assert httpx.get(BASE, timeout=10).status_code == 200  # frontend
    assert client.get("/health").json()["status"] == "ok"  # backend via proxy


def test_02_register_and_login():
    email = f"e2e-{uuid.uuid4().hex[:8]}@example.com"
    r = client.post("/auth/register", json={"email": email, "password": "e2e-password-1", "full_name": "E2E"})
    assert r.status_code == 201, r.text
    r = client.post("/auth/login", json={"email": email, "password": "e2e-password-1"})
    assert r.status_code == 200
    S["token"] = r.json()["access_token"]
    assert client.get("/auth/me", headers=auth()).json()["email"] == email
    rag = client.get("/rag/health", headers=auth()).json()
    assert rag["reachable"] is True, rag
    S["rag"] = rag


# 2-3 ----------------------------------------------------------------------------
def test_03_create_projects():
    for key, name in [("A", "Project A – Transformer"), ("B", "Project B – Recipes"), ("C", "Project C – Empty")]:
        r = client.post("/projects", json={"name": name}, headers=auth())
        assert r.status_code == 201
        S[key] = r.json()["id"]


# 4 ------------------------------------------------------------------------------
def test_04_upload_multiple_documents():
    with PAPER.open("rb") as pdf:
        r = client.post(
            f"/projects/{S['A']}/documents",
            files=[
                ("files", (PAPER.name, pdf, "application/pdf")),
                ("files", ("atlas-notes.txt", NOTES_A.encode(), "text/plain")),
                ("files", ("broken.pdf", b"%PDF-1.4\nthis is not really a pdf", "application/pdf")),
                ("files", ("malware.exe", b"MZ", "application/octet-stream")),
            ],
            headers=auth(),
        )
    assert r.status_code == 201, r.text
    body = r.json()
    names = {d["filename"]: d["id"] for d in body["accepted"]}
    assert set(names) == {PAPER.name, "atlas-notes.txt", "broken.pdf"}
    assert [x["filename"] for x in body["rejected"]] == ["malware.exe"]
    S["paper"], S["notes"], S["broken"] = names[PAPER.name], names["atlas-notes.txt"], names["broken.pdf"]

    r = client.post(f"/projects/{S['B']}/documents", files=[("files", ("recipes.txt", RECIPES_B.encode(), "text/plain"))], headers=auth())
    S["recipes"] = r.json()["accepted"][0]["id"]


# 5-6 ----------------------------------------------------------------------------
def test_05_documents_are_processed_by_rag_service():
    notes = wait_document(S["notes"])
    assert notes["status"] == "completed", notes["error"]
    recipes = wait_document(S["recipes"])
    assert recipes["status"] == "completed", recipes["error"]
    paper = wait_document(S["paper"])
    print("\npaper stages observed while polling:", paper["_seen_stages"])
    assert paper["status"] == "completed", paper["error"]
    assert paper["chunk_count"] and paper["page_count"] == 11
    S["paper_doc"] = paper


def test_06_every_ingestion_stage_has_real_outputs():
    run = client.get(f"/pipeline-runs/{S['paper_doc']['latest_run_id']}", headers=auth()).json()
    st = {s["name"]: s for s in run["trace"]["stages"]}
    assert list(st) == ["ingestion", "chunking", "summarization", "embeddings", "vector_storage"]
    for s in st.values():
        assert s["status"] == "completed" and s["duration_ms"] is not None, s["name"]

    assert "Attention Is All You Need" in st["ingestion"]["output"]["extracted_text"]
    assert st["ingestion"]["output"]["table_count"] >= 1 and st["ingestion"]["output"]["image_count"] >= 1
    chunks = st["chunking"]["output"]["chunks"]
    assert len(chunks) == st["chunking"]["output"]["total_chunks"] == S["paper_doc"]["chunk_count"]
    assert all(c["pages"] for c in chunks)
    summ = st["summarization"]["output"]
    assert summ["ai_summaries"] >= 1 and summ["document_summary"]["summary"]
    emb = st["embeddings"]["output"]
    assert emb["model"] == "sentence-transformers/all-MiniLM-L6-v2" and emb["dimensions"] == 384
    vs = st["vector_storage"]["output"]
    assert vs["collection"] == f"project_{S['A']}" and vs["indexing_status"] == "indexed"

    # Live vector store inspection and full embedding
    stored = client.get(f"/documents/{S['paper']}/chunks", headers=auth()).json()["chunks"]
    assert len(stored) == len(chunks)
    vec = client.get(f"/documents/{S['paper']}/chunks/{stored[0]['id']}/embedding?full=true", headers=auth()).json()
    assert len(vec["vector"]) == 384


def test_06b_processing_failure_is_reported():
    broken = wait_document(S["broken"])
    assert broken["status"] == "failed" and broken["error"]
    run = client.get(f"/pipeline-runs/{broken['latest_run_id']}", headers=auth()).json()
    ing = run["trace"]["stages"][0]
    assert ing["status"] == "failed" and ing["errors"]
    assert all(s["status"] == "skipped" for s in run["trace"]["stages"][1:])


# 7-9 ----------------------------------------------------------------------------
def test_07_grounded_answer_with_citations_in_project_a():
    cid = client.post(f"/projects/{S['A']}/conversations", json={}, headers=auth()).json()["id"]
    S["convA1"] = cid
    a = ask(cid, "How many layers do the encoder and the decoder have?")
    print("\nA:", a["content"][:400])
    assert a["status"] == "completed"
    assert "6" in a["content"]
    assert a["citations"] and {c["filename"] for c in a["citations"]} <= {PAPER.name, "atlas-notes.txt"}
    assert any(c["cited_in_answer"] for c in a["citations"])
    S["answer_run"] = a["pipeline_run_id"]

    a2 = ask(cid, "What is the approved Atlas budget for 2026?")
    print("A2:", a2["content"][:300])
    assert "42,000" in a2["content"] or "42000" in a2["content"]
    assert "atlas-notes.txt" in {c["filename"] for c in a2["citations"]}


def test_08_query_trace_is_complete():
    run = client.get(f"/pipeline-runs/{S['answer_run']}", headers=auth()).json()
    st = {s["name"]: s for s in run["trace"]["stages"]}
    assert list(st) == ["retrieval", "augmentation", "generation"]
    r = st["retrieval"]["output"]
    assert r["collection"] == f"project_{S['A']}" and r["results"]
    assert all(0 < x["similarity"] <= 1 for x in r["results"])
    assert "How many layers" in st["augmentation"]["output"]["prompt_text"]
    assert st["generation"]["output"]["model"] == S["rag"]["llm_model"]
    assert st["generation"]["output"]["answer"]


# 10 -----------------------------------------------------------------------------
def test_10_multiple_conversations():
    c2 = client.post(f"/projects/{S['A']}/conversations", json={"title": "Second chat"}, headers=auth()).json()["id"]
    ask(c2, "What BLEU score does the big Transformer reach on English-German?")
    convs = client.get(f"/projects/{S['A']}/conversations", headers=auth()).json()
    assert len(convs) == 2
    hist1 = client.get(f"/conversations/{S['convA1']}/messages", headers=auth()).json()
    hist2 = client.get(f"/conversations/{c2}/messages", headers=auth()).json()
    assert len(hist1) == 4 and len(hist2) == 2


# 11-12 --------------------------------------------------------------------------
def test_11_project_b_never_sees_project_a_documents():
    cid = client.post(f"/projects/{S['B']}/conversations", json={}, headers=auth()).json()["id"]
    a = ask(cid, "How many layers do the encoder and the decoder have in the Transformer?")
    print("\nB:", a["content"][:300])
    files = {c["filename"] for c in a["citations"]}
    assert files <= {"recipes.txt"}, files
    run = client.get(f"/pipeline-runs/{a['pipeline_run_id']}", headers=auth()).json()
    retrieval = run["trace"]["stages"][0]["output"]
    assert retrieval["collection"] == f"project_{S['B']}"
    assert all(x["document_id"] == str(S["recipes"]) for x in retrieval["results"])

    b = ask(cid, "How many lemons does the lemon tart need?")
    assert "3" in b["content"] and {c["filename"] for c in b["citations"]} == {"recipes.txt"}


def test_12_empty_project_retrieves_nothing():
    cid = client.post(f"/projects/{S['C']}/conversations", json={}, headers=auth()).json()["id"]
    a = ask(cid, "What is the Transformer?")
    assert a["citations"] == [] and "don't have enough information" in a["content"]
    run = client.get(f"/pipeline-runs/{a['pipeline_run_id']}", headers=auth()).json()
    assert [s["status"] for s in run["trace"]["stages"]] == ["completed", "skipped", "skipped"]


# 13 + security ------------------------------------------------------------------
def test_13_authorization_between_users():
    r = client.post("/auth/register", json={"email": f"intruder-{uuid.uuid4().hex[:6]}@example.com", "password": "intruder-pass"})
    other = {"Authorization": f"Bearer {r.json()['access_token']}"}
    for url in [f"/projects/{S['A']}", f"/documents/{S['paper']}", f"/documents/{S['paper']}/chunks",
                f"/conversations/{S['convA1']}/messages", f"/pipeline-runs/{S['answer_run']}"]:
        assert client.get(url, headers=other).status_code == 404, url
    r = client.post(f"/conversations/{S['convA1']}/messages", json={"content": "leak?"}, headers=other)
    assert r.status_code == 404
    assert client.get("/projects", headers=other).json() == []
    assert client.get("/projects").status_code == 401


def test_14_dashboard_and_logout():
    d = client.get("/dashboard", headers=auth()).json()
    assert d["totals"]["projects"] == 3 and d["totals"]["documents"] == 4
    assert client.post("/auth/logout", headers=auth()).status_code == 204
    assert client.get("/auth/me", headers=auth()).status_code == 401


def test_15_cleanup_deleting_a_document_removes_its_vectors():
    email = f"cleanup-{uuid.uuid4().hex[:6]}@example.com"
    tok = client.post("/auth/register", json={"email": email, "password": "cleanup-pass"}).json()["access_token"]
    h = {"Authorization": f"Bearer {tok}"}
    pid = client.post("/projects", json={"name": "tmp"}, headers=h).json()["id"]
    did = client.post(f"/projects/{pid}/documents", files=[("files", ("t.txt", NOTES_A.encode(), "text/plain"))], headers=h).json()["accepted"][0]["id"]
    S["token"] = tok
    assert wait_document(did)["status"] == "completed"
    assert client.get(f"/documents/{did}/chunks", headers=h).json()["chunks"]
    client.delete(f"/documents/{did}", headers=h)
    cid = client.post(f"/projects/{pid}/conversations", json={}, headers=h).json()["id"]
    a = ask(cid, "What is the Atlas budget?")
    assert a["citations"] == []
    assert client.delete(f"/projects/{pid}", headers=h).status_code == 204
