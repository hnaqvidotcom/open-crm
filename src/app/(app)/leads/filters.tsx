"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import type { Profile, Stage, Website } from "@/lib/types";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function LeadFiltersBar({ stages, websites, owners }: { stages: Stage[]; websites: Website[]; owners: Profile[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function set(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    router.push(`${pathname}?${next}`);
  }

  const active = ["q", "website", "stage", "owner", "status"].some((k) => params.get(k));

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <form
        className="relative w-full sm:w-64"
        onSubmit={(e) => {
          e.preventDefault();
          set("q", String(new FormData(e.currentTarget).get("q") ?? "").trim());
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
        <Input key={params.get("q") ?? ""} name="q" defaultValue={params.get("q") ?? ""} placeholder="Search…" className="pl-9" />
      </form>
      <Select value={params.get("status") ?? ""} onChange={(e) => set("status", e.target.value)} className="w-auto">
        <option value="">Any status</option>
        <option value="open">Open</option>
        <option value="won">Won</option>
        <option value="lost">Lost</option>
      </Select>
      <Select value={params.get("stage") ?? ""} onChange={(e) => set("stage", e.target.value)} className="w-auto">
        <option value="">All stages</option>
        {stages.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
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
      {owners.length > 0 && (
        <Select value={params.get("owner") ?? ""} onChange={(e) => set("owner", e.target.value)} className="w-auto">
          <option value="">Anyone</option>
          <option value="me">Assigned to me</option>
          <option value="unassigned">Unassigned</option>
          {owners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name || p.email}
            </option>
          ))}
        </Select>
      )}
      <Select value={params.get("sort") ?? "created_at.desc"} onChange={(e) => set("sort", e.target.value)} className="w-auto">
        <option value="created_at.desc">Newest first</option>
        <option value="created_at.asc">Oldest first</option>
        <option value="value.desc">Highest value</option>
        <option value="next_follow_up_at.asc">Follow-up date</option>
        <option value="updated_at.desc">Recently updated</option>
      </Select>
      {active && (
        <Button variant="ghost" size="sm" onClick={() => router.push(pathname)}>
          <X className="size-3.5" /> Clear
        </Button>
      )}
    </div>
  );
}
