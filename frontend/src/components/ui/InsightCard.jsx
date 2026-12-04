import { Lightbulb, TrendingUp, AlertTriangle, Info } from "lucide-react";

const ICONS = { idea: Lightbulb, up: TrendingUp, alert: AlertTriangle, info: Info };

export default function InsightCard({ tone = "info", icon = "idea", children, meta }) {
  const Icon = ICONS[icon] || Lightbulb;
  return (
    <div className={`insight-card insight-${tone}`}>
      <span className="insight-icon"><Icon size={16} aria-hidden="true" /></span>
      <div>
        <div className="insight-text">{children}</div>
        {meta && <div className="insight-meta">{meta}</div>}
      </div>
    </div>
  );
}
