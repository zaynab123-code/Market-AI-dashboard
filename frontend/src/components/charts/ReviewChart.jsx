import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from "recharts";
import { Star } from "lucide-react";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import Badge from "../ui/Badge";
import { fmtNum } from "../../utils/format";
import { AXIS_PROPS, GRID_PROPS, TOOLTIP_PROPS } from "../../utils/theme";

const SCORE_COLORS = { 1: "#E65B65", 2: "#FF8A45", 3: "#E9BD43", 4: "#7BD3B5", 5: "#21C7A8" };

export default function ReviewChart() {
  const { data, error, loading } = useApi(api.reviews, []);
  const dist = (data?.distribution || []).map((d) => ({ ...d, label: `${d.score}★` }));

  return (
    <ChartCard title="Review scores" subtitle={data ? `${data.total_reviews.toLocaleString()} customer reviews` : "Customer ratings"}
      actions={data && <Badge tone="warning"><Star size={13} aria-hidden="true" /> {data.average} / 5 average</Badge>}>
      <DataBoundary loading={loading} error={error} height={240}>
        <div role="img" aria-label="Bar chart of review scores from one to five stars">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={dist} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis dataKey="label" {...AXIS_PROPS} />
              <YAxis {...AXIS_PROPS} tickFormatter={fmtNum} width={48} />
              <Tooltip {...TOOLTIP_PROPS} formatter={(v) => [v.toLocaleString(), "Reviews"]} />
              <Bar dataKey="count" radius={[8, 8, 0, 0]} maxBarSize={54}>
                {dist.map((d) => <Cell key={d.score} fill={SCORE_COLORS[d.score] || "#A0A6B5"} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </DataBoundary>
    </ChartCard>
  );
}
