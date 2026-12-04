// One place for chart styling so every chart looks like it belongs to the same product.
export const COLORS = {
  blue: "#315CF5", purple: "#8058E8", teal: "#21C7A8",
  orange: "#FF8A45", pink: "#E779B8", yellow: "#E9BD43",
};
export const SERIES = [COLORS.blue, COLORS.purple, COLORS.teal, COLORS.orange, COLORS.pink, COLORS.yellow];

export const AXIS_TICK = { fontSize: 12, fill: "#5A6278" };
export const AXIS_PROPS = { tick: AXIS_TICK, tickLine: false, axisLine: { stroke: "#E9EAF2" } };
export const GRID_PROPS = { stroke: "#EEF0F7", strokeDasharray: "3 3", vertical: false };

export const TOOLTIP_PROPS = {
  contentStyle: {
    background: "#FFFFFF", border: "1px solid #E9EAF2", borderRadius: 12,
    boxShadow: "0 8px 24px rgba(32, 36, 60, 0.10)", fontSize: 13, color: "#20243C",
  },
  labelStyle: { color: "#20243C", fontWeight: 600, marginBottom: 4 },
  itemStyle: { color: "#20243C" },
  cursor: { fill: "rgba(49, 92, 245, 0.06)" },
};

export const STATUS_COLORS = {
  delivered: "#21C7A8", shipped: "#315CF5", processing: "#8058E8", invoiced: "#E779B8",
  approved: "#4388E8", created: "#A0A6B5", canceled: "#E65B65", unavailable: "#E9BD43",
  recorded: "#8058E8",
};
export const SEGMENT_COLORS = {
  "High Value": "#8058E8", Frequent: "#315CF5", Occasional: "#21C7A8", Inactive: "#A0A6B5",
};
