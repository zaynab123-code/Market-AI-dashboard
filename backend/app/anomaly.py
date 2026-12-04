"""Flags unusual days in the daily revenue/orders series using Isolation
Forest, plus a rolling mean/z-score as a second, more explainable signal
(that second signal is what lets us show an "expected" value and deviation
%, not just a binary flag).

Also explains WHAT drove each anomaly: for the anomalous day, which region
and which product category deviated most from its own typical daily
revenue. Each explanation only exists if that dimension exists in the
active dataset (region needs a customer_state/region column; category
needs category_daily.parquet) - otherwise it's null, never guessed.
"""
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

from .analytics import load_daily, load_orders_flat, get_processed_dir


def _severity(abs_zscore: float) -> str:
    if abs_zscore is None:
        return "low"
    if abs_zscore >= 3:
        return "high"
    if abs_zscore >= 2:
        return "medium"
    return "low"


def _build_lookup(frame: pd.DataFrame | None, dim_col: str):
    """frame needs columns: order_date (ISO str), <dim_col>, revenue.
    Returns (revenue by (date, dim), typical daily revenue by dim) or None."""
    if frame is None or frame.empty or dim_col not in frame.columns:
        return None
    frame = frame.dropna(subset=[dim_col])
    if frame.empty:
        return None
    by_date_dim = frame.groupby(["order_date", dim_col])["revenue"].sum()
    n_days = frame["order_date"].nunique()
    typical = frame.groupby(dim_col)["revenue"].sum() / n_days
    return by_date_dim, typical


def _region_lookup():
    try:
        flat = load_orders_flat()
    except FileNotFoundError:
        return None
    if "customer_state" not in flat.columns or flat["customer_state"].isna().all():
        return None
    frame = flat[["order_date", "customer_state", "revenue"]].copy()
    frame["order_date"] = frame["order_date"].astype(str)
    return _build_lookup(frame, "customer_state")


def _category_lookup():
    path = get_processed_dir() / "category_daily.parquet"
    if not path.exists():
        return None
    return _build_lookup(pd.read_parquet(path), "category")


def _find_driver(date_str: str, lookup, dimension: str) -> dict | None:
    """The single member of `dimension` whose revenue that day differed
    most (in absolute revenue) from its own typical daily revenue."""
    if lookup is None:
        return None
    by_date_dim, typical = lookup
    if date_str not in by_date_dim.index.get_level_values(0):
        return None

    day = by_date_dim.loc[date_str]
    best_name, best_diff = None, 0.0
    for name, typ in typical.items():
        diff = float(day.get(name, 0.0)) - float(typ)
        if abs(diff) > abs(best_diff):
            best_name, best_diff = name, diff
    if best_name is None:
        return None
    return {
        "dimension": dimension,
        "name": str(best_name),
        "revenue_that_day": round(float(day.get(best_name, 0.0)), 2),
        "typical_daily_revenue": round(float(typical[best_name]), 2),
        "contribution": round(best_diff, 2),
    }


def detect_anomalies(contamination: float = 0.05) -> list:
    df = load_daily()
    features = df[["revenue", "orders"]].values

    model = IsolationForest(contamination=contamination, random_state=42)
    df["anomaly_flag"] = model.fit_predict(features)  # -1 = anomaly, 1 = normal

    roll_mean = df["revenue"].rolling(14, min_periods=7).mean()
    roll_std = df["revenue"].rolling(14, min_periods=7).std()
    df["revenue_expected"] = roll_mean
    df["revenue_zscore"] = (df["revenue"] - roll_mean) / roll_std

    region_lookup = _region_lookup()
    category_lookup = _category_lookup()

    anomalies = df[df["anomaly_flag"] == -1].copy()
    out = []
    for _, row in anomalies.iterrows():
        z = row["revenue_zscore"]
        z_clean = None if np.isnan(z) else round(float(z), 2)
        expected = row["revenue_expected"]
        deviation_pct = None
        if not np.isnan(expected) and expected != 0:
            deviation_pct = round(float((row["revenue"] - expected) / expected * 100), 1)
        direction = "above" if (z_clean or 0) > 0 else "below"
        date_str = row["date"].strftime("%Y-%m-%d")

        region_driver = _find_driver(date_str, region_lookup, "region")
        category_driver = _find_driver(date_str, category_lookup, "category")
        candidates = [d for d in (region_driver, category_driver) if d]
        primary = max(candidates, key=lambda d: abs(d["contribution"])) if candidates else None

        out.append({
            "date": date_str,
            "metric": "revenue",
            "observed": round(float(row["revenue"]), 2),
            "expected": None if np.isnan(expected) else round(float(expected), 2),
            "deviation_pct": deviation_pct,
            "orders": int(row["orders"]),
            "zscore": z_clean,
            "direction": direction,
            "severity": _severity(abs(z_clean) if z_clean is not None else None),
            "driver": primary,
            "drivers": {"region": region_driver, "category": category_driver},
        })
    return sorted(out, key=lambda r: r["date"], reverse=True)
