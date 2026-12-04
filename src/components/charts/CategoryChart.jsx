import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from "recharts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import { fmtMoneyFull, fmtMoney } from "../../utils/format";
import { AXIS_PROPS, GRID_PROPS, TOOLTIP_PROPS, SERIES } from "../../utils/theme";

const shorten = (s) => (String(s).length > 18 ? `${String(s).slice(0, 17)}…` : s);

export default function CategoryChart({ limit = 10, title = "Sales by category", subtitle = "Top categories by revenue" }) {
  const { data, error, loading } = useApi(api.categories, []);
  const top = (data || []).slice(0, limit);

  return (
    <ChartCard title={title} subtitle={subtitle}>
      <DataBoundary loading={loading} error={error} height={280}>
        <div role="img" aria-label="Ranking of categories by revenue">
          <ResponsiveContainer width="100%" height={Math.max(220, top.length * 36)}>
            <BarChart data={top} layout="vertical" margin={{ left: 4, right: 16, top: 4, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
              <XAxis type="number" {...AXIS_PROPS} tickFormatter={fmtMoney} />
              <YAxis type="category" dataKey="category" {...AXIS_PROPS} width={120} tickFormatter={shorten} />
              <Tooltip {...TOOLTIP_PROPS}
                       formatter={(v, n, props) => [fmtMoneyFull(v), `${props.payload.pct_of_revenue}% of revenue`]} />
              <Bar dataKey="revenue" radius={[0, 8, 8, 0]} maxBarSize={22}>
                {top.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </DataBoundary>
    </ChartCard>
  );
}
