import { ArrowUp, ArrowDown, RotateCcw } from "lucide-react";
import { KPI_WIDGETS, SECTION_WIDGETS } from "../hooks/useDashboardLayout";

/** Show/hide every widget, reorder the sections, restore the default. `layout` is useDashboardLayout()'s result. */
export default function LayoutEditor({ layout }) {
  const { visible, order, toggle, move, reset } = layout;
  const label = (key) => SECTION_WIDGETS.find((w) => w.key === key)?.label;

  return (
    <div className="layout-editor">
      <h3 className="subhead">Key numbers</h3>
      <div className="check-grid">
        {KPI_WIDGETS.map((w) => (
          <label key={w.key} className="check-row">
            <input type="checkbox" checked={!!visible[w.key]} onChange={() => toggle(w.key)} />
            <span>{w.label}</span>
          </label>
        ))}
      </div>

      <h3 className="subhead">Sections, in the order they appear</h3>
      <ol className="order-list">
        {order.map((key, i) => (
          <li key={key}>
            <label className="check-row">
              <input type="checkbox" checked={!!visible[key]} onChange={() => toggle(key)} />
              <span>{label(key)}</span>
            </label>
            <span className="order-buttons">
              <button className="icon-btn icon-btn-sm" aria-label={`Move ${label(key)} up`} disabled={i === 0} onClick={() => move(key, -1)}>
                <ArrowUp size={15} />
              </button>
              <button className="icon-btn icon-btn-sm" aria-label={`Move ${label(key)} down`} disabled={i === order.length - 1} onClick={() => move(key, 1)}>
                <ArrowDown size={15} />
              </button>
            </span>
          </li>
        ))}
      </ol>

      <button className="ghost-btn" onClick={reset}><RotateCcw size={15} aria-hidden="true" /> Restore default layout</button>
    </div>
  );
}
