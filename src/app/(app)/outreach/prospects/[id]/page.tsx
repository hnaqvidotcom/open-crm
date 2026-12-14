import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { assignableUsers, getOutreachStages, getProfiles } from "@/lib/data";
import type { Prospect, ProspectActivity } from "@/lib/types";
import { ProspectDetail } from "./prospect-detail";

export const metadata: Metadata = { title: "Prospect" };

export default async function ProspectPage({ params }: PageProps<"/outreach/prospects/[id]">) {
  const me = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: prospect }, { data: activities }, stages, profiles] = await Promise.all([
    supabase.from("prospects").select("*").eq("id", id).maybeSingle(),
    supabase.from("prospect_activities").select("*").eq("prospect_id", id).order("created_at", { ascending: false }).limit(200),
    getOutreachStages(),
    getProfiles(),
  ]);
  if (!prospect) notFound();

  return (
    <ProspectDetail
      me={{ id: me.id, role: me.role }}
      prospect={prospect as Prospect}
      activities={(activities ?? []) as ProspectActivity[]}
      stages={stages}
      profiles={profiles}
      assignable={assignableUsers(me, profiles)}
    />
  );
}
