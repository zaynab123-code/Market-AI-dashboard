import { currencySymbol } from "./settings";

export function fmtMoney(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "N/A";
  const num = Number(n);
  if (Math.abs(num) >= 1_000_000) return `${currencySymbol()} ${(num / 1_000_000).toFixed(1)}M`;
  if (Math.abs(num) >= 1_000) return `${currencySymbol()} ${(num / 1_000).toFixed(1)}K`;
  return `${currencySymbol()} ${num.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function fmtMoneyFull(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "N/A";
  return `${currencySymbol()} ${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

export function fmtNum(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "N/A";
  const num = Number(n);
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (Math.abs(num) >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toLocaleString();
}

export function fmtPct(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "N/A";
  return `${Number(n).toFixed(1)}%`;
}

export function fmtRating(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "N/A";
  return `${n} / 5`;
}

export function fmtDays(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "N/A";
  return `${n}d`;
}

export function fmtSignedPct(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "N/A";
  return `${n > 0 ? "+" : ""}${n}%`;
}
