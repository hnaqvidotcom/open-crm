"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser, requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateToken, hashSecret } from "@/lib/auth/crypto";
import { inviteEmail, sendEmail } from "@/lib/email";
import { ROLE_LABEL } from "@/lib/utils";
import type { ActionResult } from "@/lib/types";

const inviteSchema = z.object({
  email: z.email("Enter a valid email").transform((e) => e.trim().toLowerCase()),
  role: z.enum(["admin", "manager", "rep"]),
  manager_id: z.string().uuid().nullable().optional(),
  all_websites: z.boolean().default(false),
  website_ids: z.array(z.string().uuid()).default([]),
});

export async function inviteUser(input: z.input<typeof inviteSchema>): Promise<ActionResult<{ link: string }>> {
  const me = await requireUser();
  if (me.role === "rep") return { ok: false, error: "Only admins and managers can invite people." };
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const data = parsed.data;

  // Managers can only invite reps onto their own team, with their own websites.
  if (me.role === "manager") {
    if (data.role !== "rep") return { ok: false, error: "Managers can only invite sales reps." };
    data.manager_id = me.id;
    if (data.all_websites && !me.all_websites) data.all_websites = false;
    if (!me.all_websites && data.website_ids.length) {
      const supabase = await createClient();
      const { data: mine } = await supabase.from("website_members").select("website_id").eq("user_id", me.id);
      const allowed = new Set((mine ?? []).map((m) => m.website_id));
      data.website_ids = data.website_ids.filter((id) => allowed.has(id));
    }
  }

  const admin = createAdminClient();
  const { data: existing } = await admin.from("profiles").select("id").eq("email", data.email).maybeSingle();
  if (existing) return { ok: false, error: "Someone with this email is already on the team." };

  await admin.from("invitations").delete().eq("email", data.email).is("accepted_at", null);
  const token = generateToken();
  const { error } = await admin.from("invitations").insert({
    email: data.email,
    role: data.role,
    manager_id: data.role === "rep" ? data.manager_id ?? null : null,
    all_websites: data.role === "admin" ? true : data.all_websites,
    website_ids: data.website_ids,
    token_hash: hashSecret(token),
    invited_by: me.id,
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  });
  if (error) return { ok: false, error: error.message };

  const mail = await sendEmail({ to: data.email, ...inviteEmail({ inviterName: me.full_name || me.email, role: ROLE_LABEL[data.role], token }) });
  refresh();
  const link = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/invite/${token}`;
  if (!mail.ok) return { ok: true, data: { link }, message: "Invite created, but the email failed to send. Share the link manually." };
  return { ok: true, data: { link }, message: `Invitation sent to ${data.email}` };
}

export async function revokeInvite(id: string): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("invitations").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true, message: "Invitation revoked" };
}

const memberSchema = z.object({
  role: z.enum(["admin", "manager", "rep"]),
  manager_id: z.string().uuid().nullable(),
  all_websites: z.boolean(),
  website_ids: z.array(z.string().uuid()),
});

export async function updateMember(userId: string, input: z.input<typeof memberSchema>): Promise<ActionResult> {
  const me = await requireRole("admin");
  const parsed = memberSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (userId === me.id && parsed.data.role !== "admin") return { ok: false, error: "You can't remove your own admin role." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      role: parsed.data.role,
      manager_id: parsed.data.role === "rep" ? parsed.data.manager_id : null,
      all_websites: parsed.data.role === "admin" ? true : parsed.data.all_websites,
    })
    .eq("id", userId);
  if (error) return { ok: false, error: error.message };

  await supabase.from("website_members").delete().eq("user_id", userId);
  if (parsed.data.website_ids.length) {
    await supabase.from("website_members").insert(parsed.data.website_ids.map((website_id) => ({ website_id, user_id: userId })));
  }
  refresh();
  return { ok: true, message: "Member updated" };
}

export async function setMemberActive(userId: string, active: boolean): Promise<ActionResult> {
  const me = await requireRole("admin");
  if (userId === me.id) return { ok: false, error: "You can't deactivate yourself." };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ is_active: active }).eq("id", userId);
  if (error) return { ok: false, error: error.message };

  // Block (or unblock) sign-in at the auth level too.
  const admin = createAdminClient();
  await admin.auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
  if (!active) await admin.from("leads").update({ personal_stage_id: null }).eq("assigned_to", userId);
  refresh();
  return { ok: true, message: active ? "Member reactivated" : "Member deactivated. Reassign their open leads." };
}
