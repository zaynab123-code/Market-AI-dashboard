import { useState } from "react";
import { api } from "../services/api";
import { useApi } from "../hooks/useApi";
import { DataBoundary } from "../components/LoadingSkeleton";
import { useToast } from "../components/ui/Toast";

const REQUIRED_FIELDS = [
  { key: "date_col", label: "Date", hint: "When the order happened" },
  { key: "revenue_col", label: "Revenue", hint: "The order amount" },
  { key: "customer_col", label: "Customer", hint: "Customer ID or email" },
];

const OPTIONAL_FIELDS = [
  { key: "order_id_col", label: "Order ID", hint: "If missing, each row counts as one order" },
  { key: "category_col", label: "Product category", hint: "Unlocks category charts and anomaly explanations" },
  { key: "region_col", label: "Region / state", hint: "Unlocks regional charts and anomaly explanations" },
  { key: "discount_col", label: "Discount", hint: "Lets the What-if simulator learn from your own history" },
  { key: "ad_spend_col", label: "Ad spend", hint: "Lets the What-if simulator learn from your own history" },
];

function ColumnSelect({ field, columns, value, onChange, required }) {
  const id = `map-${field.key}`;
  return (
    <div className="field">
      <label htmlFor={id}>
        {field.label}
        {required && <span className="required-mark" aria-hidden="true"> *</span>}
      </label>
      <select id={id} value={value || ""} onChange={(e) => onChange(field.key, e.target.value)} required={required}>
        <option value="">{required ? "Choose a column…" : "(none)"}</option>
        {columns.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
      <div className="field-hint">{field.hint}</div>
    </div>
  );
}

function QualityReport({ result }) {
  const q = result.quality_report;
  return (
    <div className="panel">
      <div className={`notice ${q.is_clean ? "notice-success" : "notice-warn"}`} role="status">
        {q.is_clean
          ? "Your data passed every quality check."
          : `${q.issues.length} thing${q.issues.length === 1 ? "" : "s"} worth knowing about your data:`}
      </div>

      {q.issues.length > 0 && (
        <ul className="issue-list">
          {q.issues.map((issue) => <li key={issue}>{issue}</li>)}
        </ul>
      )}

      <div className="stat-tiles">
        <div><div className="stat-num">{result.rows_used.toLocaleString()}</div><div className="stat-label">rows analyzed</div></div>
        <div><div className="stat-num">{result.rows_dropped.toLocaleString()}</div><div className="stat-label">rows excluded</div></div>
        <div><div className="stat-num">{q.date_span_days}</div><div className="stat-label">days of history</div></div>
        <div><div className="stat-num">{q.missing_dates_in_range}</div><div className="stat-label">days with no orders</div></div>
      </div>

      <h3 className="subhead">What your file unlocked</h3>
      <ul className="info-list">
        <li>{result.category_breakdown_available ? "✓ Category charts and category-level anomaly explanations" : "✗ Category breakdown (map a category column to enable)"}</li>
        <li>{result.region_breakdown_available ? "✓ Regional charts, the Orders state filter, and region-level anomaly explanations" : "✗ Regional breakdown (map a region column to enable)"}</li>
        <li>
          {result.simulator_can_learn_from_your_data
            ? "✓ The What-if simulator will try to learn from your discount / ad-spend history (and tells you when it can't find a reliable pattern)"
            : "• The What-if simulator will use clearly-labeled assumptions, since no discount or ad-spend column was mapped"}
        </li>
      </ul>

      {result.unavailable_features.length > 0 && (
        <>
          <h3 className="subhead">Not available with this file</h3>
          <p className="muted">These need columns a generic export doesn't have. They are left out rather than faked.</p>
          <ul className="info-list muted-list">
            {result.unavailable_features.map((f) => <li key={f}>{f}</li>)}
          </ul>
        </>
      )}
    </div>
  );
}

export default function DataUpload({ onDatasetChanged }) {
  const toast = useToast();
  const { data: active, error: activeError, loading: activeLoading, reload } = useApi(api.datasetActive, []);
  const [switchError, setSwitchError] = useState(null);

  const [file, setFile] = useState(null);
  const [inspect, setInspect] = useState(null);
  const [mapping, setMapping] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const reset = () => {
    setFile(null); setInspect(null); setMapping({}); setError(null); setResult(null);
  };

  const onFileChosen = async (e) => {
    const chosen = e.target.files?.[0];
    if (!chosen) return;
    reset();
    setFile(chosen);
    setBusy(true);
    try {
      const res = await api.uploadInspect(chosen);
      setInspect(res);
      setMapping(Object.fromEntries(Object.entries(res.suggested_mapping).map(([k, v]) => [k, v || ""])));
    } catch (err) {
      setError(err.message);
      setFile(null);
    } finally {
      setBusy(false);
    }
  };

  const setField = (key, value) => setMapping((m) => ({ ...m, [key]: value }));
  const requiredMissing = REQUIRED_FIELDS.some((f) => !mapping[f.key]);

  const analyze = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.uploadProcess(file, mapping);
      setResult(res);
      setInspect(null);
      reload();
      toast.success(`Your data is ready: ${res.rows_used.toLocaleString()} rows analysed.`);
      onDatasetChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const switchTo = async (name) => {
    setSwitchError(null);
    try {
      await api.activateDataset(name);
      reload();
      toast.success(name === "custom" ? "Now showing your uploaded data." : "Now showing the demo data.");
      onDatasetChanged?.();
    } catch (err) {
      setSwitchError(err.message);
    }
  };

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2>Active data</h2>
            <p className="muted">Every page, forecast and report follows whichever dataset is selected.</p>
          </div>
        </div>
        <DataBoundary loading={activeLoading} error={activeError} height={70}>
          {active && (
            <div className="dataset-switch">
              <button
                className={`choice ${active.active === "olist" ? "chosen" : ""}`}
                onClick={() => switchTo("olist")}
                disabled={active.active === "olist" || !active.demo_dataset_available}
                aria-pressed={active.active === "olist"}
              >
                <strong>Demo data</strong>
                <span>Brazilian e-commerce (Olist){!active.demo_dataset_available ? " — not built on this server" : ""}</span>
              </button>
              <button
                className={`choice ${active.active === "custom" ? "chosen" : ""}`}
                onClick={() => switchTo("custom")}
                disabled={active.active === "custom" || !active.custom_dataset_available}
                aria-pressed={active.active === "custom"}
              >
                <strong>Your uploaded data</strong>
                <span>{active.custom_dataset_available ? "Your most recent upload" : "Nothing uploaded yet"}</span>
              </button>
            </div>
          )}
          {switchError && <div className="error-banner" style={{ marginTop: 12 }}>{switchError}</div>}
        </DataBoundary>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2>Upload your own data</h2>
            <p className="muted">
              A CSV with one row per order. You choose which column is the date, revenue and customer;
              we check the data quality, then everything recomputes. Dates like 2024-03-15 work best —
              ambiguous formats such as 03/04/2024 may be read month-first.
            </p>
          </div>
        </div>

        <label className="upload-drop">
          <input type="file" accept=".csv,text/csv" onChange={onFileChosen} disabled={busy} aria-label="Choose a CSV file" />
          <span>{file ? file.name : "Choose a CSV file…"}</span>
        </label>

        {busy && <p className="muted" role="status">Working on it…</p>}
        {error && <div className="error-banner" role="alert" style={{ marginTop: 12 }}>{error}</div>}

        {inspect && (
          <>
            <h3 className="subhead">1. Match your columns</h3>
            <p className="muted">We guessed from the column names. Fix anything that's wrong. Fields marked * are required.</p>
            <div className="mapping-grid">
              {REQUIRED_FIELDS.map((f) => (
                <ColumnSelect key={f.key} field={f} columns={inspect.columns} value={mapping[f.key]} onChange={setField} required />
              ))}
              {OPTIONAL_FIELDS.map((f) => (
                <ColumnSelect key={f.key} field={f} columns={inspect.columns} value={mapping[f.key]} onChange={setField} />
              ))}
            </div>

            <h3 className="subhead">Preview</h3>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr>{inspect.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                <tbody>
                  {inspect.preview.map((row, i) => (
                    <tr key={i}>{inspect.columns.map((c) => <td key={c}>{row[c] === null ? "—" : String(row[c])}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="action-row">
              <button className="btn-primary" onClick={analyze} disabled={busy || requiredMissing}>
                {busy ? "Analyzing…" : "Check quality & analyze"}
              </button>
              <button className="ghost-btn" onClick={reset} disabled={busy}>Cancel</button>
            </div>
          </>
        )}
      </div>

      {result && (
        <>
          <div className="notice notice-success" role="status">
            Done. {result.rows_used.toLocaleString()} rows analyzed, and every page now shows your data.
          </div>
          <QualityReport result={result} />
        </>
      )}
    </>
  );
}
