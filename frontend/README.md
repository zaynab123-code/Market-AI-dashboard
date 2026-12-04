# MarketAI dashboard

React + Vite + Recharts. Needs the backend running (default `http://127.0.0.1:8000`).

```bash
npm install
npm run dev          # http://localhost:5173
```

## Settings (`.env`, optional; see `.env.example`)
* `VITE_API_URL`: where the backend lives.
* `VITE_CURRENCY`: symbol shown on money values. Default `R$` (the Brazilian demo data). Set it to match your own data.

## Pages
Overview · **Data** (upload your CSV, map columns, quality report, switch dataset) · Orders · Sales · Customers ·
Sellers · Payments · Shipping · Delivery · Forecasting (with a likely range) · Anomalies (with what drove each) ·
**What-if** · **Reports** (weekly summary, PDF download, email) · **AI Assistant** (ask any business question; each answer says which of your data it used, or that it's general guidance).
The header always shows which dataset you're looking at. Pages that need data your file doesn't have
(shipping, sellers, payments...) say so rather than showing nothing.

## Tests
```bash
npm test                    # UI tests (mocked network): upload flow, simulator, reports, forecast, anomalies...
npm run test:integration    # runs the real api.js against a REAL running backend (start it first)
```
`test:integration` uploads a small test file and then switches the backend back to the demo data.

## Not verified
The tests check behaviour, not appearance. Nobody has looked at these pages in a real browser yet, so
check the layout (especially on a phone-sized window) when you first run it.
