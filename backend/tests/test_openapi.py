def test_schema_generates(client):
    assert client.get("/api/schema/").status_code == 200


def test_swagger_ui_loads(client):
    assert client.get("/api/docs/").status_code == 200
