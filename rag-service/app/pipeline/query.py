"""Query pipeline: retrieval → augmentation → generation."""

from __future__ import annotations

import logging
from typing import Any

from app.core.config import get_settings
from app.generation.generator import ERROR_ANSWER, build_citations, generate_answer
from app.generation.prompt import NO_CONTEXT_ANSWER, build_prompt
from app.pipeline.tracker import PipelineTracker
from app.retrieval.retriever import retrieve

logger = logging.getLogger(__name__)


def run_query(
    project_id: str,
    question: str,
    search_type: str | None = None,
    k: int | None = None,
    document_ids: list[str] | None = None,
) -> dict[str, Any]:
    settings = get_settings()
    tracker = PipelineTracker("query", context={"project_id": project_id, "question": question})
    tracker.start()
    answer, citations, retrieved = None, [], []

    try:
        with tracker.stage("retrieval", query=question, project_id=project_id, document_ids=document_ids) as st:
            r = retrieve(project_id, question, search_type=search_type, k=k, document_ids=document_ids)
            retrieved = r["results"]
            st.set_metadata(embedding_model=settings.embedding_model, **r["params"])
            st.set_output(
                collection=r["collection"],
                collection_count=r["collection_count"],
                result_count=len(retrieved),
                results=retrieved,
            )
            if not retrieved:
                st.warn("No chunks found for this project; the LLM will not be called.")

        if not retrieved:
            tracker.skip("augmentation", "No retrieved context to augment.")
            tracker.skip("generation", "LLM not called because retrieval returned no chunks.")
            answer = NO_CONTEXT_ANSWER
        else:
            with tracker.stage("augmentation", retrieved_chunks=len(retrieved)) as st:
                prompt = build_prompt(question, r["documents"])
                st.set_output(
                    prompt_text=prompt["prompt_text"],
                    prompt_characters=len(prompt["prompt_text"]),
                    context_documents=prompt["documents"],
                    images_attached=len(prompt["images"]),
                )
                st.set_metadata(template=prompt["template"])

            with tracker.stage(
                "generation",
                provider=settings.llm_provider,
                model=settings.active_llm_model,
                prompt_characters=len(prompt["prompt_text"]),
                images=len(prompt["images"]),
            ) as st:
                st.set_metadata(max_tokens=settings.llm_max_tokens)
                try:
                    gen = generate_answer(prompt["prompt_text"], prompt["images"])
                except Exception:
                    answer = ERROR_ANSWER
                    raise
                answer = gen["answer"]
                if gen["reasoning_stripped"]:
                    st.warn("Model reasoning (<think> block) removed from the answer.")
                citations = build_citations(answer, retrieved)
                st.set_output(
                    model=settings.active_llm_model,
                    answer=answer,
                    usage=gen["usage"],
                    citations=citations,
                    **gen["response_metadata"],
                )
        tracker.finish()
    except Exception as exc:
        logger.exception("Query failed for project %s", project_id)
        tracker.finish(error=f"{type(exc).__name__}: {exc}")
        if answer is None:
            answer = ERROR_ANSWER

    trace = tracker.snapshot()
    return {
        "status": trace["status"],
        "answer": answer,
        "citations": citations,
        "retrieved": retrieved,
        "model": settings.active_llm_model,
        "error": trace["error"],
        "trace": trace,
    }
