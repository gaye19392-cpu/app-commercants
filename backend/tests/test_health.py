async def test_health_db_reports_host_without_credentials(anon_client) -> None:  # type: ignore[no-untyped-def]
    response = await anon_client.get("/health/db")
    body = response.json()
    assert response.status_code == 200
    assert body["status"] == "ok"
    assert "postgres:" not in str(body) and "@" not in str(body)


async def test_security_headers_and_legal_pages(anon_client) -> None:  # type: ignore[no-untyped-def]
    r = await anon_client.get("/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert "content-security-policy" not in r.headers  # JSON : pas de CSP

    for path, title in (
        ("/confidentialite", "Politique de confidentialité"),
        ("/suppression-compte", "Supprimer son compte"),
    ):
        r = await anon_client.get(path)
        assert r.status_code == 200
        assert title in r.text
        assert "default-src 'none'" in r.headers["content-security-policy"]
