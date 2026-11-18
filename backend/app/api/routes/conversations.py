from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func
from sqlmodel import select

from app.api.deps import CurrentUser, SessionDep, owned_conversation, owned_project
from app.models import Conversation, Document, Message, utcnow
from app.schemas import ConversationIn, ConversationOut, ExchangeOut, MessageIn, MessageOut
from app.services import chat

router = APIRouter(tags=["conversations"])


def conversation_out(session, c: Conversation) -> ConversationOut:
    n = session.exec(select(func.count()).select_from(Message).where(Message.conversation_id == c.id)).one()
    return ConversationOut.model_validate(c).model_copy(update={"message_count": n})


@router.get("/api/projects/{project_id}/conversations", response_model=list[ConversationOut])
def list_conversations(project_id: int, user: CurrentUser, session: SessionDep):
    owned_project(session, user, project_id)
    convs = session.exec(
        select(Conversation).where(Conversation.project_id == project_id).order_by(Conversation.updated_at.desc())
    ).all()
    return [conversation_out(session, c) for c in convs]


@router.post(
    "/api/projects/{project_id}/conversations", response_model=ConversationOut, status_code=status.HTTP_201_CREATED
)
def create_conversation(project_id: int, body: ConversationIn, user: CurrentUser, session: SessionDep):
    owned_project(session, user, project_id)
    c = Conversation(project_id=project_id, title=body.title.strip() or "New conversation")
    session.add(c)
    session.commit()
    session.refresh(c)
    return conversation_out(session, c)


@router.get("/api/conversations/{conversation_id}", response_model=ConversationOut)
def get_conversation(conversation_id: int, user: CurrentUser, session: SessionDep):
    return conversation_out(session, owned_conversation(session, user, conversation_id))


@router.patch("/api/conversations/{conversation_id}", response_model=ConversationOut)
def rename_conversation(conversation_id: int, body: ConversationIn, user: CurrentUser, session: SessionDep):
    c = owned_conversation(session, user, conversation_id)
    c.title = body.title.strip() or c.title
    c.updated_at = utcnow()
    session.add(c)
    session.commit()
    session.refresh(c)
    return conversation_out(session, c)


@router.delete("/api/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(conversation_id: int, user: CurrentUser, session: SessionDep):
    session.delete(owned_conversation(session, user, conversation_id))
    session.commit()


@router.get("/api/conversations/{conversation_id}/messages", response_model=list[MessageOut])
def list_messages(conversation_id: int, user: CurrentUser, session: SessionDep):
    c = owned_conversation(session, user, conversation_id)
    return session.exec(select(Message).where(Message.conversation_id == c.id).order_by(Message.id)).all()


@router.post("/api/conversations/{conversation_id}/messages", response_model=ExchangeOut)
async def send_message(conversation_id: int, body: MessageIn, user: CurrentUser, session: SessionDep):
    """Store the question, ask the RAG service (scoped to this conversation's project) and store the answer."""
    conv = owned_conversation(session, user, conversation_id)
    if body.document_ids:
        owned_ids = set(
            session.exec(
                select(Document.id).where(Document.project_id == conv.project_id, Document.id.in_(body.document_ids))
            ).all()
        )
        if owned_ids != set(body.document_ids):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "document_ids must belong to this project")
    user_msg, assistant_msg = await chat.ask(session, conv, body.content, body.document_ids)
    return ExchangeOut(user_message=user_msg, assistant_message=assistant_msg)
