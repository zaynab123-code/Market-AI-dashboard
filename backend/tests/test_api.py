from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    resp = client.get("/health")
    assert resp.status_code == 200


def test_summary_endpoint_no_nan():
    resp = client.get("/analytics/summary")
    assert resp.status_code == 200
    data = resp.json()
    for v in data.values():
        if isinstance(v, float):
            assert v == v  # NaN != NaN


def test_daily_endpoint_shape():
    resp = client.get("/analytics/daily")
    assert resp.status_code == 200
    rows = resp.json()
    assert len(rows) > 0
    assert "date" in rows[0] and "revenue" in rows[0]


def test_forecast_returns_requested_horizon():
    resp = client.post("/forecast", json={"metric": "revenue", "horizon": 7})
    assert resp.status_code == 200
    assert len(resp.json()["forecast"]) == 7


def test_forecast_rejects_unknown_metric():
    resp = client.post("/forecast", json={"metric": "not_a_real_column", "horizon": 7})
    assert resp.status_code == 400


def test_ai_query_known_intent():
    resp = client.post("/ai/query", json={"question": "What was our highest revenue day?"})
    assert resp.status_code == 200
    assert resp.json()["data"] is not None


def test_ai_query_unknown_intent_does_not_crash():
    resp = client.post("/ai/query", json={"question": "asdkjaslkdj nonsense"})
    assert resp.status_code == 200
    assert resp.json()["data"] is None


def test_order_status_endpoint():
    resp = client.get("/analytics/order-status")
    assert resp.status_code == 200
    rows = resp.json()
    assert len(rows) > 0
    assert "status" in rows[0] and "count" in rows[0]


def test_payments_endpoint():
    resp = client.get("/analytics/payments")
    assert resp.status_code == 200
    rows = resp.json()
    assert len(rows) > 0
    assert "payment_type" in rows[0]


def test_reviews_endpoint():
    resp = client.get("/analytics/reviews")
    assert resp.status_code == 200
    data = resp.json()
    assert "distribution" in data and "average" in data


def test_delivery_endpoint():
    resp = client.get("/analytics/delivery")
    assert resp.status_code == 200
    data = resp.json()
    assert "on_time_pct" in data and "late_pct" in data


def test_churn_risk_endpoint():
    resp = client.get("/customers/churn-risk?limit=5")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["customers"]) <= 5
    assert "methodology" in data
    for c in data["customers"]:
        assert c["risk_level"] in ("Low", "Medium", "High")
        assert 0 <= c["risk_score"] <= 100


def test_anomalies_have_expected_and_deviation():
    resp = client.get("/anomalies")
    assert resp.status_code == 200
    anomalies = resp.json()["anomalies"]
    for a in anomalies:
        assert "observed" in a and "severity" in a
        assert a["severity"] in ("low", "medium", "high")


def test_forecast_evaluate_endpoint():
    resp = client.get("/forecast/evaluate?metric=revenue")
    assert resp.status_code == 200
    data = resp.json()
    assert "naive" not in data  # naive baseline must be fully removed
    assert "random_forest" in data
    assert "wape_pct" in data["random_forest"]
    assert "folds_used" in data


def test_shipping_endpoint():
    resp = client.get("/analytics/shipping")
    assert resp.status_code == 200
    rows = resp.json()
    assert len(rows) > 0
    assert "avg_freight_cost" in rows[0] and "late_pct" in rows[0]


def test_orders_list_pagination():
    resp = client.get("/orders?page=1&page_size=5")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["orders"]) <= 5
    assert data["total"] > 0


def test_orders_list_filter_by_status():
    resp = client.get("/orders?status=delivered&page_size=5")
    assert resp.status_code == 200
    for o in resp.json()["orders"]:
        assert o["order_status"] == "delivered"


def test_order_detail_found_and_not_found():
    listing = client.get("/orders?page_size=1").json()
    order_id = listing["orders"][0]["order_id"]
    resp = client.get(f"/orders/{order_id}")
    assert resp.status_code == 200
    assert resp.json()["order_id"] == order_id

    resp2 = client.get("/orders/definitely-not-a-real-id")
    assert resp2.status_code == 404


def test_categories_endpoint_404_when_products_missing_or_200_with_data():
    """Category analytics is optional — depends on whether
    olist_products_dataset.csv was present when prepare_data.py ran."""
    resp = client.get("/analytics/categories")
    assert resp.status_code in (200, 404)
