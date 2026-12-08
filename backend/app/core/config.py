from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parents[2]
DEV_JWT_SECRET = "dev-insecure-secret-change-me-in-production"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=SERVICE_ROOT / ".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "DocMind Backend"
    data_dir: Path = SERVICE_ROOT / "data"
    # SQLite by default; any SQLAlchemy URL works (e.g. postgresql+psycopg://user:pw@host/db)
    database_url: str | None = None

    jwt_secret: str = Field(default=DEV_JWT_SECRET, min_length=32)
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24

    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    rag_service_url: str = "http://localhost:8001"
    rag_service_key: str | None = None
    rag_timeout_seconds: float = 300.0
    rag_poll_interval_seconds: float = 1.5
    ingest_max_seconds: float = 3600.0

    max_upload_mb: int = 50
    # Built frontend (frontend/dist) served by the backend in the Docker image; unset in development.
    static_dir: Path | None = None
    allowed_extensions: list[str] = [".pdf", ".txt", ".md"]

    @property
    def upload_dir(self) -> Path:
        return self.data_dir / "uploads"

    @property
    def sqlalchemy_url(self) -> str:
        return self.database_url or f"sqlite:///{(self.data_dir / 'docmind.db').as_posix()}"


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    s.data_dir.mkdir(parents=True, exist_ok=True)
    s.upload_dir.mkdir(parents=True, exist_ok=True)
    return s
