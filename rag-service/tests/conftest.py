import os
import tempfile
from pathlib import Path

import pytest

# Isolated data dir for the whole test session (must be set before settings load).
_TMP = Path(tempfile.mkdtemp(prefix="docmind-rag-tests-"))
os.environ["DATA_DIR"] = str(_TMP)
os.environ.setdefault("SERVICE_API_KEY", "")

REPO_ROOT = Path(__file__).resolve().parents[2]
SAMPLE_PDF = REPO_ROOT / "docs" / "NIPS-2017-attention-is-all-you-need-Paper.pdf"


@pytest.fixture
def text_doc(tmp_path) -> Path:
    p = tmp_path / "notes.txt"
    p.write_text(
        "Transformer Overview\n\n"
        "The Transformer is based solely on attention mechanisms, dispensing with recurrence.\n\n"
        "Training Setup\n\n"
        "The base model was trained for 12 hours on 8 NVIDIA P100 GPUs.\n",
        encoding="utf-8",
    )
    return p


@pytest.fixture
def fake_llm(monkeypatch):
    """Test double for the chat model (tests only – the service never fakes answers)."""
    from langchain_core.language_models.fake_chat_models import FakeListChatModel

    def install(*responses: str):
        model = FakeListChatModel(responses=list(responses))
        monkeypatch.setattr("app.generation.generator.get_chat_model", lambda: model)
        monkeypatch.setattr("app.summarization.summarizer.get_chat_model", lambda: model)
        return model

    return install
