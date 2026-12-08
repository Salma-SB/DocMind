"""Unit tests for the evaluation scorer (no LLM, no service dependencies)."""

import json

import pytest

from evaluation.scoring import aggregate, build_judge_prompt, is_refusal, parse_verdict, render_report, score_row

CHUNK = {"rank": 1, "pages": [3], "content": "The encoder is composed of a stack of N = 6 identical layers."}


def _row(category="text", answer="Six layers [Document 1].", **kw):
    return {
        "category": category,
        "question": "How many layers?",
        "expected": "N = 6",
        "answer": answer,
        "retrieved": [CHUNK],
        "latency_s": 1.5,
        **kw,
    }


def _judge(**verdict):
    payload = {"correctness": 1, "faithfulness": 1, "context_recall": 1, "reason": "ok", **verdict}
    return lambda prompt: json.dumps(payload)


def test_refusal_detection():
    assert is_refusal("I don't have enough information to answer this question.")
    assert is_refusal("I don’t have enough information.")  # curly apostrophe
    assert not is_refusal("The encoder has 6 layers.")


def test_parse_verdict_handles_think_blocks_and_prose():
    raw = '<think>{"correctness": 0}</think>Here you go: {"correctness": 0.6, "faithfulness": 1, "context_recall": 0, "reason": "x"}'
    v = parse_verdict(raw)
    assert v == {"correctness": 0.5, "faithfulness": 1.0, "context_recall": 0.0, "reason": "x"}


def test_parse_verdict_rejects_missing_json():
    with pytest.raises(ValueError):
        parse_verdict("no verdict here")


def test_judge_prompt_contains_all_parts():
    p = build_judge_prompt("Q?", "EXPECTED", "ANSWER", [CHUNK])
    assert "Q?" in p and "EXPECTED" in p and "ANSWER" in p and "N = 6 identical layers" in p and "pages 3" in p


def test_out_of_scope_scored_on_refusal_without_calling_judge():
    def boom(_):
        raise AssertionError("judge must not be called")

    ok = score_row(_row("out_of_scope", "I don't have enough information to answer this question."), boom)
    bad = score_row(_row("out_of_scope", "GPT-4 scores 45 BLEU."), boom)
    assert ok["refusal_ok"] is True and bad["refusal_ok"] is False


def test_judge_error_is_recorded_not_scored():
    def broken(_):
        return "nonsense"

    r = score_row(_row(), broken)
    assert "error" in r["judge"]
    s = aggregate([r])
    assert s["judge_errors"] == 1 and s["correctness"] is None


def test_aggregate_and_report():
    rows = [
        score_row(_row(), _judge()),
        score_row(_row("table"), _judge(correctness=0, context_recall=0)),
        score_row(_row("text", "I don't have enough information to answer this question."), _judge(correctness=0)),
        score_row(_row("out_of_scope", "I don't have enough information to answer this question."), _judge()),
    ]
    s = aggregate(rows)
    assert s["questions"] == 4
    assert s["correctness"] == pytest.approx(1 / 3, abs=1e-3)
    assert s["context_recall"] == pytest.approx(2 / 3, abs=1e-3)
    assert s["refusal_accuracy"] == 1.0
    assert s["false_refusal_rate"] == pytest.approx(1 / 3, abs=1e-3)
    assert s["by_category"]["table"]["correctness"] == 0.0

    md = render_report(
        {"mmr k=3": s},
        {"document": "paper.pdf", "questions": 4, "in_scope": 3, "out_of_scope": 1,
         "generation_model": "m", "judge_model": "j", "run_at": "now"},
    )
    assert "| `mmr k=3` | 33% |" in md and "table" in md
