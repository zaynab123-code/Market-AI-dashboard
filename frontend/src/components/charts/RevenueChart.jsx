import { useState, useEffect, useMemo, useId } from "react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { useApi } from "../../hooks/useApi";
import { INTERVAL_ENDPOINTS } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import { fmtMoneyFull, fmtMoney } from "../../utils/format";
import { filterByRange, autoInterval } from "../../utils/range";
import { AXIS_PROPS, GRID_PROPS, TOOLTIP_PROPS, COLORS } from "../../utils/theme";

export default function RevenueChart({ range = "all" }) {
  const gradientId = useId();
  const [interval, setIntervalKey] = useState(() => autoInterval(range));
  useEffect(() => setIntervalKey(autoInterval(range)), [range]);

  const meta = INTERVAL_ENDPOINTS[interval];
  const { data, error, loading } = useApi(meta.fn, [interval]);
  const rows = useMemo(
    () => filterByRange((data || []).map((r) => ({ ...r, label: r[meta.dateField] })), "label", range),
    [data, range, meta.dateField]
  );

  return (
    <ChartCard title="Revenue trend" subtitle="Revenue over time"
      actions={
        <div className="toggle-group" role="group" aria-label="Chart granularity">
          {Object.entries(INTERVAL_ENDPOINTS).map(([key, v]) => (
            <button key={key} className={`toggle-btn ${interval === key ? "active" : ""}`}
                    aria-pressed={interval === key} onClick={() => setIntervalKey(key)}>{v.label}</button>
          ))}
        </div>
      }>
      <DataBoundary loading={loading} error={error} height={300}>
        <div role="img" aria-label="Area chart of revenue over time">
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={COLORS.blue} stopOpacity={0.32} />
                  <stop offset="100%" stopColor={COLORS.blue} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="label" {...AXIS_PROPS} minTickGap={36} />
              <YAxis {...AXIS_PROPS} tickFormatter={fmtMoney} width={64} />
              <Tooltip {...TOOLTIP_PROPS} formatter={(v) => [fmtMoneyFull(v), "Revenue"]} />
              <Area type="monotone" dataKey="revenue" stroke={COLORS.blue} strokeWidth={2.5}
                    fill={`url(#${gradientId})`} activeDot={{ r: 5, strokeWidth: 2, stroke: "#fff" }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </DataBoundary>
    </ChartCard>
  );
}
