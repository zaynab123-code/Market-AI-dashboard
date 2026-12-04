import { useState, useEffect, useCallback } from "react";

const KEY = "marketai_dashboard_layout_v2";

export const KPI_WIDGETS = [
  { key: "kpi_revenue", label: "Revenue" },
  { key: "kpi_orders", label: "Orders" },
  { key: "kpi_aov", label: "Average order value" },
  { key: "kpi_repeat", label: "Repeat customers" },
  { key: "kpi_rating", label: "Average rating" },
  { key: "kpi_delivery", label: "Average delivery time" },
];

export const SECTION_WIDGETS = [
  { key: "revenue_trend", label: "Revenue trend" },
  { key: "order_status", label: "Order status" },
  { key: "orders_over_time", label: "Orders over time" },
  { key: "sales_performance", label: "Sales performance" },
  { key: "recent_orders", label: "Recent orders" },
  { key: "ai_insights", label: "AI business insights" },
];

const ALL_KEYS = [...KPI_WIDGETS, ...SECTION_WIDGETS].map((w) => w.key);
const OFF_BY_DEFAULT = new Set(["kpi_rating", "kpi_delivery"]);
const DEFAULT_ORDER = SECTION_WIDGETS.map((w) => w.key);

function defaults() {
  return {
    visible: Object.fromEntries(ALL_KEYS.map((k) => [k, !OFF_BY_DEFAULT.has(k)])),
    order: [...DEFAULT_ORDER],
  };
}

/** Reads the saved layout, ignoring anything unknown and adding anything new, so an old or damaged
 * save can never leave the dashboard with missing or duplicated sections. */
function load() {
  const base = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!saved || typeof saved !== "object") return base;
    for (const k of ALL_KEYS) if (typeof saved.visible?.[k] === "boolean") base.visible[k] = saved.visible[k];
    if (Array.isArray(saved.order)) {
      const known = [...new Set(saved.order.filter((k) => DEFAULT_ORDER.includes(k)))];
      base.order = [...known, ...DEFAULT_ORDER.filter((k) => !known.includes(k))];
    }
  } catch { /* damaged save: fall back to defaults */ }
  return base;
}

export function useDashboardLayout() {
  const [layout, setLayout] = useState(load);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(layout)); } catch { /* not remembered */ }
  }, [layout]);

  const toggle = useCallback((key) =>
    setLayout((l) => ({ ...l, visible: { ...l.visible, [key]: !l.visible[key] } })), []);

  const move = useCallback((key, delta) =>
    setLayout((l) => {
      const i = l.order.indexOf(key), j = i + delta;
      if (i < 0 || j < 0 || j >= l.order.length) return l;
      const order = [...l.order];
      [order[i], order[j]] = [order[j], order[i]];
      return { ...l, order };
    }), []);

  const reset = useCallback(() => setLayout(defaults()), []);

  return { visible: layout.visible, order: layout.order, toggle, move, reset };
}

export function resetSavedLayout() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
