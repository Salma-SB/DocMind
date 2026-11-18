# Existing DocMind RAG – Architecture Inspection (Phase 1)

This document records the state of the repository **before** the full-stack
restructuring, so that every later change can be checked against the original
behaviour.

## 1. Repository contents at inspection time

| Path | Role |
|------|------|
| `Multi_Modal_RAG.ipynb` | The complete RAG implementation (20 cells, Python 3.10 venv) |
| `queries.py` | 24 hand-written evaluation questions on *Attention Is All You Need*, with expected answers, grouped by category (`text`, `numbers`, `table`, `image`, `out_of_scope`) |
| `chunks_export.json` | Output of a previous notebook run: 20 processed chunks (`chunk_id`, `enhanced_content`, `original_content{raw_text, tables_html, images_base64}`) |
| `docs/NIPS-2017-attention-is-all-you-need-Paper.pdf` | Sample document (public paper) used by the notebook |
| `chroma_db/` | Persisted Chroma collection from a previous run (git-ignored) |
| `.env` | `GROQ_API_KEY` (git-ignored, never committed) |
| `venv/` | Local Python 3.10.10 virtualenv (git-ignored) |

No commits existed; the GitHub remote (`Salma-SB/DocMind`) was empty.

## 2. Pipeline as implemented in the notebook

```
PDF ──► partition_document ──► create_chunk_by_title ──► separate_content_types
                                                              │
                         ┌────────────────────────────────────┘
                         ▼
              summmarise_chunks ──(tables/images?)──► create_ai_enhanced_summary (LLM, vision)
                         │                                   │ else raw text
                         ▼                                   ▼
              LangChain Document(page_content=enhanced, metadata.original_content=JSON)
                         │
                         ▼
              create_vector_store (HuggingFace MiniLM embeddings → Chroma, persisted)
                         │
   query ──► db.as_retriever(MMR k=3 fetch_k=10 λ=0.5  |  similarity k=3)
                         │
                         ▼
              generate_final_answer (raw text + table HTML + images → LLM)
```

### Stage details (exact parameters to preserve)

| Stage | Function | Technology / parameters |
|-------|----------|------------------------|
| Ingestion | `partition_document` | `unstructured.partition.pdf.partition_pdf(strategy="hi_res", infer_table_structure=True, extract_image_block_types=["Image"], extract_image_block_to_payload=True)` (YOLOX layout + table-transformer + Tesseract OCR) |
| Chunking | `create_chunk_by_title` | `unstructured.chunking.title.chunk_by_title(max_characters=3500, new_after_n_chars=3000, combine_text_under_n_chars=500)` |
| Content analysis | `separate_content_types` | Walks `chunk.metadata.orig_elements`; collects `Table` → `text_as_html` (fallback `.text`), `Image` → `image_base64` |
| Summarization | `create_ai_enhanced_summary`, `summmarise_chunks` | Only for chunks containing tables or images. `ChatOpenAI(model="qwen/qwen3.8-27b", base_url="https://api.groq.com/openai/v1", max_tokens=1000)`, multimodal `HumanMessage` (text + `image_url` data URIs). Text-only chunks keep raw text. On failure → raw text. |
| Document model | in `summmarise_chunks` | `Document(page_content=enhanced_content, metadata={"original_content": json.dumps({raw_text, tables_html, images_base64})})` |
| Embeddings | `create_vector_store` | `HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")` (384 dims) |
| Vector store | `create_vector_store` | `Chroma.from_documents(..., persist_directory="chroma_db")`, default collection |
| Retrieval | cells 18–19 | `as_retriever(search_type="mmr", k=3, fetch_k=10, lambda_mult=0.5)` and plain similarity `k=3` |
| Generation | `generate_final_answer` | Same Groq model; prompt lists `--- Document i ---` with `TEXT:` raw text and `TABLES:` HTML; all chunk images attached; instructs to answer "I don't have enough information to answer this question." when unsupported |
| Export | `export_chunks_to_json` | Writes `chunks_export.json` |

`langchain_ollama.ChatOllama` and `OpenAIEmbeddings` are imported but unused.

## 3. What works

* End-to-end flow produced 20 chunks for the sample paper (5 enriched with AI
  summaries: 3 table chunks, 2 image chunks – see `chunks_export.json`).
* Groq key is valid and `qwen/qwen3.8-27b` is available.
* Layout / table / embedding models are already in the local Hugging Face cache.

## 4. Defects and gaps found (to fix during restructuring)

| # | Location | Issue |
|---|----------|-------|
| 1 | `create_ai_enhanced_summary` | The `YOUR TASK … SEARCHABLE DESCRIPTION:` instructions are indented **inside** the `for table in tables` loop: they are repeated once per table and **omitted entirely** for image-only chunks. |
| 2 | `create_ai_enhanced_summary` | The `except` branch computes a fallback `summary` but never returns it (returns `None`); the caller compensates by raising and using raw text. |
| 3 | `create_vector_store` | Ignores its `documents` argument (uses the global `processed_chunks`) and its `persist_directory` argument (hard-coded `"chroma_db"`, message says `db/chroma_db`). |
| 4 | Whole pipeline | Single global collection: no notion of user, project or document → no isolation, no deletion of one document's vectors. |
| 5 | Chunk metadata | Page numbers, element types, file name and chunk ids are not stored, so answers cannot cite sources. |
| 6 | Retrieval | No similarity scores are exposed. |
| 7 | Observability | Only `print` statements; no structured stage outputs, timings or errors. |
| 8 | Configuration | Model names, chunk sizes, retrieval params hard-coded; LLM client rebuilt on every call. |
| 9 | Dependencies | No `requirements.txt`; `sentence-transformers` (needed by `HuggingFaceEmbeddings`) and `fastapi` are missing from the venv. |
| 10 | Format support | PDF only. |

## 5. Restructuring decisions

* **Keep every technology**: unstructured hi_res, chunk_by_title parameters,
  Groq/`qwen/qwen3.8-27b` via `ChatOpenAI`, MiniLM embeddings, Chroma, MMR
  retrieval, the original prompts.
* Move notebook functions into `rag-service/app/<stage>/` modules, unchanged in
  logic except for the defects above. The notebook is kept as a reference.
* Isolation: one Chroma collection **per project** (`project_<id>`), with
  `document_id` metadata on every vector for per-document deletion.
* Every stage is wrapped by a `PipelineTracker` that records status, input,
  real output, duration, warnings and errors.
* All parameters become environment-configurable with the notebook values as
  defaults.
