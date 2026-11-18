"""Structured, thread-safe execution tracking for every pipeline stage.

The tracker replaces the notebook's ``print`` statements. Each stage records
its real input, real output, duration, warnings and errors so that the
frontend can display exactly what happened. Nothing here produces data on its
own: stages fill ``output`` with what the pipeline actually computed.
"""

from __future__ import annotations

import threading
import time
import traceback
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator, Literal

StageStatus = Literal["pending", "running", "completed", "failed", "skipped"]

INGESTION_STAGES = ["ingestion", "chunking", "summarization", "embeddings", "vector_storage"]
QUERY_STAGES = ["retrieval", "augmentation", "generation"]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class StageHandle:
    """Mutable view on one stage, handed to pipeline code inside ``tracker.stage``."""

    def __init__(self, record: dict[str, Any], lock: threading.Lock):
        self._record = record
        self._lock = lock

    def set_output(self, **values: Any) -> None:
        with self._lock:
            self._record["output"].update(values)

    def set_metadata(self, **values: Any) -> None:
        with self._lock:
            self._record["metadata"].update(values)

    def warn(self, message: str) -> None:
        with self._lock:
            self._record["warnings"].append(message)

    def progress(self, current: int, total: int, label: str | None = None) -> None:
        with self._lock:
            self._record["progress"] = {"current": current, "total": total, "label": label}


class PipelineTracker:
    def __init__(self, kind: Literal["ingestion", "query"], context: dict[str, Any] | None = None):
        names = INGESTION_STAGES if kind == "ingestion" else QUERY_STAGES
        self._lock = threading.Lock()
        self._t0: float | None = None
        self.trace: dict[str, Any] = {
            "run_id": uuid.uuid4().hex,
            "kind": kind,
            "status": "pending",
            "context": context or {},
            "started_at": None,
            "finished_at": None,
            "duration_ms": None,
            "current_stage": None,
            "error": None,
            "stages": [
                {
                    "name": n,
                    "status": "pending",
                    "started_at": None,
                    "finished_at": None,
                    "duration_ms": None,
                    "input": {},
                    "output": {},
                    "metadata": {},
                    "warnings": [],
                    "errors": [],
                    "progress": None,
                }
                for n in names
            ],
        }

    # -- lifecycle -----------------------------------------------------------
    def start(self) -> None:
        with self._lock:
            self._t0 = time.perf_counter()
            self.trace["status"] = "running"
            self.trace["started_at"] = _now()

    def finish(self, error: str | None = None) -> None:
        with self._lock:
            for st in self.trace["stages"]:
                if st["status"] == "pending":
                    st["status"] = "skipped"
            failed = error is not None or any(s["status"] == "failed" for s in self.trace["stages"])
            self.trace["status"] = "failed" if failed else "completed"
            self.trace["error"] = error
            self.trace["current_stage"] = None
            self.trace["finished_at"] = _now()
            if self._t0 is not None:
                self.trace["duration_ms"] = round((time.perf_counter() - self._t0) * 1000, 1)

    def _record(self, name: str) -> dict[str, Any]:
        for st in self.trace["stages"]:
            if st["name"] == name:
                return st
        raise KeyError(f"Unknown stage {name!r}")

    @contextmanager
    def stage(self, name: str, **inputs: Any) -> Iterator[StageHandle]:
        record = self._record(name)
        with self._lock:
            record["status"] = "running"
            record["started_at"] = _now()
            record["input"].update(inputs)
            self.trace["current_stage"] = name
        t0 = time.perf_counter()
        try:
            yield StageHandle(record, self._lock)
        except Exception as exc:  # recorded, then re-raised for the pipeline to handle
            with self._lock:
                record["status"] = "failed"
                record["errors"].append(f"{type(exc).__name__}: {exc}")
                record["metadata"]["traceback"] = traceback.format_exc(limit=5)
            raise
        else:
            with self._lock:
                record["status"] = "completed"
        finally:
            with self._lock:
                record["finished_at"] = _now()
                record["duration_ms"] = round((time.perf_counter() - t0) * 1000, 1)

    def skip(self, name: str, reason: str) -> None:
        with self._lock:
            record = self._record(name)
            record["status"] = "skipped"
            record["warnings"].append(reason)

    def snapshot(self) -> dict[str, Any]:
        """Deep-enough copy safe to serialise while the pipeline is still running."""
        import copy

        with self._lock:
            return copy.deepcopy(self.trace)
