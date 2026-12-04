"""
prepare_data.py

Reads the raw Olist CSVs from data/raw/ and produces the aggregated JSON
files (daily.json, weekly.json, summary.json, categories.json, regions.json)
that the dashboard and API read from.

Required files in data/raw/ (download from the Kaggle "Brazilian E-Commerce
Public Dataset by Olist" and place them here):
    olist_orders_dataset.csv
    olist_order_items_dataset.csv
    olist_order_payments_dataset.csv
    olist_order_reviews_dataset.csv
    olist_customers_dataset.csv

Run:
    python prepare_data.py
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

RAW = Path(__file__).parent / "data" / "raw"
OUT = Path(__file__).parent / "data" / "processed"
OUT.mkdir(parents=True, exist_ok=True)

REQUIRED_FILES = [
    "olist_orders_dataset.csv",
    "olist_order_items_dataset.csv",
    "olist_order_payments_dataset.csv",
    "olist_order_reviews_dataset.csv",
    "olist_customers_dataset.csv",
]

# Not required to run at all, but unlock category/seller analytics when present.
OPTIONAL_FILES = [
    "olist_products_dataset.csv",
    "olist_sellers_dataset.csv",
    "product_category_name_translation.csv",
]


def check_files():
    missing = [f for f in REQUIRED_FILES if not (RAW / f).exists()]
    if missing:
        print("Missing required file(s) in data/raw/:")
        for m in missing:
            print(f"  - {m}")
        print("\nDownload the full Olist dataset from Kaggle and place all")
        print("CSVs in backend/data/raw/ before running this script.")
        sys.exit(1)


def load_raw():
    orders = pd.read_csv(RAW / "olist_orders_dataset.csv", parse_dates=[
        "order_purchase_timestamp", "order_delivered_customer_date",
        "order_estimated_delivery_date",
    ])
    items = pd.read_csv(RAW / "olist_order_items_dataset.csv")
    payments = pd.read_csv(RAW / "olist_order_payments_dataset.csv")
    reviews = pd.read_csv(RAW / "olist_order_reviews_dataset.csv")
    customers = pd.read_csv(RAW / "olist_customers_dataset.csv")
    return orders, items, payments, reviews, customers


def load_optional():
    """Products/sellers unlock category & seller analytics but the pipeline
    runs fine without them — those specific outputs just won't be written."""
    products = None
    sellers = None
    translation = None
    if (RAW / "olist_products_dataset.csv").exists():
        products = pd.read_csv(RAW / "olist_products_dataset.csv")
    if (RAW / "olist_sellers_dataset.csv").exists():
        sellers = pd.read_csv(RAW / "olist_sellers_dataset.csv")
    if (RAW / "product_category_name_translation.csv").exists():
        translation = pd.read_csv(RAW / "product_category_name_translation.csv")
    return products, sellers, translation


def build_item_level(orders, items, products, sellers, translation, reviews):
    """One row per order item, joined with order date/status and (if
    available) product category and seller. This is what category/seller
    analytics aggregate from — separate from build_order_level, which
    collapses to one row per order for the revenue time series."""
    valid_status = ~orders["order_status"].isin(["canceled", "unavailable"])
    o = orders[valid_status][["order_id", "order_status", "order_purchase_timestamp"]].copy()

    item_lvl = items.merge(o, on="order_id", how="inner")

    if products is not None:
        cat_col = "product_category_name"
        prod_slim = products[["product_id", cat_col]].copy()
        if translation is not None:
            prod_slim = prod_slim.merge(translation, on=cat_col, how="left")
            prod_slim["category"] = prod_slim["product_category_name_english"].fillna(prod_slim[cat_col])
        else:
            prod_slim["category"] = prod_slim[cat_col]
        item_lvl = item_lvl.merge(prod_slim[["product_id", "category"]], on="product_id", how="left")
        item_lvl["category"] = item_lvl["category"].fillna("unknown")
    else:
        item_lvl["category"] = "unknown"

    if sellers is not None:
        item_lvl = item_lvl.merge(
            sellers[["seller_id", "seller_state"]], on="seller_id", how="left"
        )

    review_agg = reviews.groupby("order_id").agg(review_score=("review_score", "mean")).reset_index()
    item_lvl = item_lvl.merge(review_agg, on="order_id", how="left")
    item_lvl["order_date"] = item_lvl["order_purchase_timestamp"].dt.date
    return item_lvl


def category_aggregate(item_lvl):
    if (item_lvl["category"] == "unknown").all():
        return None
    g = item_lvl.groupby("category").agg(
        revenue=("price", "sum"),
        orders=("order_id", "nunique"),
        units=("order_item_id", "count"),
    ).reset_index()
    total = g["revenue"].sum()
    g["avg_order_value"] = (g["revenue"] / g["orders"]).round(2)
    g["pct_of_revenue"] = (g["revenue"] / total * 100).round(2) if total else 0.0
    g["revenue"] = g["revenue"].round(2)
    return g.sort_values("revenue", ascending=False).reset_index(drop=True)


def sellers_aggregate(item_lvl, top_n=20):
    if "seller_id" not in item_lvl.columns:
        return None
    g = item_lvl.groupby("seller_id").agg(
        revenue=("price", "sum"),
        orders=("order_id", "nunique"),
        avg_rating=("review_score", "mean"),
    ).reset_index()
    g = g.round(2).sort_values("revenue", ascending=False).head(top_n).reset_index(drop=True)
    return g


def order_status_aggregate(orders):
    counts = orders["order_status"].value_counts().reset_index()
    counts.columns = ["status", "count"]
    total = counts["count"].sum()
    counts["pct"] = (counts["count"] / total * 100).round(2)
    return counts


def payments_aggregate(payments):
    g = payments.groupby("payment_type").agg(
        orders=("order_id", "nunique"),
        total_value=("payment_value", "sum"),
        avg_installments=("payment_installments", "mean"),
    ).reset_index()
    g["total_value"] = g["total_value"].round(2)
    g["avg_installments"] = g["avg_installments"].round(2)
    return g.sort_values("total_value", ascending=False).reset_index(drop=True)


def reviews_aggregate(reviews):
    counts = reviews["review_score"].value_counts().sort_index().reset_index()
    counts.columns = ["score", "count"]
    return {
        "distribution": counts.to_dict(orient="records"),
        "average": round(float(reviews["review_score"].mean()), 2),
        "total_reviews": int(len(reviews)),
    }


def delivery_aggregate(orders):
    delivered = orders.dropna(subset=["order_delivered_customer_date"]).copy()
    delivered["delivery_days"] = (
        delivered["order_delivered_customer_date"] - delivered["order_purchase_timestamp"]
    ).dt.total_seconds() / 86400.0
    delivered["is_late"] = (
        delivered["order_delivered_customer_date"] > delivered["order_estimated_delivery_date"]
    )
    total = len(delivered)
    late = int(delivered["is_late"].sum())
    return {
        "avg_delivery_days": round(float(delivered["delivery_days"].mean()), 2),
        "on_time_pct": round(100 * (total - late) / total, 2) if total else 0.0,
        "late_pct": round(100 * late / total, 2) if total else 0.0,
        "delivered_orders_analyzed": total,
    }


def load_raw_orders_only():
    """order_status_aggregate/delivery_aggregate need ALL orders including
    cancelled ones, unlike the revenue pipeline which filters them out."""
    return pd.read_csv(RAW / "olist_orders_dataset.csv", parse_dates=[
        "order_purchase_timestamp", "order_delivered_customer_date",
        "order_estimated_delivery_date",
    ])


def build_order_level(orders, items, payments, reviews, customers):
    # Only keep orders that actually reached the customer or are in transit —
    # drop cancelled/unavailable so revenue isn't inflated by orders that
    # never happened.
    valid_status = ~orders["order_status"].isin(["canceled", "unavailable"])
    orders = orders[valid_status].copy()

    # Revenue per order = sum of item prices (freight excluded — freight is
    # shipping cost, not sales revenue). Tracked separately as freight_cost
    # since delivery pricing varies a lot by destination and is its own
    # thing customers want to see broken out.
    item_agg = items.groupby("order_id").agg(
        revenue=("price", "sum"),
        freight_cost=("freight_value", "sum"),
        units=("order_item_id", "count"),
    ).reset_index()

    # One payment total per order (orders can have split payments).
    pay_agg = payments.groupby("order_id").agg(
        payment_value=("payment_value", "sum"),
    ).reset_index()

    review_agg = reviews.groupby("order_id").agg(
        review_score=("review_score", "mean"),
    ).reset_index()

    df = orders.merge(item_agg, on="order_id", how="inner")
    df = df.merge(pay_agg, on="order_id", how="left")
    df = df.merge(review_agg, on="order_id", how="left")
    df = df.merge(customers[["customer_id", "customer_unique_id", "customer_state"]],
                  on="customer_id", how="left")

    df["order_date"] = df["order_purchase_timestamp"].dt.date
    df["delivery_days"] = (
        df["order_delivered_customer_date"] - df["order_purchase_timestamp"]
    ).dt.total_seconds() / 86400.0
    # Float (not bool) so NaN can represent "not yet delivered" — that
    # counts as neither late nor on-time, not a false "on time".
    df["is_late"] = (
        df["order_delivered_customer_date"] > df["order_estimated_delivery_date"]
    ).astype(float)
    df.loc[df["order_delivered_customer_date"].isna(), "is_late"] = np.nan

    return df


def daily_aggregate(df):
    g = df.groupby("order_date")
    daily = g.agg(
        revenue=("revenue", "sum"),
        orders=("order_id", "nunique"),
        units_sold=("units", "sum"),
        avg_rating=("review_score", "mean"),
        avg_delivery_days=("delivery_days", "mean"),
        unique_customers=("customer_unique_id", "nunique"),
    ).reset_index()
    daily = daily.sort_values("order_date")
    daily["date"] = daily["order_date"].astype(str)
    daily = daily.drop(columns=["order_date"])
    # Days where every order that day was still shipped/processing (no
    # delivery date yet) or had no review yet leave these as NaN — impute
    # with the overall mean rather than shipping null/NaN into the API
    # (Starlette's JSON encoder rejects NaN outright, which crashed the
    # endpoint before this fix).
    for col in ["avg_delivery_days", "avg_rating"]:
        if daily[col].isna().any():
            daily[col] = daily[col].fillna(daily[col].mean())
    daily = daily.round(2)
    return daily


def weekly_aggregate(df):
    tmp = df.copy()
    tmp["order_date"] = pd.to_datetime(tmp["order_date"])
    tmp["week"] = tmp["order_date"].dt.to_period("W").apply(lambda p: p.start_time.date())
    g = tmp.groupby("week")
    weekly = g.agg(
        revenue=("revenue", "sum"),
        orders=("order_id", "nunique"),
        units_sold=("units", "sum"),
        avg_rating=("review_score", "mean"),
        unique_customers=("customer_unique_id", "nunique"),
    ).reset_index()
    weekly["week_start"] = weekly["week"].astype(str)
    weekly = weekly.drop(columns=["week"])
    weekly = weekly.round(2)
    return weekly


def monthly_aggregate(df):
    tmp = df.copy()
    tmp["order_date"] = pd.to_datetime(tmp["order_date"])
    tmp["month"] = tmp["order_date"].dt.to_period("M").apply(lambda p: p.start_time.date())
    g = tmp.groupby("month")
    monthly = g.agg(
        revenue=("revenue", "sum"),
        orders=("order_id", "nunique"),
        units_sold=("units", "sum"),
        avg_rating=("review_score", "mean"),
        unique_customers=("customer_unique_id", "nunique"),
    ).reset_index()
    monthly["month_start"] = monthly["month"].astype(str)
    monthly = monthly.drop(columns=["month"])
    monthly = monthly.round(2)
    return monthly


def repeat_customer_rate(df):
    counts = df.groupby("customer_unique_id")["order_id"].nunique()
    repeat = (counts > 1).sum()
    return round(100 * repeat / len(counts), 2) if len(counts) else 0.0


def build_summary(df, daily):
    total_revenue = float(df["revenue"].sum())
    total_orders = int(df["order_id"].nunique())
    avg_rating = df["review_score"].mean()
    avg_delivery = df["delivery_days"].mean()
    return {
        "total_revenue": round(total_revenue, 2),
        "total_orders": total_orders,
        "avg_order_value": round(total_revenue / total_orders, 2) if total_orders else 0.0,
        "avg_rating": round(float(avg_rating), 2) if pd.notna(avg_rating) else 0.0,
        "avg_delivery_days": round(float(avg_delivery), 2) if pd.notna(avg_delivery) else 0.0,
        "unique_customers": int(df["customer_unique_id"].nunique()),
        "repeat_customer_rate_pct": repeat_customer_rate(df),
        "date_range": {
            "start": str(daily["date"].min()),
            "end": str(daily["date"].max()),
        },
    }


def build_category_and_region(df, items_raw=None):
    region = df.groupby("customer_state").agg(
        revenue=("revenue", "sum"),
        orders=("order_id", "nunique"),
    ).reset_index().sort_values("revenue", ascending=False).round(2)
    return region


def shipping_aggregate(df):
    """Delivery price and performance genuinely varies by destination — this
    is computed per customer_state from real freight_value and delivery
    dates, never assumed to be a flat rate."""
    g = df.groupby("customer_state").agg(
        orders=("order_id", "nunique"),
        avg_freight_cost=("freight_cost", "mean"),
        total_freight_cost=("freight_cost", "sum"),
        avg_delivery_days=("delivery_days", "mean"),
    ).reset_index()

    # is_late is NaN for undelivered orders — only score delivered ones,
    # and only report a late% where we actually have delivered orders.
    late = df.dropna(subset=["is_late"]).groupby("customer_state")["is_late"].mean()
    g["late_pct"] = g["customer_state"].map(late).mul(100)

    for col in ["avg_freight_cost", "avg_delivery_days", "late_pct"]:
        g[col] = g[col].fillna(g[col].mean()).round(2)
    g["total_freight_cost"] = g["total_freight_cost"].round(2)
    return g.sort_values("avg_freight_cost", ascending=False).reset_index(drop=True)


def main():
    check_files()
    orders, items, payments, reviews, customers = load_raw()
    products, sellers, translation = load_optional()
    df = build_order_level(orders, items, payments, reviews, customers)

    if df.empty:
        print("No valid orders after merge — check the raw files match the "
              "expected Olist schema.")
        sys.exit(1)

    daily = daily_aggregate(df)
    weekly = weekly_aggregate(df)
    monthly = monthly_aggregate(df)
    summary = build_summary(df, daily)
    region = build_category_and_region(df)
    shipping = shipping_aggregate(df)

    daily.to_json(OUT / "daily.json", orient="records", indent=2)
    weekly.to_json(OUT / "weekly.json", orient="records", indent=2)
    monthly.to_json(OUT / "monthly.json", orient="records", indent=2)
    region.to_json(OUT / "regions.json", orient="records", indent=2)
    shipping.to_json(OUT / "shipping.json", orient="records", indent=2)
    with open(OUT / "summary.json", "w") as f:
        json.dump(summary, f, indent=2)

    # Also cache the order-level table for the API/ML layer so it doesn't
    # have to re-run the merge on every request.
    df.to_parquet(OUT / "orders_flat.parquet", index=False)

    # --- new: order status, payments, reviews, delivery (all orders) ---
    all_orders = load_raw_orders_only()
    order_status_aggregate(all_orders).to_json(OUT / "order_status.json", orient="records", indent=2)
    payments_aggregate(payments).to_json(OUT / "payments.json", orient="records", indent=2)
    with open(OUT / "reviews.json", "w") as f:
        json.dump(reviews_aggregate(reviews), f, indent=2)
    with open(OUT / "delivery.json", "w") as f:
        json.dump(delivery_aggregate(all_orders), f, indent=2)

    # --- new: category & seller analytics (only if products/sellers present) ---
    item_lvl = build_item_level(orders, items, products, sellers, translation, reviews)
    cat = category_aggregate(item_lvl)
    cat_daily_path = OUT / "category_daily.parquet"
    if cat is not None:
        # revenue by (day, category): lets anomaly detection say which
        # category drove an unusual day
        cat_daily = (item_lvl.assign(order_date=item_lvl["order_date"].astype(str))
                     .groupby(["order_date", "category"])["price"].sum().reset_index()
                     .rename(columns={"price": "revenue"}))
        cat_daily["revenue"] = cat_daily["revenue"].round(2)
        cat_daily.to_parquet(cat_daily_path, index=False)
    elif cat_daily_path.exists():
        cat_daily_path.unlink()  # don't leave a stale file from an earlier run
    if cat is not None:
        cat.to_json(OUT / "categories.json", orient="records", indent=2)
        print(f"Wrote {len(cat)} category rows.")
    else:
        print("Skipped categories.json — olist_products_dataset.csv not found in data/raw/.")

    sell = sellers_aggregate(item_lvl)
    if sell is not None:
        sell.to_json(OUT / "sellers.json", orient="records", indent=2)
        print(f"Wrote {len(sell)} top-seller rows.")
    else:
        print("Skipped sellers.json — olist_sellers_dataset.csv not found in data/raw/.")

    print(f"Wrote {len(daily)} daily rows, {len(weekly)} weekly rows, {len(monthly)} monthly rows.")
    print(f"Summary: {summary}")


if __name__ == "__main__":
    main()
