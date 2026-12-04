import { useMemo } from "react";
import { Activity, Flame, Scale, MapPinned } from "lucide-react";
import { useApi } from "../hooks/useApi";
import { api } from "../services/api";
import { DataBoundary } from "../components/LoadingSkeleton";
import ChartCard from "../components/ui/ChartCard";
import KpiCard from "../components/ui/KpiCard";
import Badge from "../components/ui/Badge";
import AnomalyTimeline from "../components/charts/AnomalyTimeline";
import { fmtMoneyFull, fmtSignedPct } from "../utils/format";
import { filterByRange, rangeLabel } from "../utils/range";

const TONE = { high: "error", medium: "warning", low: "neutral" };
const signed = (n) => `${n >= 0 ? "+" : "-"}${fmtMoneyFull(Math.abs(n))}`;

export function DriverNote({ anomaly }) {
  const main = anomaly.driver;
  if (!main) {
    return (
      <p className="muted driver-note">
        This dataset has no region or category column, so what drove this day can't be broken down.
      </p>
    );
  }
  const others = ["region", "category"]
    .map((k) => anomaly.drivers?.[k])
    .filter((d) => d && !(d.dimension === main.dimension && d.name === main.name));

  return (
    <div className="driver-note">
      <div>
        <strong>What moved most:</strong> {main.dimension} <em>{main.name}</em> — {fmtMoneyFull(main.revenue_that_day)} that day
        vs {fmtMoneyFull(main.typical_daily_revenue)} typical ({signed(main.contribution)}).
      </div>
      {others.map((d) => (
        <div key={d.dimension} className="muted">
          Also notable: {d.dimension} <em>{d.name}</em> ({signed(d.contribution)}).
        </div>
      ))}
      <div className="muted small">This shows where the change was largest, not proof of why it happened.</div>
    </div>
  );
}

const mostCommon = (names) => {
  const counts = names.reduce((m, n) => m.set(n, (m.get(n) || 0) + 1), new Map());
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0] || null;
};

export default function Anomalies({ range = "90d" }) {
  const { data, error, loading } = useApi(api.anomalies, []);
  const { data: summary } = useApi(api.summary, []);
  const all = data?.anomalies || [];
  const anomalies = useMemo(
    () => filterByRange(all, "date", range, summary?.date_range?.end),
    [all, range, summary]
  );

  const high = anomalies.filter((a) => a.severity === "high").length;
  const biggest = anomalies.reduce((b, a) => (a.deviation_pct !== null && (!b || Math.abs(a.deviation_pct) > Math.abs(b.deviation_pct)) ? a : b), null);
  const common = mostCommon(anomalies.filter((a) => a.driver).map((a) => `${a.driver.dimension} ${a.driver.name}`));

  return (
    <>
      <DataBoundary loading={loading} error={error} height={150}>
        <div className="kpi-grid">
          <KpiCard label="Unusual days" icon={Activity} tone="lavender" value={String(anomalies.length)} note={rangeLabel(range)} />
          <KpiCard label="High severity" icon={Flame} tone="coral" value={String(high)} note="Furthest from normal" />
          <KpiCard label="Biggest swing" icon={Scale} tone="sky"
                   value={biggest ? fmtSignedPct(biggest.deviation_pct) : "N/A"} note={biggest ? `On ${biggest.date}` : "Nothing flagged"} />
          <KpiCard label="Most affected" icon={MapPinned} tone="mint"
                   value={common ? common[0] : "N/A"} note={common ? `Moved most on ${common[1]} unusual day${common[1] === 1 ? "" : "s"}` : "No region or category data"} />
        </div>

        <AnomalyTimeline anomalies={all} range={range} />

        <ChartCard title="What was unusual" subtitle="Isolation Forest flags days that differ from the usual pattern. Unusual doesn't automatically mean a problem">
          {anomalies.length === 0 ? (
            <div className="empty-state">No unusual days in {rangeLabel(range).toLowerCase()}.</div>
          ) : (
            <div className="anomaly-list">
              {anomalies.map((a) => (
                <article key={a.date} className="anomaly-card">
                  <div className="anomaly-head">
                    <span className="anomaly-date">{a.date}</span>
                    <Badge tone={TONE[a.severity]}>{a.severity} severity</Badge>
                  </div>
                  <div className="anomaly-body">
                    <div><span>Observed</span><strong>{fmtMoneyFull(a.observed)}</strong></div>
                    <div><span>Expected (~)</span><strong>{a.expected !== null ? fmtMoneyFull(a.expected) : "N/A"}</strong></div>
                    <div>
                      <span>Deviation</span>
                      <strong className={a.direction === "above" ? "text-up" : "text-down"}>
                        {a.deviation_pct !== null ? fmtSignedPct(a.deviation_pct) : "N/A"} {a.direction}
                      </strong>
                    </div>
                    <div><span>Orders that day</span><strong>{a.orders}</strong></div>
                  </div>
                  <DriverNote anomaly={a} />
                </article>
              ))}
            </div>
          )}
        </ChartCard>
      </DataBoundary>
    </>
  );
}
