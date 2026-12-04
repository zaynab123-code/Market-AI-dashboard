import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import Donut from "../ui/Donut";
import { fmtMoneyFull, fmtNum } from "../../utils/format";
import { SEGMENT_COLORS } from "../../utils/theme";

export default function SegmentChart() {
  const { data, error, loading } = useApi(api.segments, []);
  const segments = data?.segments || [];
  const slices = segments.map((s) => ({ name: s.segment, value: s.customers, color: SEGMENT_COLORS[s.segment] || "#A0A6B5" }));

  return (
    <ChartCard title="Customer segments" subtitle="Grouped by how recently, how often and how much they buy (RFM + KMeans)">
      <DataBoundary loading={loading} error={error} height={300}>
        <Donut data={slices} centerValue={fmtNum(data?.total_customers ?? 0)} centerLabel="customers" />
        <div className="table-wrap segment-table">
          <table className="data-table">
            <thead>
              <tr><th>Segment</th><th>Customers</th><th>Days since last order</th><th>Orders each</th><th>Spend to date</th></tr>
            </thead>
            <tbody>
              {segments.map((s) => (
                <tr key={s.segment}>
                  <td><span className="dot" style={{ background: SEGMENT_COLORS[s.segment] || "#A0A6B5" }} /> {s.segment}</td>
                  <td>{s.customers.toLocaleString()}</td>
                  <td>{s.avg_recency_days}</td>
                  <td>{s.avg_frequency}</td>
                  <td>{fmtMoneyFull(s.avg_monetary)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">Spend to date is what each group has actually spent so far, an observed total rather than a prediction of future value.</p>
      </DataBoundary>
    </ChartCard>
  );
}
