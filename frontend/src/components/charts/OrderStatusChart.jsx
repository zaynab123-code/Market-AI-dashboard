import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { DataBoundary } from "../LoadingSkeleton";
import ChartCard from "../ui/ChartCard";
import Donut from "../ui/Donut";
import { fmtNum } from "../../utils/format";
import { STATUS_COLORS } from "../../utils/theme";

const LABELS = { canceled: "Cancelled" };
const pretty = (s) => LABELS[s] || s.charAt(0).toUpperCase() + s.slice(1);

export default function OrderStatusChart() {
  const { data, error, loading } = useApi(api.orderStatus, []);
  const slices = (data || []).map((r) => ({ name: pretty(r.status), value: r.count, color: STATUS_COLORS[r.status] || "#A0A6B5" }));
  const total = slices.reduce((a, s) => a + s.value, 0);

  return (
    <ChartCard title="Order status" subtitle="Where all orders stand">
      <DataBoundary loading={loading} error={error} height={260}>
        <Donut data={slices} centerValue={fmtNum(total)} centerLabel="orders" />
      </DataBoundary>
    </ChartCard>
  );
}
