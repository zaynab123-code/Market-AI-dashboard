import { Lightbulb } from "lucide-react";
import AIAssistant from "../components/AIAssistant";
import { InsightList } from "../components/InsightsPanel";
import { useApi } from "../hooks/useApi";
import { api } from "../services/api";

export default function AIAssistantPage() {
  const { data: report } = useApi(api.weeklyReport, []);
  // Insight cards are the weekly report's own sentences (computed from real numbers). No data, no cards.
  const intro = report ? (
    <div className="ai-insights">
      <div className="ai-insights-title"><Lightbulb size={16} aria-hidden="true" /> What stands out in your data right now</div>
      <InsightList report={report} limit={3} />
    </div>
  ) : null;
  return <AIAssistant intro={intro} />;
}
