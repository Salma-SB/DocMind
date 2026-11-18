from fastapi import APIRouter, HTTPException, status

from app.api.deps import CurrentUser
from app.services import rag_client
from app.services.rag_client import RagServiceError

router = APIRouter(prefix="/api/rag", tags=["rag"])


@router.get("/health")
async def rag_health(_: CurrentUser):
    try:
        return {"reachable": True, **(await rag_client.health())}
    except RagServiceError as e:
        return {"reachable": False, "error": str(e)}


@router.get("/config")
async def rag_config(_: CurrentUser):
    try:
        return await rag_client.config()
    except RagServiceError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e))
