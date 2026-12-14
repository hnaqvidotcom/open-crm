import { CalendarClock } from "lucide-react";
import type { OutreachStage } from "@/lib/types";
import { cn, isPast } from "@/lib/utils";
import { Badge } from "@/components/ui/misc";
import { Time } from "@/components/ui/time";

export function OutreachStageBadge({ stage }: { stage: OutreachStage | undefined }) {
  if (!stage) return <Badge>—</Badge>;
  return (
    <Badge tone={stage.kind === "won" ? "green" : stage.kind === "lost" ? "red" : "zinc"} dot={stage.color}>
      {stage.name}
    </Badge>
  );
}

/** Follow-up date, red when overdue (only while the prospect is still open). */
export function FollowUp({ at, open }: { at: string | null; open: boolean }) {
  if (!at) return <span className="text-zinc-400">—</span>;
  const overdue = open && isPast(at);
  return (
    <span className={cn("inline-flex items-center gap-1", overdue ? "font-medium text-red-600" : "text-zinc-600")}>
      <CalendarClock className="size-3.5" />
      <Time value={at} />
      {overdue && <span className="sr-only">(overdue)</span>}
    </span>
  );
}
