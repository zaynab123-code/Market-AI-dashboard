import { Truck, TrendingDown, TrendingUp, Clock } from "lucide-react";
import KpiCard from "../components/ui/KpiCard";
import ShippingChart from "../components/charts/ShippingChart";
import { useApi } from "../hooks/useApi";
import { api } from "../services/api";
import { fmtMoneyFull, fmtPct } from "../utils/format";

export default function Shipping() {
  const { data } = useApi(api.shipping, []);
  const rows = data || [];
  const orders = rows.reduce((a, r) => a + r.orders, 0);
  const avgFreight = orders ? rows.reduce((a, r) => a + r.avg_freight_cost * r.orders, 0) / orders : null;
  const byCost = [...rows].sort((a, b) => b.avg_freight_cost - a.avg_freight_cost);
  const worstLate = [...rows].sort((a, b) => b.late_pct - a.late_pct)[0];

  return (
    <>
      {rows.length > 0 && (
        <div className="kpi-grid">
          <KpiCard label="Average shipping cost" icon={Truck} tone="lavender" value={fmtMoneyFull(avgFreight)} note="Per order, across all states" />
          <KpiCard label="Most expensive state" icon={TrendingUp} tone="coral" value={byCost[0].customer_state} note={`${fmtMoneyFull(byCost[0].avg_freight_cost)} per order`} />
          <KpiCard label="Cheapest state" icon={TrendingDown} tone="mint" value={byCost.at(-1).customer_state} note={`${fmtMoneyFull(byCost.at(-1).avg_freight_cost)} per order`} />
          <KpiCard label="Most late deliveries" icon={Clock} tone="butter" value={worstLate.customer_state} note={`${fmtPct(worstLate.late_pct)} arrive late`} />
        </div>
      )}
      <ShippingChart />
    </>
  );
}
