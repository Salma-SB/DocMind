"""Projects, documents and conversations CRUD with strict ownership checks."""


def _project(client, auth, name="Project A"):
    r = client.post("/api/projects", json={"name": name, "description": "d"}, headers=auth)
    assert r.status_code == 201, r.text
    return r.json()


def _upload(client, auth, pid, files):
    return client.post(f"/api/projects/{pid}/documents", files=[("files", f) for f in files], headers=auth)


def test_project_crud(client, auth):
    a = _project(client, auth, "Project A")
    b = _project(client, auth, "Project B")
    names = {p["name"] for p in client.get("/api/projects", headers=auth).json()}
    assert names == {"Project A", "Project B"}

    r = client.patch(f"/api/projects/{a['id']}", json={"name": "Renamed"}, headers=auth)
    assert r.json()["name"] == "Renamed" and r.json()["description"] == "d"
    assert client.get(f"/api/projects/{a['id']}", headers=auth).json()["name"] == "Renamed"
    assert client.post("/api/projects", json={"name": "   "}, headers=auth).status_code == 422

    assert client.delete(f"/api/projects/{b['id']}", headers=auth).status_code == 204
    assert client.get(f"/api/projects/{b['id']}", headers=auth).status_code == 404


def test_document_upload_validation_and_delete(client, auth):
    pid = _project(client, auth)["id"]
    r = _upload(
        client,
        auth,
        pid,
        [
            ("a.txt", b"hello world", "text/plain"),
            ("b.md", b"# Title\n\ntext", "text/markdown"),
            ("evil.exe", b"MZ", "application/octet-stream"),
            ("fake.pdf", b"not a pdf", "application/pdf"),
            ("empty.txt", b"", "text/plain"),
            ("../../etc/passwd.txt", b"x", "text/plain"),
        ],
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert sorted(d["filename"] for d in body["accepted"]) == ["a.txt", "b.md", "passwd.txt"]
    assert {x["filename"] for x in body["rejected"]} == {"evil.exe", "fake.pdf", "empty.txt"}

    docs = client.get(f"/api/projects/{pid}/documents", headers=auth).json()
    assert len(docs) == 3
    assert client.get(f"/api/projects/{pid}", headers=auth).json()["document_count"] == 3

    did = docs[0]["id"]
    assert client.get(f"/api/documents/{did}", headers=auth).json()["size_bytes"] > 0
    assert client.delete(f"/api/documents/{did}", headers=auth).status_code == 204
    assert client.get(f"/api/documents/{did}", headers=auth).status_code == 404


def test_conversation_crud(client, auth):
    pid = _project(client, auth)["id"]
    c1 = client.post(f"/api/projects/{pid}/conversations", json={"title": "First"}, headers=auth).json()
    client.post(f"/api/projects/{pid}/conversations", json={}, headers=auth)
    convs = client.get(f"/api/projects/{pid}/conversations", headers=auth).json()
    assert len(convs) == 2
    assert client.patch(f"/api/conversations/{c1['id']}", json={"title": "Renamed"}, headers=auth).json()["title"] == "Renamed"
    assert client.get(f"/api/conversations/{c1['id']}/messages", headers=auth).json() == []
    assert client.delete(f"/api/conversations/{c1['id']}", headers=auth).status_code == 204
    assert len(client.get(f"/api/projects/{pid}/conversations", headers=auth).json()) == 1


def test_users_cannot_touch_each_others_data(client, auth, other_auth):
    pid = _project(client, auth)["id"]
    did = _upload(client, auth, pid, [("a.txt", b"hello", "text/plain")]).json()["accepted"][0]["id"]
    cid = client.post(f"/api/projects/{pid}/conversations", json={}, headers=auth).json()["id"]

    assert client.get("/api/projects", headers=other_auth).json() == []
    for method, url in [
        ("get", f"/api/projects/{pid}"),
        ("patch", f"/api/projects/{pid}"),
        ("delete", f"/api/projects/{pid}"),
        ("get", f"/api/projects/{pid}/documents"),
        ("get", f"/api/documents/{did}"),
        ("delete", f"/api/documents/{did}"),
        ("get", f"/api/projects/{pid}/conversations"),
        ("post", f"/api/projects/{pid}/conversations"),
        ("get", f"/api/conversations/{cid}"),
        ("get", f"/api/conversations/{cid}/messages"),
        ("delete", f"/api/conversations/{cid}"),
    ]:
        kwargs = {"json": {"title": "x", "name": "x"}} if method in {"post", "patch"} else {}
        r = getattr(client, method)(url, headers=other_auth, **kwargs)
        assert r.status_code == 404, (method, url, r.status_code)
    r = _upload(client, other_auth, pid, [("b.txt", b"x", "text/plain")])
    assert r.status_code == 404
    # Owner still has everything
    assert client.get(f"/api/documents/{did}", headers=auth).status_code == 200


def test_dashboard_counts(client, auth, other_auth):
    pid = _project(client, auth)["id"]
    _project(client, auth, "B")
    _upload(client, auth, pid, [("a.txt", b"hello", "text/plain"), ("b.txt", b"hi", "text/plain")])
    client.post(f"/api/projects/{pid}/conversations", json={"title": "Chat"}, headers=auth)
    _project(client, other_auth, "Bob's")

    d = client.get("/api/dashboard", headers=auth).json()
    assert d["totals"] == {"projects": 2, "documents": 2, "conversations": 1, "messages": 0}
    assert {a["type"] for a in d["recent_activity"]} == {"document", "conversation"}
    assert client.get("/api/dashboard", headers=other_auth).json()["totals"]["documents"] == 0
