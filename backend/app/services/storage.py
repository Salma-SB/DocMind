"""Secure local storage for uploaded files.

Files are saved under a random name (never the user-supplied one), with an
extension whitelist and a size limit enforced while streaming.
"""

import uuid
from pathlib import Path

from fastapi import UploadFile

from app.core.config import get_settings


class UploadError(ValueError):
    pass


def safe_display_name(name: str | None) -> str:
    base = Path((name or "document").replace("\\", "/")).name.strip()
    return base[:255] or "document"


async def save_upload(file: UploadFile) -> tuple[str, int, str]:
    """Return (stored_name, size_bytes, display_name)."""
    settings = get_settings()
    display = safe_display_name(file.filename)
    ext = Path(display).suffix.lower()
    if ext not in settings.allowed_extensions:
        raise UploadError(f"Unsupported file type '{ext or '?'}' (allowed: {', '.join(settings.allowed_extensions)})")

    stored = f"{uuid.uuid4().hex}{ext}"
    dest = settings.upload_dir / stored
    limit = settings.max_upload_mb * 1024 * 1024
    size = 0
    try:
        with dest.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > limit:
                    raise UploadError(f"File exceeds {settings.max_upload_mb} MB")
                out.write(chunk)
        if size == 0:
            raise UploadError("File is empty")
        if ext == ".pdf":
            with dest.open("rb") as f:
                if f.read(5) != b"%PDF-":
                    raise UploadError("File is not a valid PDF")
    except UploadError:
        dest.unlink(missing_ok=True)
        raise
    return stored, size, display


def path_of(stored_name: str) -> Path:
    return get_settings().upload_dir / Path(stored_name).name


def delete_file(stored_name: str) -> None:
    path_of(stored_name).unlink(missing_ok=True)
