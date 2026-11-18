# DocMind RAG Service

The original multimodal RAG pipeline from `notebooks/Multi_Modal_RAG.ipynb`,
restructured into modules and exposed over HTTP. Every stage records its real
input, output, duration, warnings and errors (`PipelineTracker`).

## Module map (notebook function → module)

| Stage | Notebook function | Module |
|-------|-------------------|--------|
| 1 Ingestion | `partition_document` | `app/ingestion/partition.py` |
| 2 Chunking | `create_chunk_by_title`, `separate_content_types` | `app/chunking/chunker.py` |
| 3 Summarization | `create_ai_enhanced_summary`, `summmarise_chunks` | `app/summarization/summarizer.py` |
| 4 Embeddings | `HuggingFaceEmbeddings(all-MiniLM-L6-v2)` | `app/embeddings/embedder.py` |
| 5 Vector storage | `create_vector_store` (Chroma) | `app/vectorstore/store.py` |
| 6 Retrieval | `db.as_retriever(mmr, k=3, fetch_k=10, λ=0.5)` | `app/retrieval/retriever.py` |
| 7 Augmentation | prompt half of `generate_final_answer` | `app/generation/prompt.py` |
| 8 Generation | LLM half of `generate_final_answer` | `app/generation/generator.py` |
| LLM client | `ChatOpenAI(qwen/qwen3.8-27b @ Groq)` / `ChatOllama` | `app/llm/factory.py` |
| Orchestration | notebook cell order | `app/pipeline/{ingest,query,jobs,tracker}.py` |
| Evaluation | `queries.py` | `evaluation/` |

See `../docs/EXISTING_ARCHITECTURE.md` for the defects fixed during the move.

## Isolation model

One Chroma collection per project (`project_<project_id>`); each vector also
stores `project_id`, `document_id`, `filename`, `chunk_index` and page numbers.
Queries only open the collection of the requested project **and** filter on
`project_id`, so no cross-project retrieval is possible.

## API (prefix `/v1`, header `X-Service-Key` when `SERVICE_API_KEY` is set)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Liveness + configured models (no auth) |
| GET | `/v1/config` | Effective pipeline parameters |
| POST | `/v1/ingest` | multipart `file`, `project_id`, `document_id`, `filename?` → `202 {job_id, trace}` |
| GET | `/v1/jobs/{job_id}` | Live job status and partial / final ingestion trace |
| POST | `/v1/query` | `{project_id, question, search_type?, k?, document_ids?}` → answer, citations, retrieved chunks, query trace |
| GET | `/v1/projects/{pid}/stats` | Vector count of a project |
| GET | `/v1/projects/{pid}/documents/{did}/chunks` | Stored chunk metadata |
| GET | `/v1/projects/{pid}/chunks/{cid}/embedding?full=false` | Vector preview (or full vector) |
| DELETE | `/v1/projects/{pid}/documents/{did}` | Remove a document's vectors |
| DELETE | `/v1/projects/{pid}` | Drop a project's collection |

Interactive docs: `http://localhost:8001/docs`.

### Trace format

```json
{
  "run_id": "…", "kind": "ingestion|query", "status": "running|completed|failed",
  "started_at": "…", "finished_at": "…", "duration_ms": 1234.5, "current_stage": "chunking",
  "error": null,
  "stages": [
    {"name": "chunking", "status": "completed", "duration_ms": 12.3,
     "input": {…}, "output": {…}, "metadata": {…},
     "warnings": [], "errors": [], "progress": {"current": 3, "total": 20}}
  ]
}
```

## Setup

System requirements for `hi_res` PDF parsing: **Tesseract OCR** and **Poppler**
on `PATH` (Windows: install both and add their `bin` folders; Debian:
`apt install tesseract-ocr poppler-utils libgl1`).

```bash
cd rag-service
python -m venv .venv && .venv/Scripts/activate   # or source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env                              # set GROQ_API_KEY, SERVICE_API_KEY
uvicorn app.main:app --port 8001
```

The first ingestion downloads/loads the YOLOX layout model, the table
transformer and MiniLM (cached in `~/.cache/huggingface`).

### Using Ollama instead of Groq

```bash
ollama pull qwen2.5vl:7b        # any vision-capable model works for image chunks
LLM_PROVIDER=ollama OLLAMA_MODEL=qwen2.5vl:7b uvicorn app.main:app --port 8001
```

## Tests

```bash
pytest                 # fast tests (no LLM, text documents)
pytest -m slow         # real hi_res parsing of the sample paper + real Groq calls
python -m evaluation.run_eval   # runs evaluation/queries.py against an ingested project
```
