"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Search, Send, Trash2, X } from "lucide-react";
import type { OutreachStage, Profile, Prospect } from "@/lib/types";
import { byIdClient, cn } from "@/lib/utils";
import { linkedinUrl } from "@/lib/socials";
import { prospectName } from "@/lib/outreach";
import { assignProspects, deleteProspects } from "../../actions/outreach";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Badge, Card, EmptyState } from "@/components/ui/misc";
import { Owner } from "@/components/app/lead-bits";
import { FollowUp, OutreachStageBadge } from "@/components/app/outreach-bits";
import { Time } from "@/components/ui/time";

export function ProspectFilters({ stages, owners }: { stages: OutreachStage[]; owners: Profile[] }) {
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
  const active = ["q", "stage", "owner", "due", "status"].some((k) => params.get(k));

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
        <Input key={params.get("q") ?? ""} name="q" defaultValue={params.get("q") ?? ""} placeholder="Name, company, LinkedIn…" className="pl-9" />
      </form>
      <Select value={params.get("due") ?? ""} onChange={(e) => set("due", e.target.value)} className="w-auto">
        <option value="">Any follow-up</option>
        <option value="overdue">Overdue</option>
        <option value="today">Due today or earlier</option>
        <option value="week">Due this week</option>
        <option value="none">No follow-up set</option>
      </Select>
      <Select value={params.get("status") ?? ""} onChange={(e) => set("status", e.target.value)} className="w-auto">
        <option value="">Any status</option>
        <option value="open">In progress</option>
        <option value="won">Meeting booked</option>
        <option value="lost">Not interested</option>
        <option value="converted">Converted to lead</option>
      </Select>
      <Select value={params.get("stage") ?? ""} onChange={(e) => set("stage", e.target.value)} className="w-auto">
        <option value="">All stages</option>
        {stages.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      {owners.length > 0 && (
        <Select value={params.get("owner") ?? ""} onChange={(e) => set("owner", e.target.value)} className="w-auto">
          <option value="">Anyone</option>
          <option value="me">Mine</option>
          {owners.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name || p.email}
            </option>
          ))}
        </Select>
      )}
      {active && (
        <Button variant="ghost" size="sm" onClick={() => router.push(pathname)}>
          <X className="size-3.5" /> Clear
        </Button>
      )}
    </div>
  );
}

export function ProspectsTable({
  prospects,
  stages,
  profiles,
  assignable,
  canAssign,
  page,
  pageCount,
}: {
  prospects: Prospect[];
  stages: OutreachStage[];
  profiles: Profile[];
  assignable: Profile[];
  canAssign: boolean;
  page: number;
  pageCount: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const stageMap = byIdClient(stages);
  const people = byIdClient(profiles);
  const allChecked = prospects.length > 0 && prospects.every((p) => selected.has(p.id));

  function goPage(p: number) {
    const next = new URLSearchParams(params);
    next.set("page", String(p));
    router.push(`${pathname}?${next}`);
  }

  if (prospects.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<Send className="size-5" />}
          title="No prospects here"
          description="Add the people you're reaching out to, or import a CSV from Sales Navigator or a spreadsheet."
        />
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-b border-brand-100 bg-brand-50/60 px-4 py-2.5">
          <span className="text-sm font-medium text-brand-800">{selected.size} selected</span>
          {canAssign && (
            <Select
              className="h-8 w-52 text-xs"
              defaultValue=""
              disabled={pending}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                start(async () => {
                  const res = await assignProspects([...selected], v);
                  if (res.ok) {
                    toast.success(res.message);
                    setSelected(new Set());
                  } else toast.error(res.error);
                });
                e.target.value = "";
              }}
            >
              <option value="">Reassign to…</option>
              {assignable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name || p.email}
                </option>
              ))}
            </Select>
          )}
          <Button
            variant="danger-ghost"
            size="sm"
            loading={pending}
            onClick={() => {
              if (!confirm(`Delete ${selected.size} prospect(s)? This can't be undone.`)) return;
              start(async () => {
                const res = await deleteProspects([...selected]);
                if (res.ok) setSelected(new Set());
                else toast.error(res.error);
              });
            }}
          >
            <Trash2 className="size-3.5" /> Delete
          </Button>
          <button className="ml-auto text-xs text-zinc-500 hover:text-zinc-800" onClick={() => setSelected(new Set())}>
            Clear selection
          </button>
        </div>
      )}
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-100 text-xs text-zinc-500">
              <th className="w-10 py-2.5 pl-4">
                <input
                  type="checkbox"
                  className="size-4 accent-brand-600"
                  checked={allChecked}
                  onChange={(e) => setSelected(e.target.checked ? new Set(prospects.map((p) => p.id)) : new Set())}
                  aria-label="Select all"
                />
              </th>
              <th className="px-4 py-2.5 font-medium">Prospect</th>
              <th className="px-4 py-2.5 font-medium">Contact</th>
              <th className="px-4 py-2.5 font-medium">Stage</th>
              <th className="px-4 py-2.5 font-medium">Owner</th>
              <th className="px-4 py-2.5 font-medium">Follow-up</th>
              <th className="px-4 py-2.5 font-medium">Last contact</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-50">
            {prospects.map((p) => {
              const stage = stageMap.get(p.stage_id ?? "");
              return (
                <tr key={p.id} className={cn("group hover:bg-zinc-50/70", selected.has(p.id) && "bg-brand-50/40")}>
                  <td className="py-3 pl-4">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand-600"
                      checked={selected.has(p.id)}
                      onChange={(e) => {
                        const next = new Set(selected);
                        if (e.target.checked) next.add(p.id);
                        else next.delete(p.id);
                        setSelected(next);
                      }}
                      aria-label={`Select ${prospectName(p)}`}
                    />
                  </td>
                  <td className="max-w-80 px-4 py-3">
                    <Link href={`/outreach/prospects/${p.id}`} className="block">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-medium text-zinc-900 group-hover:text-brand-700">{prospectName(p)}</span>
                        {p.converted_lead_id && <Badge tone="brand">Lead</Badge>}
                      </span>
                      <span className="block truncate text-xs text-zinc-500">{[p.headline, p.company].filter(Boolean).join(" · ") || "—"}</span>
                    </Link>
                  </td>
                  <td className="max-w-60 px-4 py-3 text-xs">
                    {p.linkedin && (
                      <a href={linkedinUrl(p.linkedin)} target="_blank" rel="noopener noreferrer" className="block truncate font-medium text-[#0a66c2] hover:underline">
                        in/{p.linkedin}
                      </a>
                    )}
                    <span className="block truncate text-zinc-500">{p.emails[0] ?? p.phones[0] ?? (p.linkedin ? "" : "—")}</span>
                  </td>
                  <td className="px-4 py-3">
                    <OutreachStageBadge stage={stage} />
                  </td>
                  <td className="max-w-44 px-4 py-3 text-xs">
                    <Owner profile={people.get(p.owner_id ?? "")} />
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <FollowUp at={p.next_follow_up_at} open={stage?.kind === "open"} />
                  </td>
                  <td className="px-4 py-3 text-xs text-zinc-500">{p.last_contacted_at ? <Time value={p.last_contacted_at} mode="ago" /> : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && (
        <div className="flex items-center justify-between border-t border-zinc-100 px-4 py-2.5 text-xs text-zinc-500">
          <span>
            Page {page} of {pageCount}
          </span>
          <div className="flex gap-1">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => goPage(page - 1)}>
              <ChevronLeft className="size-3.5" /> Prev
            </Button>
            <Button variant="secondary" size="sm" disabled={page >= pageCount} onClick={() => goPage(page + 1)}>
              Next <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
