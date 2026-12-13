import "server-only";
import type { Stage } from "@/lib/types";

export interface LeadFilters {
  q?: string;
  website?: string;
  stage?: string;
  owner?: string;
  status?: string;
  sort?: string;
}

/** Applies the leads-list filters (shared by the table and the CSV export). */
export function applyLeadFilters<Q>(query: Q, f: LeadFilters, ctx: { userId: string; stages: Stage[] }): Q {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let q = query as any;
  const search = (f.q ?? "").replace(/[%,()*\\]/g, " ").trim();
  if (search) q = q.or(`name.ilike.%${search}%,email.ilike.%${search}%,company.ilike.%${search}%,phone.ilike.%${search}%`);
  if (f.website) q = q.eq("website_id", f.website);
  if (f.stage) q = q.eq("stage_id", f.stage);
  if (f.owner === "me") q = q.eq("assigned_to", ctx.userId);
  else if (f.owner === "unassigned") q = q.is("assigned_to", null);
  else if (f.owner) q = q.eq("assigned_to", f.owner);
  if (f.status && ["open", "won", "lost"].includes(f.status)) {
    const ids = ctx.stages.filter((s) => s.kind === f.status).map((s) => s.id);
    q = q.in("stage_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }
  const [col, dir] = (f.sort ?? "created_at.desc").split(".");
  const allowed = ["created_at", "value", "name", "next_follow_up_at", "updated_at"];
  q = q.order(allowed.includes(col) ? col : "created_at", { ascending: dir === "asc", nullsFirst: false });
  return q as Q;
}
