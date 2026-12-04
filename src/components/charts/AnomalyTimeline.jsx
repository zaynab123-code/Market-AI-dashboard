import { useMemo } from "react";
import { ResponsiveContainer, ComposedChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import { fmtMoneyFull, fmtMoney } from "../../utils/format";
import { filterByRange } from "../../utils/range";
import { AXIS_PROPS, GRID_PROPS, COLORS } from "../../utils/theme";

const SEVERITY_COLOR = { high: "#E65B65", medium: "#FF8A45", low: "#E9BD43" };

function AnomalyDot({ cx, cy, payload }) {
  if (!payload?.severity || cx == null || cy == null) return <g />;
  return <circle cx={cx} cy={cy} r={6} fill={SEVERITY_COLOR[payload.severity]} stroke="#fff" strokeWidth={2} />;
}

function TimelineTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-date">{label}</div>
      <div>Revenue: {fmtMoneyFull(row.revenue)}</div>
      {row.severity && <div style={{ color: "var(--error-text)" }}>Flagged unusual ({row.severity} severity)</div>}
    </div>
  );
}

/** Daily revenue with every flagged day marked, coloured by severity. */
export default function AnomalyTimeline({ anomalies = [], range = "all" }) {
  const { data, error, loading } = useApi(api.daily, []);
  const rows = useMemo(() => {
    const flagged = new Map(anomalies.map((a) => [a.date, a]));
    const withFlags = (data || []).map((d) => {
      const a = flagged.get(d.date);
      return { ...d, flag: a ? d.revenue : null, severity: a?.severity };
    });
    return filterByRange(withFlags, "date", range);
  }, [data, anomalies, range]);

  return (
    <ChartCard title="Anomaly timeline" subtitle="Daily revenue, with unusual days marked"
      actions={
        <div className="legend-chips">
          {Object.entries(SEVERITY_COLOR).map(([k, c]) => <span key={k}><i style={{ background: c }} /> {k}</span>)}
        </div>
      }>
      <DataBoundary loading={loading} error={error} height={280}>
        <div role="img" aria-label="Line chart of daily revenue with unusual days highlighted">
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="date" {...AXIS_PROPS} minTickGap={40} />
              <YAxis {...AXIS_PROPS} tickFormatter={fmtMoney} width={64} />
              <Tooltip content={<TimelineTooltip />} />
              <Line type="monotone" dataKey="revenue" stroke={COLORS.blue} strokeWidth={2} dot={false} />
              <Line dataKey="flag" stroke="none" dot={<AnomalyDot />} activeDot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </DataBoundary>
    </ChartCard>
  );
}
