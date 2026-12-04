import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import Donut from "../ui/Donut";
import { fmtPct } from "../../utils/format";
import { COLORS } from "../../utils/theme";

export default function DeliveryChart() {
  const { data, error, loading } = useApi(api.delivery, []);
  const slices = data ? [
    { name: "Delivered on time", value: data.on_time_pct, color: COLORS.teal },
    { name: "Delivered late", value: data.late_pct, color: COLORS.orange },
  ] : [];

  return (
    <ChartCard title="Delivery performance" subtitle="On time versus late, among delivered orders">
      <DataBoundary loading={loading} error={error} height={260}>
        {data && (
          <Donut data={slices} centerValue={fmtPct(data.on_time_pct)} centerLabel="on time"
                 valueFormatter={(v) => `${v}%`} />
        )}
      </DataBoundary>
    </ChartCard>
  );
}
