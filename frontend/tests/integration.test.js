// @vitest-environment node
// Runs the frontend's real API client against a REAL running backend (no mocks).
// Needs: backend running on VITE_API_URL (default http://127.0.0.1:8000) with demo data built.
// Run with: npm run test:integration
// NOTE: this uploads a test file and activates it on that backend; afterwards it switches back to the demo data.
import { describe, it, expect, afterAll } from "vitest";
import { api } from "../src/services/api";

const csvFile = (text, name = "orders.csv") => new File([text], name, { type: "text/csv" });

function basicCsv(days = 90) {
  const rows = ["order_date,order_total,customer_email,product_category"];
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
    for (let k = 0; k < 1 + (i % 4); k++) rows.push(`${d},${(20 + ((i * 7 + k * 13) % 80)).toFixed(2)},c${(i + k) % 25}@x.com,${i % 2 ? "Shoes" : "Home"}`);
  }
  return rows.join("\n");
}

function discountCsv() {
  const rows = ["d,rev,cust,disc"];
  let seed = 1;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 120; i++) {
    const d = new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10);
    const disc = rnd() * 20;
    const n = Math.max(1, Math.round(10 + 0.5 * disc + (rnd() - 0.5) * 2));
    for (let k = 0; k < n; k++) rows.push(`${d},${(50 + rnd() * 100).toFixed(2)},c${Math.floor(rnd() * 80)},${disc.toFixed(2)}`);
  }
  return rows.join("\n");
}

afterAll(async () => {
  try { await api.activateDataset("olist"); } catch { /* demo data may not exist on this server */ }
});

describe("frontend api.js against the real backend", () => {
  it("reports the active dataset", async () => {
    const d = await api.datasetActive();
    expect(["olist", "custom"]).toContain(d.active);
  });

  it("inspect → suggested mapping → process → whole app switches to the upload", async () => {
    const inspect = await api.uploadInspect(csvFile(basicCsv()));
    expect(inspect.suggested_mapping).toMatchObject({
      date_col: "order_date", revenue_col: "order_total",
      customer_col: "customer_email", category_col: "product_category" });
    expect(inspect.preview.length).toBeGreaterThan(0);

    const m = inspect.suggested_mapping;
    const result = await api.uploadProcess(csvFile(basicCsv()), m);
    expect(result.active_dataset).toBe("custom");
    expect(result.category_breakdown_available).toBe(true);
    expect(result.quality_report.date_span_days).toBe(90);

    expect((await api.datasetActive()).active).toBe("custom");
    const summary = await api.summary();
    expect(summary.total_orders).toBe(result.rows_used);
    expect(summary.avg_rating).toBeNull();          // the UI must render this as N/A
    expect((await api.categories()).length).toBe(2);
    await expect(api.shipping()).rejects.toThrow(/isn't available for your uploaded dataset/);
  });

  it("forecast returns a likely range for every day", async () => {
    const f = await api.forecast("revenue", 7);
    expect(f.forecast).toHaveLength(7);
    for (const row of f.forecast) expect(row.lower <= row.predicted && row.predicted <= row.upper).toBe(true);
    expect(f.confidence_note).toMatch(/not a statistical guarantee/);
    const e = await api.forecastEvaluate("revenue", 7);
    expect(e.horizon).toBe(7);                       // the selected horizon really reaches the backend
  });

  it("simulator learns from an uploaded discount column", async () => {
    // cryptic headers the auto-suggester can't recognise: the user maps them by hand
    const inspect = await api.uploadInspect(csvFile(discountCsv()));
    expect(inspect.suggested_mapping.date_col).toBeNull();
    await expect(api.uploadProcess(csvFile(discountCsv()), inspect.suggested_mapping))
      .rejects.toThrow(/Choose the date, revenue and customer columns/);
    await api.uploadProcess(csvFile(discountCsv()),
      { date_col: "d", revenue_col: "rev", customer_col: "cust", discount_col: "disc" });
    const sim = await api.simulate({ discount_pct: 5, shipping_reduction_pct: 0, ad_spend: 0, margin_pct: 20 });
    expect(sim.learned_from_data.discount).toBe(true);
    expect(sim.estimated_change.orders_pct).toBeGreaterThan(5);
    expect(sim.methodology.discount).toMatch(/Learned from/);
  });

  it("weekly report, schedule status, and a clear email error when SMTP isn't configured", async () => {
    const r = await api.weeklyReport();
    expect(r.key_insights.length).toBeGreaterThan(0);
    expect(r.recommended_actions.length).toBeGreaterThan(0);
    const s = await api.reportSchedule();
    expect(typeof s.auto_enabled).toBe("boolean");
    if (!s.email_configured) {
      await expect(api.emailWeeklyReport()).rejects.toThrow(/isn't configured/);
    }
  });

  it("the PDF endpoint returns a real PDF with a filename header the browser can read", async () => {
    const res = await fetch(`${process.env.VITE_API_URL || "http://127.0.0.1:8000"}/reports/weekly/pdf`,
      { headers: { Origin: "http://localhost:5173" } });
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 4).toString()).toBe("%PDF");
    expect(res.headers.get("content-disposition")).toMatch(/filename=/);
    expect(res.headers.get("access-control-expose-headers")).toMatch(/Content-Disposition/i);
  });

  it("FastAPI validation errors become readable text (not [object Object])", async () => {
    const err = await api.simulate({ ad_spend: "abc" }).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).not.toContain("[object Object]");
    expect(err.message.length).toBeGreaterThan(5);
  });

  it("the assistant: status, and honest behaviour when no AI key is configured", async () => {
    const status = await api.aiStatus();
    expect(typeof status.configured).toBe("boolean");
    await expect(api.chat("   ", [])).rejects.toThrow(/empty/);
    if (!status.configured) {                         // (when a key IS set we don't spend credits here)
      const data = await api.chat("What was our highest revenue day?", []);
      expect(data.mode).toBe("data_only");
      const general = await api.chat("How should I price a new product?", []);
      expect(general.mode).toBe("unavailable");
      expect(general.answer).toMatch(/ANTHROPIC_API_KEY/);
    }
  });

  it("switching back to the demo data works", async () => {
    await api.activateDataset("olist");
    expect((await api.datasetActive()).active).toBe("olist");
  });
});
