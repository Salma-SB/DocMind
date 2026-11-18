"""Question answering inside a conversation, delegated to the RAG service."""

from __future__ import annotations

from typing import Any

from sqlmodel import Session

from app.models import Conversation, Message, utcnow
from app.services import pipeline_runs, rag_client
from app.services.rag_client import RagServiceError

DEFAULT_TITLE = "New conversation"


def on_query_result(session: Session, conv: Conversation, result: dict[str, Any]) -> int | None:
    """Persist the retrieval → augmentation → generation trace of this answer."""
    return pipeline_runs.create_query_run(session, conv.project_id, result.get("trace") or {})


async def ask(
    session: Session, conv: Conversation, question: str, document_ids: list[int] | None = None
) -> tuple[Message, Message]:
    user_msg = Message(conversation_id=conv.id, role="user", content=question)
    session.add(user_msg)
    if conv.title == DEFAULT_TITLE:
        conv.title = question[:60] + ("…" if len(question) > 60 else "")
    conv.updated_at = utcnow()
    session.add(conv)
    session.commit()
    session.refresh(user_msg)

    try:
        # project_id comes from the conversation row, never from the client
        result = await rag_client.query(conv.project_id, question, document_ids)
        run_id = on_query_result(session, conv, result)
        assistant = Message(
            conversation_id=conv.id,
            role="assistant",
            content=result["answer"],
            status="completed" if result["status"] == "completed" else "failed",
            citations=result.get("citations") or [],
            pipeline_run_id=run_id,
        )
    except RagServiceError as e:
        assistant = Message(
            conversation_id=conv.id,
            role="assistant",
            content=f"The answer could not be generated: {e}",
            status="failed",
        )
    session.add(assistant)
    conv.updated_at = utcnow()
    session.add(conv)
    session.commit()
    session.refresh(assistant)
    return user_msg, assistant
