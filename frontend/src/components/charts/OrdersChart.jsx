import { useMemo } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { useApi } from "../../hooks/useApi";
import { INTERVAL_ENDPOINTS } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import { filterByRange, autoInterval } from "../../utils/range";
import { fmtNum } from "../../utils/format";
import { AXIS_PROPS, GRID_PROPS, TOOLTIP_PROPS, COLORS } from "../../utils/theme";

export default function OrdersChart({ range = "all" }) {
  const interval = autoInterval(range);
  const meta = INTERVAL_ENDPOINTS[interval];
  const { data, error, loading } = useApi(meta.fn, [interval]);
  const rows = useMemo(
    () => filterByRange((data || []).map((r) => ({ ...r, label: r[meta.dateField] })), "label", range),
    [data, range, meta.dateField]
  );

  return (
    <ChartCard title="Orders over time" subtitle={`Order volume, ${meta.label.toLowerCase()}`}>
      <DataBoundary loading={loading} error={error} height={260}>
        <div role="img" aria-label="Bar chart of order volume over time">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="label" {...AXIS_PROPS} minTickGap={36} />
              <YAxis {...AXIS_PROPS} tickFormatter={fmtNum} width={48} />
              <Tooltip {...TOOLTIP_PROPS} formatter={(v) => [v.toLocaleString(), "Orders"]} />
              <Bar dataKey="orders" fill={COLORS.purple} radius={[6, 6, 0, 0]} maxBarSize={26} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </DataBoundary>
    </ChartCard>
  );
}
