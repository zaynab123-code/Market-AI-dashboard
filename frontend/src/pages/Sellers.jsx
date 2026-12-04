import { Trophy, PieChart, Store, Star } from "lucide-react";
import KpiCard from "../components/ui/KpiCard";
import ChartCard from "../components/ui/ChartCard";
import Badge from "../components/ui/Badge";
import SellerChart, { shortId } from "../components/charts/SellerChart";
import { DataBoundary } from "../components/LoadingSkeleton";
import { useApi } from "../hooks/useApi";
import { api } from "../services/api";
import { fmtMoney, fmtMoneyFull, fmtPct } from "../utils/format";

const ratingTone = (r) => (r === null || r === undefined ? "neutral" : r >= 4 ? "success" : r >= 3 ? "warning" : "error");

export default function Sellers() {
  const { data: sellers, error, loading } = useApi(api.sellers, []);
  const { data: summary } = useApi(api.summary, []);
  const rows = sellers || [];
  const top10 = rows.slice(0, 10).reduce((a, r) => a + r.revenue, 0);
  const rated = rows.filter((r) => r.avg_rating !== null && r.avg_rating !== undefined);
  const avgRating = rated.length ? rated.reduce((a, r) => a + r.avg_rating, 0) / rated.length : null;

  return (
    <>
      {rows.length > 0 && (
        <div className="kpi-grid">
          <KpiCard label="Top seller" icon={Trophy} tone="lavender" value={fmtMoney(rows[0].revenue)} note={`${rows[0].orders.toLocaleString()} orders`} />
          <KpiCard label="Top 10 share of revenue" icon={PieChart} tone="sky"
                   value={summary?.total_revenue ? fmtPct((top10 / summary.total_revenue) * 100) : "N/A"} note="How concentrated sales are" />
          <KpiCard label="Sellers ranked" icon={Store} tone="mint" value={String(rows.length)} note="Best performers shown" />
          <KpiCard label="Average rating" icon={Star} tone="butter" value={avgRating === null ? "N/A" : `${avgRating.toFixed(2)} / 5`} note="Across the ranked sellers" />
        </div>
      )}

      <SellerChart />

      <ChartCard title="Seller comparison" subtitle="Revenue, orders and customer rating side by side">
        <DataBoundary loading={loading} error={error} height={220}>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Seller</th><th className="num">Revenue</th><th className="num">Orders</th><th>Rating</th><th className="num">Share of revenue</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.seller_id}>
                    <td className="mono">{shortId(r.seller_id)}</td>
                    <td className="num">{fmtMoneyFull(r.revenue)}</td>
                    <td className="num">{r.orders.toLocaleString()}</td>
                    <td><Badge tone={ratingTone(r.avg_rating)}>{r.avg_rating ?? "N/A"}{r.avg_rating != null ? " ★" : ""}</Badge></td>
                    <td className="num">{summary?.total_revenue ? fmtPct((r.revenue / summary.total_revenue) * 100) : "N/A"}</td>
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
