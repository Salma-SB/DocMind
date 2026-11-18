"""Step 1 – Document ingestion.

``partition_document`` is the notebook function, unchanged in behaviour: it
uses ``unstructured`` ``partition_pdf`` with the ``hi_res`` strategy, table
structure inference and base64 image extraction. Parameters now come from
settings (defaults = notebook values). Plain-text / Markdown files are added
via ``partition_text`` so that projects can hold non-PDF notes too.
"""

from __future__ import annotations

import logging
from collections import Counter
from pathlib import Path
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger(__name__)

SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md"}


class UnsupportedDocumentError(ValueError):
    pass


def partition_document(file_path: str):
    """Extract elements from PDF using unstructured (notebook implementation)."""
    from unstructured.partition.pdf import partition_pdf

    settings = get_settings()
    logger.info("Partitioning document: %s (strategy=%s)", file_path, settings.pdf_strategy)

    elements = partition_pdf(
        filename=file_path,
        strategy=settings.pdf_strategy,
        infer_table_structure=settings.pdf_infer_table_structure,
        extract_image_block_types=["Image"] if settings.pdf_extract_images else None,
        extract_image_block_to_payload=settings.pdf_extract_images,
    )

    logger.info("Extracted %d elements", len(elements))
    return elements


def partition_any(file_path: str):
    """Dispatch on file extension; PDF goes through the original ``partition_document``."""
    ext = Path(file_path).suffix.lower()
    if ext == ".pdf":
        return partition_document(file_path)
    if ext in {".txt", ".md"}:
        from unstructured.partition.text import partition_text

        return partition_text(filename=file_path)
    raise UnsupportedDocumentError(
        f"Unsupported file type '{ext}'. Supported: {', '.join(sorted(SUPPORTED_EXTENSIONS))}"
    )


def describe_elements(elements, max_text_chars: int) -> dict[str, Any]:
    """Real, serialisable summary of what extraction produced (for the trace)."""
    categories = Counter(el.category for el in elements)
    pages = sorted({el.metadata.page_number for el in elements if el.metadata.page_number})
    full_text = "\n\n".join(el.text for el in elements if el.text)
    truncated = len(full_text) > max_text_chars

    element_list = []
    for idx, el in enumerate(elements):
        element_list.append(
            {
                "index": idx,
                "category": el.category,
                "page": el.metadata.page_number,
                "chars": len(el.text or ""),
                "text_preview": (el.text or "")[:240],
                "has_image": bool(getattr(el.metadata, "image_base64", None)),
                "has_table_html": bool(getattr(el.metadata, "text_as_html", None)),
            }
        )

    first = elements[0].metadata if elements else None
    return {
        "element_count": len(elements),
        "categories": dict(categories),
        "page_count": len(pages),
        "pages": pages,
        "image_count": categories.get("Image", 0),
        "table_count": categories.get("Table", 0),
        "total_characters": len(full_text),
        "extracted_text": full_text[:max_text_chars],
        "extracted_text_truncated": truncated,
        "elements": element_list,
        "document_metadata": {
            "filetype": getattr(first, "filetype", None) if first else None,
            "languages": getattr(first, "languages", None) if first else None,
        },
    }
