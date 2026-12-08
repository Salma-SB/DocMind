"""Serve the built React app from the backend (single-container deployment).

In development the Vite dev server serves the UI and proxies /api. In the
Docker image, ``STATIC_DIR`` points at ``frontend/dist`` and the backend serves
it on the same origin, so no CORS configuration is needed.
"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles


def mount_frontend(app: FastAPI, static_dir: Path) -> None:
    static_dir = static_dir.resolve()
    index = static_dir / "index.html"
    if not index.is_file():
        raise RuntimeError(f"STATIC_DIR={static_dir} has no index.html (run `npm run build`).")

    assets = static_dir / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=assets), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/") or path == "api":
            raise HTTPException(status_code=404, detail="Not Found")
        candidate = (static_dir / path).resolve()
        # Real files at the root (favicon.svg…); anything else is a client-side route.
        if path and candidate.is_file() and candidate.is_relative_to(static_dir):
            return FileResponse(candidate)
        return FileResponse(index)
