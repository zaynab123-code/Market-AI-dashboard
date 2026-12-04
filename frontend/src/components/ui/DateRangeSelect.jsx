import { Calendar } from "lucide-react";
import { RANGES } from "../../utils/range";

export default function DateRangeSelect({ value, onChange }) {
  return (
    <label className="select-pill">
      <Calendar size={16} aria-hidden="true" />
      <select aria-label="Date range" value={value} onChange={(e) => onChange(e.target.value)}>
        {RANGES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
      </select>
    </label>
  );
}
