import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mockFetch, status, json } from "./helpers";

import { fmtRating, fmtDays, fmtSignedPct, fmtMoney } from "../src/utils/format";
import { api, errorMessage, downloadWeeklyReportPdf } from "../src/services/api";
import Sidebar from "../src/components/Sidebar";
import Overview from "../src/pages/Overview";
import DataUpload from "../src/pages/DataUpload";
import WhatIf from "../src/pages/WhatIf";
import Reports from "../src/pages/Reports";
import Anomalies, { DriverNote } from "../src/pages/Anomalies";
import ForecastChart from "../src/components/charts/ForecastChart";
import AIAssistant from "../src/components/AIAssistant";
import App from "../src/App";

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});   // recharts' zero-size warnings in jsdom
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

// ------------------------------------------------------------------ helpers
describe("formatting", () => {
  it("never prints null/undefined into the UI", () => {
    expect(fmtRating(null)).toBe("N/A");
    expect(fmtRating(4.12)).toBe("4.12 / 5");
    expect(fmtDays(null)).toBe("N/A");
    expect(fmtDays(12.5)).toBe("12.5d");
    expect(fmtSignedPct(null)).toBe("N/A");
    expect(fmtSignedPct(9.9)).toBe("+9.9%");
    expect(fmtSignedPct(-3)).toBe("-3%");
    expect(fmtMoney(undefined)).toBe("N/A");
  });
});

describe("error messages", () => {
  it("turns FastAPI validation arrays into readable text instead of [object Object]", () => {
    const body = { detail: [{ msg: "Input should be a valid number" }, { msg: "Field required" }] };
    expect(errorMessage(body, { status: 422, statusText: "x" })).toBe("Input should be a valid number; Field required");
    expect(errorMessage({ detail: "Nope" }, { status: 400, statusText: "x" })).toBe("Nope");
    expect(errorMessage({}, { status: 500, statusText: "Server Error" })).toBe("500 Server Error");
  });
});

describe("upload client", () => {
  it("refuses to send an incomplete mapping (the server would silently treat it as a preview request)", async () => {
    const calls = mockFetch({});
    await expect(api.uploadProcess(new File(["x"], "a.csv"), { date_col: "d", revenue_col: "", customer_col: "c" }))
      .rejects.toThrow("Choose the date, revenue and customer columns first.");
    expect(calls).toHaveLength(0);
  });
});

describe("navigation", () => {
  it("offers the new pages", () => {
    render(<Sidebar active="overview" onNavigate={() => {}} open={false} onClose={() => {}} />);
    for (const label of ["Data", "What-if", "Reports", "Forecasting", "Anomalies"]) {
      expect(screen.getByRole("button", { name: new RegExp(label) })).toBeInTheDocument();
    }
  });
});

describe("Overview with an uploaded dataset", () => {
  it("shows N/A (not 'null / 5' or 'nulld') for ratings and delivery a generic file doesn't have", async () => {
    mockFetch({ "GET /analytics/summary": {
      total_revenue: 5000, total_orders: 90, avg_order_value: 55.5, avg_rating: null,
      avg_delivery_days: null, unique_customers: 30, repeat_customer_rate_pct: 40,
      date_range: { start: "2024-01-01", end: "2024-03-30" } } });
    render(<Overview />);
    await screen.findByText("Avg rating");
    expect((await screen.findAllByText("N/A")).length).toBeGreaterThanOrEqual(2);
    expect(document.body.textContent).not.toMatch(/null|undefined|NaN/);
  });
});

describe("App shell", () => {
  it("shows which dataset is active, and 'Backend offline' honestly when the API is down", async () => {
    mockFetch({
      "GET /health": { status: "ok" },
      "GET /dataset/active": { active: "custom", custom_dataset_available: true, demo_dataset_available: true },
    });
    const { unmount } = render(<App />);
    expect(await screen.findByText("Your uploaded data")).toBeInTheDocument();
    expect(screen.getByText("Live data")).toBeInTheDocument();
    unmount();

    mockFetch({});   // everything 404s, including /health
    render(<App />);
    expect(await screen.findByText("Backend offline")).toBeInTheDocument();
  });
});

// -------------------------------------------------------------- Data upload
const INSPECT = {
  columns: ["order_date", "order_total", "customer_email", "product_category"],
  preview: [{ order_date: "2024-01-01", order_total: 10, customer_email: "a@x.com", product_category: "Shoes" }],
  suggested_mapping: { date_col: "order_date", revenue_col: "order_total", customer_col: "customer_email",
    order_id_col: null, category_col: "product_category", discount_col: null, ad_spend_col: null, region_col: null },
};
const PROCESSED = {
  quality_report: { row_count: 91, duplicate_rows: 1, negative_revenue_rows: 1, missing_date_rows: 0,
    missing_revenue_rows: 0, date_span_days: 90, missing_dates_in_range: 2,
    issues: ["1 row(s) have negative revenue — excluded before computing analytics.", "2 date(s) within the range have no rows at all (gaps in coverage)."],
    is_clean: false },
  rows_used: 90, rows_dropped: 1, summary: {}, category_breakdown_available: true,
  region_breakdown_available: false, simulator_can_learn_from_your_data: false,
  unavailable_features: ["shipping cost analytics (no freight/shipping-cost column)"], active_dataset: "custom",
};
const csv = () => new File(["order_date,order_total\n2024-01-01,10\n"], "orders.csv", { type: "text/csv" });

describe("Data page", () => {
  it("walks through choose file → check mapping → analyze → quality report", async () => {
    const onChanged = vi.fn();
    const calls = mockFetch({
      "GET /dataset/active": { active: "olist", custom_dataset_available: false, demo_dataset_available: true },
      "POST /upload": ({ init }) => (init.body.get("date_col") ? PROCESSED : INSPECT),
    });
    render(<DataUpload onDatasetChanged={onChanged} />);
    const user = userEvent.setup();

    await user.upload(await screen.findByLabelText("Choose a CSV file"), csv());
    // mapping pre-filled from the backend's suggestion
    expect(await screen.findByLabelText(/^Date/)).toHaveValue("order_date");
    expect(screen.getByLabelText(/^Revenue/)).toHaveValue("order_total");
    expect(screen.getByLabelText(/^Product category/)).toHaveValue("product_category");

    await user.click(screen.getByRole("button", { name: "Check quality & analyze" }));
    expect(await screen.findByText(/2 things worth knowing/)).toBeInTheDocument();
    expect(screen.getByText(/negative revenue/)).toBeInTheDocument();
    expect(screen.getByText(/gaps in coverage/)).toBeInTheDocument();
    expect(screen.getByText(/Not available with this file/)).toBeInTheDocument();
    expect(screen.getByText(/shipping cost analytics/)).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalled();

    // the second request carried the file AND exactly the mapping the user confirmed
    const processCall = calls.filter((c) => c.method === "POST").at(-1);
    expect(processCall.init.body.get("file").name).toBe("orders.csv");
    expect(processCall.init.body.get("date_col")).toBe("order_date");
    expect(processCall.init.body.get("customer_col")).toBe("customer_email");
    expect(processCall.init.body.get("category_col")).toBe("product_category");
    expect(processCall.init.body.has("discount_col")).toBe(false);   // unmapped optional fields aren't sent
  });

  it("won't let you analyze until the required columns are chosen", async () => {
    mockFetch({
      "GET /dataset/active": { active: "olist", custom_dataset_available: false, demo_dataset_available: true },
      "POST /upload": { ...INSPECT, suggested_mapping: { ...INSPECT.suggested_mapping, revenue_col: null } },
    });
    render(<DataUpload />);
    const user = userEvent.setup();
    await user.upload(await screen.findByLabelText("Choose a CSV file"), csv());
    const button = await screen.findByRole("button", { name: "Check quality & analyze" });
    expect(button).toBeDisabled();
    await user.selectOptions(screen.getByLabelText(/^Revenue/), "order_total");
    expect(button).toBeEnabled();
  });

  it("shows the backend's reason when a file can't be used", async () => {
    mockFetch({
      "GET /dataset/active": { active: "olist", custom_dataset_available: false, demo_dataset_available: true },
      "POST /upload": status(400, { detail: "Couldn't read this as a CSV: bad bytes" }),
    });
    render(<DataUpload />);
    await userEvent.setup().upload(await screen.findByLabelText("Choose a CSV file"), csv());
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't read this as a CSV");
  });

  it("only offers a switch to uploaded data once something was uploaded", async () => {
    mockFetch({ "GET /dataset/active": { active: "olist", custom_dataset_available: false, demo_dataset_available: true } });
    render(<DataUpload />);
    const custom = await screen.findByRole("button", { name: /Your uploaded data/ });
    expect(custom).toBeDisabled();
    expect(within(custom).getByText("Nothing uploaded yet")).toBeInTheDocument();
  });

  it("switches datasets and tells the app to refresh", async () => {
    const onChanged = vi.fn();
    const calls = mockFetch({
      "GET /dataset/active": { active: "olist", custom_dataset_available: true, demo_dataset_available: true },
      "POST /dataset/activate": { active: "custom" },
    });
    render(<DataUpload onDatasetChanged={onChanged} />);
    await userEvent.setup().click(await screen.findByRole("button", { name: /Your uploaded data/ }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(JSON.parse(calls.find((c) => c.url === "/dataset/activate").init.body)).toEqual({ name: "custom" });
  });
});

// ------------------------------------------------------------------ What-if
const SIM = (learned) => ({
  inputs: {}, baseline_period_days: 30,
  baseline: { days: 30, revenue: 1000, orders: 10, aov: 100, shipping_cost: null },
  projected: { revenue: 1100, orders: 12, aov: 91 },
  estimated_change: { revenue_pct: 10, orders_pct: 20, profit_pct: -4.5, profit_absolute: -45 },
  methodology: { discount: learned ? "Learned from 120 days of your own discount history (R²=0.7)." : "Assumption-based (1.5x): no discount column was mapped in your upload.",
    shipping: "Assumption-based (0.5x).", ad_spend: "Assumption-based (diminishing-returns log curve, 0.3x): no ad-spend column was mapped in your upload.",
    combination: "Lever effects on orders are combined multiplicatively." },
  learned_from_data: { discount: learned, ad_spend: false }, lift_capped_at_200pct: false,
  disclaimer: "This is a simulation, not a guaranteed outcome.",
});

describe("What-if page", () => {
  it("sends the chosen levers and labels each result as learned vs assumed", async () => {
    const calls = mockFetch({ "POST /simulation": SIM(true) });
    render(<WhatIf />);
    const user = userEvent.setup();
    const ad = screen.getByLabelText(/Extra ad spend/);
    await user.clear(ad); await user.type(ad, "500");
    await user.click(screen.getByRole("button", { name: "Run simulation" }));

    expect(await screen.findByText("Simulation / estimate. Not a guaranteed result.")).toBeInTheDocument();
    expect(screen.getByText("+10%")).toBeInTheDocument();      // revenue
    expect(screen.getByText("+20%")).toBeInTheDocument();      // orders
    expect(screen.getByText("-4.5%")).toBeInTheDocument();     // profit
    expect(screen.getByText("Learned from your data")).toBeInTheDocument();
    expect(screen.getAllByText("Assumption").length).toBe(2);  // shipping + ad spend
    expect(screen.getByText(/R²=0.7/)).toBeInTheDocument();

    expect(JSON.parse(calls.find((c) => c.url === "/simulation").init.body))
      .toEqual({ discount_pct: 0, shipping_reduction_pct: 0, ad_spend: 500, margin_pct: 20 });
  });

  it("labels everything as an assumption when nothing could be learned, and says why", async () => {
    mockFetch({ "POST /simulation": SIM(false) });
    render(<WhatIf />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Run simulation" }));
    await screen.findByText(/How this was calculated/);
    expect(screen.queryByText("Learned from your data")).not.toBeInTheDocument();
    expect(screen.getByText(/no discount column was mapped/)).toBeInTheDocument();
  });

  it("shows a readable message for both our errors and FastAPI validation errors", async () => {
    mockFetch({ "POST /simulation": status(400, { detail: "discount_pct must be between 0 and 90." }) });
    const { unmount } = render(<WhatIf />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Run simulation" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("discount_pct must be between 0 and 90.");
    unmount();

    mockFetch({ "POST /simulation": status(422, { detail: [{ msg: "Input should be a valid number" }] }) });
    render(<WhatIf />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Run simulation" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Input should be a valid number");
    expect(document.body.textContent).not.toContain("[object Object]");
  });
});

// ------------------------------------------------------------------ Reports
const REPORT = {
  generated_at: "2026-10-01T10:00:00+00:00", period_days: 7,
  kpi_changes: { revenue_pct: 9.93, orders_pct: -4.2, avg_order_value_pct: 3.1 },
  key_insights: [{ text: "Revenue is up 9.93% vs the prior 7 days.", grounded_on: "analytics.metric_change(revenue, 7)" }],
  recommended_actions: [{ text: "Investigate delivery delays in SP.", reason: "53.97% late-delivery rate." }],
};
const SCHEDULE_OFF = { auto_enabled: false, email_configured: false,
  missing_email_settings: ["SMTP_HOST", "SMTP_PASSWORD"], last_sent: null, next_due: null };

describe("Reports page", () => {
  it("shows KPIs, insights, actions, and explains why automatic email is off", async () => {
    mockFetch({ "GET /reports/weekly": REPORT, "GET /reports/schedule": SCHEDULE_OFF });
    render(<Reports />);
    expect(await screen.findByText("Revenue is up 9.93% vs the prior 7 days.")).toBeInTheDocument();
    expect(screen.getByText("+9.93%")).toBeInTheDocument();
    expect(screen.getByText("-4.2%")).toBeInTheDocument();
    expect(screen.getByText("Investigate delivery delays in SP.")).toBeInTheDocument();
    expect(await screen.findByText(/Missing in backend\/.env: SMTP_HOST, SMTP_PASSWORD/)).toBeInTheDocument();
    expect(screen.getByText(/WEEKLY_REPORT_AUTO=1/)).toBeInTheDocument();
  });

  it("reports an email failure with the backend's reason, and success with the recipient", async () => {
    let fail = true;
    mockFetch({
      "GET /reports/weekly": REPORT, "GET /reports/schedule": SCHEDULE_OFF,
      "POST /reports/weekly/email": () => fail
        ? status(400, { detail: "Email isn't configured — missing env var(s): SMTP_HOST." })
        : { sent_to: "boss@example.com", sent_at: "x" },
    });
    render(<Reports />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Email me this report" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Email isn't configured");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Email me this report" }));
    expect(await screen.findByText("Report emailed to boss@example.com.")).toBeInTheDocument();
  });

  it("shows when automatic sending is on", async () => {
    mockFetch({ "GET /reports/weekly": REPORT, "GET /reports/schedule":
      { ...SCHEDULE_OFF, auto_enabled: true, email_configured: true, missing_email_settings: [], last_sent: "2026-10-01T09:00:00+00:00" } });
    render(<Reports />);
    expect(await screen.findByText(/emailed every 7 days/)).toBeInTheDocument();
  });

  it("downloads the PDF using the filename the server sent, and surfaces download errors", async () => {
    const clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () { clicked.push(this.download); });
    URL.createObjectURL = vi.fn(() => "blob:x"); URL.revokeObjectURL = vi.fn();
    mockFetch({ "GET /reports/weekly/pdf": new Response(new Blob(["%PDF-1.3"]),
      { status: 200, headers: { "Content-Disposition": 'attachment; filename="marketai_weekly_report_2026-10-01.pdf"' } }) });
    await downloadWeeklyReportPdf();
    expect(clicked).toEqual(["marketai_weekly_report_2026-10-01.pdf"]);

    mockFetch({ "GET /reports/weekly/pdf": status(500, { detail: "Couldn't render the PDF: boom" }) });
    await expect(downloadWeeklyReportPdf()).rejects.toThrow("Couldn't render the PDF: boom");
  });
});

// ---------------------------------------------------------------- Anomalies
const ANOMALY = (driver, drivers) => ({ date: "2024-03-01", metric: "revenue", observed: 2443.8, expected: 700,
  deviation_pct: 255.8, orders: 52, zscore: 4.1, direction: "above", severity: "high", driver, drivers });
const REGION = { dimension: "region", name: "South", revenue_that_day: 2114.9, typical_daily_revenue: 200, contribution: 1914.9 };
const CATEGORY = { dimension: "category", name: "Toys", revenue_that_day: 2443.8, typical_daily_revenue: 219.4, contribution: 2224.4 };

describe("Anomaly explanations", () => {
  it("names what moved most, mentions the other dimension, and doesn't over-claim", () => {
    render(<DriverNote anomaly={ANOMALY(CATEGORY, { region: REGION, category: CATEGORY })} />);
    expect(screen.getByText("Toys")).toBeInTheDocument();
    expect(screen.getByText(/Also notable/)).toHaveTextContent("region South");
    expect(screen.getByText(/not proof of why it happened/)).toBeInTheDocument();
  });

  it("says plainly when no breakdown is possible", () => {
    render(<DriverNote anomaly={ANOMALY(null, { region: null, category: null })} />);
    expect(screen.getByText(/no region or category column/)).toBeInTheDocument();
  });

  it("renders on the page", async () => {
    mockFetch({ "GET /anomalies": { anomalies: [ANOMALY(REGION, { region: REGION, category: null })] } });
    render(<Anomalies />);
    expect(await screen.findByText("high severity")).toBeInTheDocument();
    expect(screen.getByText("What moved most:")).toBeInTheDocument();
  });
});

// ----------------------------------------------------------------- Forecast
const FORECAST = { forecast: [
  { date: "2024-04-01", predicted: 230, lower: 200, upper: 300, model: "random_forest" },
  { date: "2024-04-02", predicted: 240, lower: 190, upper: 320, model: "random_forest" } ],
  confidence_note: "lower/upper are the 10th/90th percentile across the trees; not a statistical guarantee.",
  excluded_incomplete_days: 0, last_reliable_date: "2024-03-31" };
const HISTORY = Array.from({ length: 50 }, (_, i) => ({ date: `2024-02-${String((i % 28) + 1).padStart(2, "0")}`, revenue: 100 + i, orders: 10 + i }));

describe("Forecast", () => {
  it("shows an expected value with a likely range, and explains what the range means", async () => {
    mockFetch({ "GET /analytics/daily": HISTORY, "POST /forecast": FORECAST,
      "GET /forecast/evaluate": { random_forest: { mae: 10.5, rmse: 14.2, wape_pct: 8.1 }, folds_used: 3, horizon: 30 } });
    render(<ForecastChart />);
    expect(await screen.findByText(/Next day \(2024-04-01\):/)).toBeInTheDocument();
    expect(screen.getByText(/expected R\$ 230, likely between R\$ 200 and R\$ 300/)).toBeInTheDocument();
    expect(screen.getByText("Likely range")).toBeInTheDocument();
    expect(screen.getByText(/not a statistical guarantee/)).toBeInTheDocument();
    expect(await screen.findByText("8.1%")).toBeInTheDocument();        // WAPE
  });

  it("requests accuracy for the SAME horizon the user selected (regression: horizon used to be dropped)", async () => {
    const calls = mockFetch({ "GET /analytics/daily": HISTORY, "POST /forecast": FORECAST,
      "GET /forecast/evaluate": { random_forest: { mae: 1, rmse: 1, wape_pct: 1 }, folds_used: 1, horizon: 60 } });
    render(<ForecastChart />);
    await userEvent.setup().click(await screen.findByRole("button", { name: "60d" }));
    await waitFor(() => expect(calls.some((c) => c.url === "/forecast/evaluate?metric=revenue&horizon=60")).toBe(true));
    const forecastBody = calls.filter((c) => c.url === "/forecast").map((c) => JSON.parse(c.init.body));
    expect(forecastBody.at(-1)).toEqual({ metric: "revenue", horizon: 60 });
  });

  it("explains why accuracy can't be shown instead of silently omitting it", async () => {
    mockFetch({ "GET /analytics/daily": HISTORY, "POST /forecast": FORECAST,
      "GET /forecast/evaluate": status(400, { detail: "Not enough reliable history to backtest." }) });
    render(<ForecastChart />);
    expect(await screen.findByText(/Accuracy can't be measured for this horizon: Not enough reliable history/)).toBeInTheDocument();
  });

  it("tells the user when incomplete trailing days were excluded", async () => {
    mockFetch({ "GET /analytics/daily": HISTORY, "POST /forecast": { ...FORECAST, excluded_incomplete_days: 24 },
      "GET /forecast/evaluate": status(400, { detail: "x" }) });
    render(<ForecastChart />);
    expect(await screen.findByText(/Excluded the last 24 day\(s\)/)).toBeInTheDocument();
  });
});


// ------------------------------------------------------------- AI Assistant
const AI_ON = { configured: true, provider: "anthropic", model: "m" };
const AI_OFF = { configured: false, provider: "anthropic", model: "m" };
const reply = (answer, extra = {}) => ({ answer, mode: "ai", data_used: ["kpis", "top_categories"], not_available: [], ...extra });
const chatBodies = (calls) => calls.filter((c) => c.url === "/ai/chat").map((c) => JSON.parse(c.init.body));

describe("AI Assistant", () => {
  it("tells you plainly when the AI isn't set up, and stays quiet when it is", async () => {
    mockFetch({ "GET /ai/status": AI_OFF });
    const { unmount } = render(<AIAssistant />);
    expect(await screen.findByText(/The AI isn't set up yet/)).toHaveTextContent("ANTHROPIC_API_KEY");
    unmount();

    mockFetch({ "GET /ai/status": AI_ON });
    render(<AIAssistant />);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/The AI isn't set up yet/)).not.toBeInTheDocument();
  });

  it("answers any question, shows what data it used, and carries the conversation into follow-ups", async () => {
    const calls = mockFetch({
      "GET /ai/status": AI_ON,
      "POST /ai/chat": ({ init }) => reply(JSON.parse(init.body).message.startsWith("How should") ? "Start with cost-plus pricing." : "Because of the holiday spike."),
    });
    render(<AIAssistant />);
    const user = userEvent.setup();
    const box = screen.getByLabelText("Ask MarketAI a question");

    await user.type(box, "How should I price a new product?");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("Start with cost-plus pricing.")).toBeInTheDocument();
    expect(screen.getByText("Based on your data: headline numbers, top categories")).toBeInTheDocument();

    await user.type(box, "Why is that?");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("Because of the holiday spike.")).toBeInTheDocument();

    const [first, second] = chatBodies(calls);
    expect(first).toEqual({ message: "How should I price a new product?", history: [] });
    expect(second.history).toEqual([
      { role: "user", content: "How should I price a new product?" },
      { role: "assistant", content: "Start with cost-plus pricing." }]);
  });

  it("says when an answer used none of your data (general guidance), so it isn't mistaken for a measured fact", async () => {
    mockFetch({ "GET /ai/status": AI_ON, "POST /ai/chat": reply("Consider a loyalty program.", { data_used: [] }) });
    render(<AIAssistant />);
    await userEvent.setup().click(screen.getByRole("button", { name: "How should I price a new product?" }));
    expect(await screen.findByText(/No data from your dataset was used here. This is general business guidance./)).toBeInTheDocument();
  });

  it("shows failures as a readable message and leaves them out of the next request's history", async () => {
    let fail = true;
    const calls = mockFetch({
      "GET /ai/status": AI_ON,
      "POST /ai/chat": () => (fail ? status(502, { detail: "Anthropic rejected the API key. Check ANTHROPIC_API_KEY in backend/.env." }) : reply("OK now.")),
    });
    render(<AIAssistant />);
    const user = userEvent.setup();
    const box = screen.getByLabelText("Ask MarketAI a question");
    await user.type(box, "first");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText(/Anthropic rejected the API key/)).toBeInTheDocument();

    fail = false;
    await user.type(box, "second");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await screen.findByText("OK now.");
    expect(chatBodies(calls)[1].history).toEqual([{ role: "user", content: "first" }]);   // no error bubble in history
  });

  it("sends on Enter, adds a new line on Shift+Enter, and refuses empty questions", async () => {
    const calls = mockFetch({ "GET /ai/status": AI_ON, "POST /ai/chat": reply("Sure.", { data_used: [] }) });
    render(<AIAssistant />);
    const user = userEvent.setup();
    const box = screen.getByLabelText("Ask MarketAI a question");
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();

    await user.type(box, "line one{Shift>}{Enter}{/Shift}line two");
    expect(chatBodies(calls)).toHaveLength(0);
    expect(box).toHaveValue("line one\nline two");
    await user.keyboard("{Enter}");
    await screen.findByText("Sure.");
    expect(chatBodies(calls)[0].message).toBe("line one\nline two");
  });

  it("shows the built-in answer when the AI isn't configured, and lets you clear the chat", async () => {
    mockFetch({ "GET /ai/status": AI_OFF, "POST /ai/chat": { answer: "Your highest revenue day was 2023-06-22.", mode: "data_only", data_used: ["highest revenue"], not_available: [] } });
    render(<AIAssistant />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Analyze my sales" }));
    expect(await screen.findByText("Your highest revenue day was 2023-06-22.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear chat" }));
    expect(screen.queryByText("Your highest revenue day was 2023-06-22.")).not.toBeInTheDocument();
    expect(screen.getByText("Ask a question, or pick a suggestion below.")).toBeInTheDocument();
  });
});
