"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Target as TargetIcon, Trash2 } from "lucide-react";
import type { Profile, Target, TargetMetric } from "@/lib/types";
import { METRIC_LABEL, byIdClient, formatDate, formatMoney, formatNumber, toDateInput } from "@/lib/utils";
import { createTargets, deleteTarget } from "../actions/targets";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { Avatar, Badge, Card, EmptyState, Progress } from "@/components/ui/misc";

type Row = Target & { achieved: number };

function fmt(metric: TargetMetric, v: number) {
  return metric === "revenue" ? formatMoney(v) : formatNumber(v);
}

function pace(t: Row) {
  const start = new Date(t.period_start).getTime();
  const end = new Date(t.period_end).getTime() + 86400000;
  const elapsed = Math.min(1, Math.max(0, (Date.now() - start) / (end - start)));
  const expected = t.target_value * elapsed;
  if (t.achieved >= t.target_value) return { label: "Achieved", tone: "green" as const };
  if (elapsed === 0) return { label: "Not started", tone: "zinc" as const };
  return t.achieved >= expected * 0.9 ? { label: "On track", tone: "sky" as const } : { label: "Behind", tone: "amber" as const };
}

export function TargetsView({ targets, profiles, manageable, meId, canManage }: { targets: Row[]; profiles: Profile[]; manageable: Profile[]; meId: string; canManage: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const people = byIdClient(profiles);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const now = new Date();
  const monthStart = toDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
  const monthEnd = toDateInput(new Date(now.getFullYear(), now.getMonth() + 1, 0));

  const byUser = new Map<string, Row[]>();
  for (const t of targets) {
    if (!byUser.has(t.user_id)) byUser.set(t.user_id, []);
    byUser.get(t.user_id)!.push(t);
  }
  const users = [...byUser.keys()].sort((a, b) => (a === meId ? -1 : b === meId ? 1 : (people.get(a)?.full_name ?? "").localeCompare(people.get(b)?.full_name ?? "")));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-lg bg-zinc-100 p-0.5">
          {[
            ["", "Current"],
            ["1", "Past"],
          ].map(([v, label]) => (
            <button
              key={v}
              onClick={() => router.push(v ? `${pathname}?past=1` : pathname)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${(params.get("past") ?? "") === v ? "bg-white shadow-sm" : "text-zinc-500"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {canManage && manageable.length > 0 && (
          <Button onClick={() => setOpen(true)}>
            <Plus className="size-4" /> Set target
          </Button>
        )}
      </div>

      {users.length === 0 ? (
        <Card>
          <EmptyState
            icon={<TargetIcon className="size-5" />}
            title="No targets yet"
            description={canManage ? "Set monthly or quarterly goals for deals won, revenue, activities or leads contacted." : "Your manager hasn't set any targets for this period."}
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {users.map((uid) => {
            const p = people.get(uid);
            return (
              <Card key={uid} className="p-5">
                <div className="mb-4 flex items-center gap-3">
                  <Avatar name={p?.full_name || p?.email} id={uid} size={32} />
                  <div>
                    <p className="text-sm font-semibold">{uid === meId ? "You" : p?.full_name || p?.email}</p>
                    <p className="text-xs text-zinc-500">{byUser.get(uid)!.length} target(s)</p>
                  </div>
                </div>
                <ul className="space-y-4">
                  {byUser.get(uid)!.map((t) => {
                    const pct = (t.achieved / t.target_value) * 100;
                    const status = pace(t);
                    return (
                      <li key={t.id} className="group">
                        <div className="mb-1.5 flex items-center gap-2 text-sm">
                          <span className="font-medium">{METRIC_LABEL[t.metric]}</span>
                          <Badge tone={status.tone}>{status.label}</Badge>
                          <span className="ml-auto text-xs text-zinc-500 tabular-nums">
                            <b className="text-zinc-900">{fmt(t.metric, t.achieved)}</b> / {fmt(t.metric, t.target_value)}
                          </span>
                          {canManage && uid !== meId && (
                            <button
                              onClick={() => confirm("Delete this target?") && start(() => void deleteTarget(t.id))}
                              className="text-zinc-300 opacity-0 group-hover:opacity-100 hover:text-red-600"
                              aria-label="Delete target"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </div>
                        <Progress value={pct} />
                        <p className="mt-1 text-[11px] text-zinc-400">
                          {formatDate(t.period_start)} – {formatDate(t.period_end)} · {Math.round(pct)}%
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={open} onClose={() => setOpen(false)} title="Set a target" description="Pick one or more people to give them the same goal.">
        <form
          className="space-y-4"
          action={(fd) =>
            start(async () => {
              const res = await createTargets({
                user_ids: [...picked],
                metric: fd.get("metric") as TargetMetric,
                period_start: String(fd.get("period_start")),
                period_end: String(fd.get("period_end")),
                target_value: Number(fd.get("target_value")),
              });
              if (!res.ok) return void toast.error(res.error);
              toast.success(res.message);
              setOpen(false);
              setPicked(new Set());
            })
          }
        >
          <div>
            <p className="mb-1.5 text-xs font-medium text-zinc-700">People</p>
            <div className="scroll-thin max-h-44 space-y-0.5 overflow-y-auto rounded-lg border border-zinc-200 p-1.5">
              {manageable.map((p) => (
                <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-zinc-50">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand-600"
                    checked={picked.has(p.id)}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(p.id);
                      else next.delete(p.id);
                      setPicked(next);
                    }}
                  />
                  <Avatar name={p.full_name || p.email} id={p.id} size={22} />
                  <span className="text-sm">{p.full_name || p.email}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Metric">
              <Select name="metric" defaultValue="deals_won">
                {Object.entries(METRIC_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Target">
              <Input name="target_value" type="number" min={1} step="any" required placeholder="e.g. 10" />
            </Field>
            <Field label="From">
              <Input name="period_start" type="date" defaultValue={monthStart} required />
            </Field>
            <Field label="To">
              <Input name="period_end" type="date" defaultValue={monthEnd} required />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} disabled={!picked.size}>
              Save target
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
