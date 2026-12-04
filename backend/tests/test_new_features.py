"""Upload + column mapping, data-quality checks, simulator (assumption-based AND
learned), weekly report/PDF/email/scheduler, forecast bands, anomaly explanations.

Every test runs against a temp copy of the user-data locations (see conftest.py)."""
import io
import os
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


# ----------------------------------------------------------------- helpers
def _upload(df, **cols):
    resp = client.post("/upload",
                       files={"file": ("t.csv", io.BytesIO(df.to_csv(index=False).encode()), "text/csv")},
                       data=cols)
    assert resp.status_code == 200, resp.text
    return resp.json()


def _basic_df(n=90, seed=5):
    rng = np.random.RandomState(seed)
    return pd.DataFrame({
        "order_date": pd.date_range("2024-01-01", periods=n),
        "order_total": rng.uniform(20, 400, n).round(2),
        "customer_email": [f"c{rng.randint(0, 30)}@x.com" for _ in range(n)],
        "product_category": rng.choice(["Shoes", "Home"], n),
    })


BASIC = dict(date_col="order_date", revenue_col="order_total", customer_col="customer_email")


def _discount_driven_df(slope, seed=1, as_fraction=False):
    """Daily orders genuinely depend on that day's discount: orders = 10 + slope*discount."""
    rng = np.random.RandomState(seed)
    rows = []
    for d in pd.date_range("2024-01-01", periods=120):
        disc = rng.uniform(0, 20)
        for _ in range(max(1, int(round(10 + slope * disc + rng.normal(0, 1.2))))):
            rows.append({"d": d, "rev": round(rng.uniform(50, 150), 2), "cust": f"c{rng.randint(0, 80)}",
                         "disc": disc / 100 if as_fraction else round(disc, 2)})
    return pd.DataFrame(rows)


DISC = dict(date_col="d", revenue_col="rev", customer_col="cust", discount_col="disc")


def _sim(discount_pct=0, ad_spend=0, shipping=0, margin=20):
    return client.post("/simulation", json={"ad_spend": ad_spend, "discount_pct": discount_pct,
                                            "shipping_reduction_pct": shipping, "margin_pct": margin}).json()


# ------------------------------------------------------- upload + mapping
def test_inspect_suggests_a_mapping_for_unfamiliar_headers():
    resp = client.post("/upload", files={"file": ("t.csv", io.BytesIO(_basic_df().to_csv(index=False).encode()), "text/csv")})
    body = resp.json()
    assert resp.status_code == 200
    assert body["suggested_mapping"]["date_col"] == "order_date"
    assert body["suggested_mapping"]["revenue_col"] == "order_total"
    assert body["suggested_mapping"]["customer_col"] == "customer_email"
    assert body["suggested_mapping"]["category_col"] == "product_category"


def test_confirmed_upload_switches_the_whole_app_to_the_uploaded_data():
    _upload(_basic_df(), **BASIC, category_col="product_category")
    assert client.get("/dataset/active").json()["active"] == "custom"
    assert client.get("/analytics/summary").json()["total_orders"] == 90
    assert client.get("/analytics/categories").status_code == 200
    assert client.get("/orders?page_size=2").json()["total"] == 90


def test_switching_back_to_the_demo_dataset_works():
    _upload(_basic_df(), **BASIC)
    assert client.post("/dataset/activate", json={"name": "olist"}).status_code == 200
    assert client.get("/dataset/active").json()["active"] == "olist"


def test_cannot_activate_custom_before_anything_was_uploaded():
    assert client.post("/dataset/activate", json={"name": "custom"}).status_code == 400


def test_unusable_data_is_rejected_with_a_clear_reason():
    bad = pd.DataFrame({"d": ["not-a-date"] * 5, "r": ["x"] * 5, "c": ["a"] * 5})
    resp = client.post("/upload", files={"file": ("b.csv", io.BytesIO(bad.to_csv(index=False).encode()), "text/csv")},
                       data={"date_col": "d", "revenue_col": "r", "customer_col": "c"})
    assert resp.status_code == 400 and "usable row" in resp.json()["detail"]


def test_a_failed_upload_does_not_disturb_the_previous_one():
    _upload(_basic_df(), **BASIC)
    bad = pd.DataFrame({"d": ["nope"] * 20, "r": ["x"] * 20, "c": ["a"] * 20})
    client.post("/upload", files={"file": ("b.csv", io.BytesIO(bad.to_csv(index=False).encode()), "text/csv")},
                data={"date_col": "d", "revenue_col": "r", "customer_col": "c"})
    assert client.get("/analytics/summary").json()["total_orders"] == 90


def test_mapping_a_column_that_doesnt_exist_is_a_clear_error():
    resp = client.post("/upload", files={"file": ("t.csv", io.BytesIO(_basic_df().to_csv(index=False).encode()), "text/csv")},
                       data={**BASIC, "revenue_col": "does_not_exist"})
    assert resp.status_code == 400 and "does_not_exist" in resp.json()["detail"]


def test_oversized_upload_is_refused(monkeypatch):
    monkeypatch.setattr("app.main.MAX_UPLOAD_BYTES", 100)
    resp = client.post("/upload", files={"file": ("t.csv", io.BytesIO(_basic_df().to_csv(index=False).encode()), "text/csv")})
    assert resp.status_code == 413


# ----------------------------------------------------------- data quality
def test_quality_report_flags_negatives_duplicates_gaps_missing_and_short_history():
    df = _basic_df(20)
    df.loc[2, "order_total"] = -50                       # negative revenue
    df.loc[5, "order_date"] = None                       # missing date
    df = pd.concat([df, df.iloc[[0]]])                   # exact duplicate row
    df = df[df["order_date"].isna() | (df["order_date"] != pd.Timestamp("2024-01-10"))]   # a gap
    body = _upload(df, **BASIC)
    q = body["quality_report"]
    assert q["negative_revenue_rows"] == 1 and q["missing_date_rows"] == 1
    assert q["duplicate_rows"] >= 1 and q["missing_dates_in_range"] >= 1
    assert q["date_span_days"] < 30 and q["is_clean"] is False
    assert any("Only" in i and "history" in i for i in q["issues"])
    # the negative row and the missing-date row must really be excluded
    assert body["rows_used"] == len(df) - 2 and body["rows_dropped"] == 2


def test_clean_data_gets_a_clean_report():
    body = _upload(_basic_df(60), **BASIC)
    assert body["quality_report"]["is_clean"] is True


def test_number_parsing_handles_currency_but_never_guesses_ambiguous_decimals():
    from app.custom_data import _to_number
    out = _to_number(pd.Series(["$1,234.50", "R$ 99", "1,000", "12,50", "abc", "-5"]))
    assert out.iloc[0] == 1234.5 and out.iloc[1] == 99 and out.iloc[2] == 1000
    assert np.isnan(out.iloc[3])        # "12,50" could be 12.50 or 1250: refuse to guess
    assert np.isnan(out.iloc[4]) and out.iloc[5] == -5


def test_unavailable_features_are_listed_rather_than_faked():
    body = _upload(_basic_df(), **BASIC)
    joined = " ".join(body["unavailable_features"])
    assert "shipping" in joined and "seller" in joined and "review" in joined
    assert client.get("/analytics/shipping").status_code == 404
    assert "uploaded dataset" in client.get("/analytics/payments").json()["detail"]
    assert client.get("/analytics/summary").json()["avg_rating"] is None   # never a fake rating


def test_second_upload_does_not_inherit_the_first_uploads_files():
    """Stale categories / discount history from upload #1 must never leak into upload #2."""
    df = _discount_driven_df(0.5)
    df["cat"] = np.random.RandomState(2).choice(["A", "B"], len(df))
    _upload(df, **DISC, category_col="cat")
    assert client.get("/analytics/categories").status_code == 200
    _upload(df[["d", "rev", "cust"]], date_col="d", revenue_col="rev", customer_col="cust")
    assert client.get("/analytics/categories").status_code == 404
    assert _sim(10)["learned_from_data"]["discount"] is False


def test_uploaded_region_column_powers_regions_and_order_filter():
    df = _discount_driven_df(0.5)
    df["state"] = np.random.RandomState(3).choice(["SP", "RJ"], len(df))
    body = _upload(df, date_col="d", revenue_col="rev", customer_col="cust", region_col="state")
    assert body["region_breakdown_available"] is True
    assert {r["customer_state"] for r in client.get("/analytics/regions").json()} == {"SP", "RJ"}
    assert all(o["customer_state"] == "SP" for o in client.get("/orders?state=SP&page_size=20").json()["orders"])


def test_forecast_and_segments_run_on_uploaded_data():
    _upload(_basic_df(120), **BASIC)
    assert client.post("/forecast", json={"metric": "revenue", "horizon": 7}).status_code == 200
    assert client.get("/segments").status_code == 200


# --------------------------------------------------------- forecast bands
def test_forecast_includes_confidence_bounds_that_contain_the_forecast():
    resp = client.post("/forecast", json={"metric": "revenue", "horizon": 7})
    assert resp.status_code == 200
    for row in resp.json()["forecast"]:
        assert row["lower"] <= row["predicted"] <= row["upper"]


# -------------------------------------------------------------- simulator
def test_lift_combination_is_multiplicative_and_handles_negative_lifts():
    from app.simulation import _combine_lifts
    assert _combine_lifts([0.15, 0.025]) == pytest.approx(0.17875)
    assert _combine_lifts([-0.2, 0.1]) == pytest.approx(-0.12)
    assert _combine_lifts([]) == 0.0


def test_simulation_returns_a_labeled_estimate_with_methodology():
    body = _sim(10, ad_spend=100, shipping=5)
    assert "methodology" in body and "disclaimer" in body
    assert isinstance(body["lift_capped_at_200pct"], bool)


@pytest.mark.parametrize("payload", [
    {"discount_pct": 500}, {"discount_pct": -1}, {"shipping_reduction_pct": 101},
    {"ad_spend": -5}, {"margin_pct": 150}])
def test_simulation_rejects_out_of_range_inputs(payload):
    assert client.post("/simulation", json=payload).status_code == 400


def test_simulator_explains_why_it_fell_back_to_assumptions():
    assert "built-in Olist dataset has no discount history" in _sim(10)["methodology"]["discount"]
    _upload(_basic_df(), **BASIC)
    assert "no discount column was mapped in your upload" in _sim(10)["methodology"]["discount"]


def test_simulator_learns_a_real_positive_relationship():
    _upload(_discount_driven_df(0.5), **DISC)
    s = _sim(5)
    assert s["learned_from_data"]["discount"] is True
    assert 8 < s["estimated_change"]["orders_pct"] < 28     # truth is roughly +16%


def test_simulator_learns_a_negative_relationship_with_negative_lift():
    _upload(_discount_driven_df(-0.3), **DISC)
    s = _sim(5)
    assert s["learned_from_data"]["discount"] is True and s["estimated_change"]["orders_pct"] < 0


def test_fraction_stored_discounts_give_the_same_answer_as_percent():
    _upload(_discount_driven_df(0.5), **DISC)
    as_percent = _sim(5)["estimated_change"]["orders_pct"]
    _upload(_discount_driven_df(0.5, as_fraction=True), **DISC)
    assert _sim(5)["estimated_change"]["orders_pct"] == pytest.approx(as_percent, abs=1.0)


def test_simulator_flags_extrapolation_beyond_the_observed_range():
    _upload(_discount_driven_df(0.5), **DISC)
    assert "extrapolates" in _sim(60)["methodology"]["discount"]
    assert "extrapolates" not in _sim(2)["methodology"]["discount"]


def test_simulator_refuses_to_learn_from_noise():
    df = _discount_driven_df(0.5)
    df["disc"] = np.random.RandomState(9).uniform(0, 20, len(df))      # unrelated to orders
    _upload(df, **DISC)
    s = _sim(5)
    assert s["learned_from_data"]["discount"] is False and "no reliable relationship" in s["methodology"]["discount"]


def test_olist_shipping_baseline_is_not_silently_zero():
    """Regression: comparing date objects to ISO strings matched nothing, so the
    shipping-cost baseline (and the shipping lever's savings) was always 0."""
    from app.simulation import _baseline
    from app.analytics import load_daily, load_orders_flat
    flat = load_orders_flat()
    dates = set(load_daily().tail(30)["date"].dt.strftime("%Y-%m-%d"))
    expected = flat.loc[flat["order_date"].astype(str).isin(dates), "freight_cost"].sum()
    assert expected > 0
    assert _baseline(30)["shipping_cost"] == pytest.approx(round(float(expected), 2))


# -------------------------------------------------------------- anomalies
def _planted_anomaly_df(spike_rows_fn, seed=7):
    rng = np.random.RandomState(seed)
    rows = []
    for i, d in enumerate(pd.date_range("2024-01-01", periods=90)):
        for _ in range(rng.poisson(12)):
            rows.append({"d": d, "rev": round(rng.uniform(40, 60), 2), "cust": f"c{rng.randint(0, 200)}",
                         "region": rng.choice(["North", "South", "East"]),
                         "cat": rng.choice(["Shoes", "Home", "Toys"])})
        if i == 60:
            rows += spike_rows_fn(d, rng)
    return pd.DataFrame(rows)


def _planted_day_anomaly():
    day = (pd.Timestamp("2024-01-01") + pd.Timedelta(days=60)).strftime("%Y-%m-%d")
    hits = [a for a in client.get("/anomalies").json()["anomalies"] if a["date"] == day]
    assert hits, "planted anomaly was not flagged"
    return hits[0]


MAPPED = dict(date_col="d", revenue_col="rev", customer_col="cust", region_col="region", category_col="cat")


def test_anomaly_driver_names_the_region_when_a_region_caused_it():
    _upload(_planted_anomaly_df(lambda d, rng: [
        {"d": d, "rev": 55.0, "cust": f"c{rng.randint(0, 200)}", "region": "East",
         "cat": ["Shoes", "Home", "Toys"][k % 3]} for k in range(60)]), **MAPPED)
    a = _planted_day_anomaly()
    assert (a["driver"]["dimension"], a["driver"]["name"]) == ("region", "East")


def test_anomaly_driver_names_the_category_when_a_category_caused_it():
    _upload(_planted_anomaly_df(lambda d, rng: [
        {"d": d, "rev": 55.0, "cust": f"c{rng.randint(0, 200)}",
         "region": ["North", "South", "East"][k % 3], "cat": "Shoes"} for k in range(60)]), **MAPPED)
    a = _planted_day_anomaly()
    assert (a["driver"]["dimension"], a["driver"]["name"]) == ("category", "Shoes")


def test_anomaly_finds_both_dimensions_when_both_are_involved():
    _upload(_planted_anomaly_df(lambda d, rng: [
        {"d": d, "rev": 55.0, "cust": f"c{rng.randint(0, 200)}", "region": "South", "cat": "Toys"}
        for _ in range(40)]), **MAPPED)
    a = _planted_day_anomaly()
    assert a["drivers"]["region"]["name"] == "South" and a["drivers"]["category"]["name"] == "Toys"


def test_anomaly_driver_is_null_when_no_breakdown_dimension_exists():
    _upload(_planted_anomaly_df(lambda d, rng: [
        {"d": d, "rev": 55.0, "cust": "c1", "region": "East", "cat": "Toys"} for _ in range(60)]),
        date_col="d", revenue_col="rev", customer_col="cust")
    assert _planted_day_anomaly()["driver"] is None


def test_olist_anomalies_carry_driver_fields():
    for a in client.get("/anomalies").json()["anomalies"]:
        assert "driver" in a and "drivers" in a


# ---------------------------------------------------------------- reports
def test_weekly_report_has_grounded_sections():
    body = client.get("/reports/weekly").json()
    assert {"kpi_changes", "key_insights", "recommended_actions"} <= set(body)
    assert all("grounded_on" in i for i in body["key_insights"])


def test_weekly_report_works_on_uploaded_data_without_olist_only_sections():
    _upload(_basic_df(60), **BASIC)
    body = client.get("/reports/weekly").json()
    assert not any("Delivery delays" in i["text"] for i in body["key_insights"])


def test_weekly_report_pdf_is_a_real_pdf():
    resp = client.get("/reports/weekly/pdf")
    assert resp.status_code == 200 and resp.content[:4] == b"%PDF"
    assert "attachment" in resp.headers["content-disposition"]


def test_pdf_survives_non_latin1_characters_and_many_insights():
    """Portuguese names / uploaded text must never crash the export, and several
    multi-line items in a row must render (regression: multi_cell cursor bug)."""
    from app.reports import render_weekly_report_pdf
    report = {
        "generated_at": "2026-01-01T00:00:00", "period_days": 7,
        "kpi_changes": {"revenue_pct": 1.0, "orders_pct": -1.0, "avg_order_value_pct": 1.0},
        "key_insights": [{"text": f"Top category is eletr\u00f4nicos \u2014 up \u201c10%\u201d \u2022 \u4e2d\u6587 #{i}"}
                         for i in range(8)],
        "recommended_actions": [{"text": f"Review \u2014 item {i} " + "long text " * 30, "reason": "caf\u00e9 \u2014 data"}
                                for i in range(5)],
    }
    assert render_weekly_report_pdf(report)[:4] == b"%PDF"


def test_email_without_smtp_config_fails_cleanly(monkeypatch):
    for name in ("SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "REPORT_EMAIL_TO"):
        monkeypatch.delenv(name, raising=False)
    resp = client.post("/reports/weekly/email")
    assert resp.status_code == 400 and "isn't configured" in resp.json()["detail"]


def test_email_smtp_failure_is_reported_not_a_blank_500(monkeypatch):
    from app import reports
    for name in reports.REQUIRED_SMTP_VARS:
        monkeypatch.setenv(name, "x")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setattr(reports.smtplib if hasattr(reports, "smtplib") else __import__("smtplib"), "SMTP",
                        lambda *a, **k: (_ for _ in ()).throw(ConnectionRefusedError("nope")))
    resp = client.post("/reports/weekly/email")
    assert resp.status_code == 502 and "Couldn't send" in resp.json()["detail"]


# ------------------------------------------- automatic weekly email (mocked SMTP)
@pytest.fixture
def scheduler_env(monkeypatch):
    from app import reports
    for name in reports.REQUIRED_SMTP_VARS:
        monkeypatch.setenv(name, "x")
    monkeypatch.setenv("SMTP_PORT", "587")
    sent = []
    monkeypatch.setattr(reports, "send_weekly_report_email", lambda report, pdf: sent.append(report) or {})
    return reports, sent


def test_scheduler_is_off_by_default(scheduler_env, monkeypatch):
    reports, sent = scheduler_env
    monkeypatch.delenv("WEEKLY_REPORT_AUTO", raising=False)
    assert reports.run_scheduled_tick() == "disabled" and sent == []


def test_scheduler_sends_first_time_then_waits_a_week(scheduler_env, monkeypatch):
    reports, sent = scheduler_env
    monkeypatch.setenv("WEEKLY_REPORT_AUTO", "1")
    t0 = datetime(2026, 1, 1, tzinfo=timezone.utc)
    assert reports.run_scheduled_tick(t0) == "sent"
    assert reports.run_scheduled_tick(t0 + timedelta(days=3)) == "not_due"
    assert reports.run_scheduled_tick(t0 + timedelta(days=6, hours=23)) == "not_due"
    assert reports.run_scheduled_tick(t0 + timedelta(days=7)) == "sent"
    assert len(sent) == 2


def test_scheduler_retries_after_a_failed_send_instead_of_skipping_the_week(scheduler_env, monkeypatch):
    reports, sent = scheduler_env
    monkeypatch.setenv("WEEKLY_REPORT_AUTO", "1")
    monkeypatch.setattr(reports, "send_weekly_report_email",
                        lambda r, p: (_ for _ in ()).throw(RuntimeError("smtp down")))
    t0 = datetime(2026, 1, 1, tzinfo=timezone.utc)
    assert reports.run_scheduled_tick(t0).startswith("failed")
    assert reports._read_last_sent() is None            # a failure must not start the 7-day clock
    monkeypatch.setattr(reports, "send_weekly_report_email", lambda r, p: sent.append(r) or {})
    assert reports.run_scheduled_tick(t0 + timedelta(hours=1)) == "sent"


def test_schedule_status_endpoint_reports_missing_config(monkeypatch):
    for name in ("SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "REPORT_EMAIL_TO", "WEEKLY_REPORT_AUTO"):
        monkeypatch.delenv(name, raising=False)
    body = client.get("/reports/schedule").json()
    assert body["auto_enabled"] is False and body["email_configured"] is False
    assert "SMTP_HOST" in body["missing_email_settings"]


def test_port_465_uses_implicit_tls(monkeypatch):
    from app import reports
    import smtplib
    for name in reports.REQUIRED_SMTP_VARS:
        monkeypatch.setenv(name, "x")
    monkeypatch.setenv("SMTP_PORT", "465")
    used = []

    class FakeSSL:
        def __init__(self, *a, **k): used.append("ssl")
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def login(self, *a): pass
        def send_message(self, m): pass
    monkeypatch.setattr(smtplib, "SMTP_SSL", FakeSSL)
    monkeypatch.setattr(smtplib, "SMTP", lambda *a, **k: pytest.fail("used plain SMTP on 465"))
    reports.send_weekly_report_email({"generated_at": "2026-01-01T00:00:00", "kpi_changes":
        {"revenue_pct": 1, "orders_pct": 1, "avg_order_value_pct": 1}}, b"%PDF-fake")
    assert used == ["ssl"]


# --------------------------------------------------------------- .env loading
def test_env_file_is_actually_loaded(tmp_path, monkeypatch):
    """Regression: nothing loaded backend/.env, so documented settings were silently ignored."""
    from app.main import _load_env
    monkeypatch.setenv("REPORT_EMAIL_TO", "placeholder")
    monkeypatch.delenv("REPORT_EMAIL_TO")          # makes monkeypatch restore 'absent' at teardown
    env_file = tmp_path / ".env"
    env_file.write_text("REPORT_EMAIL_TO=boss@example.com\n")
    _load_env(env_file)
    assert os.environ["REPORT_EMAIL_TO"] == "boss@example.com"


def test_real_environment_beats_the_env_file(tmp_path, monkeypatch):
    from app.main import _load_env
    monkeypatch.setenv("REPORT_EMAIL_TO", "from-real-env@example.com")
    env_file = tmp_path / ".env"
    env_file.write_text("REPORT_EMAIL_TO=from-file@example.com\n")
    _load_env(env_file)
    assert os.environ["REPORT_EMAIL_TO"] == "from-real-env@example.com"


def test_cors_exposes_the_pdf_filename_header_to_the_browser():
    resp = client.get("/reports/weekly/pdf", headers={"Origin": "http://localhost:5173"})
    assert resp.status_code == 200
    assert "content-disposition" in resp.headers["access-control-expose-headers"].lower()


# ---------------------------------------------------------------------------
# Performance / safety regressions (found by timing a 150k-row upload).
# ---------------------------------------------------------------------------

def test_expensive_request_parameters_are_bounded():
    assert client.post("/forecast", json={"metric": "revenue", "horizon": 0}).status_code == 422
    assert client.post("/forecast", json={"metric": "revenue", "horizon": 181}).status_code == 422
    assert client.get("/forecast/evaluate?horizon=181").status_code == 422
    assert client.get("/customers/churn-risk?limit=0").status_code == 422
    assert client.get("/customers/churn-risk?limit=501").status_code == 422
    assert client.get("/customers/churn-risk?limit=500").status_code == 200


def test_forecast_is_cached_but_a_new_dataset_is_never_served_stale_numbers(monkeypatch):
    from app import forecasting
    forecasting._forecast_cached.cache_clear()
    calls = []
    real = forecasting._recursive_forecast
    monkeypatch.setattr(forecasting, "_recursive_forecast",
                        lambda *a, **k: calls.append(1) or real(*a, **k))

    first = client.post("/forecast", json={"metric": "revenue", "horizon": 5}).json()
    n_after_first = len(calls)
    again = client.post("/forecast", json={"metric": "revenue", "horizon": 5}).json()
    assert len(calls) == n_after_first and again == first          # served from cache, no retraining

    _upload(_basic_df(120), **BASIC)                                # different data -> different key
    other = client.post("/forecast", json={"metric": "revenue", "horizon": 5}).json()
    assert len(calls) > n_after_first and other["forecast"] != first["forecast"]


def test_mutating_a_forecast_result_cannot_corrupt_the_cache():
    from app import forecasting
    forecasting._forecast_cached.cache_clear()
    a = forecasting.forecast_next("revenue", 3)
    a["forecast"].clear()
    assert len(forecasting.forecast_next("revenue", 3)["forecast"]) == 3


def test_vectorized_rfm_matches_the_original_per_customer_definition():
    from app.segmentation import compute_rfm
    from app.analytics import load_orders_flat
    df = load_orders_flat()
    df["order_date"] = pd.to_datetime(df["order_date"])
    snapshot = df["order_date"].max() + pd.Timedelta(days=1)
    expected = df.groupby("customer_unique_id").agg(
        recency=("order_date", lambda s: (snapshot - s.max()).days),
        frequency=("order_id", "nunique"), monetary=("revenue", "sum")).reset_index()
    pd.testing.assert_frame_equal(compute_rfm().reset_index(drop=True), expected.reset_index(drop=True),
                                  check_dtype=False)


def test_weekly_and_monthly_buckets_match_pandas_periods_across_boundaries():
    """Vectorized week/month starts must equal pandas' own period starts
    (weeks start Monday), including Sundays, Mondays, month ends and timestamps with times."""
    rng = np.random.RandomState(4)
    dates = pd.date_range("2023-12-20", "2024-03-10")
    df = pd.DataFrame({"d": [d.strftime("%Y-%m-%d") + (" 23:59:59" if i % 3 == 0 else "")
                             for i, d in enumerate(dates)],
                       "r": rng.randint(10, 90, len(dates)).astype(float), "c": [f"c{i % 9}" for i in range(len(dates))]})
    _upload(df, date_col="d", revenue_col="r", customer_col="c")
    parsed = pd.to_datetime(df["d"], format="ISO8601")
    assert sorted(w["week_start"] for w in client.get("/analytics/weekly").json()) == \
        sorted(parsed.dt.to_period("W").dt.start_time.dt.strftime("%Y-%m-%d").unique())
    assert sorted(m["month_start"] for m in client.get("/analytics/monthly").json()) == \
        sorted(parsed.dt.to_period("M").dt.start_time.dt.strftime("%Y-%m-%d").unique())


def test_mixed_date_formats_in_one_column_are_all_parsed_not_silently_dropped():
    """Regression: pandas inferred one format from the first row and turned every
    non-matching (but valid) date into NaT, losing rows and blaming the user's file."""
    from app.custom_data import _parse_dates
    s = pd.Series(["2024-01-05 10:30:00", "2024-01-06", "2024-01-07T08:00:00", "2024-01-08 00:00:00",
                   "2024-01-09T08:00:00Z", "03/15/2024", "not a date", None])
    out = _parse_dates(s)
    assert list(out.notna()) == [True, True, True, True, True, True, False, False]
    assert out.iloc[1] == pd.Timestamp("2024-01-06")
    assert out.iloc[5] == pd.Timestamp("2024-03-15")           # non-ISO leftover, parsed month-first
    assert out.dt.tz is None


def test_an_upload_mixing_date_formats_keeps_every_row():
    rng = np.random.RandomState(6)
    days = pd.date_range("2024-01-01", periods=60)
    df = pd.DataFrame({"d": [d.strftime("%Y-%m-%d %H:%M:%S") if i % 2 else d.strftime("%Y-%m-%d")
                             for i, d in enumerate(days)],
                       "r": rng.uniform(10, 90, 60).round(2), "c": [f"c{i % 7}" for i in range(60)]})
    body = _upload(df, date_col="d", revenue_col="r", customer_col="c")
    assert body["rows_used"] == 60 and body["quality_report"]["missing_date_rows"] == 0
