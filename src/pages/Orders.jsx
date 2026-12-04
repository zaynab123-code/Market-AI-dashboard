import { useState } from "react";
import { Search, ArrowUp, ArrowDown, ArrowUpDown, ChevronLeft, ChevronRight, Package, CheckCircle2, Hourglass, XCircle } from "lucide-react";
import { useApi } from "../hooks/useApi";
import { useDebounced } from "../hooks/useDebounced";
import { api } from "../services/api";
import { DataBoundary } from "../components/LoadingSkeleton";
import ChartCard from "../components/ui/ChartCard";
import KpiCard from "../components/ui/KpiCard";
import { OrderStatusBadge, DeliveryBadge } from "../components/ui/StatusBadge";
import OrderDetail from "../components/OrderDetail";
import { fmtMoneyFull, fmtNum, fmtPct } from "../utils/format";

const STATUS_OPTIONS = ["", "delivered", "shipped", "processing", "canceled", "invoiced", "approved", "unavailable"];
const STATUS_LABEL = { "": "All statuses", canceled: "Cancelled" };

// label, the server-side sort key (null = not sortable), and whether to start descending
const COLUMNS = [
  { label: "Order" },
  { label: "Date", sort: "order_date", desc: true },
  { label: "Status", sort: "order_status" },
  { label: "State", sort: "customer_state" },
  { label: "Value", sort: "revenue", desc: true, num: true },
  { label: "Shipping", sort: "freight_cost", desc: true, num: true },
  { label: "Delivery time", sort: "delivery_days", desc: true, num: true },
  { label: "Delivery" },
  { label: "Rating", sort: "review_score", desc: true, num: true },
];

function StatusKpis() {
  const { data } = useApi(api.orderStatus, []);
  if (!data) return null;               // not available for every dataset: the table below still works
  const count = (...names) => data.filter((r) => names.includes(r.status)).reduce((a, r) => a + r.count, 0);
  const total = data.reduce((a, r) => a + r.count, 0);
  const delivered = count("delivered");
  return (
    <div className="kpi-grid">
      <KpiCard label="All orders" value={fmtNum(total)} icon={Package} tone="lavender" note="Every order in your data" />
      <KpiCard label="Delivered" value={fmtNum(delivered)} icon={CheckCircle2} tone="mint" note={`${fmtPct(total ? (delivered / total) * 100 : 0)} of orders`} />
      <KpiCard label="On their way" value={fmtNum(count("shipped", "processing", "invoiced", "approved", "created"))} icon={Hourglass} tone="sky" note="Shipped or being prepared" />
      <KpiCard label="Cancelled or unavailable" value={fmtNum(count("canceled", "unavailable"))} icon={XCircle} tone="coral" note="Never reached the customer" />
    </div>
  );
}

export default function Orders({ initialSearch = "" }) {
  const [searchInput, setSearchInput] = useState(initialSearch);
  const search = useDebounced(searchInput, 300);
  const [status, setStatus] = useState("");
  const [state, setState] = useState("");
  const [sortBy, setSortBy] = useState("order_date");
  const [sortDir, setSortDir] = useState("desc");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);

  const { data, error, loading } = useApi(
    () => api.orders({ page, pageSize: 20, search, status, state, sortBy, sortDir }),
    [page, search, status, state, sortBy, sortDir]
  );
  const rows = data?.orders || [];

  const changeFilter = (setter) => (value) => { setter(value); setPage(1); };
  const clickSort = (col) => {
    if (!col.sort) return;
    if (sortBy === col.sort) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortBy(col.sort); setSortDir(col.desc ? "desc" : "asc"); }
    setPage(1);
  };

  return (
    <>
      <StatusKpis />

      <ChartCard title="All orders" subtitle="Click a column to sort, or a row to open the order">
        <div className="filter-row">
          <label className="search-field">
            <Search size={17} aria-hidden="true" />
            <input value={searchInput} onChange={(e) => { setSearchInput(e.target.value); setPage(1); }}
                   placeholder="Search by order ID or customer ID…" aria-label="Search orders" />
          </label>
          <select value={status} onChange={(e) => changeFilter(setStatus)(e.target.value)} aria-label="Filter by status">
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s] ?? s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
          <input className="state-input" value={state} maxLength={2} placeholder="State"
                 onChange={(e) => changeFilter(setState)(e.target.value.toUpperCase())} aria-label="Filter by state (e.g. SP)" />
        </div>

        <DataBoundary loading={loading} error={error} height={320}>
          {rows.length === 0 ? (
            <div className="empty-state">No orders match these filters.</div>
          ) : (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      {COLUMNS.map((c) => {
                        const active = c.sort && sortBy === c.sort;
                        const Icon = active ? (sortDir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                        return (
                          <th key={c.label} className={c.num ? "num" : ""}
                              aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : undefined}>
                            {c.sort ? (
                              <button className={`th-sort ${active ? "active" : ""}`} onClick={() => clickSort(c)}>
                                {c.label} <Icon size={13} aria-hidden="true" />
                              </button>
                            ) : c.label}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((o) => (
                      <tr key={o.order_id} className="clickable-row" tabIndex={0}
                          onClick={() => setOpenId(o.order_id)}
                          onKeyDown={(e) => e.key === "Enter" && setOpenId(o.order_id)}>
                        <td className="mono">{String(o.order_id).slice(0, 10)}</td>
                        <td>{o.order_date}</td>
                        <td><OrderStatusBadge status={o.order_status} /></td>
                        <td>{o.customer_state || "N/A"}</td>
                        <td className="num">{fmtMoneyFull(o.revenue)}</td>
                        <td className="num">{o.freight_cost !== null ? fmtMoneyFull(o.freight_cost) : "N/A"}</td>
                        <td className="num">{o.delivery_days !== null ? `${o.delivery_days} d` : "—"}</td>
                        <td><DeliveryBadge status={o.order_status} isLate={o.is_late} /></td>
                        <td className="num">{o.review_score !== null ? `${o.review_score} ★` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pagination">
                <button className="ghost-btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  <ChevronLeft size={16} aria-hidden="true" /> Previous
                </button>
                <span className="muted">Page {data.page} of {data.total_pages} ({data.total.toLocaleString()} orders)</span>
                <button className="ghost-btn" disabled={page >= data.total_pages} onClick={() => setPage((p) => p + 1)}>
                  Next <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            </>
          )}
        </DataBoundary>
      </ChartCard>

      {openId && <OrderDetail orderId={openId} onClose={() => setOpenId(null)} />}
    </>
  );
}
