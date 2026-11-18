"""Side effects after a project or document row is deleted (files + vectors)."""

import logging

from app.services import rag_client, storage
from app.services.rag_client import RagServiceError

logger = logging.getLogger(__name__)


async def after_project_deleted(project_id: int, stored_names: list[str]) -> None:
    for name in stored_names:
        storage.delete_file(name)
    try:
        await rag_client.delete_project(project_id)
    except RagServiceError as e:
        logger.warning("Could not drop vector collection of project %s: %s", project_id, e)


async def after_document_deleted(project_id: int, document_id: int, stored_name: str) -> None:
    storage.delete_file(stored_name)
    try:
        await rag_client.delete_document(project_id, document_id)
    except RagServiceError as e:
        logger.warning("Could not delete vectors of document %s: %s", document_id, e)
