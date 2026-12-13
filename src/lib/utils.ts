import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMoney(value: number, currency = "USD", compact = false) {
  if (compact) return compactMoney(value || 0, currency);
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: compact ? 1 : 0,
      notation: compact ? "compact" : "standard",
    }).format(value || 0);
  } catch {
    return `${currency} ${Math.round(value || 0).toLocaleString()}`;
  }
}

/** Deterministic compact format, identical on server and browser (Intl compact output varies by ICU build). */
function compactMoney(value: number, currency: string) {
  const symbol = currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : `${currency} `;
  const abs = Math.abs(value);
  const [div, suffix] = abs >= 1e9 ? [1e9, "B"] : abs >= 1e6 ? [1e6, "M"] : abs >= 1e3 ? [1e3, "K"] : [1, ""];
  const n = value / div;
  const text = div === 1 ? Math.round(n).toString() : (Math.round(n * 10) / 10).toString();
  return `${value < 0 ? "-" : ""}${symbol}${text.replace("-", "")}${suffix}`;
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value || 0);
}

export function formatDate(value: string | Date | null | undefined, withTime = false) {
  if (!value) return "—";
  // Plain dates (YYYY-MM-DD) are calendar days, not UTC midnight.
  const d = typeof value === "string" ? (/^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)) : value;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

export function timeAgo(value: string | Date | null | undefined) {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  const diff = (Date.now() - d.getTime()) / 1000;
  const abs = Math.abs(diff);
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, "second"],
    [3600, "minute"],
    [86400, "hour"],
    [604800, "day"],
    [2629800, "week"],
    [31557600, "month"],
  ];
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 45) return "just now";
  for (let i = 0; i < units.length; i++) {
    const [limit, unit] = units[i];
    if (abs < limit || i === units.length - 1) {
      const divisor = i === 0 ? 1 : units[i - 1][0];
      return rtf.format(-Math.round(diff / divisor), unit);
    }
  }
  return formatDate(d);
}

export function initials(name: string | null | undefined, fallback = "?") {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return fallback;
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const AVATAR_COLORS = ["#6366f1", "#0ea5e9", "#14b8a6", "#f59e0b", "#ec4899", "#8b5cf6", "#22c55e", "#f97316"];
export function colorFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

export const ROLE_LABEL = { admin: "Admin", manager: "Manager", rep: "Sales rep" } as const;

export const METRIC_LABEL = {
  deals_won: "Deals won",
  revenue: "Revenue",
  activities: "Activities",
  leads_contacted: "Leads contacted",
} as const;

export function slugify(s: string) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

export function startOfMonth(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function toDateInput(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Not a hook or render helper: safe place for clock and random reads. */
export function daysAgoIso(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

export function isPast(date: string | Date) {
  return new Date(date).getTime() < Date.now();
}

export function randomId(prefix = "") {
  return `${prefix}${Math.random().toString(36).slice(2, 9)}`;
}

export function byIdClient<T extends { id: string }>(items: T[]) {
  return new Map(items.map((i) => [i.id, i]));
}
