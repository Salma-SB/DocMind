"""Side effects after a project or document row is deleted."""

import logging

from app.services import storage

logger = logging.getLogger(__name__)


async def after_project_deleted(project_id: int, stored_names: list[str]) -> None:
    for name in stored_names:
        storage.delete_file(name)


async def after_document_deleted(project_id: int, document_id: int, stored_name: str) -> None:
    storage.delete_file(stored_name)
