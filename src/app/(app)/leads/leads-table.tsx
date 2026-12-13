"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CalendarClock, ChevronLeft, ChevronRight, Inbox, Trash2 } from "lucide-react";
import type { Lead, Profile, Stage, Website } from "@/lib/types";
import { byIdClient, cn, formatMoney } from "@/lib/utils";
import { assignLeads, deleteLeads } from "../actions/leads";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Card, EmptyState } from "@/components/ui/misc";
import { Owner, PriorityBadge, StageBadge, WebsiteLabel } from "@/components/app/lead-bits";
import { Time } from "@/components/ui/time";

export function LeadsTable({
  leads,
  stages,
  websites,
  profiles,
  assignable,
  canAssign,
  page,
  pageCount,
}: {
  leads: Lead[];
  stages: Stage[];
  websites: Website[];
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
  const siteMap = byIdClient(websites);
  const people = byIdClient(profiles);
  const allChecked = leads.length > 0 && leads.every((l) => selected.has(l.id));

  function goPage(p: number) {
    const next = new URLSearchParams(params);
    next.set("page", String(p));
    router.push(`${pathname}?${next}`);
  }

  if (leads.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<Inbox className="size-5" />}
          title="No leads here"
          description="Leads from your website forms show up here as soon as they're submitted."
        />
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      {canAssign && selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-b border-brand-100 bg-brand-50/60 px-4 py-2.5">
          <span className="text-sm font-medium text-brand-800">{selected.size} selected</span>
          <Select
            className="h-8 w-52 text-xs"
            defaultValue=""
            disabled={pending}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              start(async () => {
                const res = await assignLeads([...selected], v === "__none" ? null : v);
                if (res.ok) {
                  toast.success(res.message);
                  setSelected(new Set());
                } else toast.error(res.error);
              });
              e.target.value = "";
            }}
          >
            <option value="">Assign to…</option>
            <option value="__none">Unassign</option>
            {assignable.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name || p.email}
              </option>
            ))}
          </Select>
          <Button
            variant="danger-ghost"
            size="sm"
            loading={pending}
            onClick={() => {
              if (!confirm(`Delete ${selected.size} lead(s)? This can't be undone.`)) return;
              start(async () => {
                const res = await deleteLeads([...selected]);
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
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-100 text-xs text-zinc-500">
              {canAssign && (
                <th className="w-10 py-2.5 pl-4">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand-600"
                    checked={allChecked}
                    onChange={(e) => setSelected(e.target.checked ? new Set(leads.map((l) => l.id)) : new Set())}
                    aria-label="Select all"
                  />
                </th>
              )}
              <th className="px-4 py-2.5 font-medium">Lead</th>
              <th className="px-4 py-2.5 font-medium">Stage</th>
              <th className="px-4 py-2.5 font-medium">Website</th>
              <th className="px-4 py-2.5 font-medium">Owner</th>
              <th className="px-4 py-2.5 text-right font-medium">Value</th>
              <th className="px-4 py-2.5 font-medium">Follow-up</th>
              <th className="px-4 py-2.5 font-medium">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-50">
            {leads.map((l) => {
              const overdue = l.next_follow_up_at && new Date(l.next_follow_up_at) < new Date() && stageMap.get(l.stage_id ?? "")?.kind === "open";
              return (
                <tr key={l.id} className={cn("group hover:bg-zinc-50/70", selected.has(l.id) && "bg-brand-50/40")}>
                  {canAssign && (
                    <td className="py-3 pl-4">
                      <input
                        type="checkbox"
                        className="size-4 accent-brand-600"
                        checked={selected.has(l.id)}
                        onChange={(e) => {
                          const next = new Set(selected);
                          if (e.target.checked) next.add(l.id);
                          else next.delete(l.id);
                          setSelected(next);
                        }}
                        aria-label={`Select ${l.name}`}
                      />
                    </td>
                  )}
                  <td className="max-w-72 px-4 py-3">
                    <Link href={`/leads/${l.id}`} className="block">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-medium text-zinc-900 group-hover:text-brand-700">{l.name || l.email || `Lead #${l.number}`}</span>
                        <PriorityBadge priority={l.priority} />
                      </span>
                      <span className="block truncate text-xs text-zinc-500">{[l.company, l.email].filter(Boolean).join(" · ") || l.phone || "—"}</span>
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <StageBadge stage={stageMap.get(l.stage_id ?? "")} />
                  </td>
                  <td className="max-w-40 px-4 py-3 text-xs">
                    <WebsiteLabel website={siteMap.get(l.website_id ?? "")} />
                  </td>
                  <td className="max-w-44 px-4 py-3 text-xs">
                    <Owner profile={people.get(l.assigned_to ?? "")} />
                  </td>
                  <td className="px-4 py-3 text-right font-medium tabular-nums">{l.value ? formatMoney(l.value, l.currency) : "—"}</td>
                  <td className={cn("px-4 py-3 text-xs", overdue ? "font-medium text-red-600" : "text-zinc-500")}>
                    {l.next_follow_up_at ? (
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="size-3.5" /> <Time value={l.next_follow_up_at} />
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-zinc-500"><Time value={l.created_at} mode="ago" /></td>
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
