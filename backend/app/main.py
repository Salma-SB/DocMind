"""DocMind backend – FastAPI entry point.

Run:  uvicorn app.main:app --port 8000
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import auth, conversations, dashboard, documents, pipeline, projects, rag
from app.core.config import DEV_JWT_SECRET, get_settings
from app.core.db import init_db
from app.frontend import mount_frontend
from app.services.document_processing import resume_pending

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    if get_settings().jwt_secret == DEV_JWT_SECRET:
        logging.getLogger(__name__).warning("JWT_SECRET is the development default - set it in production!")
    await resume_pending()
    yield


settings = get_settings()
app = FastAPI(title="DocMind API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
for r in (auth, dashboard, projects, documents, conversations, pipeline, rag):
    app.include_router(r.router)


@app.get("/api/health", tags=["meta"])
def health():
    return {"status": "ok", "service": settings.app_name}


# Registered last so the SPA catch-all never shadows an API route.
if settings.static_dir:
    mount_frontend(app, settings.static_dir)
