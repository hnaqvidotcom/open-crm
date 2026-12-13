"use server";

import { after } from "next/server";
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { leadAssignedEmail, sendEmail } from "@/lib/email";
import type { ActionResult } from "@/lib/types";

const optionalText = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => (v ? v : null));

const leadSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(200),
  email: z.union([z.email("Invalid email"), z.literal("")]).optional().transform((v) => (v ? v.toLowerCase() : null)),
  phone: optionalText,
  company: optionalText,
  message: z.string().max(5000).optional().transform((v) => (v ? v : null)),
  value: z.coerce.number().min(0).max(1e12).default(0),
  currency: z.string().length(3).default("USD"),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  website_id: z.string().uuid().nullable().optional(),
  assigned_to: z.string().uuid().nullable().optional(),
  stage_id: z.string().uuid().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).default([]),
  next_follow_up_at: z.string().nullable().optional(),
});

async function emailAssignee(leadIds: string[], assigneeId: string, actorId: string) {
  if (assigneeId === actorId) return;
  const admin = createAdminClient();
  const [{ data: rep }, { data: leads }] = await Promise.all([
    admin.from("profiles").select("email, email_notifications").eq("id", assigneeId).maybeSingle(),
    admin.from("leads").select("id, name, email, number, website:websites(name)").in("id", leadIds.slice(0, 10)),
  ]);
  if (!rep?.email_notifications || !leads?.length) return;
  if (leadIds.length === 1) {
    const l = leads[0] as unknown as { id: string; name: string; email: string | null; number: number; website: { name: string } | null };
    await sendEmail({
      to: rep.email,
      ...leadAssignedEmail({ leadName: l.name || l.email || `Lead #${l.number}`, website: l.website?.name, leadId: l.id }),
    });
  } else {
    await sendEmail({
      to: rep.email,
      subject: `${leadIds.length} leads were assigned to you`,
      html: `<p>${leadIds.length} leads were assigned to you. Open the CRM to see them.</p>`,
      text: `${leadIds.length} leads were assigned to you.`,
    });
  }
}

export async function createLead(input: z.input<typeof leadSchema>): Promise<ActionResult<{ id: string }>> {
  const me = await requireUser();
  const parsed = leadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const assigned = me.role === "rep" ? me.id : parsed.data.assigned_to ?? null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .insert({
      ...parsed.data,
      next_follow_up_at: parsed.data.next_follow_up_at || null,
      assigned_to: assigned,
      source: "manual",
      created_by: me.id,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message.includes("row-level") ? "You can't create a lead with that website or owner." : error.message };
  if (assigned) after(() => emailAssignee([data.id], assigned, me.id));
  revalidatePath("/leads");
  return { ok: true, data: { id: data.id } };
}

const updateSchema = leadSchema.partial().extend({ lost_reason: optionalText });

export async function updateLead(id: string, input: z.input<typeof updateSchema>): Promise<ActionResult> {
  await requireUser();
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const patch = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => k in input));
  if ("next_follow_up_at" in patch && !patch.next_follow_up_at) patch.next_follow_up_at = null;

  const supabase = await createClient();
  const { error } = await supabase.from("leads").update(patch).eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true, message: "Saved" };
}

/** Kanban move: official stage, optional personal sub-stage and sort position. */
export async function moveLead(id: string, stageId: string, personalStageId: string | null, position: number): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("leads")
    .update({ stage_id: stageId, personal_stage_id: personalStageId, position })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function assignLeads(ids: string[], userId: string | null): Promise<ActionResult> {
  const me = await requireUser();
  if (!ids.length) return { ok: false, error: "Select at least one lead" };
  if (me.role === "rep") return { ok: false, error: "Only managers and admins can assign leads." };

  const supabase = await createClient();
  const { data, error } = await supabase.from("leads").update({ assigned_to: userId }).in("id", ids).select("id");
  if (error) {
    return { ok: false, error: error.message.includes("row-level") ? "You can only assign leads to people on your team." : error.message };
  }
  if (!data?.length) return { ok: false, error: "No leads were updated." };
  if (userId) after(() => emailAssignee(ids, userId, me.id));
  refresh();
  return { ok: true, message: userId ? `Assigned ${data.length} lead${data.length === 1 ? "" : "s"}` : "Unassigned" };
}

export async function deleteLeads(ids: string[]): Promise<ActionResult> {
  const me = await requireUser();
  if (me.role === "rep") return { ok: false, error: "Only managers and admins can delete leads." };
  const supabase = await createClient();
  const { error } = await supabase.from("leads").delete().in("id", ids);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true, message: "Deleted" };
}

export async function deleteLeadAndReturn(id: string) {
  const res = await deleteLeads([id]);
  if (res.ok) redirect("/leads");
  return res;
}

const activitySchema = z.object({
  type: z.enum(["note", "call", "email", "meeting"]),
  content: z.string().trim().min(1, "Write something first").max(5000),
});

export async function addActivity(leadId: string, input: z.input<typeof activitySchema>): Promise<ActionResult> {
  const me = await requireUser();
  const parsed = activitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.from("activities").insert({ lead_id: leadId, user_id: me.id, ...parsed.data });
  if (error) return { ok: false, error: error.message };

  // Logging any touch counts as first contact.
  await supabase.from("leads").update({ first_contacted_at: new Date().toISOString() }).eq("id", leadId).is("first_contacted_at", null);
  refresh();
  return { ok: true };
}

export async function deleteActivity(id: string): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("activities").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}
