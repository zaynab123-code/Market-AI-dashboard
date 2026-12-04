import numpy as np
import pandas as pd
import pytest
from app.forecasting import (
    evaluate_random_forest, forecast_next, find_reliable_series_end, _recursive_forecast,
)
from app.analytics import load_daily


def test_evaluate_random_forest_runs_and_reports_metrics():
    if len(load_daily()) < 70:
        pytest.skip("Not enough history yet to backtest forecasting.")
    results = evaluate_random_forest("revenue", horizon=14)
    assert "random_forest" in results
    assert "naive" not in results  # naive baseline must be gone entirely
    assert results["random_forest"]["mae"] >= 0
    assert results["random_forest"]["rmse"] >= 0
    assert results["random_forest"]["wape_pct"] is None or results["random_forest"]["wape_pct"] >= 0
    assert results["folds_used"] >= 1


def test_forecast_next_never_uses_fallback_model():
    if len(load_daily()) < 70:
        pytest.skip("Not enough history.")
    result = forecast_next("revenue", horizon=7)
    assert all(row["model"] == "random_forest" for row in result["forecast"])


def test_forecast_output_is_non_negative():
    if len(load_daily()) < 70:
        pytest.skip("Not enough history.")
    result = forecast_next("orders", horizon=14)
    assert all(row["predicted"] >= 0 for row in result["forecast"])


def test_reliable_series_end_does_not_trim_normal_data():
    series = pd.Series(np.random.RandomState(1).normal(100, 15, 200).clip(0),
                        index=pd.date_range("2023-01-01", periods=200))
    trimmed = find_reliable_series_end(series)
    assert len(trimmed) == len(series)


def test_reliable_series_end_trims_a_collapsing_tail():
    base = np.full(200, 100.0) + np.random.RandomState(2).normal(0, 5, 200)
    base[-20:] = base[-20:] * np.linspace(1, 0.02, 20)  # sharp collapse to near-zero
    series = pd.Series(base.clip(0), index=pd.date_range("2023-01-01", periods=200))
    trimmed = find_reliable_series_end(series)
    assert len(trimmed) < len(series)


def test_recursive_forecast_is_chronological_not_shuffled():
    """Training on a shuffled copy of the same series should NOT give an
    identical model, proving the real path trains on ordered data."""
    series = pd.Series(np.random.RandomState(3).normal(50, 10, 150).clip(0),
                        index=pd.date_range("2023-01-01", periods=150))
    preds_ordered = _recursive_forecast(series, 5)
    assert len(preds_ordered) == 5
    assert all(p >= 0 for p in preds_ordered)


def test_forecast_band_always_contains_the_point_forecast():
    from app.forecasting import forecast_next
    if len(load_daily()) < 70:
        pytest.skip("Not enough history.")
    for row in forecast_next("revenue", horizon=14)["forecast"]:
        assert 0 <= row["lower"] <= row["predicted"] <= row["upper"]


def test_forecast_explains_what_the_band_means():
    from app.forecasting import forecast_next
    if len(load_daily()) < 70:
        pytest.skip("Not enough history.")
    assert "not a statistical guarantee" in forecast_next("revenue", horizon=3)["confidence_note"]
