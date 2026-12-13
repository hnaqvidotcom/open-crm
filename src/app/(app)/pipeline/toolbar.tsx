"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Profile, Website } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/input";

export function BoardToolbar({
  view,
  canSeeTeam,
  owners,
  websites,
}: {
  view: "team" | "mine";
  canSeeTeam: boolean;
  owners: Profile[];
  websites: Website[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function set(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "view") next.delete("owner");
    router.push(`${pathname}?${next}`);
  }

  return (
    <>
      {websites.length > 1 && (
        <Select value={params.get("website") ?? ""} onChange={(e) => set("website", e.target.value)} className="w-auto">
          <option value="">All websites</option>
          {websites.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </Select>
      )}
      {view === "team" && owners.length > 0 && (
        <Select value={params.get("owner") ?? ""} onChange={(e) => set("owner", e.target.value)} className="w-auto">
          <option value="">Whole team</option>
          <option value="unassigned">Unassigned</option>
          {owners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name || p.email}
            </option>
          ))}
        </Select>
      )}
      {canSeeTeam && (
        <div className="flex rounded-lg bg-zinc-100 p-0.5">
          {(["team", "mine"] as const).map((v) => (
            <button
              key={v}
              onClick={() => set("view", v === "team" ? "" : v)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition",
                view === v ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800",
              )}
            >
              {v === "team" ? "Team board" : "My board"}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
