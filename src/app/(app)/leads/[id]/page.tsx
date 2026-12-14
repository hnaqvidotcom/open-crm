import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { assignableUsers, getProfiles, getStages, getWebsites } from "@/lib/data";
import type { Activity, CrmForm, Lead, LeadDelivery, Task } from "@/lib/types";
import { LeadDetail } from "./lead-detail";

export const metadata: Metadata = { title: "Lead" };

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const me = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();

  const [{ data: lead }, { data: activities }, { data: tasks }, stages, profiles, websites, { data: deliveries }] = await Promise.all([
    supabase.from("leads").select("*").eq("id", id).maybeSingle(),
    supabase.from("activities").select("*").eq("lead_id", id).order("created_at", { ascending: false }).limit(200),
    supabase.from("tasks").select("*").eq("lead_id", id).order("completed_at", { nullsFirst: true }).order("due_at"),
    getStages(),
    getProfiles(),
    getWebsites(),
    supabase.from("lead_deliveries").select("id, lead_id, channel, status, recipient, detail, created_at").eq("lead_id", id).order("created_at", { ascending: false }).limit(20),
  ]);
  if (!lead) notFound();

  let form: Pick<CrmForm, "name" | "fields"> | null = null;
  if (lead.form_id) {
    const { data } = await supabase.from("forms").select("name, fields").eq("id", lead.form_id).maybeSingle();
    form = data as Pick<CrmForm, "name" | "fields"> | null;
  }

  return (
    <LeadDetail
      me={{ id: me.id, role: me.role }}
      lead={lead as Lead}
      activities={(activities ?? []) as Activity[]}
      tasks={(tasks ?? []) as Task[]}
      stages={stages}
      profiles={profiles}
      websites={websites}
      assignable={assignableUsers(me, profiles)}
      form={form}
      deliveries={(deliveries ?? []) as LeadDelivery[]}
    />
  );
}
