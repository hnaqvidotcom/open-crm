import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { assignableUsers, getOutreachStages, getProfiles } from "@/lib/data";
import { addDays, dayKey, startOfDay } from "@/lib/tz";
import { linkedinUsername } from "@/lib/socials";
import type { Prospect } from "@/lib/types";
import { PageHeader } from "@/components/ui/misc";
import { ImportProspectsButton, NewProspectButton } from "./prospect-dialogs";
import { ProspectFilters, ProspectsTable } from "./prospects-table";

export const metadata: Metadata = { title: "Prospects" };

const PAGE_SIZE = 50;
const NONE = "00000000-0000-0000-0000-000000000000";

export default async function ProspectsPage({ searchParams }: PageProps<"/outreach/prospects">) {
  const me = await requireUser();
  const sp = (await searchParams) as Record<string, string | undefined>;
  const page = Math.max(1, Number(sp.page) || 1);
  const [stages, profiles] = await Promise.all([getOutreachStages(), getProfiles()]);
  const assignable = assignableUsers(me, profiles);

  const supabase = await createClient();
  let q = supabase
    .from("prospects")
    .select(
      "id, number, full_name, linkedin, headline, company, emails, phones, stage_id, owner_id, next_follow_up_at, last_contacted_at, converted_lead_id, created_at",
      { count: "exact" },
    );

  const search = (sp.q ?? "").replace(/[%,()*\\{}"]/g, " ").trim();
  if (search) {
    const handle = linkedinUsername(search) ?? search;
    q = q.or(`full_name.ilike.%${search}%,company.ilike.%${search}%,headline.ilike.%${search}%,linkedin.ilike.%${handle}%,emails.cs.{${search.toLowerCase()}}`);
  }
  if (sp.stage) q = q.eq("stage_id", sp.stage);
  if (sp.owner === "me") q = q.eq("owner_id", me.id);
  else if (sp.owner) q = q.eq("owner_id", sp.owner);
  if (sp.status === "converted") q = q.not("converted_lead_id", "is", null);
  else if (sp.status && ["open", "won", "lost"].includes(sp.status)) {
    const ids = stages.filter((s) => s.kind === sp.status).map((s) => s.id);
    q = q.in("stage_id", ids.length ? ids : [NONE]);
  }
  if (sp.due) {
    const today = dayKey(new Date());
    const openIds = stages.filter((s) => s.kind === "open").map((s) => s.id);
    if (sp.due === "none") q = q.is("next_follow_up_at", null);
    else {
      const until =
        sp.due === "overdue" ? new Date() : sp.due === "today" ? startOfDay(addDays(today, 1)) : startOfDay(addDays(today, 7));
      q = q.lt("next_follow_up_at", until.toISOString()).in("stage_id", openIds.length ? openIds : [NONE]);
    }
  }
  q = sp.due && sp.due !== "none" ? q.order("next_follow_up_at", { ascending: true }) : q.order("created_at", { ascending: false });

  const { data, count } = await q.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  return (
    <>
      <PageHeader
        title="Prospects"
        description={`${count ?? 0} prospect${count === 1 ? "" : "s"} in outreach. Separate from website leads until you convert them.`}
        actions={
          <>
            <ImportProspectsButton me={{ id: me.id, role: me.role }} stages={stages} assignable={assignable} />
            <NewProspectButton me={{ id: me.id, role: me.role }} stages={stages} assignable={assignable} />
          </>
        }
      />
      <ProspectFilters stages={stages} owners={me.role === "rep" ? [] : assignable} />
      <ProspectsTable
        prospects={(data ?? []) as Prospect[]}
        stages={stages}
        profiles={profiles}
        assignable={assignable}
        canAssign={me.role !== "rep"}
        page={page}
        pageCount={Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE))}
      />
    </>
  );
}
