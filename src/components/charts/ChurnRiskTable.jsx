import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import Badge from "../ui/Badge";
import { fmtMoneyFull } from "../../utils/format";

const TONE = { High: "error", Medium: "warning", Low: "success" };

export default function ChurnRiskTable() {
  const { data, error, loading } = useApi(() => api.churnRisk(15), []);

  return (
    <ChartCard title="Customers at risk" subtitle="An estimated risk of drifting away, not a certainty">
      <DataBoundary loading={loading} error={error} height={260}>
        {data && (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Customer</th><th>Risk</th><th>Score</th><th>Days since last order</th><th>Orders</th><th>Spent</th><th>Main factors</th></tr>
                </thead>
                <tbody>
                  {data.customers.map((c) => (
                    <tr key={c.customer_unique_id}>
                      <td className="mono">{String(c.customer_unique_id).slice(0, 12)}</td>
                      <td><Badge tone={TONE[c.risk_level]}>{c.risk_level}</Badge></td>
                      <td>{c.risk_score}/100</td>
                      <td>{c.recency_days}</td>
                      <td>{c.frequency}</td>
                      <td>{fmtMoneyFull(c.monetary)}</td>
                      <td className="small">{c.main_factors.join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">{data.methodology}</p>
          </>
        )}
      </DataBoundary>
    </ChartCard>
  );
}
