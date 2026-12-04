import { useMemo } from "react";
import { api } from "../services/api";
import { useApi } from "./useApi";
import { comparePeriods, filterByRange, rangeLabel } from "../utils/range";

/** The summary plus the daily series, and the selected range compared with the period just before it. */
export function useKpiData(range) {
  const { data: summary, error, loading } = useApi(api.summary, []);
  const { data: daily } = useApi(api.daily, []);
  const cmp = useMemo(() => (daily ? comparePeriods(daily, range) : null), [daily, range]);
  const inRange = useMemo(() => filterByRange(daily || [], "date", range), [daily, range]);
  return { summary, error, loading, daily, cmp, inRange };
}

/** The honest wording for the comparison line under a number. */
export function comparisonProps(cmp, key, range) {
  if (!cmp) return {};
  if (!cmp.days) return { note: "Since the start of your data" };
  if (!cmp.previous) return { note: `${rangeLabel(range)}. Not enough history to compare` };
  return { delta: cmp.change?.[key] ?? null, deltaLabel: `vs previous ${cmp.days} days` };
}
