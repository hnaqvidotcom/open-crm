"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireRole, requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, createStatelessClient } from "@/lib/supabase/admin";
import type { ActionResult, StageKind } from "@/lib/types";

export async function updateProfile(input: {
  full_name: string;
  title: string;
  phone: string;
  email_notifications: boolean;
  slack_user_id?: string;
}): Promise<ActionResult> {
  const me = await requireUser();
  const name = input.full_name.trim();
  if (name.length < 2) return { ok: false, error: "Enter your full name." };
  const slack = (input.slack_user_id ?? "").trim().toUpperCase();
  if (slack && !/^[UW][A-Z0-9]{6,20}$/.test(slack)) return { ok: false, error: "A Slack member ID looks like U0123ABCD." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: name.slice(0, 120),
      title: input.title.trim().slice(0, 120) || null,
      phone: input.phone.trim().slice(0, 40) || null,
      email_notifications: input.email_notifications,
      ...(input.slack_user_id !== undefined ? { slack_user_id: slack || null } : {}),
    })
    .eq("id", me.id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true, message: "Profile saved" };
}

export async function changePassword(input: { current: string; next: string }): Promise<ActionResult> {
  const me = await requireUser();
  if (input.next.length < 8) return { ok: false, error: "Use at least 8 characters." };
  const check = await createStatelessClient().auth.signInWithPassword({ email: me.email, password: input.current });
  if (check.error) return { ok: false, error: "Your current password is incorrect." };
  await createAdminClient().auth.admin.signOut(check.data.session!.access_token, "local");
  const { error } = await createAdminClient().auth.admin.updateUserById(me.id, { password: input.next });
  if (error) return { ok: false, error: error.message };
  return { ok: true, message: "Password changed" };
}

// --- Official pipeline (admin) ----------------------------------------------
const stageSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(40),
  kind: z.enum(["open", "won", "lost"]),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
});

export async function savePipeline(stages: { id?: string; name: string; kind: StageKind; color: string }[]): Promise<ActionResult> {
  await requireRole("admin");
  const parsed = z.array(stageSchema).min(2).safeParse(stages);
  if (!parsed.success) return { ok: false, error: "Every stage needs a name, and you need at least two stages." };
  if (!parsed.data.some((s) => s.kind === "open")) return { ok: false, error: "Keep at least one open stage." };
  if (!parsed.data.some((s) => s.kind === "won")) return { ok: false, error: "Keep at least one Won stage." };

  const supabase = await createClient();
  const { data: existing } = await supabase.from("pipeline_stages").select("id");
  const keep = new Set(parsed.data.filter((s) => s.id).map((s) => s.id));
  const removed = (existing ?? []).filter((s) => !keep.has(s.id)).map((s) => s.id);

  if (removed.length) {
    const { count } = await supabase.from("leads").select("id", { count: "exact", head: true }).in("stage_id", removed);
    if ((count ?? 0) > 0) return { ok: false, error: `Move the ${count} lead(s) out of the stages you removed first.` };
    await supabase.from("pipeline_stages").delete().in("id", removed);
  }

  for (const [position, s] of parsed.data.entries()) {
    const row = { name: s.name, kind: s.kind, color: s.color, position };
    const { error } = s.id
      ? await supabase.from("pipeline_stages").update(row).eq("id", s.id)
      : await supabase.from("pipeline_stages").insert(row);
    if (error) return { ok: false, error: error.message };
  }
  refresh();
  return { ok: true, message: "Pipeline saved" };
}

// --- Personal sub-stages (everyone) -------------------------------------------
export async function addPersonalStage(stageId: string, name: string): Promise<ActionResult> {
  const me = await requireUser();
  const clean = name.trim().slice(0, 40);
  if (!clean) return { ok: false, error: "Give the column a name." };
  const supabase = await createClient();
  const { count } = await supabase.from("personal_stages").select("id", { count: "exact", head: true }).eq("user_id", me.id).eq("stage_id", stageId);
  const { error } = await supabase.from("personal_stages").insert({ user_id: me.id, stage_id: stageId, name: clean, position: count ?? 0 });
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

export async function renamePersonalStage(id: string, name: string): Promise<ActionResult> {
  await requireUser();
  const clean = name.trim().slice(0, 40);
  if (!clean) return { ok: false, error: "Name can't be empty." };
  const supabase = await createClient();
  const { error } = await supabase.from("personal_stages").update({ name: clean }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

export async function deletePersonalStage(id: string): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("personal_stages").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}
