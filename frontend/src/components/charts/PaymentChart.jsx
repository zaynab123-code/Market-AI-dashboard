import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from "recharts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import Donut from "../ui/Donut";
import { fmtMoneyFull, fmtMoney, fmtNum } from "../../utils/format";
import { AXIS_PROPS, GRID_PROPS, TOOLTIP_PROPS, SERIES } from "../../utils/theme";

const pretty = (s) => ({ credit_card: "Credit card", boleto: "Boleto (bank slip)", debit_card: "Debit card", voucher: "Voucher", not_defined: "Not defined" }[s]
  || s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));

export default function PaymentChart() {
  const { data, error, loading } = useApi(api.payments, []);
  const rows = data || [];
  const slices = rows.map((r, i) => ({ name: pretty(r.payment_type), value: r.orders, color: SERIES[i % SERIES.length] }));

  return (
    <ChartCard title="Payment methods" subtitle="Share of orders by how they were paid">
      <DataBoundary loading={loading} error={error} height={260}>
        <Donut data={slices} centerValue={fmtNum(slices.reduce((a, s) => a + s.value, 0))} centerLabel="orders" />
      </DataBoundary>
    </ChartCard>
  );
}

export function PaymentValueChart() {
  const { data, error, loading } = useApi(api.payments, []);
  const rows = (data || []).map((r) => ({ ...r, name: pretty(r.payment_type) }));
  return (
    <ChartCard title="Value by payment method" subtitle="Total amount paid with each method">
      <DataBoundary loading={loading} error={error} height={260}>
        <div role="img" aria-label="Bar chart of total payment value by method">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="name" {...AXIS_PROPS} />
              <YAxis {...AXIS_PROPS} tickFormatter={fmtMoney} width={64} />
              <Tooltip {...TOOLTIP_PROPS} formatter={(v) => [fmtMoneyFull(v), "Total value"]} />
              <Bar dataKey="total_value" radius={[8, 8, 0, 0]} maxBarSize={56}>
                {rows.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </DataBoundary>
    </ChartCard>
  );
}
