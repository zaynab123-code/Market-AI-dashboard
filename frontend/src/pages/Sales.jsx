import { Wallet, ShoppingBag, Receipt, CalendarDays } from "lucide-react";
import KpiCard from "../components/ui/KpiCard";
import RevenueChart from "../components/charts/RevenueChart";
import OrdersChart from "../components/charts/OrdersChart";
import CategoryChart from "../components/charts/CategoryChart";
import RegionChart from "../components/charts/RegionChart";
import { DataBoundary } from "../components/LoadingSkeleton";
import { useKpiData, comparisonProps } from "../hooks/useKpiData";
import { fmtMoney, fmtMoneyFull, fmtNum } from "../utils/format";
import { sparkSeries, rangeLabel } from "../utils/range";

export default function Sales({ range = "90d" }) {
  const { summary, error, loading, cmp, inRange } = useKpiData(range);
  const peak = inRange.reduce((best, r) => (!best || r.revenue > best.revenue ? r : best), null);

  return (
    <>
      <DataBoundary loading={loading} error={error} height={150}>
        {summary && (
          <div className="kpi-grid">
            <KpiCard label="Revenue" icon={Wallet} tone="lavender" value={fmtMoney(cmp ? cmp.current.revenue : summary.total_revenue)}
                     spark={sparkSeries(inRange, "revenue")} {...comparisonProps(cmp, "revenue", range)} />
            <KpiCard label="Orders" icon={ShoppingBag} tone="sky" value={fmtNum(cmp ? cmp.current.orders : summary.total_orders)}
                     spark={sparkSeries(inRange, "orders")} {...comparisonProps(cmp, "orders", range)} />
            <KpiCard label="Average order value" icon={Receipt} tone="mint" value={fmtMoneyFull(cmp ? cmp.current.aov : summary.avg_order_value)}
                     {...comparisonProps(cmp, "aov", range)} />
            <KpiCard label="Best day" icon={CalendarDays} tone="butter" value={peak ? fmtMoney(peak.revenue) : "N/A"}
                     note={peak ? `${peak.date}, within ${rangeLabel(range).toLowerCase()}` : undefined} />
          </div>
        )}
      </DataBoundary>

      <RevenueChart range={range} />
      <div className="dash-grid">
        <div className="span-6"><OrdersChart range={range} /></div>
        <div className="span-6"><CategoryChart /></div>
        <div className="span-12"><RegionChart /></div>
      </div>
    </>
  );
}
