"""Loads the processed data produced by prepare_data.py and exposes small,
testable functions for each analytics question the dashboard/AI assistant
needs answered. Nothing here calls an LLM — this module only computes real
numbers from the data.
"""
from pathlib import Path
import json
import numpy as np
import pandas as pd

# Two datasets can coexist: the built-in Olist demo (data/processed, built by
# prepare_data.py) and the user's own upload (data/processed_custom, built by
# custom_data.py). Exactly one is "active"; every loader below reads from it,
# so every page, model and report follows whichever dataset is selected.
BASE_DATA = Path(__file__).parent.parent / "data"
OLIST_DIR = BASE_DATA / "processed"
CUSTOM_DIR = BASE_DATA / "processed_custom"
ACTIVE_DATASET_FILE = BASE_DATA / "active_dataset.txt"
VALID_DATASETS = ("olist", "custom")


def olist_dataset_exists() -> bool:
    return (OLIST_DIR / "daily.json").exists()


def custom_dataset_exists() -> bool:
    return (CUSTOM_DIR / "daily.json").exists()


def get_active_dataset() -> str:
    try:
        name = ACTIVE_DATASET_FILE.read_text().strip()
    except FileNotFoundError:
        return "olist"
    if name == "custom" and not custom_dataset_exists():
        return "olist"  # never point at a dataset that isn't there
    return name if name in VALID_DATASETS else "olist"


def set_active_dataset(name: str) -> None:
    if name not in VALID_DATASETS:
        raise ValueError(f"Unknown dataset '{name}'. Choose one of: {', '.join(VALID_DATASETS)}.")
    if name == "custom" and not custom_dataset_exists():
        raise ValueError("No custom dataset has been uploaded yet.")
    if name == "olist" and not olist_dataset_exists():
        raise ValueError("The demo dataset hasn't been built on this server. Run prepare_data.py first.")
    BASE_DATA.mkdir(parents=True, exist_ok=True)
    ACTIVE_DATASET_FILE.write_text(name)


def get_processed_dir() -> Path:
    return CUSTOM_DIR if get_active_dataset() == "custom" else OLIST_DIR


def load_daily() -> pd.DataFrame:
    df = pd.read_json(get_processed_dir() / "daily.json")
    df["date"] = pd.to_datetime(df["date"])
    return df.sort_values("date").reset_index(drop=True)


def load_weekly() -> pd.DataFrame:
    df = pd.read_json(get_processed_dir() / "weekly.json")
    df["week_start"] = pd.to_datetime(df["week_start"])
    return df.sort_values("week_start").reset_index(drop=True)


def load_monthly() -> pd.DataFrame:
    df = pd.read_json(get_processed_dir() / "monthly.json")
    df["month_start"] = pd.to_datetime(df["month_start"])
    return df.sort_values("month_start").reset_index(drop=True)


def load_json_or_none(filename: str):
    path = get_processed_dir() / filename
    if not path.exists():
        return None
    with open(path) as f:
        return json.load(f)


def load_shipping() -> pd.DataFrame:
    return pd.read_json(get_processed_dir() / "shipping.json")


def load_summary() -> dict:
    with open(get_processed_dir() / "summary.json") as f:
        return json.load(f)


def load_regions() -> pd.DataFrame:
    return pd.read_json(get_processed_dir() / "regions.json")


def load_orders_flat() -> pd.DataFrame:
    return pd.read_parquet(get_processed_dir() / "orders_flat.parquet")


def highest_revenue_day() -> dict:
    df = load_daily()
    row = df.loc[df["revenue"].idxmax()]
    return {"date": row["date"].strftime("%Y-%m-%d"), "revenue": float(row["revenue"])}


def lowest_revenue_day() -> dict:
    df = load_daily()
    row = df.loc[df["revenue"].idxmin()]
    return {"date": row["date"].strftime("%Y-%m-%d"), "revenue": float(row["revenue"])}


def revenue_change(days: int = 7) -> dict:
    """Compares the most recent `days`-day window to the one before it."""
    df = load_daily()
    if len(df) < days * 2:
        days = max(1, len(df) // 2)
    recent = df.tail(days)["revenue"].sum()
    prior = df.tail(days * 2).head(days)["revenue"].sum()
    pct = ((recent - prior) / prior * 100) if prior else 0.0
    return {
        "recent_window_days": days,
        "recent_revenue": round(float(recent), 2),
        "prior_revenue": round(float(prior), 2),
        "pct_change": round(float(pct), 2),
    }


def metric_change(metric: str, days: int = 7) -> dict:
    """Most recent `days` vs the `days` before them, for any daily metric
    ('revenue', 'orders'), or 'aov' (revenue / orders)."""
    df = load_daily()
    if len(df) < days * 2:
        days = max(1, len(df) // 2)
    recent_df, prior_df = df.tail(days), df.tail(days * 2).head(days)

    def value(frame):
        if metric == "aov":
            orders = float(frame["orders"].sum())
            return float(frame["revenue"].sum()) / orders if orders else 0.0
        return float(frame[metric].sum())

    recent, prior = value(recent_df), value(prior_df)
    pct = ((recent - prior) / prior * 100) if prior else 0.0
    return {"window_days": days, "recent": round(recent, 2),
            "prior": round(prior, 2), "pct_change": round(pct, 2)}


def top_regions(n: int = 5) -> list:
    df = load_regions()
    return df.head(n).to_dict(orient="records")


# What the Orders table may be sorted by -> the column that is actually sorted.
ORDER_SORT_COLUMNS = {
    "order_date": "order_purchase_timestamp", "revenue": "revenue", "freight_cost": "freight_cost",
    "delivery_days": "delivery_days", "review_score": "review_score",
    "order_status": "order_status", "customer_state": "customer_state",
}


def list_orders(page: int = 1, page_size: int = 20, search: str = "",
                 status: str = "", state: str = "",
                 sort_by: str = "order_date", sort_dir: str = "desc") -> dict:
    if sort_by not in ORDER_SORT_COLUMNS:
        raise ValueError(f"Can't sort by '{sort_by}'. Choose one of: {', '.join(ORDER_SORT_COLUMNS)}.")
    if sort_dir not in ("asc", "desc"):
        raise ValueError("sort_dir must be 'asc' or 'desc'.")
    df = load_orders_flat()

    if search:
        s = search.lower()
        # regex=False: what the user types is literal text. As a regex, "c(1"
        # crashed the endpoint and ".*" matched everything.
        mask = (
            df["order_id"].str.lower().str.contains(s, na=False, regex=False)
            | df["customer_unique_id"].str.lower().str.contains(s, na=False, regex=False)
        )
        df = df[mask]
    if status:
        df = df[df["order_status"] == status]
    if state:
        df = df[df["customer_state"] == state]

    # Ties (and missing values, which always go last) are broken by order_id so
    # paging through a sorted list is stable: no row repeats or goes missing.
    df = df.sort_values([ORDER_SORT_COLUMNS[sort_by], "order_id"],
                        ascending=[sort_dir == "asc", True], na_position="last", kind="stable")
    total = len(df)
    start = (page - 1) * page_size
    page_df = df.iloc[start:start + page_size].copy()

    page_df["order_date"] = page_df["order_date"].astype(str)
    for col in ["revenue", "freight_cost", "delivery_days", "review_score"]:
        page_df[col] = page_df[col].round(2)
    cols = ["order_id", "order_date", "order_status", "customer_state",
            "revenue", "freight_cost", "delivery_days", "review_score"]
    records = page_df[cols].replace({np.nan: None}).to_dict(orient="records")
    # is_late is stored as 1.0 / 0.0 / NaN (NaN = not delivered yet): expose it as true / false / null
    for record, late in zip(records, page_df["is_late"].tolist()):
        record["is_late"] = None if pd.isna(late) else bool(late)

    return {
        "orders": records,
        "page": page,
        "page_size": page_size,
        "total": total,
        "total_pages": max(1, -(-total // page_size)),
    }


def get_order(order_id: str) -> dict | None:
    df = load_orders_flat()
    row = df[df["order_id"] == order_id]
    if row.empty:
        return None
    r = row.iloc[0]

    def clean(v):
        return None if pd.isna(v) else v

    return {
        "order_id": r["order_id"],
        "order_status": r["order_status"],
        "customer_unique_id": r["customer_unique_id"],
        "customer_state": clean(r["customer_state"]),
        "order_date": str(r["order_date"]),
        "revenue": round(float(r["revenue"]), 2),
        "freight_cost": round(float(r["freight_cost"]), 2) if pd.notna(r["freight_cost"]) else None,
        "units": int(r["units"]),
        "payment_value": clean(r.get("payment_value")),
        "review_score": clean(r.get("review_score")),
        "delivery_days": round(float(r["delivery_days"]), 2) if pd.notna(r["delivery_days"]) else None,
        "is_late": clean(r.get("is_late")),
        "purchase_timestamp": str(r["order_purchase_timestamp"]),
        "delivered_timestamp": str(r["order_delivered_customer_date"]) if pd.notna(r["order_delivered_customer_date"]) else None,
        "estimated_delivery": str(r["order_estimated_delivery_date"]) if pd.notna(r["order_estimated_delivery_date"]) else None,
    }


def order_performance() -> dict:
    df = load_daily()
    return {
        "avg_daily_orders": round(float(df["orders"].mean()), 2),
        "max_daily_orders": int(df["orders"].max()),
        "min_daily_orders": int(df["orders"].min()),
        "total_orders": int(df["orders"].sum()),
    }
