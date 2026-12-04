import { CreditCard, Wallet, Layers, Info } from "lucide-react";
import KpiCard from "../components/ui/KpiCard";
import ChartCard from "../components/ui/ChartCard";
import PaymentChart, { PaymentValueChart } from "../components/charts/PaymentChart";
import { DataBoundary } from "../components/LoadingSkeleton";
import { useApi } from "../hooks/useApi";
import { api } from "../services/api";
import { fmtMoney, fmtMoneyFull, fmtNum, fmtPct } from "../utils/format";

const pretty = (s) => ({ credit_card: "Credit card", boleto: "Boleto (bank slip)", debit_card: "Debit card", voucher: "Voucher" }[s]
  || s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()));

export default function Payments() {
  const { data, error, loading } = useApi(api.payments, []);
  const rows = data || [];
  const totalValue = rows.reduce((a, r) => a + r.total_value, 0);
  const totalOrders = rows.reduce((a, r) => a + r.orders, 0);
  const top = [...rows].sort((a, b) => b.orders - a.orders)[0];

  return (
    <>
      {rows.length > 0 && (
        <div className="kpi-grid">
          <KpiCard label="Most used method" icon={CreditCard} tone="lavender" value={pretty(top.payment_type)}
                   note={`${fmtPct(totalOrders ? (top.orders / totalOrders) * 100 : 0)} of orders`} />
          <KpiCard label="Total paid" icon={Wallet} tone="sky" value={fmtMoney(totalValue)} note="Across every payment method" />
          <KpiCard label="Methods in use" icon={Layers} tone="mint" value={String(rows.length)} note="Different ways customers pay" />
        </div>
      )}

      <div className="dash-grid">
        <div className="span-5"><PaymentChart /></div>
        <div className="span-7"><PaymentValueChart /></div>
      </div>

      <ChartCard title="Transaction summary" subtitle="Each payment method in numbers">
        <DataBoundary loading={loading} error={error} height={200}>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Method</th><th className="num">Orders</th><th className="num">Total value</th><th className="num">Avg installments</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.payment_type}>
                    <td>{pretty(r.payment_type)}</td>
                    <td className="num">{fmtNum(r.orders)}</td>
                    <td className="num">{fmtMoneyFull(r.total_value)}</td>
                    <td className="num">{r.avg_installments}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="notice notice-info">
            <Info size={16} aria-hidden="true" />
            <span>Failed or refused transactions aren't part of this dataset, so only completed payments are shown here.</span>
          </div>
        </DataBoundary>
      </ChartCard>
    </>
  );
}
