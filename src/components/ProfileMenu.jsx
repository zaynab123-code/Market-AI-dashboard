import { useRef, useState } from "react";
import { Database, Settings } from "lucide-react";
import { useDismiss } from "../hooks/useDismiss";

/** MarketAI has no user accounts, so this is a WORKSPACE menu: no fake name, no fake sign-out. */
export default function ProfileMenu({ dataset, navigate }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useDismiss(ref, open, () => setOpen(false));
  const go = (key) => { setOpen(false); navigate(key); };

  return (
    <div className="popover-wrap" ref={ref}>
      <button className="avatar" onClick={() => setOpen((o) => !o)} aria-haspopup="true" aria-expanded={open}
              aria-label="Workspace menu">MA</button>
      {open && (
        <div className="popover popover-right" role="menu" aria-label="Workspace">
          <div className="popover-title">Workspace</div>
          <div className="popover-note">
            Showing {dataset === "custom" ? "your uploaded data" : dataset === "olist" ? "the demo data (Olist)" : "no data yet"}.
          </div>
          <button className="popover-item" role="menuitem" onClick={() => go("data")}>
            <span className="popover-item-icon"><Database size={16} aria-hidden="true" /></span>
            <span className="popover-item-text"><strong>Your data</strong><small>Upload or switch dataset</small></span>
          </button>
          <button className="popover-item" role="menuitem" onClick={() => go("settings")}>
            <span className="popover-item-icon"><Settings size={16} aria-hidden="true" /></span>
            <span className="popover-item-text"><strong>Settings</strong><small>Layout, currency, defaults</small></span>
          </button>
        </div>
      )}
    </div>
  );
}
