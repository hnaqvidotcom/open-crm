"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import type { OutreachStage, Profile, Prospect } from "@/lib/types";
import { byIdClient, cn } from "@/lib/utils";
import { prospectName } from "@/lib/outreach";
import { moveProspect } from "../../actions/outreach";
import { Avatar } from "@/components/ui/misc";
import { Select } from "@/components/ui/input";
import { FollowUp } from "@/components/app/outreach-bits";

const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  if (hits.length) {
    const card = hits.find((h) => String(h.id).startsWith("card:"));
    return card ? [card] : hits;
  }
  return rectIntersection(args);
};

export function OutreachOwnerFilter({ owners }: { owners: Profile[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  if (!owners.length) return null;
  return (
    <Select
      value={params.get("owner") ?? ""}
      onChange={(e) => router.push(e.target.value ? `${pathname}?owner=${e.target.value}` : pathname)}
      className="w-auto"
    >
      <option value="">Whole team</option>
      <option value="me">Mine</option>
      {owners.map((p) => (
        <option key={p.id} value={p.id}>
          {p.full_name || p.email}
        </option>
      ))}
    </Select>
  );
}

export function OutreachBoard({ stages, initial, profiles }: { stages: OutreachStage[]; initial: Prospect[]; profiles: Profile[] }) {
  const [items, setItems] = useState(initial);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [, start] = useTransition();
  const dndId = useId();
  const people = byIdClient(profiles);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));

  const byStage = useMemo(() => {
    const map = new Map<string, Prospect[]>();
    for (const p of items) {
      const k = p.stage_id ?? "";
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(p);
    }
    for (const list of map.values()) list.sort((a, b) => a.position - b.position);
    return map;
  }, [items]);

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    if (!e.over) return;
    const id = String(e.active.id).replace("p:", "");
    const item = items.find((p) => p.id === id);
    if (!item) return;
    const overId = String(e.over.id);
    let stageId: string;
    let beforeId: string | null = null;
    if (overId.startsWith("card:")) {
      beforeId = overId.slice(5);
      if (beforeId === id) return;
      const target = items.find((p) => p.id === beforeId);
      if (!target?.stage_id) return;
      stageId = target.stage_id;
    } else stageId = overId.replace("col:", "");

    const list = (byStage.get(stageId) ?? []).filter((p) => p.id !== id);
    let position: number;
    if (beforeId) {
      const idx = list.findIndex((p) => p.id === beforeId);
      const prev = list[idx - 1];
      position = prev ? (prev.position + list[idx].position) / 2 : list[idx].position - 1;
    } else {
      if (stageId === item.stage_id && (!list.length || list[list.length - 1].position < item.position)) return;
      position = list.length ? list[list.length - 1].position + 1 : Date.now() / 1000;
    }

    const prev = items;
    setItems((ps) => ps.map((p) => (p.id === id ? { ...p, stage_id: stageId, position } : p)));
    start(async () => {
      const res = await moveProspect(id, stageId, position);
      if (!res.ok) {
        setItems(prev);
        toast.error(res.error);
      } else if (stageId !== item.stage_id && stages.find((s) => s.id === stageId)?.kind === "won") toast.success("Meeting booked 🎉");
    });
  }

  const active = activeId ? items.find((p) => p.id === activeId) : null;

  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={(e) => setActiveId(String(e.active.id).replace("p:", ""))}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="scroll-thin -mx-4 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8">
        <div className="flex min-h-[calc(100vh-230px)] gap-3">
          {stages.map((s) => (
            <Column key={s.id} stage={s} items={byStage.get(s.id) ?? []} people={people} activeId={activeId} />
          ))}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>{active && <Card p={active} people={people} stage={stages.find((s) => s.id === active.stage_id)} overlay />}</DragOverlay>
    </DndContext>
  );
}

function Column({ stage, items, people, activeId }: { stage: OutreachStage; items: Prospect[]; people: Map<string, Profile>; activeId: string | null }) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${stage.id}` });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex w-[260px] shrink-0 flex-col rounded-xl border transition-colors",
        isOver ? "border-brand-300 bg-brand-50/50" : "border-zinc-200/70 bg-zinc-50/80",
      )}
    >
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <span className="size-2 rounded-full" style={{ background: stage.color }} />
        <span className="truncate text-[13px] font-semibold text-zinc-800">{stage.name}</span>
        <span className="rounded-full bg-white px-1.5 text-[11px] font-medium text-zinc-500 ring-1 ring-zinc-200">{items.length}</span>
      </div>
      <div className="scroll-thin flex max-h-[calc(100vh-290px)] min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {items.map((p) => (
          <Draggable key={p.id} p={p} people={people} stage={stage} hidden={activeId === p.id} />
        ))}
        {items.length === 0 && (
          <div className="grid flex-1 place-items-center rounded-lg border border-dashed border-zinc-200 py-6 text-[11px] text-zinc-400">Drop prospects here</div>
        )}
      </div>
    </div>
  );
}

function Draggable({ p, people, stage, hidden }: { p: Prospect; people: Map<string, Profile>; stage: OutreachStage; hidden: boolean }) {
  const drag = useDraggable({ id: `p:${p.id}` });
  const drop = useDroppable({ id: `card:${p.id}` });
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
      <Card p={p} people={people} stage={stage} />
    </div>
  );
}

function Card({ p, people, stage, overlay }: { p: Prospect; people: Map<string, Profile>; stage: OutreachStage | undefined; overlay?: boolean }) {
  const owner = people.get(p.owner_id ?? "");
  return (
    <div className={cn("rounded-lg border border-zinc-200 bg-white p-3 shadow-xs", overlay && "rotate-1 shadow-lg")}>
      <Link href={`/outreach/prospects/${p.id}`} className="block truncate text-[13px] font-medium text-zinc-900 hover:text-brand-700" onPointerDown={(e) => e.stopPropagation()}>
        {prospectName(p)}
      </Link>
      {(p.headline || p.company) && <p className="mt-0.5 truncate text-[11px] text-zinc-500">{[p.headline, p.company].filter(Boolean).join(" · ")}</p>}
      <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
        <FollowUp at={p.next_follow_up_at} open={stage?.kind === "open"} />
        {owner && <Avatar name={owner.full_name || owner.email} id={owner.id} size={20} />}
      </div>
    </div>
  );
}
