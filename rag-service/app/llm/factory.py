"""LLM client construction.

The notebook built ``ChatOpenAI(model="qwen/qwen3.8-27b", base_url=Groq,
max_tokens=1000)`` inside every call. It is now built once and cached. The
notebook also imported ``ChatOllama``; it is offered as an optional local
provider (``LLM_PROVIDER=ollama``).
"""

from __future__ import annotations

import re
from functools import lru_cache

from app.core.config import get_settings


class LLMConfigurationError(RuntimeError):
    pass


@lru_cache
def get_chat_model():
    settings = get_settings()
    if settings.llm_provider == "ollama":
        from langchain_ollama import ChatOllama

        return ChatOllama(
            model=settings.ollama_model,
            base_url=settings.ollama_base_url,
            num_predict=settings.llm_max_tokens,
        )

    from langchain_openai import ChatOpenAI

    if not settings.groq_api_key:
        raise LLMConfigurationError("GROQ_API_KEY is not set; cannot call the Groq LLM.")
    return ChatOpenAI(
        model=settings.llm_model,
        api_key=settings.groq_api_key,
        base_url=settings.llm_base_url,
        max_tokens=settings.llm_max_tokens,
        timeout=settings.llm_timeout_seconds,
        max_retries=2,
    )


_THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)


def clean_llm_text(text: str) -> tuple[str, bool]:
    """Strip ``<think>`` reasoning blocks some Qwen models emit. Returns (text, stripped?)."""
    cleaned = _THINK_RE.sub("", text or "")
    return cleaned.strip(), cleaned != (text or "")


def usage_of(response) -> dict | None:
    usage = getattr(response, "usage_metadata", None)
    return dict(usage) if usage else None
