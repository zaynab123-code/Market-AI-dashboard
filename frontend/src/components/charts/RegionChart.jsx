import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from "recharts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import { fmtMoney, fmtMoneyFull } from "../../utils/format";
import { AXIS_PROPS, GRID_PROPS, TOOLTIP_PROPS, COLORS } from "../../utils/theme";

export default function RegionChart({ limit = 10 }) {
  const { data, error, loading } = useApi(api.regions, []);
  const top = (data || []).slice(0, limit);

  return (
    <ChartCard title="Revenue by state" subtitle="Where customers are, ranked by revenue">
      <DataBoundary loading={loading} error={error} height={260}>
        <div role="img" aria-label="Ranking of states by revenue">
          <ResponsiveContainer width="100%" height={Math.max(220, top.length * 32)}>
            <BarChart data={top} layout="vertical" margin={{ left: 4, right: 16, top: 4, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
              <XAxis type="number" {...AXIS_PROPS} tickFormatter={fmtMoney} />
              <YAxis type="category" dataKey="customer_state" {...AXIS_PROPS} width={48} />
              <Tooltip {...TOOLTIP_PROPS} formatter={(v, n, p) => [fmtMoneyFull(v), `${p.payload.orders.toLocaleString()} orders`]} />
              <Bar dataKey="revenue" radius={[0, 8, 8, 0]} maxBarSize={20}>
                {top.map((_, i) => <Cell key={i} fill={i === 0 ? COLORS.teal : "#7BD3B5"} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </DataBoundary>
    </ChartCard>
  );
}
