"""What-if business simulator.

Honesty constraint that shapes this whole file: Olist has NO ad-spend,
discount, or cost data at all, so there is no historical variation to
learn real elasticities from for the built-in demo dataset. Rather than
fabricate a "trained model," this uses clearly-labeled, documented
assumption constants - and genuinely fits a simple linear regression
against an UPLOADED dataset's own discount / ad-spend columns when it has
them (simulator_training_data.json, written by custom_data.py only when
those columns were mapped). Every response says, per lever, which mode
was used and, when it fell back to assumptions, exactly why.

Inputs are CHANGES relative to the recent baseline, not absolute levels:
"discount 10" means 10 percentage points more discount than today.
"""
import numpy as np
import pandas as pd

from .analytics import load_daily, load_orders_flat, get_processed_dir, get_active_dataset

# Documented assumptions, used only when there's no real historical
# variation to learn from. Standard, commonly-cited e-commerce elasticity
# ballparks, not derived from this project's data.
ASSUMED_ELASTICITY_DISCOUNT = 1.5   # +10% discount -> ~+15% orders
ASSUMED_ELASTICITY_SHIPPING = 0.5   # 10% cheaper shipping -> ~+5% orders
ASSUMED_ELASTICITY_AD = 0.3         # diminishing-returns log-curve coefficient
DEFAULT_MARGIN_PCT = 20.0
MAX_COMBINED_LIFT = 2.0             # cap at +200% to avoid absurd extrapolation
MIN_POINTS_TO_LEARN = 14
MIN_R2_TO_TRUST = 0.1
RECENT_DAYS_FOR_LEVEL = 30


def _combine_lifts(lifts) -> float:
    """Independent effects on orders combine multiplicatively:
    (1+a)(1+b)(1+c) - 1. (Not 1 - (1-a)(1-b)(1-c), which is the rule for
    stacking probabilities and gives wrong answers for signed lifts.)"""
    total = 1.0
    for lift in lifts:
        total *= 1.0 + float(lift)
    return total - 1.0


def _baseline(days: int = 30) -> dict:
    daily = load_daily().tail(days)
    revenue = float(daily["revenue"].sum())
    orders = int(daily["orders"].sum())
    aov = revenue / orders if orders else 0.0

    shipping_cost = None
    try:
        flat = load_orders_flat()
        if "freight_cost" in flat.columns and flat["freight_cost"].notna().any():
            recent_dates = set(daily["date"].dt.strftime("%Y-%m-%d"))
            # order_date is stored as date objects; compare as ISO strings
            # (comparing date objects to strings silently matches nothing).
            mask = flat["order_date"].astype(str).isin(recent_dates)
            shipping_cost = float(flat.loc[mask, "freight_cost"].sum())
    except FileNotFoundError:
        pass

    return {
        "days": days, "revenue": round(revenue, 2), "orders": orders,
        "aov": round(aov, 2),
        "shipping_cost": round(shipping_cost, 2) if shipping_cost is not None else None,
    }


def _label(lever: str) -> str:
    return "discount" if lever == "discount" else "ad-spend"


def _try_learn_elasticity(lever: str) -> tuple[dict | None, str]:
    """Fits daily_orders ~ lever (simple linear regression) on the uploaded
    data's own history. Returns (fit, "") on success, or (None, reason) -
    reason is plain English for why it fell back to assumptions. Never
    forces a fit onto noise."""
    label = _label(lever)
    if get_active_dataset() == "olist":
        no_data = f"the built-in Olist dataset has no {label} history"
    else:
        no_data = f"no {label} column was mapped in your upload"

    path = get_processed_dir() / "simulator_training_data.json"
    if not path.exists():
        return None, no_data
    train = pd.read_json(path)
    if lever not in train.columns:
        return None, no_data

    daily_lever = train.groupby("_date")[lever].mean()
    daily_orders = train.groupby("_date")["_order_id"].nunique()
    merged = pd.concat([daily_lever, daily_orders], axis=1).dropna()
    merged.columns = ["lever", "orders"]
    merged = merged[np.isfinite(merged["lever"])]

    if len(merged) < MIN_POINTS_TO_LEARN:
        return None, (f"only {len(merged)} day(s) of {label} history "
                      f"(need at least {MIN_POINTS_TO_LEARN})")

    x, y = merged["lever"].values, merged["orders"].values
    if np.std(x) == 0:
        return None, f"{label} never changed in your history, so there's nothing to learn from"
    if np.std(y) == 0:
        return None, "daily order counts never varied in your history, so there's nothing to learn from"

    slope, intercept = np.polyfit(x, y, 1)
    pred = slope * x + intercept
    ss_res = float(np.sum((y - pred) ** 2))
    ss_tot = float(np.sum((y - y.mean()) ** 2))
    r2 = 1 - ss_res / ss_tot if ss_tot else 0.0

    if r2 < MIN_R2_TO_TRUST:
        return None, (f"{label} showed no reliable relationship with daily orders in your "
                      f"history (R\u00b2={r2:.2f}, need at least {MIN_R2_TO_TRUST})")

    return {
        "slope": float(slope), "intercept": float(intercept), "r2": round(float(r2), 3),
        "n_days": int(len(merged)),
        "recent_level": float(merged["lever"].tail(RECENT_DAYS_FOR_LEVEL).mean()),
        "observed_max": float(merged["lever"].max()),
    }, ""


def _learned_lift(fit: dict, delta: float) -> float:
    """Order lift from raising the lever by `delta` above its recent level,
    as predicted/baseline - 1 on the SAME (daily) scale - so it is a ratio,
    never a daily prediction compared against a multi-day total."""
    base_pred = fit["slope"] * fit["recent_level"] + fit["intercept"]
    new_pred = fit["slope"] * (fit["recent_level"] + delta) + fit["intercept"]
    if base_pred <= 0:
        return 0.0
    return float(np.clip(new_pred / base_pred - 1, -0.9, 3.0))


def run_simulation(ad_spend: float = 0.0, discount_pct: float = 0.0,
                    shipping_reduction_pct: float = 0.0,
                    margin_pct: float = DEFAULT_MARGIN_PCT) -> dict:
    import math
    for name, value in (("ad_spend", ad_spend), ("discount_pct", discount_pct),
                        ("shipping_reduction_pct", shipping_reduction_pct), ("margin_pct", margin_pct)):
        if not math.isfinite(value):
            raise ValueError(f"{name} must be a real number.")
    if margin_pct < 0 or margin_pct > 100:
        raise ValueError("margin_pct must be between 0 and 100.")
    if discount_pct < 0 or discount_pct > 90:
        raise ValueError("discount_pct must be between 0 and 90.")
    if shipping_reduction_pct < 0 or shipping_reduction_pct > 100:
        raise ValueError("shipping_reduction_pct must be between 0 and 100.")
    if ad_spend < 0:
        raise ValueError("ad_spend can't be negative.")

    base = _baseline(30)
    methodology = {}

    # --- Discount lever (input = extra percentage points of discount) ---
    fit_d, reason_d = _try_learn_elasticity("discount")
    if fit_d:
        order_lift_discount = _learned_lift(fit_d, discount_pct)
        text = (f"Learned from {fit_d['n_days']} days of your own discount history "
                f"(R\u00b2={fit_d['r2']}). Treats the input as percentage points above your "
                f"recent average discount ({fit_d['recent_level']:.1f}%).")
        if fit_d["recent_level"] + discount_pct > fit_d["observed_max"]:
            text += (f" Warning: this goes beyond the highest discount in your history "
                     f"({fit_d['observed_max']:.1f}%), so the estimate extrapolates.")
        methodology["discount"] = text
    else:
        order_lift_discount = ASSUMED_ELASTICITY_DISCOUNT * (discount_pct / 100)
        methodology["discount"] = (
            f"Assumption-based ({ASSUMED_ELASTICITY_DISCOUNT}x standard e-commerce "
            f"elasticity): {reason_d}.")

    # --- Shipping lever --- always assumption-based: shipping cost doesn't
    # vary over time in either dataset, so there's no history to learn from.
    order_lift_shipping = ASSUMED_ELASTICITY_SHIPPING * (shipping_reduction_pct / 100)
    if base["shipping_cost"] is not None:
        methodology["shipping"] = (
            f"Assumption-based ({ASSUMED_ELASTICITY_SHIPPING}x) for the effect on orders. "
            "The cost saving itself is computed from your real freight data.")
    else:
        methodology["shipping"] = (
            f"Assumption-based ({ASSUMED_ELASTICITY_SHIPPING}x) for the effect on orders. "
            "Your dataset has no shipping-cost data, so shipping savings are NOT "
            "included in the profit estimate.")

    # --- Ad-spend lever (input = extra total spend over the 30-day baseline) ---
    fit_a, reason_a = _try_learn_elasticity("ad_spend")
    if fit_a:
        order_lift_ad = _learned_lift(fit_a, ad_spend / base["days"])
        text = (f"Learned from {fit_a['n_days']} days of your own ad-spend history "
                f"(R\u00b2={fit_a['r2']}). Assumes your ad-spend column holds each day's total "
                f"spend, and spreads the input evenly over the {base['days']}-day baseline.")
        if fit_a["recent_level"] + ad_spend / base["days"] > fit_a["observed_max"]:
            text += (f" Warning: this goes beyond the highest daily spend in your history "
                     f"({fit_a['observed_max']:.1f}), so the estimate extrapolates.")
        methodology["ad_spend"] = text
    else:
        order_lift_ad = (ASSUMED_ELASTICITY_AD * np.log1p(ad_spend / base["revenue"])
                         if base["revenue"] else 0.0)
        methodology["ad_spend"] = (
            f"Assumption-based (diminishing-returns log curve, {ASSUMED_ELASTICITY_AD}x): "
            f"{reason_a}.")

    combined_lift = _combine_lifts([order_lift_discount, order_lift_shipping, order_lift_ad])
    capped = bool(combined_lift > MAX_COMBINED_LIFT)
    combined_lift = float(max(min(combined_lift, MAX_COMBINED_LIFT), -0.95))
    methodology["combination"] = (
        "Lever effects on orders are combined multiplicatively, (1+a)(1+b)(1+c)-1, "
        f"and capped at +{int(MAX_COMBINED_LIFT * 100)}%.")

    new_orders = base["orders"] * (1 + combined_lift)
    new_aov = base["aov"] * (1 - discount_pct / 100)
    new_revenue = new_orders * new_aov

    shipping_savings = (base["shipping_cost"] * shipping_reduction_pct / 100
                         if base["shipping_cost"] is not None else 0.0)
    gross_profit_baseline = base["revenue"] * margin_pct / 100
    gross_profit_new = new_revenue * margin_pct / 100
    profit_change = (gross_profit_new - gross_profit_baseline) + shipping_savings - ad_spend
    profit_change_pct = (profit_change / gross_profit_baseline * 100) if gross_profit_baseline else None

    revenue_change_pct = ((new_revenue - base["revenue"]) / base["revenue"] * 100
                           if base["revenue"] else 0.0)

    return {
        "inputs": {"ad_spend": ad_spend, "discount_pct": discount_pct,
                   "shipping_reduction_pct": shipping_reduction_pct, "margin_pct": margin_pct},
        "baseline_period_days": base["days"],
        "baseline": base,
        "projected": {
            "revenue": round(float(new_revenue), 2), "orders": int(round(new_orders)),
            "aov": round(float(new_aov), 2),
        },
        "estimated_change": {
            "revenue_pct": round(float(revenue_change_pct), 1),
            "orders_pct": round(float(combined_lift * 100), 1),
            "profit_pct": round(float(profit_change_pct), 1) if profit_change_pct is not None else None,
            "profit_absolute": round(float(profit_change), 2),
        },
        "methodology": methodology,
        "learned_from_data": {"discount": bool(fit_d), "ad_spend": bool(fit_a)},
        "lift_capped_at_200pct": capped,
        "disclaimer": (
            "This is a simulation based on the methodology described above, not a guaranteed "
            "outcome. Profit assumes the margin % you entered, since this dataset has no cost data."
        ),
    }
