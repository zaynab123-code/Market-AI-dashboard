import { useState } from "react";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts";
import { TOOLTIP_PROPS } from "../../utils/theme";

/** Donut with a centre total and a legend whose rows light up the matching slice on hover. */
export default function Donut({ data, centerValue, centerLabel, height = 210, valueFormatter = (v) => v.toLocaleString(), legendExtra }) {
  const [hover, setHover] = useState(null);
  const total = data.reduce((a, d) => a + d.value, 0);

  return (
    <div className="donut">
      <div className="donut-chart" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="92%"
                 paddingAngle={data.length > 1 ? 3 : 0} cornerRadius={5} stroke="none"
                 onMouseEnter={(_, i) => setHover(i)} onMouseLeave={() => setHover(null)}>
              {data.map((d, i) => (
                <Cell key={d.name} fill={d.color} fillOpacity={hover === null || hover === i ? 1 : 0.35} />
              ))}
            </Pie>
            <Tooltip {...TOOLTIP_PROPS} formatter={(v, name) => [valueFormatter(v), name]} />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center" aria-hidden="true">
          <div className="donut-center-value">{centerValue ?? valueFormatter(total)}</div>
          {centerLabel && <div className="donut-center-label">{centerLabel}</div>}
        </div>
      </div>
      <ul className="donut-legend">
        {data.map((d, i) => (
          <li key={d.name} className={hover === i ? "active" : ""}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <span className="dot" style={{ background: d.color }} />
            <span className="donut-name">{d.name}</span>
            <span className="donut-value">
              {valueFormatter(d.value)}{total ? <em> {Math.round((d.value / total) * 100)}%</em> : null}
            </span>
            {legendExtra?.(d)}
          </li>
        ))}
      </ul>
    </div>
  );
}
