async def test_health_db_reports_host_without_credentials(anon_client) -> None:  # type: ignore[no-untyped-def]
    response = await anon_client.get("/health/db")
    body = response.json()
    assert response.status_code == 200
    assert body["status"] == "ok"
    assert "postgres:" not in str(body) and "@" not in str(body)
