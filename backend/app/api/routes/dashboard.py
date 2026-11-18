from fastapi import APIRouter
from sqlalchemy import func
from sqlmodel import select

from app.api.deps import CurrentUser, SessionDep
from app.models import Conversation, Document, Message, Project

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("")
def dashboard(user: CurrentUser, session: SessionDep, limit: int = 12):
    limit = max(1, min(limit, 50))
    pids = select(Project.id).where(Project.owner_id == user.id)

    def count(model, col):
        return session.exec(select(func.count()).select_from(model).where(col.in_(pids))).one()

    names = dict(session.exec(select(Project.id, Project.name).where(Project.owner_id == user.id)).all())

    activity = []
    for d in session.exec(
        select(Document).where(Document.project_id.in_(pids)).order_by(Document.updated_at.desc()).limit(limit)
    ):
        activity.append(
            {
                "type": "document",
                "id": d.id,
                "project_id": d.project_id,
                "project_name": names.get(d.project_id),
                "title": d.filename,
                "status": d.status,
                "at": d.updated_at,
            }
        )
    for c in session.exec(
        select(Conversation)
        .where(Conversation.project_id.in_(pids))
        .order_by(Conversation.updated_at.desc())
        .limit(limit)
    ):
        activity.append(
            {
                "type": "conversation",
                "id": c.id,
                "project_id": c.project_id,
                "project_name": names.get(c.project_id),
                "title": c.title,
                "status": None,
                "at": c.updated_at,
            }
        )
    activity.sort(key=lambda a: a["at"], reverse=True)

    status_counts = dict(
        session.exec(
            select(Document.status, func.count()).where(Document.project_id.in_(pids)).group_by(Document.status)
        ).all()
    )
    message_count = session.exec(
        select(func.count())
        .select_from(Message)
        .join(Conversation, Message.conversation_id == Conversation.id)
        .where(Conversation.project_id.in_(pids))
    ).one()

    return {
        "totals": {
            "projects": len(names),
            "documents": count(Document, Document.project_id),
            "conversations": count(Conversation, Conversation.project_id),
            "messages": message_count,
        },
        "documents_by_status": status_counts,
        "recent_activity": activity[:limit],
    }
