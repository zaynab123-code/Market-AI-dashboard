// Personal display preferences, kept in this browser (there are no user accounts).
const KEY = "marketai_settings_v1";
const DEFAULTS = { currency: "", range: "90d" };

export function getSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return { ...DEFAULTS };
  }
}

export function updateSettings(patch) {
  const next = { ...getSettings(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable: just not remembered */ }
  return next;
}

export function resetSettings() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

/** The symbol shown on money values: the user's choice, else VITE_CURRENCY, else R$ (the demo data's currency). */
export function currencySymbol() {
  const chosen = getSettings().currency;
  if (typeof chosen === "string" && chosen.trim()) return chosen.trim();
  return import.meta.env.VITE_CURRENCY ?? "R$";
}
