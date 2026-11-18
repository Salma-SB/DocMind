# DocMind

Project-based document Q&A built on a **multimodal RAG pipeline**, with every
stage of the pipeline visible in the UI.

Each user creates projects, uploads PDFs / text files into them, and chats with
an LLM that answers **only from that project's documents**, with citations.
For every document and every answer you can open the execution trace and see
the real input, output, duration, warnings and errors of each stage.

```
Ingestion → Chunking → Summarization → Embeddings → Vector Storage      (per document)
Retrieval → Augmentation → Generation                                    (per question)
```

The RAG pipeline is the original notebook implementation
(`rag-service/notebooks/Multi_Modal_RAG.ipynb`), restructured into a service
without changing its algorithms:

| Stage | Technology (unchanged from the notebook) |
|-------|-------------------------------------------|
| Ingestion | `unstructured` `partition_pdf` – `hi_res` layout model, table structure, image extraction, Tesseract OCR |
| Chunking | `chunk_by_title(max_characters=3500, new_after_n_chars=3000, combine_text_under_n_chars=500)` |
| Summarization | LLM "searchable description" for chunks containing tables or images (vision input) |
| Embeddings | `sentence-transformers/all-MiniLM-L6-v2` (384 dims) |
| Vector store | ChromaDB (persistent), one collection per project |
| Retrieval | MMR `k=3, fetch_k=10, lambda_mult=0.5` (similarity mode also available) |
| Generation | `qwen/qwen3.8-27b` on Groq through `ChatOpenAI` (Ollama optional) |

See [docs/EXISTING_ARCHITECTURE.md](docs/EXISTING_ARCHITECTURE.md) for the
inspection of the original code and the defects fixed during restructuring.

## Architecture

```
┌──────────────┐  /api (JSON, JWT)  ┌──────────────┐  /v1 (JSON, X-Service-Key)  ┌───────────────────┐
│   frontend   │ ─────────────────► │   backend    │ ──────────────────────────► │    rag-service    │
│ React + Vite │                    │ FastAPI +    │   ingest jobs (polled)      │ FastAPI + existing│
│ Tailwind     │ ◄───────────────── │ SQLModel     │ ◄────────────────────────── │ RAG pipeline      │
└──────────────┘   traces, answers  │ SQLite/PG    │   traces, answers           │ ChromaDB, MiniLM  │
                                    └──────────────┘                             └─────────┬─────────┘
                                                                                           │ Groq / Ollama
```

| Service | Responsibility | Port |
|---------|---------------|------|
| `frontend/` | UI: auth, dashboard, projects, drag-and-drop documents, pipeline visualisation, chat | 5173 |
| `backend/` | Users & JWT auth, projects, documents, conversations, messages, stored pipeline runs, authorization, talks to the RAG service | 8000 |
| `rag-service/` | Document processing, embeddings, ChromaDB, retrieval, LLM generation, per-stage tracing | 8001 |

### Data model (backend)

```
User ─1:N─ Project ─1:N─ Document ─1:N─ PipelineRun (kind=ingestion)
                    └1:N─ Conversation ─1:N─ Message ─0:1─ PipelineRun (kind=query)
```

### Isolation guarantees

* Every backend lookup joins through `Project.owner_id = current_user`; other
  users' resources answer 404.
* The project used for retrieval comes from the conversation row, never from
  the client.
* The RAG service stores each project in its own Chroma collection
  (`project_<id>`) **and** filters on `project_id` metadata at query time.
* The RAG service is only reachable with the shared `X-Service-Key`.

### Processing flow

1. `POST /api/projects/{id}/documents` stores the files (random names, type and
   size checks) and returns immediately.
2. A background task sends each file to `POST /v1/ingest`; the RAG service runs
   the pipeline in a worker thread.
3. The backend polls `GET /v1/jobs/{id}`, mirrors the current stage on the
   document and upserts the live trace into `PipelineRun`.
4. The UI polls the document and renders the trace as it grows.

## Repository layout

```
DocMind/
├── frontend/                 React 18 + TypeScript + Tailwind + TanStack Query
│   └── src/{components,pages,services,hooks,lib}
├── backend/                  FastAPI + SQLModel
│   └── app/{api/routes,models,schemas,services,core}, tests/
├── rag-service/              Existing RAG pipeline as a service
│   ├── app/{ingestion,chunking,summarization,embeddings,vectorstore,
│   │        retrieval,generation,llm,pipeline,api,core}
│   ├── notebooks/Multi_Modal_RAG.ipynb     original implementation (reference)
│   ├── evaluation/                         queries.py, baseline export, run_eval.py
│   └── tests/
├── e2e/test_full_stack.py    End-to-end scenario against the running stack
└── docs/                     Architecture inspection, API reference, sample paper
```

## Setup

### Prerequisites

* Python 3.10+, Node.js 20+
* For PDF `hi_res` parsing: **Tesseract OCR** and **Poppler** on `PATH`
  (Windows: install both and add their `bin` folders; Debian/Ubuntu:
  `apt install tesseract-ocr poppler-utils libgl1`; macOS: `brew install tesseract poppler`)
* A Groq API key (<https://console.groq.com>) – or Ollama, see below

### 1. RAG service

```bash
cd rag-service
python -m venv .venv
.venv\Scripts\activate            # Windows  (source .venv/bin/activate on Linux/macOS)
pip install -r requirements-dev.txt
cp .env.example .env              # set GROQ_API_KEY and SERVICE_API_KEY
uvicorn app.main:app --port 8001
```

The first ingestion downloads the YOLOX layout model, the table-transformer and
MiniLM into `~/.cache/huggingface` (a few hundred MB). The repository-root
`.env` (original notebook setup) is also read, so an existing `GROQ_API_KEY`
there keeps working.

### 2. Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env              # set JWT_SECRET (≥ 32 chars) and RAG_SERVICE_KEY = SERVICE_API_KEY
uvicorn app.main:app --port 8000
```

SQLite (`backend/data/docmind.db`) is used by default. For PostgreSQL:
`pip install "psycopg[binary]"` and set
`DATABASE_URL=postgresql+psycopg://user:password@host:5432/docmind`.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev                       # http://localhost:5173 (proxies /api to :8000)
```

### Quick start on Windows (cmd) – one terminal per service

Each service has **its own virtualenv**; activate the right one in each terminal.
On this machine the RAG service uses the original `venv\` at the repository root
and the backend uses `backend\.venv\`.

```bat
:: Terminal 1 – RAG service (port 8001)
cd "C:\Users\salma\Documents\mes projets\RAG_Pipeline"
venv\Scripts\activate.bat
cd rag-service
uvicorn app.main:app --port 8001

:: Terminal 2 – Backend (port 8000)
cd "C:\Users\salma\Documents\mes projets\RAG_Pipeline\backend"
.venv\Scripts\activate.bat
uvicorn app.main:app --port 8000

:: Terminal 3 – Frontend (port 5173)
cd "C:\Users\salma\Documents\mes projets\RAG_Pipeline\frontend"
npm run dev
```

Without `backend\.env` the backend uses development defaults (a dev JWT secret,
with a warning in the log). If you set `SERVICE_API_KEY` in the RAG service's
env, set the same value as `RAG_SERVICE_KEY` in `backend\.env`.

### Run the complete application

Start the three services above (three terminals), open
<http://localhost:5173>, create an account, create a project, drop documents
on it, and open a document to watch the pipeline run.

### Ollama instead of Groq

```bash
ollama pull qwen2.5vl:7b                       # a vision model, image chunks are sent to the LLM
# rag-service/.env
LLM_PROVIDER=ollama
OLLAMA_MODEL=qwen2.5vl:7b
OLLAMA_BASE_URL=http://localhost:11434
```

### Configuration

All variables are documented in the `.env.example` file of each service.
RAG defaults equal the notebook's values; notable switches:
`PDF_STRATEGY` (`hi_res` original, `fast` for quick text-only parsing),
`RETRIEVAL_SEARCH_TYPE` (`mmr` / `similarity`), `RETRIEVAL_K`,
`SUMMARIZATION_ENABLED`, `DOCUMENT_SUMMARY_ENABLED`, `MAX_CONCURRENT_JOBS`.

## API

See [docs/API.md](docs/API.md) for both APIs and the trace format, or the
OpenAPI UIs at `http://localhost:8000/docs` and `http://localhost:8001/docs`.

## Tests

```bash
cd rag-service && pytest                 # fast tests (real unstructured/MiniLM/Chroma, LLM test double)
cd rag-service && pytest -m slow -s      # sample paper with hi_res + real Groq, compared to the notebook output
cd backend     && pytest                 # API, auth, authorization, RAG integration (contract stand-in)
cd frontend    && npm test               # components and helpers
# full stack (all three services running):
E2E_BASE_URL=http://localhost:5173 backend/.venv/Scripts/python -m pytest e2e -s
cd rag-service && python -m evaluation.run_eval   # the 24 questions of evaluation/queries.py
```

Latest results ([docs/TEST_RESULTS.md](docs/TEST_RESULTS.md)): RAG 20 fast + 4 slow
passed (chunks identical to the notebook output), backend 19 passed, frontend
10 passed, end-to-end 15 passed against the three live services.

## Known limitations

* **Speed**: `hi_res` parsing runs on CPU – about 3.5 min for the 11-page sample
  paper, plus ~4 min of vision-LLM summaries for its 5 table/image chunks. Jobs
  run one at a time (`MAX_CONCURRENT_JOBS=1`) to bound memory.
* **Job registry is in memory** in the RAG service: if it restarts during
  processing, the backend marks the document failed ("job lost") and it must be
  reprocessed. Completed vectors are persisted in ChromaDB.
* **Single-turn retrieval**: as in the original notebook, each question is
  retrieved and answered independently; earlier messages of the conversation are
  not sent to the LLM.
* **Progress uses polling** (1.5–2 s), not WebSockets/SSE.
* **Storage size**: as in the notebook, chunk images (base64) are kept in the
  Chroma metadata, and full traces (including chunk images) are stored as JSON
  in the backend database.
* **Document summary** uses the first 12 000 characters of the enhanced chunk
  contents (`DOCUMENT_SUMMARY_MAX_INPUT_CHARS`); the notebook had no document
  summary, this is an addition.
* **Formats**: PDF, TXT and Markdown only.
* **Schema migrations**: tables are created with `create_all`; there is no
  Alembic setup yet.
* **Auth**: access tokens only (no refresh tokens, email verification or rate
  limiting); the token is kept in `localStorage`.
* **Local only**: the application is meant to run locally (three processes);
  there is no container / deployment configuration.
* **Not verified here**: the Ollama provider (Ollama not installed). The Groq
  path is fully tested.
* LLM answers depend on the remote Groq model `qwen/qwen3.8-27b`; if it is
  retired, set `LLM_MODEL` to another vision-capable model.
