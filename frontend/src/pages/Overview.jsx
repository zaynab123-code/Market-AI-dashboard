import { useState } from "react";
import { Wallet, ShoppingBag, Receipt, Repeat, Star, Truck, SlidersHorizontal } from "lucide-react";
import KpiCard from "../components/ui/KpiCard";
import RevenueChart from "../components/charts/RevenueChart";
import OrdersChart from "../components/charts/OrdersChart";
import OrderStatusChart from "../components/charts/OrderStatusChart";
import CategoryChart from "../components/charts/CategoryChart";
import RecentOrders from "../components/RecentOrders";
import InsightsPanel from "../components/InsightsPanel";
import CustomizeDashboard from "../components/CustomizeDashboard";
import { DataBoundary } from "../components/LoadingSkeleton";
import { useDashboardLayout, KPI_WIDGETS } from "../hooks/useDashboardLayout";
import { useKpiData, comparisonProps } from "../hooks/useKpiData";
import { fmtMoney, fmtNum, fmtPct, fmtRating, fmtDays } from "../utils/format";
import { sparkSeries, rangeLabel } from "../utils/range";

/** Section key -> how wide it is on the 12-column grid, and what it renders. */
const SECTIONS = {
  revenue_trend: { span: 8, render: ({ range }) => <RevenueChart range={range} /> },
  order_status: { span: 4, render: () => <OrderStatusChart /> },
  orders_over_time: { span: 6, render: ({ range }) => <OrdersChart range={range} /> },
  sales_performance: { span: 6, render: () => <CategoryChart limit={6} title="Sales performance" subtitle="Top categories by revenue" /> },
  recent_orders: { span: 7, render: ({ navigate }) => <RecentOrders navigate={navigate} /> },
  ai_insights: { span: 5, render: ({ navigate }) => <InsightsPanel navigate={navigate} /> },
};

export default function Overview({ navigate, range = "90d" }) {
  const layout = useDashboardLayout();
  const [customizing, setCustomizing] = useState(false);
  const { summary, error, loading, cmp, inRange } = useKpiData(range);

  const kpis = {
    kpi_revenue: () => ({ label: "Total revenue", icon: Wallet, tone: "lavender",
      value: fmtMoney(cmp ? cmp.current.revenue : summary.total_revenue),
      spark: sparkSeries(inRange, "revenue"), ...comparisonProps(cmp, "revenue", range) }),
    kpi_orders: () => ({ label: "Total orders", icon: ShoppingBag, tone: "sky",
      value: fmtNum(cmp ? cmp.current.orders : summary.total_orders),
      spark: sparkSeries(inRange, "orders"), ...comparisonProps(cmp, "orders", range) }),
    kpi_aov: () => ({ label: "Average order value", icon: Receipt, tone: "mint",
      value: fmtMoney(cmp ? cmp.current.aov : summary.avg_order_value),
      ...comparisonProps(cmp, "aov", range) }),
    kpi_repeat: () => ({ label: "Repeat customers", icon: Repeat, tone: "coral",
      value: fmtPct(summary.repeat_customer_rate_pct), note: "Of all customers, ordered more than once" }),
    kpi_rating: () => ({ label: "Average rating", icon: Star, tone: "butter",
      value: fmtRating(summary.avg_rating), note: "From customer reviews" }),
    kpi_delivery: () => ({ label: "Average delivery time", icon: Truck, tone: "pink",
      value: fmtDays(summary.avg_delivery_days), note: "From purchase to delivery" }),
  };

  const shownKpis = KPI_WIDGETS.filter((w) => layout.visible[w.key]);
  const shownSections = layout.order.filter((k) => layout.visible[k]);
  const nothingShown = shownKpis.length === 0 && shownSections.length === 0;

  return (
    <>
      <div className="page-toolbar">
        <span className="muted">Showing {rangeLabel(range).toLowerCase()}</span>
        <button className="ghost-btn" onClick={() => setCustomizing(true)}>
          <SlidersHorizontal size={16} aria-hidden="true" /> Customize dashboard
        </button>
      </div>

      {shownKpis.length > 0 && (
        <DataBoundary loading={loading} error={error} height={150}>
          {summary && (
            <div className="kpi-grid">
              {shownKpis.map((w) => <KpiCard key={w.key} {...kpis[w.key]()} />)}
            </div>
          )}
        </DataBoundary>
      )}

      <div className="dash-grid">
        {shownSections.map((key) => (
          <div key={key} className={`span-${SECTIONS[key].span}`}>
            {SECTIONS[key].render({ range, navigate })}
          </div>
        ))}
      </div>

      {nothingShown && (
        <div className="empty-state">Everything is hidden. Use "Customize dashboard" to bring widgets back.</div>
      )}

      {customizing && <CustomizeDashboard layout={layout} onClose={() => setCustomizing(false)} />}
    </>
  );
}
