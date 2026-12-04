import { Timer, CheckCircle2, Clock, PackageCheck } from "lucide-react";
import KpiCard from "../components/ui/KpiCard";
import DeliveryChart from "../components/charts/DeliveryChart";
import ReviewChart from "../components/charts/ReviewChart";
import { useApi } from "../hooks/useApi";
import { api } from "../services/api";
import { fmtNum, fmtPct } from "../utils/format";

export default function Delivery() {
  const { data } = useApi(api.delivery, []);
  return (
    <>
      {data && (
        <div className="kpi-grid">
          <KpiCard label="Average delivery time" icon={Timer} tone="lavender" value={`${data.avg_delivery_days} days`} note="From purchase to arrival" />
          <KpiCard label="Delivered on time" icon={CheckCircle2} tone="mint" value={fmtPct(data.on_time_pct)} note="Arrived by the promised date" />
          <KpiCard label="Delivered late" icon={Clock} tone="coral" value={fmtPct(data.late_pct)} note="Arrived after the promised date" />
          <KpiCard label="Deliveries analysed" icon={PackageCheck} tone="sky" value={fmtNum(data.delivered_orders_analyzed)} note="Orders that have arrived" />
        </div>
      )}
      <div className="dash-grid">
        <div className="span-5"><DeliveryChart /></div>
        <div className="span-7"><ReviewChart /></div>
      </div>
    </>
  );
}
