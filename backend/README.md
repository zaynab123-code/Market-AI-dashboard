# MarketAI backend

FastAPI + pandas + scikit-learn. Works on the built-in **Olist demo data** or on a **CSV you upload**.

## Setup

```bash
python -m venv venv
venv\Scripts\activate            # Windows   (macOS/Linux: source venv/bin/activate)
pip install -r requirements.txt
```

**Demo data (optional).** Put the Olist CSVs in `data/raw/` and run `python prepare_data.py`.
Required: `olist_orders_dataset.csv`, `olist_order_items_dataset.csv`, `olist_order_payments_dataset.csv`,
`olist_order_reviews_dataset.csv`, `olist_customers_dataset.csv`.
Optional (unlock category / seller pages): `olist_products_dataset.csv`, `olist_sellers_dataset.csv`,
`product_category_name_translation.csv`.

**Run it:**
```bash
uvicorn app.main:app --reload --port 8000
```
Interactive API docs: http://127.0.0.1:8000/docs

### Upgrading from an earlier version
1. `pip install -r requirements.txt` again. New dependencies: `pyarrow` (it was missing before: a fresh
   install crashed in `prepare_data.py`), `fpdf2`, `python-multipart`, `python-dotenv`.
2. Run `python prepare_data.py` **once more**. It now also writes `category_daily.parquet`, which the
   category-level anomaly explanations need.
3. Don't copy the zip's `data/` folder over yours: it's intentionally empty.

## Your own data (upload)
From the **Data** page (or the API): upload a CSV with one row per order, confirm which column is the date,
revenue and customer (optionally category, region, discount, ad spend, order ID), and the whole app switches to it.

* **Quality check first.** Reports negative values, missing/unparseable dates, duplicates, gaps in the date
  range, and too-short history. Bad rows are excluded and counted; nothing is silently dropped.
* **Mixed date formats** in one column are handled (`2024-01-06` and `2024-01-06 10:30:00`). Ambiguous
  `03/04/2024` is read month-first: use ISO dates (`2024-03-04`) when in doubt.
* **Numbers** like `$1,234.50` parse; ambiguous ones like `12,50` are rejected rather than guessed.
* **Missing things are missing, not faked.** A generic file has no shipping cost, sellers, payment type,
  review scores or delivery dates, so those pages say so instead of showing invented numbers.
* Each upload replaces the previous one atomically, and a failed upload leaves the previous one untouched.
* Limit: 25 MB per file. A 150,000-row file processes in about 3 seconds.

## What's in it
| Area | Endpoints |
|---|---|
| Data | `POST /upload`, `GET /dataset/active`, `POST /dataset/activate` |
| Analytics | `/analytics/summary \| daily \| weekly \| monthly \| regions \| categories \| sellers \| order-status \| payments \| reviews \| delivery \| shipping` |
| Orders | `GET /orders` (search, filters, pagination), `GET /orders/{id}` |
| Customers | `GET /segments` (RFM + KMeans), `GET /customers/churn-risk` |
| Forecast | `POST /forecast` (Random Forest, with a likely range per day), `GET /forecast/evaluate` |
| Anomalies | `GET /anomalies`: what's unusual, and which region/category moved most |
| What-if | `POST /simulation` |
| Reports | `GET /reports/weekly`, `/reports/weekly/pdf`, `POST /reports/weekly/email`, `GET /reports/schedule` |
| AI assistant | `POST /ai/chat`, `GET /ai/status` (and the older `POST /ai/query`, which answers a fixed set of data questions) |

### How the main models work, and their limits
* **Forecast**: Random Forest only. Walk-forward backtesting (chronological, never shuffled) gives MAE / RMSE / WAPE.
  The **likely range** is the 10th–90th percentile across the forest's individual trees: it shows how much the trees
  disagree, *not* a statistical guarantee, and for multi-day forecasts it ignores uncertainty carried over from earlier
  predicted days, so far-out ranges are optimistic. Up to 180 days. Results are cached per dataset version.
  Trailing days that collapse sharply (e.g. an incomplete final month in an export) are excluded from the forecast
  seed and the API says so (`excluded_incomplete_days`).
* **Anomaly explanations**: for each unusual day, the region and the category whose revenue differed most from their own
  typical day. This shows *where* the change was, not proof of *why*. Needs a region / category column.
* **What-if simulator**: if your file has discount or ad-spend columns **and** they show a real relationship with daily
  orders (R² ≥ 0.1, ≥ 14 days), it fits a simple linear model to *your* history and says so. Otherwise it uses clearly
  labeled assumption constants and says exactly why it couldn't learn. Inputs are *changes* from today (discount = extra
  percentage points). It warns when a scenario goes beyond what your history covers. Profit needs the margin you enter:
  sales data has no costs. It's a simulation, not a forecast.
* **Churn risk**: a transparent percentile score from recency / frequency / spend, *not* a trained classifier, because the
  data contains no churn outcomes to train on.

## AI assistant (general business advice + your data)
Ask anything about running a business: pricing, marketing, strategy, customers, forecasts, even drafting an email.
It answers from general business knowledge even with no file uploaded, and uses your data when you have some.

**Turn it on:** copy `.env.example` to `.env`, set `ANTHROPIC_API_KEY`, restart the server. Without a key it still
answers questions about your numbers (highest revenue day, top categories...) and tells you plainly that general
advice needs a key. Optional: `MARKETAI_LLM_MODEL` to choose the model; `AI_RATE_LIMIT_PER_MINUTE` (default 20).

**What the model sees.** Your question, the recent conversation (up to 12 earlier turns), and a *compact summary
computed by this server*: headline numbers, last 7 days vs the 7 before, recent months, top categories / regions /
sellers, payments, delivery, recent anomalies, and (only when the question is about customers or the future)
customer risk and a short forecast. **No raw rows, order IDs or customer IDs are ever sent.** The summary also lists
what your dataset *doesn't* have, so the assistant can say what's missing instead of guessing.

**Rules it follows** (they live in `app/assistant.py`): state a metric as fact only if it's in the summary; label
anything else as an assumption or general advice; treat forecasts and risk scores as estimates; use the right
currency; never invent numbers. Names from your uploaded file (categories, regions...) are sanitized and treated as
data, never as instructions.

**Costs and limits.** Each question is one paid call to your Anthropic account. A per-client rate limit protects your
credits, and a question may be up to 6,000 characters. The answer can only be as good as the data summary it's given.

## Weekly report: PDF, email, automatic sending
`GET /reports/weekly/pdf` always works. To **email** it, copy `.env.example` to `.env` and fill in the SMTP settings.
For **automatic** weekly sending also set `WEEKLY_REPORT_AUTO=1`. It runs inside the API process, so:
* it only fires while the server is running, and the server must use a **single worker**;
* a failed send is retried on the next hourly check (it doesn't skip the week).
For anything fancier, point cron / Task Scheduler at `POST /reports/weekly/email`.
*Real SMTP delivery depends on your mail provider and credentials; the scheduling logic is tested with a mocked mail server.*
*Likewise the assistant's model calls are tested with a mocked model; whether your key and chosen model work together is confirmed the first time you ask a question.*

## Tests
```bash
pytest
```
Runs against your built demo data (so run `prepare_data.py` first). Tests that upload files use a throwaway temp
folder, so running them can **never overwrite a dataset you uploaded**.

## Environment variables (`.env`)
See `.env.example`: `ANTHROPIC_API_KEY` (turns on the AI assistant), `MARKETAI_LLM_MODEL`, `AI_RATE_LIMIT_PER_MINUTE`,
`SMTP_*` + `REPORT_EMAIL_TO` (email), `WEEKLY_REPORT_AUTO` (automatic weekly email). Copying the file unedited is safe:
every optional line is commented out.
