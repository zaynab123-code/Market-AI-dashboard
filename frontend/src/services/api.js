const BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

/** FastAPI returns `detail` as a string for our own errors but as an ARRAY of
 * objects for request-validation errors; showing that raw prints "[object Object]". */
export function errorMessage(body, res) {
  const d = body && body.detail;
  if (Array.isArray(d)) return d.map((x) => x.msg).join("; ");
  return d || `${res.status} ${res.statusText}`;
}

async function parse(res) {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(errorMessage(body, res));
  }
  return res.json();
}

async function getJSON(path) {
  return parse(await fetch(`${BASE}${path}`));
}

async function postJSON(path, body) {
  return parse(await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
}

async function postForm(path, formData) {
  // No Content-Type header: the browser must set the multipart boundary itself.
  return parse(await fetch(`${BASE}${path}`, { method: "POST", body: formData }));
}

export async function checkHealth() {
  return getJSON("/health");
}

export const api = {
  summary: () => getJSON("/analytics/summary"),
  daily: () => getJSON("/analytics/daily"),
  weekly: () => getJSON("/analytics/weekly"),
  monthly: () => getJSON("/analytics/monthly"),
  regions: () => getJSON("/analytics/regions"),
  categories: () => getJSON("/analytics/categories"),
  sellers: () => getJSON("/analytics/sellers"),
  orderStatus: () => getJSON("/analytics/order-status"),
  payments: () => getJSON("/analytics/payments"),
  reviews: () => getJSON("/analytics/reviews"),
  delivery: () => getJSON("/analytics/delivery"),
  shipping: () => getJSON("/analytics/shipping"),
  orders: ({ page = 1, pageSize = 20, search = "", status = "", state = "", sortBy = "order_date", sortDir = "desc" } = {}) => {
    const params = new URLSearchParams({ page, page_size: pageSize, sort_by: sortBy, sort_dir: sortDir });
    if (search) params.set("search", search);
    if (status) params.set("status", status);
    if (state) params.set("state", state);
    return getJSON(`/orders?${params.toString()}`);
  },
  orderDetail: (orderId) => getJSON(`/orders/${encodeURIComponent(orderId)}`),
  segments: () => getJSON("/segments"),
  anomalies: () => getJSON("/anomalies"),
  forecast: (metric = "revenue", horizon = 14) =>
    postJSON("/forecast", { metric, horizon }),
  forecastEvaluate: (metric = "revenue", horizon = 14) =>
    getJSON(`/forecast/evaluate?metric=${encodeURIComponent(metric)}&horizon=${horizon}`),
  churnRisk: (limit = 20) => getJSON(`/customers/churn-risk?limit=${limit}`),
  askAI: (question) => postJSON("/ai/query", { question }),
  aiStatus: () => getJSON("/ai/status"),
  /** history: [{role: "user"|"assistant", content}] of the earlier turns, oldest first. */
  chat: (message, history = []) => postJSON("/ai/chat", { message, history }),

  // --- datasets & upload
  datasetActive: () => getJSON("/dataset/active"),
  activateDataset: (name) => postJSON("/dataset/activate", { name }),
  /** Step 1: the file alone -> columns, a preview, and a suggested mapping. */
  uploadInspect: (file) => {
    const form = new FormData();
    form.append("file", file);
    return postForm("/upload", form);
  },
  /** Step 2: the file + the user's column mapping -> quality report, and the app switches to it. */
  uploadProcess: (file, mapping) => {
    // The server treats "no column fields" as a request to INSPECT the file, so an
    // empty mapping would quietly return a preview instead of an error.
    if (!mapping.date_col || !mapping.revenue_col || !mapping.customer_col) {
      return Promise.reject(new Error("Choose the date, revenue and customer columns first."));
    }
    const form = new FormData();
    form.append("file", file);
    Object.entries(mapping).forEach(([key, value]) => {
      if (value) form.append(key, value);
    });
    return postForm("/upload", form);
  },

  // --- what-if simulator & reports
  simulate: (payload) => postJSON("/simulation", payload),
  weeklyReport: () => getJSON("/reports/weekly"),
  reportSchedule: () => getJSON("/reports/schedule"),
  emailWeeklyReport: () => postJSON("/reports/weekly/email", {}),
};

/** Downloads the weekly report PDF. Goes through fetch (not a plain link) so a
 * backend error shows a readable message instead of raw JSON in a new tab. */
export async function downloadWeeklyReportPdf() {
  const res = await fetch(`${BASE}/reports/weekly/pdf`);
  if (!res.ok) {
    throw new Error(errorMessage(await res.json().catch(() => ({})), res));
  }
  const blob = await res.blob();
  const match = /filename="?([^";]+)"?/.exec(res.headers.get("Content-Disposition") || "");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = match ? match[1] : "marketai_weekly_report.pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const INTERVAL_ENDPOINTS = {
  daily: { fn: api.daily, dateField: "date", label: "Daily" },
  weekly: { fn: api.weekly, dateField: "week_start", label: "Weekly" },
  monthly: { fn: api.monthly, dateField: "month_start", label: "Monthly" },
};
