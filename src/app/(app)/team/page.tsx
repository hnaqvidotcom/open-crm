import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getProfiles, getWebsites } from "@/lib/data";
import { PageHeader } from "@/components/ui/misc";
import { TeamView } from "./team-view";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const me = await requireRole("admin", "manager");
  const supabase = await createClient();
  const [profiles, websites, { data: members }, { data: invites }] = await Promise.all([
    getProfiles(),
    getWebsites(),
    supabase.from("website_members").select("website_id, user_id"),
    supabase.from("invitations").select("id, email, role, expires_at, created_at").is("accepted_at", null).order("created_at", { ascending: false }),
  ]);

  const visible = me.role === "admin" ? profiles : profiles.filter((p) => p.id === me.id || p.manager_id === me.id);

  return (
    <>
      <PageHeader
        title="Team"
        description={me.role === "admin" ? "Invite people, set roles and choose which websites they work." : "Your sales reps. Invite new reps to your team."}
      />
      <TeamView
        me={{ id: me.id, role: me.role, all_websites: me.all_websites }}
        people={visible}
        allProfiles={profiles}
        websites={websites}
        memberships={members ?? []}
        invites={invites ?? []}
      />
    </>
  );
}
