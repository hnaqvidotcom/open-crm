"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

const OPTIONS = [
  ["7d", "7 days"],
  ["30d", "30 days"],
  ["90d", "90 days"],
  ["month", "This month"],
];

export function RangePicker() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = params.get("range") ?? "30d";
  return (
    <div className="flex rounded-lg bg-zinc-100 p-0.5">
      {OPTIONS.map(([v, label]) => (
        <button
          key={v}
          onClick={() => router.push(v === "30d" ? pathname : `${pathname}?range=${v}`)}
          className={cn("rounded-md px-3 py-1.5 text-xs font-medium transition", current === v ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800")}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
