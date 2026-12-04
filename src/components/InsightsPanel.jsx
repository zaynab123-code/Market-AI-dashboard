import { Sparkles, ArrowRight } from "lucide-react";
import { api } from "../services/api";
import { useApi } from "../hooks/useApi";
import { DataBoundary } from "./LoadingSkeleton";
import ChartCard from "./ui/ChartCard";
import InsightCard from "./ui/InsightCard";
import Badge from "./ui/Badge";

/** Insights are the weekly report's own sentences: each is computed from real numbers (no text is invented here). */
function look(insight) {
  const src = insight.grounded_on || "";
  if (src.startsWith("analytics.metric_change")) {
    return / down /.test(insight.text) ? { tone: "warning", icon: "alert" } : { tone: "success", icon: "up" };
  }
  if (/anomaly|shipping|churn/.test(src)) return { tone: "warning", icon: "alert" };
  return { tone: "info", icon: "idea" };
}

export function InsightList({ report, limit = 4 }) {
  const action = report.recommended_actions?.[0];
  return (
    <div className="insight-list">
      {report.key_insights.slice(0, limit).map((i) => {
        const { tone, icon } = look(i);
        return <InsightCard key={i.text} tone={tone} icon={icon}>{i.text}</InsightCard>;
      })}
      {action && (
        <InsightCard tone="ai" icon="idea" meta={action.reason}>
          <strong>Suggested next step:</strong> {action.text}
        </InsightCard>
      )}
    </div>
  );
}

export default function InsightsPanel({ navigate, limit = 4 }) {
  const { data, error, loading } = useApi(api.weeklyReport, []);
  return (
    <ChartCard title="AI business insights" subtitle="Worked out from your data this week"
               actions={<Badge tone="ai"><Sparkles size={12} aria-hidden="true" /> AI</Badge>}>
      <DataBoundary loading={loading} error={error} height={220}>
        {data && <InsightList report={data} limit={limit} />}
        {navigate && (
          <button className="link-btn" onClick={() => navigate("ai")}>
            Ask the assistant a question <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}
      </DataBoundary>
    </ChartCard>
  );
}
