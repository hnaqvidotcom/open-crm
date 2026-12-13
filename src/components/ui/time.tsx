"use client";

import { useSyncExternalStore } from "react";
import { formatDate, timeAgo } from "@/lib/utils";

const noop = () => () => {};

/**
 * Renders a date in the viewer's timezone. The server can't know it, so the
 * text is filled in right after hydration instead of risking a mismatch.
 */
export function Time({ value, mode = "date", className }: { value: string | null | undefined; mode?: "date" | "datetime" | "ago" | "time"; className?: string }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!value) return <span className={className}>—</span>;
  const text = !mounted
    ? " "
    : mode === "ago"
      ? timeAgo(value)
      : mode === "time"
        ? new Date(value).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
        : formatDate(value, mode === "datetime");
  return (
    <time dateTime={value} className={className} title={mounted ? new Date(value).toLocaleString() : undefined}>
      {text}
    </time>
  );
}
