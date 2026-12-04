import { useRef, useState } from "react";
import { Bell, AlertTriangle } from "lucide-react";
import { api } from "../services/api";
import { useApi } from "../hooks/useApi";
import { useDismiss } from "../hooks/useDismiss";
import Badge from "./ui/Badge";
import { fmtSignedPct } from "../utils/format";

const TONE = { high: "error", medium: "warning", low: "neutral" };

/** The only alerts MarketAI has are the unusual days it detects: these ARE real, so that's what the bell shows. */
export default function NotificationBell({ navigate }) {
  const { data } = useApi(api.anomalies, []);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useDismiss(ref, open, () => setOpen(false));

  const alerts = data?.anomalies || [];
  const urgent = alerts.filter((a) => a.severity !== "low").length;

  return (
    <div className="popover-wrap" ref={ref}>
      <button className="icon-btn" onClick={() => setOpen((o) => !o)} aria-haspopup="true" aria-expanded={open}
              aria-label={urgent ? `Alerts: ${urgent} unusual days need a look` : "Alerts"}>
        <Bell size={19} />
        {urgent > 0 && <span className="bell-badge">{urgent > 9 ? "9+" : urgent}</span>}
      </button>
      {open && (
        <div className="popover popover-right" role="menu" aria-label="Alerts">
          <div className="popover-title">Unusual days detected</div>
          {alerts.length === 0 ? (
            <div className="popover-empty">Nothing unusual to report.</div>
          ) : (
            alerts.slice(0, 5).map((a) => (
              <button key={a.date} className="popover-item" role="menuitem"
                      onClick={() => { setOpen(false); navigate("anomalies"); }}>
                <span className="popover-item-icon"><AlertTriangle size={16} aria-hidden="true" /></span>
                <span className="popover-item-text">
                  <strong>{a.date}</strong>
                  <small>{a.deviation_pct !== null ? `${fmtSignedPct(a.deviation_pct)} vs expected` : "Revenue was unusual"}</small>
                </span>
                <Badge tone={TONE[a.severity]}>{a.severity}</Badge>
              </button>
            ))
          )}
          <button className="popover-footer" onClick={() => { setOpen(false); navigate("anomalies"); }}>
            View all in Anomaly Detection
          </button>
        </div>
      )}
    </div>
  );
}
