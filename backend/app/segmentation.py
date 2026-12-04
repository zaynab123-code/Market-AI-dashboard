"""RFM (Recency, Frequency, Monetary) customer segmentation using KMeans.
Clusters are labeled by ranking their centroids rather than hardcoding which
cluster id means what, since KMeans doesn't guarantee cluster order.
"""
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler

from .analytics import load_orders_flat

N_CLUSTERS = 4
LABELS_BY_RANK = ["Inactive", "Occasional", "Frequent", "High Value"]


def compute_rfm() -> pd.DataFrame:
    df = load_orders_flat()
    df["order_date"] = pd.to_datetime(df["order_date"])
    snapshot_date = df["order_date"].max() + pd.Timedelta(days=1)

    # Vectorized: a per-customer Python lambda here made this ~7s on 100k customers.
    grouped = df.groupby("customer_unique_id")
    rfm = pd.DataFrame({
        "recency": (snapshot_date - grouped["order_date"].max()).dt.days,
        "frequency": grouped["order_id"].nunique(),
        "monetary": grouped["revenue"].sum(),
    }).reset_index()
    return rfm


def segment_customers() -> dict:
    rfm = compute_rfm()
    if len(rfm) < N_CLUSTERS:
        raise ValueError("Not enough distinct customers to cluster.")

    X = rfm[["recency", "frequency", "monetary"]].copy()
    X_scaled = StandardScaler().fit_transform(X)

    model = KMeans(n_clusters=N_CLUSTERS, random_state=42, n_init=10)
    rfm["cluster"] = model.fit_predict(X_scaled)

    # Rank clusters by a composite score (higher monetary + frequency,
    # lower recency = better) so labels are consistent across re-runs.
    centroid_scores = (
        rfm.groupby("cluster")[["recency", "frequency", "monetary"]]
        .mean()
        .assign(score=lambda d: d["frequency"] + d["monetary"].rank() - d["recency"].rank())
        .sort_values("score")
    )
    rank_to_label = {cluster_id: LABELS_BY_RANK[i]
                      for i, cluster_id in enumerate(centroid_scores.index)}
    rfm["segment"] = rfm["cluster"].map(rank_to_label)

    summary = rfm.groupby("segment").agg(
        customers=("customer_unique_id", "count"),
        avg_recency_days=("recency", "mean"),
        avg_frequency=("frequency", "mean"),
        avg_monetary=("monetary", "mean"),
    ).round(2).reset_index()

    return {
        "segments": summary.to_dict(orient="records"),
        "total_customers": int(len(rfm)),
    }
