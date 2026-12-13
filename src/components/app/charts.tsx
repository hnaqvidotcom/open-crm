"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** Single-series column chart (one hue = magnitude). Hover shows the exact value. */
export function ColumnChart({ data, label, height = 180 }: { data: { key: string; label: string; value: number }[]; label: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const nice = niceMax(max);
  const ticks = [0, nice / 2, nice];

  return (
    <div className="relative">
      <div className="flex" style={{ height }}>
        <div className="flex w-8 flex-col justify-between pr-2 text-right text-[10px] text-zinc-400 tabular-nums">
          {[...ticks].reverse().map((t) => (
            <span key={t} className="-translate-y-1/2 first:translate-y-0 last:translate-y-0">
              {formatTick(t)}
            </span>
          ))}
        </div>
        <div className="relative flex-1 border-b border-zinc-200">
          <div className="absolute inset-x-0 top-0 border-t border-dashed border-zinc-100" />
          <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-zinc-100" />
          <div className="absolute inset-0 flex items-end gap-[2px]" onMouseLeave={() => setHover(null)}>
            {data.map((d, i) => (
              <div key={d.key} className="relative flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)}>
                <div
                  className={cn("w-full rounded-t-[4px] transition-colors", hover === i ? "bg-brand-700" : "bg-brand-500")}
                  style={{ height: `${(d.value / nice) * 100}%`, minHeight: d.value ? 2 : 0 }}
                />
              </div>
            ))}
          </div>
          {hover !== null && (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs whitespace-nowrap text-white shadow-lg"
              style={{ left: `${((hover + 0.5) / data.length) * 100}%` }}
            >
              <span className="text-zinc-400">{data[hover].label}</span> · <b>{data[hover].value}</b> {label.toLowerCase()}
            </div>
          )}
        </div>
      </div>
      <div className="mt-1.5 flex justify-between pl-8 text-[10px] text-zinc-400">
        <span>{data[0]?.label}</span>
        <span>{data[Math.floor(data.length / 2)]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
      <table className="sr-only">
        <caption>{label} per day</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <th>{d.label}</th>
              <td>{d.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Horizontal bars with the value at the tip. Identity lives in the dot, not the bar. */
export function BarList({ rows, empty = "No data yet" }: { rows: { key: string; label: string; dot?: string; value: number; display?: string; sub?: string }[]; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="py-6 text-center text-xs text-zinc-500">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className="group" title={`${r.label}: ${r.display ?? r.value}`}>
          <div className="mb-1 flex items-center gap-2 text-xs">
            {r.dot && <span className="size-2 shrink-0 rounded-full" style={{ background: r.dot }} />}
            <span className="truncate text-zinc-700">{r.label}</span>
            {r.sub && <span className="text-zinc-400">{r.sub}</span>}
            <span className="ml-auto font-medium text-zinc-900 tabular-nums">{r.display ?? r.value}</span>
          </div>
          <div className="h-2 w-full rounded-full bg-zinc-100">
            <div className="h-full rounded-full bg-brand-500 transition-colors group-hover:bg-brand-700" style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function niceMax(v: number) {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= v) return m * pow;
  return 10 * pow;
}

function formatTick(v: number) {
  return v >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : String(Math.round(v * 10) / 10);
}
