import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from "recharts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import { fmtMoney, fmtMoneyFull } from "../../utils/format";
import { AXIS_PROPS, GRID_PROPS, TOOLTIP_PROPS, SERIES } from "../../utils/theme";

export const shortId = (id) => (String(id).length > 10 ? `${String(id).slice(0, 8)}…` : id);

export default function SellerChart({ limit = 10 }) {
  const { data, error, loading } = useApi(api.sellers, []);
  const top = (data || []).slice(0, limit);

  return (
    <ChartCard title="Top sellers" subtitle="Ranked by revenue">
      <DataBoundary loading={loading} error={error} height={280}>
        <div role="img" aria-label="Ranking of sellers by revenue">
          <ResponsiveContainer width="100%" height={Math.max(220, top.length * 36)}>
            <BarChart data={top} layout="vertical" margin={{ left: 4, right: 16, top: 4, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
              <XAxis type="number" {...AXIS_PROPS} tickFormatter={fmtMoney} />
              <YAxis type="category" dataKey="seller_id" {...AXIS_PROPS} width={88} tickFormatter={shortId} />
              <Tooltip {...TOOLTIP_PROPS}
                       formatter={(v, n, props) => [fmtMoneyFull(v), `${props.payload.orders} orders · ${props.payload.avg_rating ?? "no"}★`]} />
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
