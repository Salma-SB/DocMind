# Test Results

Run on 2026-11-18, Windows 11, Python 3.10.10, Node 24, CPU only.

| Suite | Command | Result |
|-------|---------|--------|
| RAG service – fast | `cd rag-service && pytest` | **20 passed** (45 s) |
| RAG service – slow (real hi_res + Groq) | `cd rag-service && pytest -m slow -s` | **4 passed** (8 min 30 s) |
| Backend | `cd backend && pytest` | **19 passed** (23 s) |
| Frontend | `cd frontend && npm test` · `npx tsc -b` | **10 passed** · typecheck clean · production build OK |
| End-to-end (3 live services) | `pytest e2e -s` | **15 passed** (7 min 44 s) |

## What the slow regression proves

The restructured pipeline was run on `docs/NIPS-2017-attention-is-all-you-need-Paper.pdf`
and compared with `rag-service/evaluation/baseline_chunks_export.json` (the
notebook's own output):

* 20 chunks, raw text of every chunk **identical** to the notebook's;
* same number of tables and images per chunk; every chunk now carries page numbers;
* AI summaries produced exactly for the 5 chunks containing tables/images;
* real answers: "N = 6 identical layers … [Document 1]", "28.4 … 41.0 BLEU … [Document 1]".

Stage timings for the paper: ingestion 206 s, chunking 7 ms, summarization
244 s (5 vision LLM calls + document summary), embeddings 10 s, vector storage 4 s.

## End-to-end scenario (through the Vite proxy, like the browser)

1. Register, log in, RAG service reachable via the backend; RAG `/v1` rejects calls without the service key (401).
2. Projects A, B, C created.
3. Four files uploaded to A at once: paper accepted, notes accepted, a fake PDF
   accepted then **failed at ingestion** with its error in the trace, `.exe` rejected; one file uploaded to B.
4. Background processing completes; the paper has 11 pages; all 5 ingestion
   stages `completed` with real outputs (extracted text, chunks with pages,
   AI summaries + document summary, 384-dim MiniLM vectors, `project_<A>` collection);
   the live ChromaDB contents and a full vector are retrievable.
5. Question in A → "N = 6 … [Document 1]" with citations to A's documents only;
   a second question is answered from the notes file ("42,000 euros").
6. Query trace contains retrieval (collection `project_<A>`, similarity scores),
   the exact prompt, and generation with the model name.
7. Two conversations in A with separate histories.
8. **Isolation**: the same Transformer question in B retrieves only B's
   `recipes.txt` chunks (collection `project_<B>`) and answers
   "I don't have enough information to answer this question."; a recipe question in B is answered from `recipes.txt`.
9. **Empty retrieval**: in project C (no documents) the answer is the
   no-information message, augmentation and generation are `skipped`, no LLM call.
10. **Authorization**: a second user gets 404 on A's project, documents,
    chunks, messages and traces, and cannot post into A's conversation; unauthenticated requests get 401.
11. Dashboard totals correct; logout revokes the token.
12. Deleting a document removes its vectors (a later question finds nothing).

Additionally, live progress was observed on a fresh upload:
`queued → processing (summarization, 2/5 stages done) → completed`.
