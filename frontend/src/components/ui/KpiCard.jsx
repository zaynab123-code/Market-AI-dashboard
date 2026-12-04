import { ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import Sparkline from "./Sparkline";
import { fmtSignedPct } from "../../utils/format";

/** tone picks the pastel background; `accent` is the vibrant colour for the icon chip and sparkline. */
const TONES = {
  lavender: { bg: "var(--lavender)", accent: "#8058E8" },
  sky: { bg: "var(--sky)", accent: "#315CF5" },
  mint: { bg: "var(--mint-soft)", accent: "#21A675" },
  coral: { bg: "var(--coral-soft)", accent: "#E8702B" },
  butter: { bg: "var(--butter)", accent: "#C99A18" },
  pink: { bg: "var(--pink-soft)", accent: "#E779B8" },
};

function Delta({ pct, label }) {
  if (pct === null || pct === undefined || Number.isNaN(pct)) return null;
  const tone = Math.abs(pct) < 0.05 ? "flat" : pct > 0 ? "up" : "down";
  const Icon = tone === "up" ? ArrowUpRight : tone === "down" ? ArrowDownRight : Minus;
  return (
    <div className={`kpi-delta kpi-delta-${tone}`}>
      <Icon size={16} aria-hidden="true" />
      <strong>{fmtSignedPct(Math.round(pct * 10) / 10)}</strong>
      <span>{label}</span>
    </div>
  );
}

export default function KpiCard({ label, value, icon: Icon, tone = "lavender", delta, deltaLabel, note, spark }) {
  const t = TONES[tone] || TONES.lavender;
  return (
    <div className="kpi-card" style={{ background: t.bg }}>
      <div className="kpi-top">
        <span className="kpi-label">{label}</span>
        {Icon && <span className="kpi-icon" style={{ background: t.accent }}><Icon size={18} aria-hidden="true" /></span>}
      </div>
      <div className="kpi-value">{value ?? "N/A"}</div>
      <div className="kpi-bottom">
        <div className="kpi-meta">
          {delta !== undefined && delta !== null ? <Delta pct={delta} label={deltaLabel} /> : null}
          {note && <div className="kpi-note">{note}</div>}
        </div>
        {spark && <Sparkline values={spark} color={t.accent} />}
      </div>
    </div>
  );
}
