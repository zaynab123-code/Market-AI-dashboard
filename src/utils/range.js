// Date-range filtering and period-over-period comparison, computed from the REAL daily series.
// "Latest" means the latest date IN THE DATA (not today): a dataset that ended in 2018 still
// gets a meaningful "last 90 days".
export const RANGES = [
  { key: "30d", label: "Last 30 days", days: 30 },
  { key: "90d", label: "Last 90 days", days: 90 },
  { key: "180d", label: "Last 6 months", days: 180 },
  { key: "365d", label: "Last 12 months", days: 365 },
  { key: "all", label: "All time", days: null },
];

const DAY = 86_400_000;
const toMs = (iso) => Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`);
const toIso = (ms) => new Date(ms).toISOString().slice(0, 10);
const daysOf = (key) => RANGES.find((r) => r.key === key)?.days ?? null;

export function rangeLabel(key) {
  return RANGES.find((r) => r.key === key)?.label ?? "All time";
}

/** Keeps rows whose date falls in the last N days of the data. Works for daily, weekly and monthly rows. */
export function filterByRange(rows, dateField, rangeKey, latestIso) {
  const days = daysOf(rangeKey);
  if (!days || !rows?.length) return rows || [];
  // `latestIso` = the last date of the DATA when `rows` is only a subset (e.g. flagged days),
  // so "the last 90 days" is measured from the end of the data, not from the newest row.
  const latest = latestIso ? toMs(latestIso) : Math.max(...rows.map((r) => toMs(r[dateField])));
  const cutoff = toIso(latest - (days - 1) * DAY);
  return rows.filter((r) => String(r[dateField]).slice(0, 10) >= cutoff);
}

function totals(rows) {
  const revenue = rows.reduce((a, r) => a + (r.revenue || 0), 0);
  const orders = rows.reduce((a, r) => a + (r.orders || 0), 0);
  return { revenue, orders, aov: orders ? revenue / orders : null };
}

const pct = (cur, prev) => (prev ? ((cur - prev) / prev) * 100 : null);

/**
 * Totals for the selected window, and the same-length window just before it.
 * `previous` / `change` are null when there is no honest comparison: "all time", or a dataset
 * that doesn't reach back far enough to cover the previous window completely.
 */
export function comparePeriods(dailyRows, rangeKey) {
  if (!dailyRows?.length) return null;
  const days = daysOf(rangeKey);
  const dated = dailyRows.map((r) => ({ ...r, ms: toMs(r.date) }));
  const first = Math.min(...dated.map((r) => r.ms));
  const last = Math.max(...dated.map((r) => r.ms));

  if (!days) return { days: null, current: totals(dated), previous: null, change: null };

  const curStart = last - (days - 1) * DAY;
  const prevStart = curStart - days * DAY;
  const current = totals(dated.filter((r) => r.ms >= curStart));
  if (first > prevStart) return { days, current, previous: null, change: null };   // not enough history

  const previous = totals(dated.filter((r) => r.ms >= prevStart && r.ms < curStart));
  return {
    days, current, previous,
    change: {
      revenue: pct(current.revenue, previous.revenue),
      orders: pct(current.orders, previous.orders),
      aov: pct(current.aov ?? 0, previous.aov ?? 0),
    },
  };
}

/** Collapses a series into at most `buckets` points (summing each bucket) for a sparkline. */
export function sparkSeries(rows, field, buckets = 24) {
  if (!rows?.length) return [];
  const sorted = [...rows].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const size = Math.ceil(sorted.length / buckets);
  const out = [];
  for (let i = 0; i < sorted.length; i += size) {
    out.push(sorted.slice(i, i + size).reduce((a, r) => a + (r[field] || 0), 0));
  }
  return out;
}

/** The sensible default chart granularity for a range, so a 30-day view isn't 1 monthly dot. */
export function autoInterval(rangeKey) {
  const days = daysOf(rangeKey);
  if (days && days <= 90) return "daily";
  if (days && days <= 365) return "weekly";
  return "monthly";
}
