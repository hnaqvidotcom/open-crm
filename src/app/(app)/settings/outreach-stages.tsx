"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { OutreachEvent, OutreachStage, StageKind } from "@/lib/types";
import { OUTREACH_EVENTS } from "@/lib/outreach";
import { saveOutreachStages } from "../actions/outreach";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Card, CardHeader } from "@/components/ui/misc";

type Row = { id?: string; key: string; name: string; kind: StageKind; color: string; event: OutreachEvent | null };

export function OutreachStagesEditor({ stages }: { stages: OutreachStage[] }) {
  const [rows, setRows] = useState<Row[]>(stages.map((s) => ({ id: s.id, key: s.id, name: s.name, kind: s.kind, color: s.color, event: s.event })));
  const [pending, start] = useTransition();
  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  function move(i: number, d: number) {
    const next = [...rows];
    const [r] = next.splice(i, 1);
    next.splice(i + d, 0, r);
    setRows(next);
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader
        title="Outreach stages"
        description="Stages for LinkedIn and cold outreach prospects, separate from the lead pipeline. Tie a stage to a step so moving a prospect there counts toward daily targets."
        action={
          <Button
            size="sm"
            loading={pending}
            onClick={() =>
              start(async () => {
                const res = await saveOutreachStages(rows.map(({ id, name, kind, color, event }) => ({ id, name, kind, color, event })));
                if (res.ok) toast.success(res.message);
                else toast.error(res.error);
              })
            }
          >
            Save stages
          </Button>
        }
      />
      <div className="space-y-2 p-5">
        {rows.map((r, i) => (
          <div key={r.key} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
            <div className="flex flex-col">
              <button disabled={i === 0} onClick={() => move(i, -1)} className="text-zinc-400 hover:text-zinc-700 disabled:opacity-30" aria-label="Move up">
                <ArrowUp className="size-3.5" />
              </button>
              <button disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="text-zinc-400 hover:text-zinc-700 disabled:opacity-30" aria-label="Move down">
                <ArrowDown className="size-3.5" />
              </button>
            </div>
            <Input type="color" value={r.color} onChange={(e) => set(i, { color: e.target.value })} className="w-12 p-1" aria-label="Color" />
            <Input value={r.name} onChange={(e) => set(i, { name: e.target.value })} className="min-w-40 flex-1" aria-label="Stage name" />
            <Select value={r.event ?? ""} onChange={(e) => set(i, { event: (e.target.value || null) as OutreachEvent | null })} className="w-44" aria-label="Counts as">
              <option value="">Counts as nothing</option>
              {OUTREACH_EVENTS.map((ev) => (
                <option key={ev.key} value={ev.key} disabled={rows.some((x, j) => j !== i && x.event === ev.key)}>
                  Counts as: {ev.label}
                </option>
              ))}
            </Select>
            <Select value={r.kind} onChange={(e) => set(i, { kind: e.target.value as StageKind })} className="w-32" aria-label="Kind">
              <option value="open">In progress</option>
              <option value="won">Success</option>
              <option value="lost">Closed</option>
            </Select>
            <Button variant="ghost" size="icon" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove stage">
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            const firstClosed = rows.findIndex((r) => r.kind !== "open");
            const at = firstClosed === -1 ? rows.length : firstClosed;
            const next = [...rows];
            next.splice(at, 0, { key: `new-${Date.now()}`, name: "New stage", kind: "open", color: "#64748b", event: null });
            setRows(next);
          }}
        >
          <Plus className="size-3.5" /> Add stage
        </Button>
        <p className="pt-2 text-xs text-zinc-500">New prospects start in the first in-progress stage.</p>
      </div>
    </Card>
  );
}
