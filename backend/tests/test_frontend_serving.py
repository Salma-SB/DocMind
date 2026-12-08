import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.frontend import mount_frontend


@pytest.fixture
def spa_client(tmp_path):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<html>DocMind</html>", encoding="utf-8")
    (dist / "assets" / "app.js").write_text("console.log(1)", encoding="utf-8")
    (dist / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("outside", encoding="utf-8")

    app = FastAPI()

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    mount_frontend(app, dist)
    return TestClient(app)


def test_serves_index_assets_and_root_files(spa_client):
    assert "DocMind" in spa_client.get("/").text
    assert spa_client.get("/assets/app.js").text == "console.log(1)"
    assert spa_client.get("/favicon.svg").text == "<svg/>"


def test_client_side_routes_fall_back_to_index(spa_client):
    r = spa_client.get("/projects/42/chat")
    assert r.status_code == 200 and "DocMind" in r.text


def test_api_routes_win_and_unknown_api_is_404(spa_client):
    assert spa_client.get("/api/health").json() == {"status": "ok"}
    assert spa_client.get("/api/nope").status_code == 404


def test_cannot_escape_static_dir(spa_client):
    r = spa_client.get("/..%2Fsecret.txt")
    assert "outside" not in r.text


def test_missing_build_is_a_clear_error(tmp_path):
    with pytest.raises(RuntimeError, match="index.html"):
        mount_frontend(FastAPI(), tmp_path)
