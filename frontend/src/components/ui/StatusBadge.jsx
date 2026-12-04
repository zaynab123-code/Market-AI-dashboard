import Badge from "./Badge";

const ORDER_TONE = {
  delivered: "success", shipped: "info", processing: "ai", invoiced: "ai", approved: "info",
  created: "neutral", canceled: "error", unavailable: "warning", recorded: "neutral",
};
const ORDER_LABEL = { canceled: "Cancelled" };
const cap = (s) => ORDER_LABEL[s] || s.charAt(0).toUpperCase() + s.slice(1);

export function OrderStatusBadge({ status }) {
  return <Badge tone={ORDER_TONE[status] || "neutral"}>{cap(status || "unknown")}</Badge>;
}

/** Whether the parcel arrived on time. Orders that never reached the customer have no delivery verdict. */
export function DeliveryBadge({ status, isLate }) {
  if (status === "canceled" || status === "unavailable") return <span className="muted-dash">—</span>;
  if (isLate === true) return <Badge tone="warning">Late</Badge>;
  if (isLate === false) return <Badge tone="success">On time</Badge>;
  if (status === "recorded") return <span className="muted-dash">—</span>;
  return <Badge tone="info">In progress</Badge>;
}
