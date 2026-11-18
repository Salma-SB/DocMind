"""Step 2 – Chunking.

``create_chunk_by_title`` and ``separate_content_types`` are the notebook
functions. ``chunk_metadata`` is new: it extracts page numbers and element
types from ``orig_elements`` so answers can cite their sources.
"""

from __future__ import annotations

import logging
from collections import Counter
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def create_chunk_by_title(elements):
    """Create intelligent chunks using title-based strategy (notebook implementation)."""
    from unstructured.chunking.title import chunk_by_title

    settings = get_settings()
    chunks = chunk_by_title(
        elements,
        max_characters=settings.chunk_max_characters,
        new_after_n_chars=settings.chunk_new_after_n_chars,
        combine_text_under_n_chars=settings.chunk_combine_text_under_n_chars,
    )
    logger.info("Created %d chunks", len(chunks))
    return chunks


def separate_content_types(chunk) -> dict[str, Any]:
    """Analyze what types of content are in a chunk (notebook implementation)."""
    content_data = {
        "text": chunk.text,
        "tables": [],
        "images": [],
        "types": ["text"],
    }

    # Check for tables and images in original elements
    for element in getattr(chunk.metadata, "orig_elements", None) or []:
        category = element.category

        if category == "Table":
            content_data["types"].append("table")
            content_data["tables"].append(element.metadata.text_as_html or element.text)

        elif category == "Image" and element.metadata.image_base64:
            content_data["types"].append("image")
            content_data["images"].append(element.metadata.image_base64)

    content_data["types"] = sorted(set(content_data["types"]))
    return content_data


def chunk_metadata(chunk) -> dict[str, Any]:
    """Page numbers and element composition of a chunk."""
    orig = getattr(chunk.metadata, "orig_elements", None) or []
    pages = sorted({el.metadata.page_number for el in orig if el.metadata.page_number})
    if not pages and chunk.metadata.page_number:
        pages = [chunk.metadata.page_number]
    return {
        "pages": pages,
        "element_types": dict(Counter(el.category for el in orig)),
        "element_count": len(orig),
    }
