import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import Badge from "../ui/Badge";
import { fmtMoneyFull, fmtPct } from "../../utils/format";
import { AXIS_PROPS, GRID_PROPS, TOOLTIP_PROPS, COLORS } from "../../utils/theme";

export default function ShippingChart() {
  const { data, error, loading } = useApi(api.shipping, []);
  const rows = data || [];

  return (
    <>
      <ChartCard title="Shipping cost by state" subtitle="Average freight per order. Delivery isn't a flat price: it's worked out per order">
        <DataBoundary loading={loading} error={error} height={260}>
          <div role="img" aria-label="Ranking of states by average shipping cost">
            <ResponsiveContainer width="100%" height={Math.max(220, rows.length * 30)}>
              <BarChart data={rows} layout="vertical" margin={{ left: 4, right: 16, top: 4, bottom: 0 }}>
                <CartesianGrid {...GRID_PROPS} horizontal={false} vertical />
                <XAxis type="number" {...AXIS_PROPS} tickFormatter={(v) => fmtMoneyFull(v)} />
                <YAxis type="category" dataKey="customer_state" {...AXIS_PROPS} width={48} />
                <Tooltip {...TOOLTIP_PROPS} formatter={(v, n, p) => [fmtMoneyFull(v), `${p.payload.orders.toLocaleString()} orders`]} />
                <Bar dataKey="avg_freight_cost" fill={COLORS.orange} radius={[0, 8, 8, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </DataBoundary>
      </ChartCard>

      <ChartCard title="Delivery performance by state" subtitle="Average delivery time and how often parcels arrive late">
        <DataBoundary loading={loading} error={error} height={200}>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>State</th><th>Orders</th><th>Avg freight</th><th>Avg delivery</th><th>Late</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.customer_state}>
                    <td><strong>{r.customer_state}</strong></td>
                    <td>{r.orders.toLocaleString()}</td>
                    <td>{fmtMoneyFull(r.avg_freight_cost)}</td>
                    <td>{r.avg_delivery_days} days</td>
                    <td><Badge tone={r.late_pct > 30 ? "error" : r.late_pct > 15 ? "warning" : "success"}>{fmtPct(r.late_pct)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DataBoundary>
      </ChartCard>
    </>
  );
}
