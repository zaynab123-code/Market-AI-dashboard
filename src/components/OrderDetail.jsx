import { Check } from "lucide-react";
import { useApi } from "../hooks/useApi";
import { api } from "../services/api";
import { DataBoundary } from "./LoadingSkeleton";
import Modal from "./ui/Modal";
import { OrderStatusBadge } from "./ui/StatusBadge";
import { fmtMoneyFull } from "../utils/format";

const STEPS = [
  { key: "placed", label: "Order placed" },
  { key: "processing", label: "Processing" },
  { key: "shipped", label: "Shipped" },
  { key: "delivered", label: "Delivered" },
];

function stepsReached(status, hasDeliveredDate) {
  const s = (status || "").toLowerCase();
  if (s === "canceled" || s === "unavailable") return { reached: ["placed"], cancelled: true };
  if (hasDeliveredDate || s === "delivered") return { reached: STEPS.map((x) => x.key), cancelled: false };
  if (s === "shipped") return { reached: ["placed", "processing", "shipped"], cancelled: false };
  if (["invoiced", "approved", "processing"].includes(s)) return { reached: ["placed", "processing"], cancelled: false };
  return { reached: ["placed"], cancelled: false };
}

const Field = ({ label, children }) => (
  <div className="detail-field"><span>{label}</span><div>{children}</div></div>
);

export default function OrderDetail({ orderId, onClose }) {
  const { data, error, loading } = useApi(() => api.orderDetail(orderId), [orderId]);
  const { reached, cancelled } = data
    ? stepsReached(data.order_status, !!data.delivered_timestamp) : { reached: [], cancelled: false };

  return (
    <Modal title={`Order ${String(orderId).slice(0, 14)}`} onClose={onClose} size="lg">
      <DataBoundary loading={loading} error={error} height={220}>
        {data && (
          <>
            {cancelled && (
              <div className="notice notice-warn">
                This order was {data.order_status}. It did not complete the normal fulfilment flow.
              </div>
            )}
            <ol className="timeline" aria-label="Order progress">
              {STEPS.map((step, i) => {
                const done = reached.includes(step.key);
                return (
                  <li key={step.key} className={`timeline-step ${done ? "done" : ""}`}>
                    <span className="timeline-dot">{done ? <Check size={14} aria-hidden="true" /> : i + 1}</span>
                    <span className="timeline-label">{step.label}</span>
                  </li>
                );
              })}
            </ol>

            <div className="detail-grid">
              <Field label="Status"><OrderStatusBadge status={data.order_status} /></Field>
              <Field label="State">{data.customer_state || "N/A"}</Field>
              <Field label="Order date">{data.order_date}</Field>
              <Field label="Order value">{fmtMoneyFull(data.revenue)}</Field>
              <Field label="Shipping cost">{data.freight_cost !== null ? fmtMoneyFull(data.freight_cost) : "N/A"}</Field>
              <Field label="Items">{data.units}</Field>
              <Field label="Amount paid">{data.payment_value !== null ? fmtMoneyFull(data.payment_value) : "N/A"}</Field>
              <Field label="Review score">{data.review_score !== null ? `${data.review_score} / 5` : "No review yet"}</Field>
              <Field label="Delivery time">{data.delivery_days !== null ? `${data.delivery_days} days` : "Not delivered yet"}</Field>
              <Field label="Estimated delivery">{data.estimated_delivery?.split(" ")[0] || "N/A"}</Field>
              <Field label="Actual delivery">{data.delivered_timestamp?.split(" ")[0] || "Not yet"}</Field>
              <Field label="Customer"><span className="mono small">{data.customer_unique_id}</span></Field>
            </div>
          </>
        )}
      </DataBoundary>
    </Modal>
  );
}
