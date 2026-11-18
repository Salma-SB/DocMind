"""Ingestion pipeline: ingestion → chunking → summarization → embeddings → vector storage.

Same order and functions as the notebook; each stage reports its real output.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from app.chunking.chunker import chunk_metadata, create_chunk_by_title, separate_content_types
from app.core.config import get_settings
from app.embeddings.embedder import embedding_dimension, get_embedding_model, vector_preview
from app.ingestion.partition import describe_elements, partition_any
from app.pipeline.tracker import PipelineTracker
from app.summarization.summarizer import create_document_summary, summarise_chunks
from app.vectorstore import store

logger = logging.getLogger(__name__)


def make_chunk_id(document_id: str, index: int) -> str:
    return f"{document_id}-{index:04d}"


def run_ingestion(
    tracker: PipelineTracker,
    file_path: str,
    project_id: str,
    document_id: str,
    filename: str,
) -> dict[str, Any]:
    settings = get_settings()
    store.validate_id(project_id, "project_id")
    store.validate_id(document_id, "document_id")
    path = Path(file_path)
    tracker.start()
    result: dict[str, Any] = {"project_id": project_id, "document_id": document_id, "filename": filename}

    try:
        # 1. Ingestion -----------------------------------------------------------
        with tracker.stage(
            "ingestion",
            filename=filename,
            file_type=path.suffix.lower().lstrip("."),
            size_bytes=path.stat().st_size,
        ) as st:
            st.set_metadata(
                strategy=settings.pdf_strategy if path.suffix.lower() == ".pdf" else "text",
                infer_table_structure=settings.pdf_infer_table_structure,
                extract_images=settings.pdf_extract_images,
                library="unstructured",
            )
            elements = partition_any(str(path))
            info = describe_elements(elements, settings.max_trace_text_chars)
            st.set_output(**info)
            if info["extracted_text_truncated"]:
                st.warn(f"Extracted text truncated to {settings.max_trace_text_chars} chars in the trace.")
            if not elements or info["total_characters"] == 0:
                raise ValueError("No text could be extracted from the document.")
            result["page_count"] = info["page_count"]

        # 2. Chunking -----------------------------------------------------------
        with tracker.stage(
            "chunking",
            element_count=len(elements),
            strategy="chunk_by_title",
            max_characters=settings.chunk_max_characters,
            new_after_n_chars=settings.chunk_new_after_n_chars,
            combine_text_under_n_chars=settings.chunk_combine_text_under_n_chars,
        ) as st:
            chunks = create_chunk_by_title(elements)
            if not chunks:
                raise ValueError("Chunking produced no chunks.")
            chunk_ids = [make_chunk_id(document_id, i) for i in range(len(chunks))]
            listing = []
            for i, chunk in enumerate(chunks):
                content = separate_content_types(chunk)
                meta = chunk_metadata(chunk)
                listing.append(
                    {
                        "chunk_id": chunk_ids[i],
                        "index": i,
                        "char_count": len(chunk.text),
                        "pages": meta["pages"],
                        "element_types": meta["element_types"],
                        "content_types": content["types"],
                        "text": chunk.text,
                        "tables_html": content["tables"],
                        "images_base64": content["images"],
                    }
                )
            sizes = [c["char_count"] for c in listing]
            st.set_output(
                total_chunks=len(chunks),
                avg_chars=round(sum(sizes) / len(sizes), 1),
                min_chars=min(sizes),
                max_chars=max(sizes),
                chunks_with_tables=sum(1 for c in listing if c["tables_html"]),
                chunks_with_images=sum(1 for c in listing if c["images_base64"]),
                chunks=listing,
            )

        # 3. Summarization ------------------------------------------------------
        with tracker.stage(
            "summarization",
            chunk_count=len(chunks),
            rule="AI summary only for chunks containing tables or images; others keep raw text",
            enabled=settings.summarization_enabled,
        ) as st:
            st.set_metadata(provider=settings.llm_provider, model=settings.active_llm_model)
            base_meta = {"project_id": project_id, "document_id": document_id, "filename": filename}
            documents, report = summarise_chunks(
                chunks,
                chunk_ids,
                base_meta,
                on_progress=lambda cur, tot: st.progress(cur, tot, "chunks"),
            )
            for r in report:
                if r["method"] == "fallback_raw_text":
                    st.warn(f"AI summary failed for {r['chunk_id']}, raw text used: {r['error']}")

            doc_summary = None
            if settings.document_summary_enabled:
                try:
                    doc_summary = create_document_summary(filename, documents)
                except Exception as e:
                    st.warn(f"Document summary failed: {type(e).__name__}: {e}")
            st.set_output(
                ai_summaries=sum(1 for r in report if r["method"] == "ai_summary"),
                raw_text_chunks=sum(1 for r in report if r["method"] == "raw_text"),
                fallbacks=sum(1 for r in report if r["method"] == "fallback_raw_text"),
                chunk_summaries=report,
                document_summary=doc_summary,
            )
            result["document_summary"] = doc_summary["summary"] if doc_summary else None

        # 4. Embeddings ---------------------------------------------------------
        with tracker.stage(
            "embeddings", texts=len(documents), input="enhanced_content (page_content) of each chunk"
        ) as st:
            model = get_embedding_model()
            vectors = model.embed_documents([d.page_content for d in documents])
            st.set_metadata(model=settings.embedding_model, device=settings.embedding_device)
            st.set_output(
                model=settings.embedding_model,
                dimensions=embedding_dimension(),
                count=len(vectors),
                vectors=[
                    {"chunk_id": d.id, **vector_preview(v)} for d, v in zip(documents, vectors)
                ],
            )

        # 5. Vector storage -----------------------------------------------------
        with tracker.stage("vector_storage", vectors=len(vectors), database="ChromaDB") as st:
            removed = store.delete_document(project_id, document_id)
            if removed:
                st.warn(f"Replaced {removed} vectors from a previous run of this document.")
            info = store.add_documents(project_id, documents, vectors)
            st.set_metadata(persist_directory=str(settings.chroma_dir))
            st.set_output(
                database="ChromaDB",
                indexing_status="indexed",
                **info,
                stored_chunks=[
                    {
                        "id": d.id,
                        "metadata": {k: v for k, v in d.metadata.items() if k != "original_content"},
                    }
                    for d in documents
                ],
            )
            result["chunk_count"] = len(documents)

        tracker.finish()
    except Exception as exc:
        logger.exception("Ingestion failed for %s/%s", project_id, document_id)
        tracker.finish(error=f"{type(exc).__name__}: {exc}")

    result["status"] = tracker.trace["status"]
    result["error"] = tracker.trace["error"]
    return result
