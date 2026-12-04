import os

os.environ["USE_MEMORY_STORE"] = "true"

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


def test_health_and_ready():
    r_health = client.get("/health")
    assert r_health.status_code == 200
    assert r_health.json()["status"] == "ok"

    r_ready = client.get("/ready")
    assert r_ready.status_code == 200
    assert r_ready.json()["status"] == "ready"


def test_shorten_redirect_and_stats():
    res = client.post("/shorten", json={"url": "https://tarunpandore.runs-on.dev"})
    assert res.status_code == 201
    code = res.json()["code"]

    redir = client.get(f"/{code}", follow_redirects=False)
    assert redir.status_code == 307
    assert redir.headers["location"] == "https://tarunpandore.runs-on.dev/"

    st = client.get(f"/stats/{code}")
    assert st.status_code == 200
    assert st.json()["hits"] == 1


def test_unknown_code_and_invalid_url():
    assert client.get("/missing99").status_code == 404
    assert client.post("/shorten", json={"url": "not-a-url"}).status_code == 422
