import { useState, useCallback } from "react";

const STORAGE_KEY = "marketai_overview_widgets";

export const WIDGETS = [
  { key: "revenue", label: "Revenue" },
  { key: "orders", label: "Orders" },
  { key: "aov", label: "Avg order value" },
  { key: "rating", label: "Avg rating" },
  { key: "repeat", label: "Repeat customers" },
  { key: "deliveryTime", label: "Avg delivery time" },
  { key: "revenueChart", label: "Revenue trend chart" },
  { key: "ordersChart", label: "Orders chart" },
  { key: "statusChart", label: "Order status chart" },
];

const DEFAULTS = Object.fromEntries(WIDGETS.map((w) => [w.key, true]));

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return DEFAULTS;
  }
}

export function useWidgetPrefs() {
  const [prefs, setPrefs] = useState(load);

  const toggle = useCallback((key) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* localStorage unavailable — preference just won't persist across reloads */
      }
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setPrefs(DEFAULTS);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch { /* ignore */ }
  }, []);

  return { prefs, toggle, reset };
}
