import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { assignableUsers, getOutreachStages, getProfiles } from "@/lib/data";
import { daysAgoIso } from "@/lib/utils";
import type { Prospect } from "@/lib/types";
import { PageHeader } from "@/components/ui/misc";
import { OutreachBoard, OutreachOwnerFilter } from "./board";

export const metadata: Metadata = { title: "Outreach board" };

export default async function OutreachBoardPage({ searchParams }: PageProps<"/outreach/board">) {
  const me = await requireUser();
  const sp = (await searchParams) as { owner?: string };
  const [stages, profiles] = await Promise.all([getOutreachStages(), getProfiles()]);
  const supabase = await createClient();
  const openIds = stages.filter((s) => s.kind === "open").map((s) => s.id);

  // Open prospects, plus ones that finished in the last 30 days.
  let q = supabase
    .from("prospects")
    .select("id, number, full_name, linkedin, headline, company, stage_id, owner_id, position, next_follow_up_at, updated_at")
    .or(`stage_id.in.(${openIds.join(",") || "00000000-0000-0000-0000-000000000000"}),updated_at.gte.${daysAgoIso(30)}`)
    .order("position")
    .limit(1500);
  if (sp.owner === "me" || me.role === "rep") q = q.eq("owner_id", me.id);
  else if (sp.owner) q = q.eq("owner_id", sp.owner);
  const { data } = await q;

  return (
    <>
      <PageHeader
        title="Outreach board"
        description="Drag prospects between stages. Moving into a step like “Connection sent” logs it toward your targets."
        actions={<OutreachOwnerFilter owners={me.role === "rep" ? [] : assignableUsers(me, profiles)} />}
      />
      <OutreachBoard key={sp.owner ?? ""} stages={stages} initial={(data ?? []) as Prospect[]} profiles={profiles} />
    </>
  );
}
