import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { assignableUsers, getProfiles } from "@/lib/data";
import type { Task } from "@/lib/types";
import { PageHeader } from "@/components/ui/misc";
import { TaskBoard } from "./task-board";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const me = await requireUser();
  const sp = (await searchParams) as { who?: string; done?: string };
  const supabase = await createClient();
  const profiles = await getProfiles();

  let query = supabase
    .from("tasks")
    .select("*, lead:leads(id, name, email, number)")
    .order("due_at", { ascending: true, nullsFirst: false })
    .limit(500);
  if (sp.who !== "team" || me.role === "rep") query = query.eq("assigned_to", me.id);
  query = sp.done === "1" ? query.not("completed_at", "is", null) : query.is("completed_at", null);
  const { data } = await query;

  return (
    <>
      <PageHeader title="Tasks" description="Follow-ups and to-dos, with or without a lead attached." />
      <TaskBoard
        tasks={(data ?? []) as (Task & { lead: { id: string; name: string; email: string | null; number: number } | null })[]}
        profiles={profiles}
        assignable={assignableUsers(me, profiles)}
        meId={me.id}
        canSeeTeam={me.role !== "rep"}
      />
    </>
  );
}
