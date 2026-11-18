# DocMind Backend

FastAPI + SQLModel service: users and JWT auth, projects, documents,
conversations, messages and stored RAG pipeline runs. It is the only client of
the RAG service.

```bash
python -m venv .venv && .venv\Scripts\activate   # source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env        # JWT_SECRET (>= 32 chars), RAG_SERVICE_URL, RAG_SERVICE_KEY
uvicorn app.main:app --port 8000      # OpenAPI: http://localhost:8000/docs
pytest
```

| Path | Content |
|------|---------|
| `app/core` | settings, database engine, password hashing and JWT |
| `app/models` | `User, Project, Document, Conversation, Message, PipelineRun, RevokedToken` |
| `app/schemas` | request/response contract |
| `app/api/deps.py` | authentication and ownership checks (404 for others' data) |
| `app/api/routes` | auth, dashboard, projects, documents, conversations, pipeline, rag |
| `app/services` | `rag_client` (HTTP contract), `document_processing` (background ingest + polling), `chat`, `pipeline_runs`, `storage` |

Tests use an in-memory implementation of the RAG HTTP contract
(`tests/conftest.py::FakeRag`); the real service is exercised by `../e2e`.
See `../docs/API.md` for the full API.
