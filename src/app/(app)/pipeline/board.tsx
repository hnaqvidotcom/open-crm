"use client";

import Link from "next/link";
import { useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CalendarClock, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import type { Lead, PersonalStage, Profile, Stage, Website } from "@/lib/types";
import { byIdClient, cn, formatMoney } from "@/lib/utils";
import { moveLead } from "../actions/leads";
import { addPersonalStage, deletePersonalStage, renamePersonalStage } from "../actions/settings";
import { Avatar } from "@/components/ui/misc";
import { PriorityBadge } from "@/components/app/lead-bits";
import { Time } from "@/components/ui/time";

type Column = { key: string; stage: Stage; personal: PersonalStage | null; title: string };

const colKey = (stageId: string, personalId: string | null) => `${stageId}:${personalId ?? "none"}`;

// Prefer the card under the pointer, fall back to the column.
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  if (hits.length) {
    const card = hits.find((h) => String(h.id).startsWith("card:"));
    return card ? [card] : hits;
  }
  return rectIntersection(args);
};

export function Board({
  mode,
  stages,
  personalStages,
  initialLeads,
  profiles,
  websites,
}: {
  mode: "team" | "mine";
  stages: Stage[];
  personalStages: PersonalStage[];
  initialLeads: Lead[];
  profiles: Profile[];
  websites: Website[];
}) {
  const [leads, setLeads] = useState(initialLeads);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [, start] = useTransition();
  const dndId = useId();
  const people = byIdClient(profiles);
  const sites = byIdClient(websites);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));

  const groups = useMemo(
    () =>
      stages.map((stage) => {
        const subs = personalStages.filter((p) => p.stage_id === stage.id).sort((a, b) => a.position - b.position);
        const columns: Column[] = [
          { key: colKey(stage.id, null), stage, personal: null, title: subs.length ? "General" : stage.name },
          ...subs.map((p) => ({ key: colKey(stage.id, p.id), stage, personal: p, title: p.name })),
        ];
        return { stage, columns, hasSubs: subs.length > 0 };
      }),
    [stages, personalStages],
  );

  const validPersonal = useMemo(() => new Set(personalStages.map((p) => p.id)), [personalStages]);
  const columnOf = (l: Lead) =>
    colKey(l.stage_id ?? "", mode === "mine" && l.personal_stage_id && validPersonal.has(l.personal_stage_id) ? l.personal_stage_id : null);

  const byColumn = useMemo(() => {
    const map = new Map<string, Lead[]>();
    for (const l of leads) {
      const k = columnOf(l);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(l);
    }
    for (const list of map.values()) list.sort((a, b) => a.position - b.position);
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leads, mode, validPersonal]);

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id).replace("lead:", ""));
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    if (!e.over) return;
    const leadId = String(e.active.id).replace("lead:", "");
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) return;

    let targetCol: string;
    let beforeId: string | null = null;
    const overId = String(e.over.id);
    if (overId.startsWith("card:")) {
      beforeId = overId.slice(5);
      if (beforeId === leadId) return;
      const target = leads.find((l) => l.id === beforeId);
      if (!target) return;
      targetCol = columnOf(target);
    } else {
      targetCol = overId.replace("col:", "");
    }

    const [stageId, personalRaw] = targetCol.split(":");
    const personalId = personalRaw === "none" ? null : personalRaw;
    const list = (byColumn.get(targetCol) ?? []).filter((l) => l.id !== leadId);

    let position: number;
    if (beforeId) {
      const idx = list.findIndex((l) => l.id === beforeId);
      const prev = list[idx - 1];
      position = prev ? (prev.position + list[idx].position) / 2 : list[idx].position - 1;
    } else {
      position = list.length ? list[list.length - 1].position + 1 : Date.now() / 1000;
    }

    // In the team view, keep the owner's personal column when staying in the same stage.
    const nextPersonal = mode === "mine" ? personalId : stageId === lead.stage_id ? lead.personal_stage_id : null;
    if (stageId === lead.stage_id && nextPersonal === lead.personal_stage_id && !beforeId && columnOf(lead) === targetCol) return;

    const prev = leads;
    setLeads((ls) => ls.map((l) => (l.id === leadId ? { ...l, stage_id: stageId, personal_stage_id: nextPersonal, position } : l)));
    start(async () => {
      const res = await moveLead(leadId, stageId, nextPersonal, position);
      if (!res.ok) {
        setLeads(prev);
        toast.error(res.error);
      } else if (stageId !== lead.stage_id) {
        const s = stages.find((x) => x.id === stageId);
        if (s?.kind === "won") toast.success("Deal won! 🎉");
      }
    });
  }

  const activeLead = activeId ? leads.find((l) => l.id === activeId) : null;

  return (
    <DndContext id={dndId} sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
      <div className="scroll-thin -mx-4 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8">
        <div className="flex min-h-[calc(100vh-230px)] gap-3">
          {groups.map((g) => (
            <div key={g.stage.id} className={cn("flex shrink-0 flex-col", g.hasSubs && "rounded-2xl bg-zinc-100/60 p-1.5")}>
              {(g.hasSubs || mode === "mine") && (
                <StageGroupHeader stage={g.stage} count={g.columns.reduce((n, c) => n + (byColumn.get(c.key)?.length ?? 0), 0)} mode={mode} grouped={g.hasSubs} />
              )}
              <div className="flex flex-1 gap-2">
                {g.columns.map((c) => (
                  <BoardColumn
                    key={c.key}
                    column={c}
                    leads={byColumn.get(c.key) ?? []}
                    showStageHeader={!g.hasSubs}
                    mode={mode}
                    people={people}
                    sites={sites}
                    activeId={activeId}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {activeLead && <LeadCard lead={activeLead} mode={mode} people={people} sites={sites} overlay />}
      </DragOverlay>
    </DndContext>
  );
}

function StageGroupHeader({ stage, count, mode, grouped }: { stage: Stage; count: number; mode: "team" | "mine"; grouped: boolean }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  if (mode !== "mine") return null;

  return (
    <div className={cn("mb-1.5 flex items-center gap-2 px-1.5", !grouped && "hidden")}>
      <span className="size-2 rounded-full" style={{ background: stage.color }} />
      <span className="text-xs font-semibold tracking-wide text-zinc-700 uppercase">{stage.name}</span>
      <span className="text-xs text-zinc-400">{count}</span>
      <span className="flex-1" />
      {adding ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await addPersonalStage(stage.id, name);
              if (!res.ok) toast.error(res.error);
              setAdding(false);
              setName("");
            });
          }}
        >
          <input
            autoFocus
            value={name}
            disabled={pending}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => !name && setAdding(false)}
            placeholder="Column name"
            className="h-6 w-28 rounded-md border border-zinc-200 bg-white px-2 text-xs focus:outline-none"
          />
        </form>
      ) : (
        <AddSubButton onClick={() => setAdding(true)} />
      )}
    </div>
  );
}

function AddSubButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="rounded p-0.5 text-zinc-400 hover:bg-white hover:text-zinc-700" title="Add your own column under this stage">
      <Plus className="size-3.5" />
    </button>
  );
}

function BoardColumn({
  column,
  leads,
  showStageHeader,
  mode,
  people,
  sites,
  activeId,
}: {
  column: Column;
  leads: Lead[];
  showStageHeader: boolean;
  mode: "team" | "mine";
  people: Map<string, Profile>;
  sites: Map<string, Website>;
  activeId: string | null;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${column.key}` });
  const total = leads.reduce((sum, l) => sum + Number(l.value || 0), 0);
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const closed = column.stage.kind !== "open";

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex w-[272px] shrink-0 flex-col rounded-xl border transition-colors",
        isOver ? "border-brand-300 bg-brand-50/50" : "border-zinc-200/70 bg-zinc-50/80",
        closed && !isOver && "bg-zinc-50/40",
      )}
    >
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        {showStageHeader && <span className="size-2 rounded-full" style={{ background: column.stage.color }} />}
        <span className="truncate text-[13px] font-semibold text-zinc-800">{column.title}</span>
        <span className="rounded-full bg-white px-1.5 text-[11px] font-medium text-zinc-500 ring-1 ring-zinc-200">{leads.length}</span>
        <span className="flex-1" />
        {mode === "mine" && showStageHeader && !adding && <AddSubButton onClick={() => setAdding(true)} />}
        {column.personal && (
          <div className="relative">
            <button onClick={() => setMenu((v) => !v)} className="rounded p-0.5 text-zinc-400 hover:bg-white hover:text-zinc-700" aria-label="Column menu">
              <MoreHorizontal className="size-3.5" />
            </button>
            {menu && (
              <div className="absolute right-0 z-20 mt-1 w-36 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg" onMouseLeave={() => setMenu(false)}>
                <button
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-zinc-50"
                  onClick={() => {
                    setMenu(false);
                    const n = prompt("Rename column", column.personal!.name);
                    if (n) start(async () => void (await renamePersonalStage(column.personal!.id, n)));
                  }}
                >
                  <Pencil className="size-3.5" /> Rename
                </button>
                <button
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-red-600 hover:bg-red-50"
                  onClick={() => {
                    setMenu(false);
                    if (confirm("Delete this column? Its leads move back to the main stage column.")) {
                      start(async () => void (await deletePersonalStage(column.personal!.id)));
                    }
                  }}
                >
                  <Trash2 className="size-3.5" /> Delete
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {adding && (
        <form
          className="px-3 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await addPersonalStage(column.stage.id, name);
              if (!res.ok) toast.error(res.error);
              setAdding(false);
              setName("");
            });
          }}
        >
          <input
            autoFocus
            value={name}
            disabled={pending}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => !name && setAdding(false)}
            placeholder={`New column under ${column.stage.name}`}
            className="h-7 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs focus:outline-none"
          />
        </form>
      )}
      {total > 0 && <p className="-mt-1 px-3 pb-2 text-[11px] text-zinc-500">{formatMoney(total, "USD", true)}</p>}
      <div className="scroll-thin flex max-h-[calc(100vh-300px)] min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {leads.map((l) => (
          <DraggableCard key={l.id} lead={l} mode={mode} people={people} sites={sites} hidden={activeId === l.id} />
        ))}
        {leads.length === 0 && <div className="grid flex-1 place-items-center rounded-lg border border-dashed border-zinc-200 py-6 text-[11px] text-zinc-400">Drop leads here</div>}
      </div>
    </div>
  );
}

function DraggableCard({ lead, mode, people, sites, hidden }: { lead: Lead; mode: "team" | "mine"; people: Map<string, Profile>; sites: Map<string, Website>; hidden: boolean }) {
  const drag = useDraggable({ id: `lead:${lead.id}` });
  const drop = useDroppable({ id: `card:${lead.id}` });
  return (
    <div
      ref={(el) => {
        drag.setNodeRef(el);
        drop.setNodeRef(el);
      }}
      {...drag.attributes}
      {...drag.listeners}
      className={cn("relative", hidden && "opacity-30")}
    >
      {drop.isOver && !hidden && <div className="absolute -top-1.5 right-1 left-1 h-0.5 rounded-full bg-brand-500" />}
      <LeadCard lead={lead} mode={mode} people={people} sites={sites} />
    </div>
  );
}

function LeadCard({ lead, mode, people, sites, overlay }: { lead: Lead; mode: "team" | "mine"; people: Map<string, Profile>; sites: Map<string, Website>; overlay?: boolean }) {
  const owner = lead.assigned_to ? people.get(lead.assigned_to) : null;
  const site = lead.website_id ? sites.get(lead.website_id) : null;
  const overdue = lead.next_follow_up_at && new Date(lead.next_follow_up_at) < new Date() && !lead.won_at && !lead.lost_at;

  return (
    <div
      className={cn(
        "cursor-grab rounded-lg border border-zinc-200/80 bg-white p-3 shadow-xs transition hover:border-zinc-300 hover:shadow-sm active:cursor-grabbing",
        overlay && "rotate-2 shadow-xl",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <Link href={`/leads/${lead.id}`} className="min-w-0 text-[13px] leading-snug font-medium text-zinc-900 hover:text-brand-700" draggable={false}>
          <span className="line-clamp-2">{lead.name || lead.email || `Lead #${lead.number}`}</span>
        </Link>
        <PriorityBadge priority={lead.priority} />
      </div>
      {lead.company && <p className="mt-0.5 truncate text-xs text-zinc-500">{lead.company}</p>}
      <div className="mt-2.5 flex items-center gap-2 text-[11px] text-zinc-500">
        {site && (
          <span className="inline-flex min-w-0 items-center gap-1">
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: site.color }} />
            <span className="truncate">{site.name}</span>
          </span>
        )}
        {lead.next_follow_up_at && (
          <span className={cn("inline-flex shrink-0 items-center gap-1", overdue && "font-medium text-red-600")}>
            <CalendarClock className="size-3" /> <Time value={lead.next_follow_up_at} />
          </span>
        )}
        <span className="flex-1" />
        {lead.value > 0 && <span className="shrink-0 font-semibold text-zinc-800 tabular-nums">{formatMoney(lead.value, lead.currency, true)}</span>}
        {mode === "team" &&
          (owner ? (
            <Avatar name={owner.full_name || owner.email} id={owner.id} size={20} />
          ) : (
            <span className="rounded bg-amber-50 px-1 text-[10px] font-medium text-amber-700">Unassigned</span>
          ))}
      </div>
    </div>
  );
}
