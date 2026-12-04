import { useState } from "react";
import { RotateCcw, Database } from "lucide-react";
import ChartCard from "../components/ui/ChartCard";
import LayoutEditor from "../components/LayoutEditor";
import DateRangeSelect from "../components/ui/DateRangeSelect";
import { useToast } from "../components/ui/Toast";
import { useDashboardLayout, resetSavedLayout } from "../hooks/useDashboardLayout";
import { getSettings, updateSettings, resetSettings } from "../utils/settings";
import { fmtMoney } from "../utils/format";

const CURRENCY_PRESETS = ["R$", "$", "€", "£", "₹", "PKR", "AED"];
const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export default function Settings({ navigate, onSettingsChanged }) {
  const toast = useToast();
  const layout = useDashboardLayout();
  const saved = getSettings();
  const [currency, setCurrency] = useState(saved.currency);

  const applyCurrency = (value) => {
    updateSettings({ currency: value.trim() });
    toast.success(value.trim() ? `Money will now show as "${value.trim()}".` : "Currency reset to the default.");
    onSettingsChanged?.();
  };
  const changeRange = (range) => {
    updateSettings({ range });
    toast.success("Default date range saved.");
    onSettingsChanged?.();
  };
  const resetAll = () => {
    // Clear the saved layout directly: this page is about to remount, and a state reset
    // would not reach storage before the remount reads it.
    resetSavedLayout();
    resetSettings();
    toast.success("All preferences were reset to the defaults.");
    onSettingsChanged?.();
  };

  return (
    <>
      <ChartCard title="Dashboard layout" subtitle="What appears on your Overview, and in what order. Saved on this device">
        <LayoutEditor layout={layout} />
      </ChartCard>

      <div className="dash-grid">
        <div className="span-6">
          <ChartCard title="Currency" subtitle="Uploaded files don't record their currency, so choose the symbol to show on money values">
            <div className="chip-row" role="group" aria-label="Currency presets">
              {CURRENCY_PRESETS.map((c) => (
                <button key={c} className={`chip ${saved.currency === c ? "active" : ""}`}
                        aria-pressed={saved.currency === c} onClick={() => applyCurrency(c)}>{c}</button>
              ))}
            </div>
            <form className="inline-form" onSubmit={(e) => { e.preventDefault(); applyCurrency(currency); }}>
              <label className="field">
                <span>Or type your own</span>
                <input value={currency} maxLength={6} onChange={(e) => setCurrency(e.target.value)} placeholder="e.g. CHF" />
              </label>
              <button className="btn-primary" type="submit">Apply</button>
            </form>
            <p className="muted small">Example: a value of 1,250,000 shows as <strong>{fmtMoney(1250000)}</strong>. Leave it empty to use the default.</p>
          </ChartCard>
        </div>

        <div className="span-6">
          <ChartCard title="Defaults" subtitle="Where the dashboard starts">
            <div className="field">
              <span>Default date range</span>
              <DateRangeSelect value={saved.range} onChange={changeRange} />
            </div>
            <div className="settings-links">
              <div>
                <strong>Your data</strong>
                <p className="muted small">Upload a file, or switch between your data and the demo.</p>
              </div>
              <button className="ghost-btn" onClick={() => navigate("data")}><Database size={15} aria-hidden="true" /> Manage data</button>
            </div>
            <div className="settings-links">
              <div>
                <strong>Connected to</strong>
                <p className="muted small mono">{API_URL}</p>
              </div>
            </div>
          </ChartCard>
        </div>
      </div>

      <ChartCard title="Reset" subtitle="Put the layout, currency and date range back to how they started">
        <button className="ghost-btn" onClick={resetAll}><RotateCcw size={15} aria-hidden="true" /> Reset all preferences</button>
      </ChartCard>
    </>
  );
}
