import { useState } from "react";
import { api } from "../services/api";
import { fmtMoneyFull, fmtNum, fmtSignedPct } from "../utils/format";

const LEVERS = [
  { key: "discount", label: "Discount", help: "Extra percentage points of discount on top of today's." },
  { key: "shipping", label: "Shipping cost reduction", help: "How much cheaper shipping becomes." },
  { key: "ad_spend", label: "Extra ad spend", help: "Additional total spend over the 30-day baseline period." },
];

function Delta({ label, pct, absolute }) {
  const tone = pct === null || pct === undefined ? "" : pct >= 0 ? "delta-up" : "delta-down";
  return (
    <div className="result-tile">
      <div className="card-label">{label}</div>
      <div className={`result-value ${tone}`}>{fmtSignedPct(pct)}</div>
      {absolute !== undefined && <div className="card-sublabel">{absolute >= 0 ? "+" : ""}{fmtMoneyFull(absolute)}</div>}
    </div>
  );
}

function Methodology({ result }) {
  const rows = [
    { key: "discount", label: "Discount", learned: result.learned_from_data.discount },
    { key: "shipping", label: "Shipping", learned: false },
    { key: "ad_spend", label: "Ad spend", learned: result.learned_from_data.ad_spend },
  ];
  return (
    <div className="panel">
      <h3 className="subhead" style={{ marginTop: 0 }}>How this was calculated</h3>
      <ul className="method-list">
        {rows.map((r) => (
          <li key={r.key}>
            <span className={`badge ${r.learned ? "badge-learned" : "badge-assumed"}`}>
              {r.learned ? "Learned from your data" : "Assumption"}
            </span>
            <strong> {r.label}.</strong> {result.methodology[r.key]}
          </li>
        ))}
        <li><strong>Combining.</strong> {result.methodology.combination}</li>
      </ul>
      {result.lift_capped_at_200pct && (
        <div className="notice notice-warn">The combined effect on orders hit the +200% cap, so this scenario is more extreme than the model can reasonably estimate.</div>
      )}
      <p className="muted small">{result.disclaimer}</p>
    </div>
  );
}

export default function WhatIf() {
  const [inputs, setInputs] = useState({ discount: 0, shipping: 0, ad_spend: 0, margin: 20 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const set = (key) => (e) => setInputs((i) => ({ ...i, [key]: e.target.value }));

  const run = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setResult(await api.simulate({
        discount_pct: Number(inputs.discount),
        shipping_reduction_pct: Number(inputs.shipping),
        ad_spend: Number(inputs.ad_spend),
        margin_pct: Number(inputs.margin),
      }));
    } catch (err) {
      setError(err.message);
      setResult(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2>What-if simulator</h2>
            <p className="muted">
              Change a lever and see the estimated effect compared with your most recent 30 days.
              This is a simulation, not a prediction of the future.
            </p>
          </div>
        </div>

        <form onSubmit={run} className="whatif-form">
          <div className="field">
            <label htmlFor="wi-discount">{LEVERS[0].label}: <strong>+{inputs.discount} pts</strong></label>
            <input id="wi-discount" type="range" min="0" max="50" step="1" value={inputs.discount} onChange={set("discount")} />
            <div className="field-hint">{LEVERS[0].help}</div>
          </div>
          <div className="field">
            <label htmlFor="wi-shipping">{LEVERS[1].label}: <strong>{inputs.shipping}%</strong></label>
            <input id="wi-shipping" type="range" min="0" max="50" step="1" value={inputs.shipping} onChange={set("shipping")} />
            <div className="field-hint">{LEVERS[1].help}</div>
          </div>
          <div className="field">
            <label htmlFor="wi-ad">{LEVERS[2].label}</label>
            <input id="wi-ad" type="number" min="0" step="100" value={inputs.ad_spend} onChange={set("ad_spend")} />
            <div className="field-hint">{LEVERS[2].help}</div>
          </div>
          <div className="field">
            <label htmlFor="wi-margin">Your profit margin (%)</label>
            <input id="wi-margin" type="number" min="0" max="100" step="1" value={inputs.margin} onChange={set("margin")} />
            <div className="field-hint">Needed for the profit estimate: sales data doesn't include your costs.</div>
          </div>
          <button className="btn-primary" type="submit" disabled={busy}>{busy ? "Running…" : "Run simulation"}</button>
        </form>
        {error && <div className="error-banner" role="alert" style={{ marginTop: 12 }}>{error}</div>}
      </div>

      {result && (
        <>
          <div className="notice notice-warn" role="note">Simulation / estimate. Not a guaranteed result.</div>
          <div className="result-tiles">
            <Delta label="Expected revenue" pct={result.estimated_change.revenue_pct} />
            <Delta label="Expected orders" pct={result.estimated_change.orders_pct} />
            <Delta label="Estimated profit" pct={result.estimated_change.profit_pct} absolute={result.estimated_change.profit_absolute} />
          </div>

          <div className="panel">
            <h3 className="subhead" style={{ marginTop: 0 }}>Baseline vs projected ({result.baseline_period_days} days)</h3>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th></th><th>Baseline (recent)</th><th>Projected</th></tr></thead>
                <tbody>
                  <tr><td>Revenue</td><td>{fmtMoneyFull(result.baseline.revenue)}</td><td>{fmtMoneyFull(result.projected.revenue)}</td></tr>
                  <tr><td>Orders</td><td>{fmtNum(result.baseline.orders)}</td><td>{fmtNum(result.projected.orders)}</td></tr>
                  <tr><td>Average order value</td><td>{fmtMoneyFull(result.baseline.aov)}</td><td>{fmtMoneyFull(result.projected.aov)}</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <Methodology result={result} />
        </>
      )}
    </>
  );
}
