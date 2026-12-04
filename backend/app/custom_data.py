"""Self-serve CSV upload: the user uploads any order-level file, maps which
column is the date / revenue / customer (plus optional category, region,
discount, ad spend), and this rebuilds the SAME processed files the rest of
the app already reads - into data/processed_custom - then makes that the
active dataset. Every page, model and report follows it automatically.

One row = one order (the shape of most generic e-commerce exports).

Things this deliberately does NOT do:
  * invent data: Olist-only concepts (shipping cost, sellers, payment type,
    review scores, order status) are reported as unavailable, not faked;
  * guess ambiguous numbers: "12,50" is rejected rather than read as 1250;
  * mix uploads: each upload is built in a fresh temp folder and swapped in
    only when everything succeeded, so files from a previous upload can
    never leak into this one and a failed upload never corrupts the last.
"""
import io
import json
import shutil
import warnings
from pathlib import Path

import numpy as np
import pandas as pd

from .analytics import set_active_dataset, CUSTOM_DIR

COMMON_DATE_NAMES = ["date", "order_date", "purchase_date", "timestamp",
                     "created_at", "order_purchase_timestamp", "order date"]
COMMON_REVENUE_NAMES = ["revenue", "amount", "total", "price", "sales",
                        "order_value", "total_amount", "order_total"]
COMMON_CUSTOMER_NAMES = ["customer_id", "customer", "customer_unique_id",
                         "email", "user_id", "client_id"]
COMMON_ORDER_NAMES = ["order_id", "id", "transaction_id", "invoice_id", "order id"]
COMMON_CATEGORY_NAMES = ["category", "product_category", "category_name", "product_type"]
COMMON_DISCOUNT_NAMES = ["discount", "discount_pct", "discount_percent", "discount_rate"]
COMMON_REGION_NAMES = ["region", "customer_state", "state", "province", "location", "country", "city"]
COMMON_AD_NAMES = ["ad_spend", "marketing_spend", "ad_cost", "marketing_cost", "advertising_spend"]

MAX_INSPECT_ROWS = 5000
MIN_USABLE_ROWS = 10


def _guess_column(columns, candidates):
    lower = {c.lower().strip(): c for c in columns}
    for cand in candidates:
        if cand in lower:
            return lower[cand]
    for c in columns:
        if any(cand in c.lower() for cand in candidates):
            return c
    return None


def _to_number(series: pd.Series, strip_percent: bool = False) -> pd.Series:
    """Parses numbers, tolerating currency symbols and US-style thousands
    separators ("R$ 1,234.50"). Anything ambiguous (e.g. "12,50", which could
    be a European decimal) becomes NaN and is reported - never guessed."""
    if pd.api.types.is_numeric_dtype(series):
        return pd.to_numeric(series, errors="coerce")
    s = series.astype(str).str.strip().str.replace(r"^(R\$|[$\u20ac\u00a3])\s*", "", regex=True)
    if strip_percent:
        s = s.str.replace(r"\s*%$", "", regex=True)
    thousands = s.str.fullmatch(r"-?\d{1,3}(,\d{3})+(\.\d+)?")
    s = s.where(~thousands, s.str.replace(",", "", regex=False))
    return pd.to_numeric(s, errors="coerce")


def _parse_dates(series: pd.Series) -> pd.Series:
    """Parses a date column that may mix formats. pandas' default infers ONE
    format from the first row and silently turns every row that doesn't match
    into NaT, which would throw away valid data (and blame the user's file
    for it). So: a fast pass for every ISO style (date, datetime, 'T'
    separator, timezone suffix), then a per-value retry for only the leftovers.
    Timezone-aware values are converted to UTC, then made naive, so aware and
    naive values can coexist. Ambiguous day/month orders (03/04/2024) are read
    month-first, which the upload page warns about."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        parsed = pd.to_datetime(series, errors="coerce", format="ISO8601", utc=True)
        leftovers = parsed.isna() & series.notna()
        if leftovers.any():
            parsed.loc[leftovers] = pd.to_datetime(series[leftovers], errors="coerce", format="mixed", utc=True)
    return parsed.dt.tz_localize(None)


def inspect_csv(file_bytes: bytes) -> dict:
    try:
        df = pd.read_csv(io.BytesIO(file_bytes), nrows=MAX_INSPECT_ROWS)
    except Exception as e:
        raise ValueError(f"Couldn't read this as a CSV: {e}")
    if df.empty or len(df.columns) == 0:
        raise ValueError("This file has no columns MarketAI can read.")

    columns = [str(c) for c in df.columns]
    df.columns = columns
    return {
        "columns": columns,
        "preview": df.head(5).replace({np.nan: None}).to_dict(orient="records"),
        "suggested_mapping": {
            "date_col": _guess_column(columns, COMMON_DATE_NAMES),
            "revenue_col": _guess_column(columns, COMMON_REVENUE_NAMES),
            "customer_col": _guess_column(columns, COMMON_CUSTOMER_NAMES),
            "order_id_col": _guess_column(columns, COMMON_ORDER_NAMES),
            "category_col": _guess_column(columns, COMMON_CATEGORY_NAMES),
            "discount_col": _guess_column(columns, COMMON_DISCOUNT_NAMES),
            "ad_spend_col": _guess_column(columns, COMMON_AD_NAMES),
            "region_col": _guess_column(columns, COMMON_REGION_NAMES),
        },
    }


def _quality_report(date_s: pd.Series, rev_s: pd.Series, dupes: int) -> dict:
    issues = []
    if dupes:
        issues.append(f"{dupes} fully duplicate row(s) found (kept: identical rows can be "
                      "genuine separate orders).")
    neg = int((rev_s < 0).sum())
    if neg:
        issues.append(f"{neg} row(s) have negative revenue \u2014 excluded before computing analytics.")
    nulls_date, nulls_rev = int(date_s.isna().sum()), int(rev_s.isna().sum())
    if nulls_date:
        issues.append(f"{nulls_date} row(s) have a missing or unparseable date \u2014 excluded.")
    if nulls_rev:
        issues.append(f"{nulls_rev} row(s) have a missing or unparseable revenue value \u2014 excluded.")

    valid_dates = date_s.dropna()
    span_days, missing_dates = 0, 0
    if len(valid_dates):
        span_days = (valid_dates.max().normalize() - valid_dates.min().normalize()).days + 1
        missing_dates = span_days - valid_dates.dt.normalize().nunique()
        if missing_dates > 0:
            issues.append(f"{missing_dates} date(s) within the range have no rows at all "
                          "(gaps in coverage).")
        if span_days < 30:
            issues.append(f"Only {span_days} day(s) of history \u2014 forecasting and trend charts "
                          "need more data to be reliable.")
    return {
        "row_count": int(len(date_s)), "duplicate_rows": dupes, "negative_revenue_rows": neg,
        "missing_date_rows": nulls_date, "missing_revenue_rows": nulls_rev,
        "date_span_days": int(span_days), "missing_dates_in_range": int(missing_dates),
        "issues": issues, "is_clean": len(issues) == 0,
    }


def process_upload(file_bytes: bytes, mapping: dict) -> dict:
    date_col = mapping.get("date_col")
    revenue_col = mapping.get("revenue_col")
    customer_col = mapping.get("customer_col")
    order_id_col = mapping.get("order_id_col") or None
    category_col = mapping.get("category_col") or None
    discount_col = mapping.get("discount_col") or None
    ad_spend_col = mapping.get("ad_spend_col") or None
    region_col = mapping.get("region_col") or None

    if not date_col or not revenue_col or not customer_col:
        raise ValueError("Date, revenue and customer columns are required.")
    try:
        df = pd.read_csv(io.BytesIO(file_bytes))
    except Exception as e:
        raise ValueError(f"Couldn't read this as a CSV: {e}")
    df.columns = [str(c) for c in df.columns]

    for label, col in [("date", date_col), ("revenue", revenue_col), ("customer", customer_col)]:
        if col not in df.columns:
            raise ValueError(f"The {label} column '{col}' isn't in this file.")
    optional = {"order id": order_id_col, "category": category_col, "discount": discount_col,
                "ad spend": ad_spend_col, "region": region_col}
    for label, col in optional.items():
        if col and col not in df.columns:
            raise ValueError(f"The {label} column '{col}' isn't in this file.")

    date_s = _parse_dates(df[date_col])
    rev_s = _to_number(df[revenue_col])
    quality = _quality_report(date_s, rev_s, int(df.duplicated().sum()))

    keep = date_s.notna() & rev_s.notna() & (rev_s >= 0)
    if int(keep.sum()) < MIN_USABLE_ROWS:
        raise ValueError(
            f"Only {int(keep.sum())} usable row(s) after cleaning \u2014 need at least "
            f"{MIN_USABLE_ROWS}. Check that the date and revenue columns are mapped "
            "correctly. " + " ".join(quality["issues"]))

    clean = df[keep].copy()
    clean["_dt"] = date_s[keep]
    clean["_date"] = clean["_dt"].dt.strftime("%Y-%m-%d")
    clean["_revenue"] = rev_s[keep]
    clean["_customer"] = clean[customer_col].astype(str).where(clean[customer_col].notna(), "unknown")
    if order_id_col:
        clean["_order_id"] = clean[order_id_col].astype(str)
    else:
        clean["_order_id"] = [f"row-{i}" for i in range(len(clean))]

    # Everything is built in a FRESH temp folder and swapped in at the end.
    final_dir = CUSTOM_DIR
    out_dir = final_dir.with_name(final_dir.name + ".tmp")
    shutil.rmtree(out_dir, ignore_errors=True)
    out_dir.mkdir(parents=True)

    def agg(frame, key):
        return frame.groupby(key).agg(
            revenue=("_revenue", "sum"), orders=("_order_id", "nunique"),
            unique_customers=("_customer", "nunique")).reset_index().sort_values(key)

    daily = agg(clean, "_date").rename(columns={"_date": "date"}).round(2)
    daily.to_json(out_dir / "daily.json", orient="records", indent=2)

    # Vectorized (a per-row Python lambda here took ~9s per 150k rows).
    # Weeks start on Monday, matching pandas' "W" (W-SUN) periods.
    day = clean["_dt"].dt.normalize()
    clean["_week"] = (day - pd.to_timedelta(day.dt.dayofweek, unit="D")).dt.strftime("%Y-%m-%d")
    weekly = agg(clean, "_week").rename(columns={"_week": "week_start"}).round(2)
    weekly.to_json(out_dir / "weekly.json", orient="records", indent=2)

    clean["_month"] = clean["_dt"].dt.strftime("%Y-%m-01")
    monthly = agg(clean, "_month").rename(columns={"_month": "month_start"}).round(2)
    monthly.to_json(out_dir / "monthly.json", orient="records", indent=2)

    total_revenue = float(clean["_revenue"].sum())
    total_orders = int(clean["_order_id"].nunique())
    counts = clean.groupby("_customer")["_order_id"].nunique()
    repeat_rate = round(100 * (counts > 1).sum() / len(counts), 2) if len(counts) else 0.0
    summary = {
        "total_revenue": round(total_revenue, 2), "total_orders": total_orders,
        "avg_order_value": round(total_revenue / total_orders, 2) if total_orders else 0.0,
        "avg_rating": None, "avg_delivery_days": None,   # not in a generic file: never faked
        "unique_customers": int(clean["_customer"].nunique()),
        "repeat_customer_rate_pct": repeat_rate,
        "date_range": {"start": str(daily["date"].min()), "end": str(daily["date"].max())},
        "source": "custom_upload",
    }
    with open(out_dir / "summary.json", "w") as f:
        json.dump(summary, f, indent=2)

    # ---- optional: region ----
    region_available = bool(region_col and clean[region_col].notna().any())
    if region_available:
        rg = clean.dropna(subset=[region_col]).copy()
        rg["_region"] = rg[region_col].astype(str)
        regions = rg.groupby("_region").agg(
            revenue=("_revenue", "sum"), orders=("_order_id", "nunique"),
        ).reset_index().rename(columns={"_region": "customer_state"})
        regions.sort_values("revenue", ascending=False).round(2).to_json(
            out_dir / "regions.json", orient="records", indent=2)

    # ---- optional: category (+ revenue by day x category, for anomaly explanations) ----
    category_available = bool(category_col and clean[category_col].notna().any())
    if category_available:
        cd = clean.dropna(subset=[category_col]).copy()
        cd["_cat"] = cd[category_col].astype(str)
        cat = cd.groupby("_cat").agg(
            revenue=("_revenue", "sum"), orders=("_order_id", "nunique"),
            units=("_order_id", "count")).reset_index().rename(columns={"_cat": "category"})
        total = cat["revenue"].sum()
        cat["avg_order_value"] = (cat["revenue"] / cat["orders"]).round(2)
        cat["pct_of_revenue"] = (cat["revenue"] / total * 100).round(2) if total else 0.0
        cat["revenue"] = cat["revenue"].round(2)
        cat.sort_values("revenue", ascending=False).reset_index(drop=True).to_json(
            out_dir / "categories.json", orient="records", indent=2)
        cat_daily = cd.groupby(["_date", "_cat"])["_revenue"].sum().reset_index()
        cat_daily.columns = ["order_date", "category", "revenue"]
        cat_daily["revenue"] = cat_daily["revenue"].round(2)
        cat_daily.to_parquet(out_dir / "category_daily.parquet", index=False)

    # ---- order-level table (keeps /orders, segments, churn and anomaly drivers working) ----
    n = len(clean)
    nan = pd.Series([np.nan] * n, dtype="float64")
    flat = pd.DataFrame({
        "order_id": clean["_order_id"].values,
        "order_date": clean["_date"].values,
        "order_purchase_timestamp": clean["_dt"].values,
        "customer_unique_id": clean["_customer"].values,
        "customer_state": (clean[region_col].astype(str).where(clean[region_col].notna()).values
                           if region_available else pd.Series([None] * n, dtype="object")),
        "order_status": "recorded",     # a generic file doesn't say; don't pretend it's "delivered"
        "revenue": clean["_revenue"].values,
        "freight_cost": nan, "payment_value": nan, "review_score": nan,
        "delivery_days": nan, "is_late": nan, "units": 1,
        "order_delivered_customer_date": pd.Series([pd.NaT] * n, dtype="datetime64[ns]"),
        "order_estimated_delivery_date": pd.Series([pd.NaT] * n, dtype="datetime64[ns]"),
    })
    flat.to_parquet(out_dir / "orders_flat.parquet", index=False)

    # ---- the simulator learns from these when the file has them ----
    learnable = {}
    if discount_col:
        disc = _to_number(clean[discount_col], strip_percent=True)
        # The simulator works in percent. A column that tops out at 1.0 or
        # below is almost certainly stored as a fraction (0.15 = 15%).
        if disc.dropna().max() <= 1.0:
            disc = disc * 100
        learnable["discount"] = disc
    if ad_spend_col:
        learnable["ad_spend"] = _to_number(clean[ad_spend_col])
    if learnable:
        pd.DataFrame({"_date": clean["_date"], "_order_id": clean["_order_id"], **learnable}).to_json(
            out_dir / "simulator_training_data.json", orient="records", indent=2)

    shutil.rmtree(final_dir, ignore_errors=True)
    out_dir.rename(final_dir)
    set_active_dataset("custom")

    unavailable = []
    if not region_available:
        unavailable.append("regional breakdown (no region column mapped)")
    if not category_available:
        unavailable.append("category breakdown (no category column mapped)")
    unavailable += [
        "shipping cost analytics (no freight/shipping-cost column)",
        "seller performance (no seller data)",
        "payment method breakdown (no payment-type column)",
        "review score distribution (no review-score column)",
        "order status / delivery timeline (no status or delivery-date columns)",
    ]
    return {
        "quality_report": quality,
        "rows_used": int(len(clean)),
        "rows_dropped": int(len(df) - len(clean)),
        "summary": summary,
        "category_breakdown_available": category_available,
        "region_breakdown_available": region_available,
        "simulator_can_learn_from_your_data": bool(learnable),
        "unavailable_features": unavailable,
        "active_dataset": "custom",
    }
