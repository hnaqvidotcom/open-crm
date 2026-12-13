import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { assignableUsers, getPersonalStages, getProfiles, getStages, getWebsites } from "@/lib/data";
import type { Lead } from "@/lib/types";
import { daysAgoIso } from "@/lib/utils";
import { PageHeader } from "@/components/ui/misc";
import { Board } from "./board";
import { BoardToolbar } from "./toolbar";

export const metadata: Metadata = { title: "Pipeline" };

export default async function PipelinePage({ searchParams }: PageProps<"/pipeline">) {
  const me = await requireUser();
  const sp = (await searchParams) as { view?: string; owner?: string; website?: string };
  const canSeeTeam = me.role !== "rep";
  const view = canSeeTeam && sp.view !== "mine" ? "team" : "mine";

  const [stages, profiles, websites, personalStages] = await Promise.all([
    getStages(),
    getProfiles(),
    getWebsites(),
    getPersonalStages(me.id),
  ]);

  const supabase = await createClient();
  const closedSince = daysAgoIso(30);
  const openIds = stages.filter((s) => s.kind === "open").map((s) => s.id);
  let query = supabase
    .from("leads")
    .select("id, number, name, email, company, value, currency, priority, stage_id, personal_stage_id, assigned_to, website_id, position, next_follow_up_at, updated_at, won_at, lost_at")
    .or(`stage_id.in.(${openIds.join(",") || "00000000-0000-0000-0000-000000000000"}),won_at.gte.${closedSince},lost_at.gte.${closedSince}`)
    .order("position")
    .limit(1500);

  if (view === "mine") query = query.eq("assigned_to", me.id);
  else if (sp.owner === "unassigned") query = query.is("assigned_to", null);
  else if (sp.owner) query = query.eq("assigned_to", sp.owner);
  if (sp.website) query = query.eq("website_id", sp.website);

  const { data: leads } = await query;

  return (
    <>
      <PageHeader
        title="Pipeline"
        description={
          view === "mine"
            ? "Your leads. Add your own columns under any stage to organize your work."
            : "Every lead your team is working. Drag cards to move them between stages."
        }
        actions={
          <BoardToolbar
            view={view}
            canSeeTeam={canSeeTeam}
            owners={canSeeTeam ? assignableUsers(me, profiles) : []}
            websites={websites}
          />
        }
      />
      <Board
        key={`${view}-${sp.owner ?? ""}-${sp.website ?? ""}`}
        mode={view}
        stages={stages}
        personalStages={view === "mine" ? personalStages : []}
        initialLeads={(leads ?? []) as Lead[]}
        profiles={profiles}
        websites={websites}
      />
    </>
  );
}
