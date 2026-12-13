import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getProfiles } from "@/lib/data";
import type { Target } from "@/lib/types";
import { PageHeader } from "@/components/ui/misc";
import { TargetsView } from "./targets-view";

export const metadata: Metadata = { title: "Targets" };

export default async function TargetsPage({ searchParams }: PageProps<"/targets">) {
  const me = await requireUser();
  const sp = (await searchParams) as { past?: string };
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);

  let query = supabase.from("targets").select("*").order("period_end", { ascending: false }).limit(300);
  query = sp.past === "1" ? query.lt("period_end", today) : query.gte("period_end", today);
  const { data: targets } = await query;

  const ids = (targets ?? []).map((t) => t.id);
  const { data: progress } = ids.length ? await supabase.rpc("target_progress", { p_target_ids: ids }) : { data: [] };
  const achieved = new Map(((progress ?? []) as { target_id: string; achieved: number }[]).map((p) => [p.target_id, Number(p.achieved)]));

  const profiles = await getProfiles();
  const manageable =
    me.role === "admin"
      ? profiles.filter((p) => p.is_active)
      : me.role === "manager"
        ? profiles.filter((p) => p.is_active && p.manager_id === me.id)
        : [];

  return (
    <>
      <PageHeader
        title="Targets"
        description={me.role === "rep" ? "Goals your manager set for you, with live progress." : "Set goals for your team and track progress live."}
      />
      <TargetsView
        targets={((targets ?? []) as Target[]).map((t) => ({ ...t, achieved: achieved.get(t.id) ?? 0 }))}
        profiles={profiles}
        manageable={manageable}
        meId={me.id}
        canManage={me.role !== "rep"}
      />
    </>
  );
}
