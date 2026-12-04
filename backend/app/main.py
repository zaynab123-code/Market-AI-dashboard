import asyncio
from contextlib import asynccontextmanager

from typing import Literal

from fastapi import FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

from . import analytics
from . import assistant, llm
from .custom_data import inspect_csv, process_upload
from .simulation import run_simulation, DEFAULT_MARGIN_PCT
from .reports import (build_weekly_report, render_weekly_report_pdf, send_weekly_report_email,
                      schedule_status, weekly_report_scheduler)
from .forecasting import forecast_next, evaluate_random_forest
from .churn import top_at_risk
from .anomaly import detect_anomalies
from .segmentation import segment_customers
from .ai_assistant import answer_question

MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # reject absurdly large uploads instead of loading them


def _load_env(path=None):
    """Loads backend/.env into the environment. Without this, settings in
    that file (SMTP, ANTHROPIC_API_KEY, WEEKLY_REPORT_AUTO) are never seen,
    because every setting is read from real environment variables.
    Variables already set in the real environment win over the file."""
    import logging
    from pathlib import Path
    try:
        from dotenv import load_dotenv
    except ImportError:
        logging.getLogger("marketai").warning(
            "python-dotenv isn't installed, so backend/.env is being ignored. "
            "Run: pip install -r requirements.txt")
        return
    load_dotenv(path or Path(__file__).parent.parent / ".env")


_load_env()


@asynccontextmanager
async def lifespan(_app):
    # Opt-in automatic weekly email. The loop is a harmless no-op unless
    # WEEKLY_REPORT_AUTO=1 (see reports.py for its limits).
    task = asyncio.create_task(weekly_report_scheduler())
    yield
    task.cancel()


app = FastAPI(title="MarketAI API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten before deploying anywhere real
    allow_methods=["*"],
    allow_headers=["*"],
    # Browsers hide most response headers from cross-origin pages unless exposed;
    # the PDF download reads its filename from this one.
    expose_headers=["Content-Disposition"],
)


def _not_available(feature: str, olist_message: str) -> HTTPException:
    """Same 404, but with wording that fits whichever dataset is active -
    a client who uploaded their own CSV must never be told to go fix
    Olist files they've never heard of."""
    if analytics.get_active_dataset() == "custom":
        return HTTPException(
            404, f"{feature} isn't available for your uploaded dataset, because the file "
                 "has no matching column. Switch back to the demo dataset, or upload a "
                 "file that includes it.")
    return HTTPException(404, olist_message)


@app.get("/health")
def health():
    return {"status": "ok"}


# ------------------------------------------------------------------ datasets
class DatasetSwitch(BaseModel):
    name: str


@app.get("/dataset/active")
def get_active_dataset():
    return {
        "active": analytics.get_active_dataset(),
        "custom_dataset_available": analytics.custom_dataset_exists(),
        "demo_dataset_available": analytics.olist_dataset_exists(),
    }


@app.post("/dataset/activate")
def post_activate_dataset(req: DatasetSwitch):
    try:
        analytics.set_active_dataset(req.name)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"active": analytics.get_active_dataset()}


@app.post("/upload")
def post_upload(
    file: UploadFile = File(...),
    date_col: str = Form(None), revenue_col: str = Form(None), customer_col: str = Form(None),
    order_id_col: str = Form(None), category_col: str = Form(None), discount_col: str = Form(None),
    ad_spend_col: str = Form(None), region_col: str = Form(None),
):
    """Step 1 (no column fields): inspect the file and suggest a column mapping.
    Step 2 (with date/revenue/customer columns): quality-check, build, and activate it.
    A plain `def` so FastAPI runs the heavy work in a threadpool, not on the event loop."""
    contents = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"File is too large (limit {MAX_UPLOAD_BYTES // (1024 * 1024)} MB).")
    try:
        if not (date_col or revenue_col or customer_col):
            return inspect_csv(contents)
        return process_upload(contents, {
            "date_col": date_col, "revenue_col": revenue_col, "customer_col": customer_col,
            "order_id_col": order_id_col, "category_col": category_col,
            "discount_col": discount_col, "ad_spend_col": ad_spend_col, "region_col": region_col,
        })
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/analytics/summary")
def get_summary():
    try:
        return analytics.load_summary()
    except FileNotFoundError:
        raise HTTPException(404, "No processed data found. Run prepare_data.py first.")


@app.get("/analytics/daily")
def get_daily():
    df = analytics.load_daily()
    df["date"] = df["date"].dt.strftime("%Y-%m-%d")
    return df.to_dict(orient="records")


@app.get("/analytics/weekly")
def get_weekly():
    df = analytics.load_weekly()
    df["week_start"] = df["week_start"].dt.strftime("%Y-%m-%d")
    return df.to_dict(orient="records")


@app.get("/analytics/monthly")
def get_monthly():
    df = analytics.load_monthly()
    df["month_start"] = df["month_start"].dt.strftime("%Y-%m-%d")
    return df.to_dict(orient="records")


@app.get("/analytics/regions")
def get_regions():
    return analytics.load_regions().to_dict(orient="records")


@app.get("/analytics/categories")
def get_categories():
    data = analytics.load_json_or_none("categories.json")
    if data is None:
        raise _not_available("Category breakdown", "Category analytics unavailable — "
                             "olist_products_dataset.csv wasn't found when "
                             "prepare_data.py ran. Add it to data/raw/ and re-run.")
    return data


@app.get("/analytics/sellers")
def get_sellers():
    data = analytics.load_json_or_none("sellers.json")
    if data is None:
        raise _not_available("Seller analytics", "Seller analytics unavailable — "
                             "olist_sellers_dataset.csv wasn't found when "
                             "prepare_data.py ran. Add it to data/raw/ and re-run.")
    return data


@app.get("/analytics/order-status")
def get_order_status():
    data = analytics.load_json_or_none("order_status.json")
    if data is None:
        raise _not_available("Order status", "Run prepare_data.py first.")
    return data


@app.get("/analytics/payments")
def get_payments():
    data = analytics.load_json_or_none("payments.json")
    if data is None:
        raise _not_available("Payment analytics", "Run prepare_data.py first.")
    return data


@app.get("/analytics/reviews")
def get_reviews():
    data = analytics.load_json_or_none("reviews.json")
    if data is None:
        raise _not_available("Review analytics", "Run prepare_data.py first.")
    return data


@app.get("/analytics/delivery")
def get_delivery():
    data = analytics.load_json_or_none("delivery.json")
    if data is None:
        raise _not_available("Delivery analytics", "Run prepare_data.py first.")
    return data


@app.get("/analytics/shipping")
def get_shipping():
    """Delivery cost/performance by state — never a flat assumed rate,
    computed from each order's actual freight_value and delivery dates."""
    try:
        return analytics.load_shipping().to_dict(orient="records")
    except FileNotFoundError:
        raise _not_available("Shipping analytics", "Run prepare_data.py first.")


@app.get("/orders")
def get_orders(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    search: str = Query("", max_length=100),
    status: str = "",
    state: str = "",
    sort_by: Literal["order_date", "revenue", "freight_cost", "delivery_days", "review_score",
                     "order_status", "customer_state"] = "order_date",
    sort_dir: Literal["asc", "desc"] = "desc",
):
    return analytics.list_orders(page, page_size, search, status, state, sort_by, sort_dir)


@app.get("/orders/{order_id}")
def get_order_detail(order_id: str):
    order = analytics.get_order(order_id)
    if order is None:
        raise HTTPException(404, f"No order found with id '{order_id}'.")
    return order


MAX_FORECAST_DAYS = 180   # each forecast day is one pass through a 300-tree forest


class ForecastRequest(BaseModel):
    metric: str = "revenue"
    horizon: int = Field(14, ge=1, le=MAX_FORECAST_DAYS)


@app.post("/forecast")
def post_forecast(req: ForecastRequest):
    try:
        return forecast_next(req.metric, req.horizon)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/forecast/evaluate")
def get_forecast_evaluation(metric: str = "revenue", horizon: int = Query(14, ge=1, le=MAX_FORECAST_DAYS)):
    try:
        return evaluate_random_forest(metric, horizon)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/anomalies")
def get_anomalies():
    return {"anomalies": detect_anomalies()}


@app.get("/segments")
def get_segments():
    try:
        return segment_customers()
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/customers/churn-risk")
def get_churn_risk(limit: int = Query(20, ge=1, le=500)):
    try:
        return top_at_risk(limit)
    except ValueError as e:
        raise HTTPException(400, str(e))


# ---------------------------------------------------------------- simulation
class SimulationRequest(BaseModel):
    ad_spend: float = 0.0
    discount_pct: float = 0.0
    shipping_reduction_pct: float = 0.0
    margin_pct: float = DEFAULT_MARGIN_PCT


@app.post("/simulation")
def post_simulation(req: SimulationRequest):
    try:
        return run_simulation(req.ad_spend, req.discount_pct, req.shipping_reduction_pct, req.margin_pct)
    except FileNotFoundError:
        raise HTTPException(404, "No data loaded yet. Upload a file or run prepare_data.py first.")
    except ValueError as e:
        raise HTTPException(400, str(e))


# ------------------------------------------------------------------- reports
def _report_or_error() -> dict:
    try:
        return build_weekly_report()
    except FileNotFoundError:
        raise HTTPException(404, "No data loaded yet. Upload a file or run prepare_data.py first.")
    except ValueError as e:
        raise HTTPException(400, f"Couldn't build the report: {e}")


@app.get("/reports/weekly")
def get_weekly_report():
    return _report_or_error()


@app.get("/reports/weekly/pdf")
def get_weekly_report_pdf():
    report = _report_or_error()
    try:
        pdf = render_weekly_report_pdf(report)
    except Exception as e:  # a rendering bug must say so, not return a blank 500
        raise HTTPException(500, f"Couldn't render the PDF: {e}")
    name = f"marketai_weekly_report_{report['generated_at'][:10]}.pdf"
    return Response(content=pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


@app.get("/reports/schedule")
def get_report_schedule():
    """Whether automatic weekly emailing is on, configured, and when it last/next runs."""
    return schedule_status()


@app.post("/reports/weekly/email")
def post_weekly_report_email():
    report = _report_or_error()
    try:
        return send_weekly_report_email(report, render_weekly_report_pdf(report))
    except ValueError as e:        # not configured
        raise HTTPException(400, str(e))
    except Exception as e:         # SMTP / network problems
        raise HTTPException(502, f"Couldn't send the email: {e}")


# ---------------------------------------------------------------- AI assistant
class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    message: str = Field(max_length=assistant.MAX_MESSAGE_CHARS)
    history: list[ChatTurn] = Field(default_factory=list, max_length=assistant.MAX_HISTORY_ITEMS)

    @field_validator("message")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("message can't be empty")
        return v


def _rate_limit_from_env() -> int:
    """Empty or invalid values (e.g. a copied .env.example) fall back to the default
    instead of crashing the server at startup."""
    import os
    try:
        return max(1, int(os.environ.get("AI_RATE_LIMIT_PER_MINUTE") or 20))
    except ValueError:
        return 20


_chat_limiter = assistant.RateLimiter(per_minute=_rate_limit_from_env())


@app.get("/ai/status")
def get_ai_status():
    """Whether a language model is configured, so the UI can say so up front."""
    return llm.llm_status()


@app.post("/ai/chat")
def post_ai_chat(req: ChatRequest, request: Request):
    if not _chat_limiter.allow(request.client.host if request.client else "unknown"):
        raise HTTPException(429, "Too many questions in a minute. Please wait a little and try again.")
    try:
        return assistant.chat(req.message, [t.model_dump() for t in req.history])
    except llm.LLMError as e:
        raise HTTPException(e.status, str(e))


class AiQuery(BaseModel):
    question: str


@app.post("/ai/query")
def post_ai_query(req: AiQuery):
    return answer_question(req.question)
