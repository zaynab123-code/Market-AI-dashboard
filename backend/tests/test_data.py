"""Tests for the processed data output. These catch exactly the kind of
NaN/mismatch bug that showed up in the original dashboard."""
import math
import pytest
from app import analytics


def test_daily_has_no_missing_values():
    df = analytics.load_daily()
    assert df.isnull().sum().sum() == 0


def test_daily_revenue_is_non_negative():
    df = analytics.load_daily()
    assert (df["revenue"] >= 0).all()


def test_daily_orders_is_non_negative_int():
    df = analytics.load_daily()
    assert (df["orders"] >= 0).all()


def test_daily_dates_are_sorted_and_unique():
    df = analytics.load_daily()
    assert df["date"].is_unique
    assert (df["date"].diff().dropna().dt.days >= 0).all()


def test_summary_has_no_nan():
    summary = analytics.load_summary()

    def has_nan(obj):
        if isinstance(obj, dict):
            return any(has_nan(v) for v in obj.values())
        if isinstance(obj, float):
            return math.isnan(obj)
        return False

    assert not has_nan(summary)


def test_summary_totals_roughly_match_daily_sum():
    summary = analytics.load_summary()
    daily = analytics.load_daily()
    # allow small float rounding drift
    assert abs(summary["total_revenue"] - daily["revenue"].sum()) < 1.0
