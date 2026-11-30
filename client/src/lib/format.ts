import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";

export type RouterOutputs = inferRouterOutputs<AppRouter>;
export type Range = "24h" | "7d" | "30d";

export const RANGE_LABELS: Record<Range, { short: string; long: string; previous: string }> = {
  "24h": { short: "24h", long: "Last 24 hours", previous: "previous 24 hours" },
  "7d": { short: "7d", long: "Last 7 days", previous: "previous 7 days" },
  "30d": { short: "30d", long: "Last 30 days", previous: "previous 30 days" },
};

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const compactFmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export const formatNumber = (value: number) => integer.format(value);
export const formatCompact = (value: number) => (Math.abs(value) < 10_000 ? integer.format(value) : compactFmt.format(value));
export const formatPercent = (fraction: number, digits = 1) => `${(fraction * 100).toFixed(digits)}%`;
export const formatDecimal = (value: number, digits = 2) => value.toFixed(digits);

export function formatDuration(seconds: number) {
  if (!seconds || seconds < 1) return "0s";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.round(seconds % 60);
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s.toString().padStart(2, "0")}s`;
  return `${s}s`;
}

export function timeAgo(value: string | Date | null | undefined) {
  if (!value) return "never";
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export const formatClock = (value: string | Date) => new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const formatDateTime = (value: string | Date) => new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
export const formatBucket = (value: string, bucket: "hour" | "day") =>
  bucket === "hour" ? new Date(value).toLocaleTimeString([], { hour: "numeric" }) : new Date(value).toLocaleDateString([], { month: "short", day: "numeric" });

export type DeltaKind = "relative" | "points";

/**
 * Period-over-period change. Counts use relative change; rates use percentage
 * points (a 4% → 5% conversion rate is +1.0 pt, not +25%).
 */
export function computeDelta(current: number, previous: number, kind: DeltaKind = "relative") {
  if (kind === "points") {
    const diff = current - previous;
    return { value: diff, label: `${diff >= 0 ? "+" : "−"}${Math.abs(diff * 100).toFixed(1)} pts`, comparable: true };
  }
  if (previous === 0) return { value: current > 0 ? Infinity : 0, label: current > 0 ? "new" : "—", comparable: false };
  const diff = (current - previous) / previous;
  return { value: diff, label: `${diff >= 0 ? "+" : "−"}${Math.abs(diff * 100).toFixed(Math.abs(diff) < 0.1 ? 1 : 0)}%`, comparable: true };
}

export function initials(label: string) {
  if (label.startsWith("Anonymous")) return "?";
  return label.split(/\s+/).map(part => part[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const escape = (value: string | number | null | undefined) => {
    const text = value === null || value === undefined ? "" : String(value);
    // Neutralise spreadsheet formula injection and quote when needed.
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const blob = new Blob([rows.map(row => row.map(escape).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
