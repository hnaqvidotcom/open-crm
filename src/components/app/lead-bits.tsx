import type { Priority, Profile, Stage, Website } from "@/lib/types";
import { Avatar, Badge } from "@/components/ui/misc";

export function StageBadge({ stage }: { stage: Stage | undefined }) {
  if (!stage) return <Badge>—</Badge>;
  return (
    <Badge tone={stage.kind === "won" ? "green" : stage.kind === "lost" ? "red" : "zinc"} dot={stage.color}>
      {stage.name}
    </Badge>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  if (priority === "medium") return null;
  return <Badge tone={priority === "high" ? "amber" : "sky"}>{priority === "high" ? "High" : "Low"}</Badge>;
}

export function WebsiteLabel({ website }: { website: Pick<Website, "name" | "color"> | undefined }) {
  if (!website) return <span className="text-zinc-400">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-zinc-600">
      <span className="size-2 rounded-full" style={{ background: website.color }} />
      <span className="truncate">{website.name}</span>
    </span>
  );
}

export function Owner({ profile, size = 22 }: { profile: Pick<Profile, "id" | "full_name" | "email"> | undefined; size?: number }) {
  if (!profile) return <span className="text-xs text-amber-700">Unassigned</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar name={profile.full_name || profile.email} id={profile.id} size={size} />
      <span className="truncate text-zinc-700">{profile.full_name || profile.email}</span>
    </span>
  );
}
