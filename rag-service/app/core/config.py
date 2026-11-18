"""Central configuration for the RAG service.

Every default below is the value hard-coded in the original notebook
(``notebooks/Multi_Modal_RAG.ipynb``) so that behaviour is unchanged unless an
environment variable overrides it.
"""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        # The original project kept its key in the repository-root .env; a
        # service-local .env (if present) takes precedence.
        env_file=(SERVICE_ROOT.parent / ".env", SERVICE_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- Service -------------------------------------------------------------
    service_name: str = "docmind-rag-service"
    service_api_key: str | None = Field(
        default=None,
        description="Shared secret expected in the X-Service-Key header. Disabled when empty.",
    )
    data_dir: Path = SERVICE_ROOT / "data"
    max_upload_mb: int = 50
    max_concurrent_jobs: int = 1
    max_trace_text_chars: int = 200_000

    # --- LLM (summarization + generation) --------------------------------------
    llm_provider: Literal["groq", "ollama"] = "groq"
    groq_api_key: str | None = None
    llm_model: str = "qwen/qwen3.8-27b"
    llm_base_url: str = "https://api.groq.com/openai/v1"
    llm_max_tokens: int = 1000
    llm_timeout_seconds: float = 120.0
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5vl:7b"

    # --- Ingestion (unstructured partition_pdf) --------------------------------
    pdf_strategy: Literal["hi_res", "fast", "ocr_only", "auto"] = "hi_res"
    pdf_infer_table_structure: bool = True
    pdf_extract_images: bool = True

    # --- Chunking (unstructured chunk_by_title) --------------------------------
    chunk_max_characters: int = 3500
    chunk_new_after_n_chars: int = 3000
    chunk_combine_text_under_n_chars: int = 500

    # --- Summarization ---------------------------------------------------------
    summarization_enabled: bool = True
    document_summary_enabled: bool = True
    document_summary_max_input_chars: int = 12_000

    # --- Embeddings ------------------------------------------------------------
    embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    embedding_device: str = "cpu"

    # --- Retrieval -------------------------------------------------------------
    retrieval_search_type: Literal["mmr", "similarity"] = "mmr"
    retrieval_k: int = 3
    retrieval_fetch_k: int = 10
    retrieval_lambda_mult: float = 0.5

    @property
    def chroma_dir(self) -> Path:
        return self.data_dir / "chroma"

    @property
    def upload_dir(self) -> Path:
        return self.data_dir / "uploads"

    @property
    def active_llm_model(self) -> str:
        return self.ollama_model if self.llm_provider == "ollama" else self.llm_model


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.chroma_dir.mkdir(parents=True, exist_ok=True)
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    return settings
