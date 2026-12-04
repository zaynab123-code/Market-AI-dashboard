"""Customer at-risk scoring.

Important honesty note: Olist's dataset has no actual churn outcome to
train against — it's a snapshot of historical orders, not a dataset where
we later observe who did/didn't come back. The large majority of Olist
customers are one-time buyers by nature of the dataset, so a classifier
"trained" to predict churn would mostly just be re-learning "high recency =
high risk" in a circular way, while implying a certainty it doesn't have.

So this is deliberately built as a transparent, explainable PERCENTILE-RANK
RISK SCORE from RFM — not a black-box classifier — and is presented to the
user as an estimate/prioritization heuristic, not a prediction of fact.
"""
import pandas as pd

from .segmentation import compute_rfm

WEIGHTS = {"recency": 0.5, "frequency": 0.3, "monetary": 0.2}

METHODOLOGY = (
    "Risk score is a weighted percentile-rank composite of Recency (50%), "
    "Frequency (30%) and Monetary value (20%) — not a classifier trained on "
    "confirmed churn outcomes, since this dataset has no such ground truth. "
    "Treat it as a prioritization heuristic, not a certainty."
)


def compute_risk_scores() -> pd.DataFrame:
    rfm = compute_rfm()

    # Percentile rank: 1.0 = most extreme (longest time since purchase /
    # lowest frequency / lowest spend) = highest contribution to risk.
    recency_risk = rfm["recency"].rank(pct=True)
    frequency_risk = 1 - rfm["frequency"].rank(pct=True)
    monetary_risk = 1 - rfm["monetary"].rank(pct=True)

    rfm["recency_risk"] = recency_risk
    rfm["frequency_risk"] = frequency_risk
    rfm["monetary_risk"] = monetary_risk

    rfm["risk_score"] = (
        WEIGHTS["recency"] * recency_risk
        + WEIGHTS["frequency"] * frequency_risk
        + WEIGHTS["monetary"] * monetary_risk
    ) * 100

    rfm["risk_level"] = pd.cut(
        rfm["risk_score"], bins=[-1, 33, 66, 101], labels=["Low", "Medium", "High"]
    )

    return rfm


def _main_factors(row) -> list:
    contributions = {
        "Long time since last purchase": row["recency_risk"] * WEIGHTS["recency"],
        "Low purchase frequency": row["frequency_risk"] * WEIGHTS["frequency"],
        "Below-average spending": row["monetary_risk"] * WEIGHTS["monetary"],
    }
    ranked = sorted(contributions.items(), key=lambda kv: kv[1], reverse=True)
    return [label for label, score in ranked if score > 0.05][:2] or ["No strong risk factors"]


def top_at_risk(limit: int = 20) -> dict:
    rfm = compute_risk_scores()
    top = rfm.sort_values("risk_score", ascending=False).head(limit).copy()
    # Explaining a customer is a row-wise Python call, so do it only for the
    # handful being returned, not for every customer in the dataset.
    top["main_factors"] = top.apply(_main_factors, axis=1)

    records = []
    for _, r in top.iterrows():
        records.append({
            "customer_unique_id": r["customer_unique_id"],
            "risk_score": round(float(r["risk_score"]), 1),
            "risk_level": str(r["risk_level"]),
            "recency_days": int(r["recency"]),
            "frequency": int(r["frequency"]),
            "monetary": round(float(r["monetary"]), 2),
            "main_factors": r["main_factors"],
        })

    level_counts = rfm["risk_level"].value_counts().to_dict()

    return {
        "customers": records,
        "methodology": METHODOLOGY,
        "risk_level_counts": {str(k): int(v) for k, v in level_counts.items()},
        "total_customers_scored": int(len(rfm)),
    }
