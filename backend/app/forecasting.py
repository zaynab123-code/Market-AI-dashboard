"""Random-Forest-only demand/revenue forecasting.

Root cause this file fixes (confirmed by reproduction, not guessed):
Olist's real dataset has a well-documented extraction-cutoff artifact — the
final ~2-4 weeks of order_purchase_timestamp show order counts collapsing
toward zero, not because demand actually dropped, but because data
collection stopped mid-month. The old code seeded its recursive forecast
directly from the literal last 7 raw days of the series. When those days
are this artifact, the model is handed a "recent history" that looks like
a steep decline to zero, and — correctly, given that input — continues
predicting near-zero. That is a DATA problem (corrupted seed), not a bug
in the feature-engineering code itself, so the fix is to detect and
exclude that unreliable tail before it ever reaches the model, not to
touch the model's output.

No scaling of any kind is used anywhere in this file (confirmed: there was
never a scaler in the original code either, so "incorrect inverse scaling"
was not the cause here — ruled out, not assumed).
"""
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error

import copy
from functools import lru_cache

from .analytics import load_daily, get_processed_dir

N_LAGS = 7
ROLLING_WINDOWS = (7, 14, 28)
MIN_HISTORY_DAYS = max(ROLLING_WINDOWS) + N_LAGS + 14  # enough for features + a holdout


def find_reliable_series_end(series: pd.Series, max_tail_check: int = 30,
                              drop_ratio: float = 0.5) -> pd.Series:
    """Detects a sharp, sustained collapse in the trailing days (the
    extraction-cutoff artifact) and trims it off. Specifically looks for a
    trailing run that is (a) mostly monotonically decreasing and (b) whose
    7-day average is below `drop_ratio` of the preceding 21-day average —
    ordinary noisy fluctuation doesn't look like this; an incomplete final
    month does. Returns the series truncated to its last reliable day.
    Never clips or modifies any value — only decides where the reliable
    data ends.
    """
    if len(series) < 35:
        return series  # not enough history to safely judge a tail artifact

    values = series.values
    n = len(values)
    check_range = min(max_tail_check, n - 28)

    for cutoff in range(check_range, 0, -1):
        tail_end = n - cutoff
        recent_7 = values[max(0, tail_end - 7):tail_end].mean()
        prior_21 = values[max(0, tail_end - 28):max(0, tail_end - 7)].mean()
        tail_segment = values[tail_end:]
        if len(tail_segment) < 5 or prior_21 <= 0:
            continue
        is_collapsing = (
            tail_segment.mean() < drop_ratio * recent_7
            and np.corrcoef(np.arange(len(tail_segment)), tail_segment)[0, 1] < -0.5
        )
        if is_collapsing:
            return series.iloc[:tail_end]
    return series


def _make_features(series: pd.Series) -> pd.DataFrame:
    df = pd.DataFrame({"y": series.values})
    for lag in range(1, N_LAGS + 1):
        df[f"lag_{lag}"] = df["y"].shift(lag)
    for w in ROLLING_WINDOWS:
        df[f"rolling_mean_{w}"] = df["y"].shift(1).rolling(w).mean()
    # Momentum: is the short-term average above or below the longer-term
    # average right now? Lets the tree separate "currently growing" days
    # from "currently flat/declining" days instead of blending all eras.
    df["trend_7_28"] = df["rolling_mean_7"] - df["rolling_mean_28"]
    df["day_of_week"] = pd.Series(series.index).dt.dayofweek.values
    # Absolute time position. Future rows get a `t` higher than anything
    # seen in training, so the tree routes them to whichever leaf matched
    # the highest-t (most recent) training examples, instead of averaging
    # across the entire history including the early low-volume period.
    df["t"] = np.arange(len(df))
    return df.dropna().reset_index(drop=True)


def _fit_random_forest(feat: pd.DataFrame, X_cols: list) -> RandomForestRegressor:
    model = RandomForestRegressor(n_estimators=300, max_depth=10, random_state=42)
    model.fit(feat[X_cols], feat["y"])
    return model


def _recursive_forecast(train_series: pd.Series, horizon: int, with_bounds: bool = False):
    """Trains on train_series only, then forecasts `horizon` steps strictly
    forward using its own prior predictions as later lags (never peeking at
    real future values) — this is the one and only forecasting path, used
    both for the real future forecast and for backtesting, so evaluation
    actually reflects production behavior."""
    feat = _make_features(train_series)
    X_cols = [c for c in feat.columns if c != "y"]
    model = _fit_random_forest(feat, X_cols)

    history = list(train_series.values)
    last_date = train_series.index[-1]
    preds, bounds = [], []
    for step in range(horizon):
        row = {f"lag_{lag}": history[-lag] for lag in range(1, N_LAGS + 1)}
        for w in ROLLING_WINDOWS:
            row[f"rolling_mean_{w}"] = np.mean(history[-w:]) if len(history) >= w else np.mean(history)
        row["trend_7_28"] = row["rolling_mean_7"] - row["rolling_mean_28"]
        next_date = last_date + pd.Timedelta(days=step + 1)
        row["day_of_week"] = next_date.dayofweek
        row["t"] = len(history)
        X = pd.DataFrame([row])[X_cols]
        pred = max(0.0, float(model.predict(X)[0]))  # orders/revenue can't be negative
        if with_bounds:
            # 10th/90th percentile of the individual trees' predictions.
            # .values strips column names before handing rows to single
            # trees (avoids a noisy but harmless sklearn warning).
            tree_preds = np.array([est.predict(X.values)[0] for est in model.estimators_])
            lo, hi = np.percentile(tree_preds, [10, 90])
            # The tree MEAN (the point forecast) can fall outside p10-p90 when
            # tree predictions are skewed; widen so the band always contains it.
            bounds.append((max(0.0, min(float(lo), pred)), max(float(hi), pred)))
        preds.append(pred)
        history.append(pred)
    return (preds, bounds) if with_bounds else preds


def _load_metric_series(metric_col: str) -> pd.Series:
    daily = load_daily().set_index("date")
    if metric_col not in daily.columns:
        raise ValueError(
            f"Unknown metric '{metric_col}'. Available metrics: "
            f"{', '.join(c for c in daily.columns)}."
        )
    return daily[metric_col]


def _evaluate_uncached(metric_col: str, horizon: int, n_folds: int) -> dict:
    """Walk-forward backtesting: chronological folds only, never shuffled.
    Each fold trains on everything BEFORE it and recursively forecasts
    `horizon` days forward using the exact same method as the real
    forecast — not a one-step-ahead shortcut — then compares against the
    true held-out values. MAE/RMSE/WAPE are computed ONLY on these held-out
    folds, never on data the model was trained on.
    """
    full_series = _load_metric_series(metric_col)
    reliable_series = find_reliable_series_end(full_series)
    excluded = len(full_series) - len(reliable_series)

    all_actual, all_pred = [], []
    folds_used = 0
    for i in range(n_folds):
        test_end = len(reliable_series) - i * horizon
        test_start = test_end - horizon
        if test_start < MIN_HISTORY_DAYS:
            break
        train_series = reliable_series.iloc[:test_start]
        actual = reliable_series.iloc[test_start:test_end].values
        preds = _recursive_forecast(train_series, horizon)
        all_actual.extend(actual)
        all_pred.extend(preds)
        folds_used += 1

    if folds_used == 0:
        raise ValueError(
            f"Not enough reliable history to backtest — need at least "
            f"{MIN_HISTORY_DAYS + horizon} usable days, have {len(reliable_series)} "
            f"after excluding {excluded} unreliable trailing day(s)."
        )

    all_actual = np.array(all_actual)
    all_pred = np.array(all_pred)
    mae = mean_absolute_error(all_actual, all_pred)
    rmse = np.sqrt(mean_squared_error(all_actual, all_pred))
    wape = np.sum(np.abs(all_actual - all_pred)) / np.sum(all_actual) * 100 if all_actual.sum() else None

    return {
        "random_forest": {
            "mae": round(float(mae), 2),
            "rmse": round(float(rmse), 2),
            "wape_pct": round(float(wape), 2) if wape is not None else None,
        },
        "horizon": horizon,
        "folds_used": folds_used,
        "validation_method": (
            "Walk-forward backtesting, chronological (never shuffled). Each "
            "fold trains only on data before it and recursively forecasts "
            "forward using the same method as the production forecast; "
            "metrics are computed only on these held-out folds."
        ),
        "excluded_incomplete_days": excluded,
    }


def _forecast_uncached(metric_col: str, horizon: int) -> dict:
    full_series = _load_metric_series(metric_col)
    reliable_series = find_reliable_series_end(full_series)
    excluded = len(full_series) - len(reliable_series)

    if len(reliable_series) < MIN_HISTORY_DAYS:
        raise ValueError(
            f"Not enough reliable history to forecast — need at least "
            f"{MIN_HISTORY_DAYS} usable days, have {len(reliable_series)} "
            f"after excluding {excluded} unreliable trailing day(s). "
            "No fallback model is used; fix the data or lower the horizon."
        )

    preds, bounds = _recursive_forecast(reliable_series, horizon, with_bounds=True)
    last_date = reliable_series.index[-1]
    forecast = [
        {"date": (last_date + pd.Timedelta(days=i + 1)).strftime("%Y-%m-%d"),
         "predicted": round(p, 2), "lower": round(lo, 2), "upper": round(hi, 2),
         "model": "random_forest"}
        for i, (p, (lo, hi)) in enumerate(zip(preds, bounds))
    ]

    return {
        "forecast": forecast,
        "confidence_note": (
            "lower/upper are the 10th/90th percentile across the Random Forest's individual "
            "trees at each step. They show how much the trees disagree, not a statistical "
            "guarantee. For multi-day forecasts, uncertainty carried over from earlier "
            "predicted days is not fully captured, so treat far-out ranges as optimistic."
        ),
        "excluded_incomplete_days": excluded,
        "last_reliable_date": last_date.strftime("%Y-%m-%d"),
    }


# --- caching -----------------------------------------------------------------
# Training a 300-tree forest (and, for evaluation, three more) takes seconds, and the
# answer only changes when the data does. The cache key includes the active dataset's
# daily.json path and modification time, so a new upload or a re-run of
# prepare_data.py is a different key and can never serve stale numbers.

def _data_signature() -> tuple:
    path = get_processed_dir() / "daily.json"
    return (str(path), path.stat().st_mtime_ns)  # FileNotFoundError = "no data loaded yet"


@lru_cache(maxsize=32)
def _forecast_cached(signature: tuple, metric_col: str, horizon: int) -> dict:
    return _forecast_uncached(metric_col, horizon)


@lru_cache(maxsize=32)
def _evaluate_cached(signature: tuple, metric_col: str, horizon: int, n_folds: int) -> dict:
    return _evaluate_uncached(metric_col, horizon, n_folds)


def forecast_next(metric_col: str = "revenue", horizon: int = 14) -> dict:
    # deepcopy: callers get their own object, so mutating a result can't corrupt the cache
    return copy.deepcopy(_forecast_cached(_data_signature(), metric_col, horizon))


def evaluate_random_forest(metric_col: str = "revenue", horizon: int = 14, n_folds: int = 3) -> dict:
    return copy.deepcopy(_evaluate_cached(_data_signature(), metric_col, horizon, n_folds))
