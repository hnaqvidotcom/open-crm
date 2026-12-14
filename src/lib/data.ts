import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { OutreachStage, PersonalStage, Profile, Stage, Website } from "@/lib/types";

export const getStages = cache(async (): Promise<Stage[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("pipeline_stages").select("*").order("position");
  return (data ?? []) as Stage[];
});

export const getProfiles = cache(async (): Promise<Profile[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("*").order("full_name");
  return (data ?? []) as Profile[];
});

/** Websites visible to the current user (RLS scoped). */
export const getWebsites = cache(async (): Promise<Website[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("websites")
    .select("id, name, domain, color, allowed_origins, secret_key_hint, auto_assign, is_active, created_at")
    .order("name");
  return (data ?? []) as Website[];
});

export const getPersonalStages = cache(async (userId: string): Promise<PersonalStage[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("personal_stages").select("*").eq("user_id", userId).order("position");
  return (data ?? []) as PersonalStage[];
});

/** People the user can assign leads to: everyone for admins, the team for managers, self for reps. */
export function assignableUsers(me: Profile, profiles: Profile[]) {
  const active = profiles.filter((p) => p.is_active);
  if (me.role === "admin") return active;
  if (me.role === "manager") return active.filter((p) => p.id === me.id || p.manager_id === me.id);
  return active.filter((p) => p.id === me.id);
}

export function byId<T extends { id: string }>(items: T[]) {
  return new Map(items.map((i) => [i.id, i]));
}

export const getOutreachStages = cache(async (): Promise<OutreachStage[]> => {
  const supabase = await createClient();
  const { data } = await supabase.from("outreach_stages").select("id, name, kind, position, color, event").order("position");
  return (data ?? []) as OutreachStage[];
});
