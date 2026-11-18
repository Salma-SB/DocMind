"""Background execution of ingestion jobs with live progress snapshots."""

from __future__ import annotations

import logging
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.pipeline.ingest import run_ingestion
from app.pipeline.tracker import PipelineTracker

logger = logging.getLogger(__name__)

MAX_FINISHED_JOBS = 500


class JobManager:
    def __init__(self, workers: int):
        self._executor = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="ingest")
        self._jobs: dict[str, dict[str, Any]] = {}
        self._lock = threading.Lock()

    def submit(self, file_path: Path, project_id: str, document_id: str, filename: str) -> dict[str, Any]:
        job_id = uuid.uuid4().hex
        tracker = PipelineTracker(
            "ingestion", context={"project_id": project_id, "document_id": document_id, "filename": filename}
        )
        job = {
            "job_id": job_id,
            "project_id": project_id,
            "document_id": document_id,
            "filename": filename,
            "status": "queued",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "result": None,
            "tracker": tracker,
        }
        with self._lock:
            self._jobs[job_id] = job
            self._prune()
        self._executor.submit(self._run, job, file_path)
        return self.view(job_id)

    def _run(self, job: dict[str, Any], file_path: Path) -> None:
        job["status"] = "running"
        try:
            job["result"] = run_ingestion(
                job["tracker"], str(file_path), job["project_id"], job["document_id"], job["filename"]
            )
            job["status"] = job["result"]["status"]
        except Exception as exc:  # validation errors before tracking started
            logger.exception("Job %s crashed", job["job_id"])
            job["tracker"].finish(error=f"{type(exc).__name__}: {exc}")
            job["status"] = "failed"
        finally:
            try:
                file_path.unlink(missing_ok=True)
            except OSError:
                logger.warning("Could not remove temp upload %s", file_path)

    def view(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            job = self._jobs.get(job_id)
        if job is None:
            return None
        return {k: v for k, v in job.items() if k != "tracker"} | {"trace": job["tracker"].snapshot()}

    def _prune(self) -> None:
        finished = [j for j in self._jobs.values() if j["status"] in {"completed", "failed"}]
        for j in finished[: max(0, len(finished) - MAX_FINISHED_JOBS)]:
            self._jobs.pop(j["job_id"], None)


_manager: JobManager | None = None


def get_job_manager() -> JobManager:
    global _manager
    if _manager is None:
        _manager = JobManager(get_settings().max_concurrent_jobs)
    return _manager
