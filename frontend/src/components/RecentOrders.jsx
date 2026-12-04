import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { api } from "../services/api";
import { useApi } from "../hooks/useApi";
import { DataBoundary } from "./LoadingSkeleton";
import ChartCard from "./ui/ChartCard";
import { OrderStatusBadge } from "./ui/StatusBadge";
import OrderDetail from "./OrderDetail";
import { fmtMoneyFull } from "../utils/format";

export default function RecentOrders({ navigate, limit = 6 }) {
  const { data, error, loading } = useApi(() => api.orders({ page: 1, pageSize: limit }), []);
  const [openId, setOpenId] = useState(null);
  const rows = data?.orders || [];

  return (
    <ChartCard title="Recent orders" subtitle="The latest orders in your data">
      <DataBoundary loading={loading} error={error} height={220}>
        <div className="table-wrap">
          <table className="data-table table-compact">
            <thead><tr><th>Order</th><th>Date</th><th>Status</th><th className="num">Value</th></tr></thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.order_id} className="clickable-row" tabIndex={0}
                    onClick={() => setOpenId(o.order_id)}
                    onKeyDown={(e) => e.key === "Enter" && setOpenId(o.order_id)}>
                  <td className="mono">{String(o.order_id).slice(0, 10)}</td>
                  <td>{o.order_date}</td>
                  <td><OrderStatusBadge status={o.order_status} /></td>
                  <td className="num">{fmtMoneyFull(o.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {navigate && (
          <button className="link-btn" onClick={() => navigate("orders")}>
            View all orders <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}
      </DataBoundary>
      {openId && <OrderDetail orderId={openId} onClose={() => setOpenId(null)} />}
    </ChartCard>
  );
}
