import { useState, useMemo } from "react";
import { ResponsiveContainer, ComposedChart, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { TrendingUp, CalendarRange } from "lucide-react";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import KpiCard from "../ui/KpiCard";
import { fmtMoneyFull, fmtMoney } from "../../utils/format";
import { AXIS_PROPS, GRID_PROPS, COLORS } from "../../utils/theme";

const HORIZONS = [7, 30, 60, 90];
const METRICS = [{ key: "revenue", label: "Revenue" }, { key: "orders", label: "Orders" }];

function ForecastTooltip({ active, payload, label, fmt }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-date">{label}</div>
      {row.actual != null && <div>Actual: {fmt(row.actual)}</div>}
      {row.predicted != null && (
        <>
          <div>Forecast: {fmt(row.predicted)}</div>
          <div className="muted">Likely range: {fmt(row.lower)} to {fmt(row.upper)}</div>
        </>
      )}
    </div>
  );
}

export default function ForecastChart() {
  const [metric, setMetric] = useState("revenue");
  const [horizon, setHorizon] = useState(30);

  const { data: history } = useApi(api.daily, []);
  const { data: forecastResp, error, loading } = useApi(() => api.forecast(metric, horizon), [metric, horizon]);
  const { data: evalResp, error: evalError } = useApi(() => api.forecastEvaluate(metric, horizon), [metric, horizon]);

  const fmt = metric === "revenue" ? fmtMoneyFull : (v) => Math.round(v).toLocaleString();
  const axisFmt = metric === "revenue" ? fmtMoney : undefined;

  const combined = useMemo(() => {
    if (!history) return [];
    const past = history.slice(-45).map((row) => ({ date: row.date, actual: row[metric] }));
    const future = (forecastResp?.forecast || []).map((row) => ({
      date: row.date, predicted: row.predicted, lower: row.lower, upper: row.upper,
      band: row.upper - row.lower,        // stacked on top of `lower` to draw the shaded range
    }));
    return [...past, ...future];
  }, [history, forecastResp, metric]);

  const rows = forecastResp?.forecast || [];
  const first = rows[0];
  const last = rows[rows.length - 1];
  const weekTotal = rows.slice(0, 7).reduce((a, r) => a + r.predicted, 0);

  return (
    <>
      {first && (
        <div className="kpi-grid kpi-grid-2">
          <KpiCard label="Expected next day" value={fmt(first.predicted)} icon={TrendingUp} tone="sky"
                   note={`Likely ${fmt(first.lower)} to ${fmt(first.upper)}`} />
          <KpiCard label={`Expected next ${Math.min(7, rows.length)} days`} value={fmt(weekTotal)} icon={CalendarRange} tone="mint"
                   note="Sum of the daily expectations" />
        </div>
      )}

      <ChartCard title="Forecast" subtitle="Random Forest, with the last 45 days of history for context"
        actions={
          <div className="control-row">
            <div className="toggle-group" role="group" aria-label="Metric">
              {METRICS.map((m) => (
                <button key={m.key} className={`toggle-btn ${metric === m.key ? "active" : ""}`}
                        onClick={() => setMetric(m.key)} aria-pressed={metric === m.key}>{m.label}</button>
              ))}
            </div>
            <div className="toggle-group" role="group" aria-label="Forecast horizon">
              {HORIZONS.map((h) => (
                <button key={h} className={`toggle-btn ${horizon === h ? "active" : ""}`}
                        onClick={() => setHorizon(h)} aria-pressed={horizon === h}>{h}d</button>
              ))}
            </div>
          </div>
        }>
        <DataBoundary loading={loading} error={error} height={300}>
          <div role="img" aria-label="Line chart of recent actuals and the forecast with its likely range">
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart data={combined} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid {...GRID_PROPS} />
                <XAxis dataKey="date" {...AXIS_PROPS} minTickGap={36} />
                <YAxis {...AXIS_PROPS} tickFormatter={axisFmt} width={64} />
                <Tooltip content={<ForecastTooltip fmt={fmt} />} />
                {/* Likely range: an invisible base up to `lower`, then a shaded band of (upper - lower) */}
                <Area type="monotone" dataKey="lower" stackId="range" stroke="none" fill="transparent" isAnimationActive={false} />
                <Area type="monotone" dataKey="band" stackId="range" stroke="none" fill={COLORS.orange} fillOpacity={0.18} isAnimationActive={false} />
                <Line type="monotone" dataKey="actual" stroke={COLORS.blue} strokeWidth={2.5} dot={false} connectNulls />
                <Line type="monotone" dataKey="predicted" stroke={COLORS.orange} strokeWidth={2.5} strokeDasharray="6 4" dot={false} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="chart-legend-chips">
            <span><i style={{ background: COLORS.blue }} /> Actual</span>
            <span><i style={{ background: COLORS.orange }} /> Forecast (Random Forest)</span>
            <span><i style={{ background: COLORS.orange, opacity: 0.3 }} /> Likely range</span>
          </div>

          {first && last && (
            <div className="range-summary">
              <div><strong>Next day ({first.date}):</strong> expected {fmt(first.predicted)}, likely between {fmt(first.lower)} and {fmt(first.upper)}.</div>
              {rows.length > 1 && (
                <div><strong>Day {rows.length} ({last.date}):</strong> expected {fmt(last.predicted)}, likely between {fmt(last.lower)} and {fmt(last.upper)}.</div>
              )}
              <p className="muted small">{forecastResp.confidence_note}</p>
            </div>
          )}
        </DataBoundary>

        {forecastResp?.excluded_incomplete_days > 0 && (
          <div className="notice notice-warn">
            Excluded the last {forecastResp.excluded_incomplete_days} day(s) of history from the forecast: they
            showed a sharp, sustained collapse consistent with incomplete data capture, not an actual demand
            drop. The forecast starts from {forecastResp.last_reliable_date} instead.
          </div>
        )}
      </ChartCard>

      <ChartCard title="How accurate is this?"
        subtitle={`Accuracy of a ${horizon}-day forecast, measured by walk-forward backtesting: the model is repeatedly trained on the past and scored on days it never saw`}>
        {evalResp ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Model</th><th>MAE</th><th>RMSE</th><th>WAPE</th><th>Folds</th></tr></thead>
              <tbody>
                <tr>
                  <td>Random Forest</td>
                  <td>{evalResp.random_forest.mae}</td>
                  <td>{evalResp.random_forest.rmse}</td>
                  <td>{evalResp.random_forest.wape_pct !== null ? `${evalResp.random_forest.wape_pct}%` : "N/A"}</td>
                  <td>{evalResp.folds_used}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : evalError ? (
          <div className="notice notice-warn">Accuracy can't be measured for this horizon: {evalError}</div>
        ) : (
          <div className="muted">Measuring accuracy…</div>
        )}
      </ChartCard>
    </>
  );
}
