import { Users, Repeat, ShoppingBasket, ShieldAlert } from "lucide-react";
import KpiCard from "../components/ui/KpiCard";
import SegmentChart from "../components/charts/SegmentChart";
import RegionChart from "../components/charts/RegionChart";
import ChurnRiskTable from "../components/charts/ChurnRiskTable";
import { DataBoundary } from "../components/LoadingSkeleton";
import { useApi } from "../hooks/useApi";
import { api } from "../services/api";
import { fmtNum, fmtPct } from "../utils/format";

export default function Customers() {
  const { data: summary, error, loading } = useApi(api.summary, []);
  const { data: risk } = useApi(() => api.churnRisk(1), []);
  const high = risk?.risk_level_counts?.High;

  return (
    <>
      <DataBoundary loading={loading} error={error} height={150}>
        {summary && (
          <div className="kpi-grid">
            <KpiCard label="Customers" icon={Users} tone="lavender" value={fmtNum(summary.unique_customers)} note="Unique buyers in your data" />
            <KpiCard label="Repeat customers" icon={Repeat} tone="sky" value={fmtPct(summary.repeat_customer_rate_pct)} note="Ordered more than once" />
            <KpiCard label="Orders per customer" icon={ShoppingBasket} tone="mint"
                     value={summary.unique_customers ? (summary.total_orders / summary.unique_customers).toFixed(2) : "N/A"} note="Average across all customers" />
            <KpiCard label="At risk of drifting away" icon={ShieldAlert} tone="coral"
                     value={high === undefined ? "N/A" : fmtNum(high)} note="Estimated from buying habits, not a certainty" />
          </div>
        )}
      </DataBoundary>

      <div className="dash-grid">
        <div className="span-7"><SegmentChart /></div>
        <div className="span-5"><RegionChart /></div>
      </div>
      <ChurnRiskTable />
    </>
  );
}
