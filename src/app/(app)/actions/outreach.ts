"use server";

import { after } from "next/server";
import { refresh, revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole, requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { cleanSocials, linkedinUrl, linkedinUsername } from "@/lib/socials";
import { notifyAssignment } from "@/lib/lead-followups";
import type { ActionResult, OutreachEvent, OutreachMetric, StageKind } from "@/lib/types";

function rlsMessage(message: string, fallback: string) {
  if (message.includes("row-level") || message.includes("violates row")) return fallback;
  if (message.includes("prospects_linkedin_key") || message.includes("duplicate key")) return "Someone on the team already has a prospect with this LinkedIn profile.";
  return message;
}

const list = (max: number, item: z.ZodType<string, string>) =>
  z
    .array(z.string())
    .default([])
    .transform((arr) => [...new Set(arr.map((s) => s.trim()).filter(Boolean))].slice(0, max))
    .pipe(z.array(item));

const prospectSchema = z.object({
  full_name: z.string().trim().max(200).default(""),
  linkedin: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v ? linkedinUsername(v) : null)),
  headline: z.string().trim().max(300).optional().transform((v) => v || null),
  company: z.string().trim().max(200).optional().transform((v) => v || null),
  location: z.string().trim().max(200).optional().transform((v) => v || null),
  emails: list(10, z.email("One of the emails isn't valid").transform((e) => e.toLowerCase())),
  phones: list(10, z.string().max(40).regex(/^[+()\d\s.\-x]{4,40}$/, "One of the phone numbers isn't valid")),
  notes: z.string().max(10000).optional().transform((v) => v || null),
  tags: list(20, z.string().max(30)),
  owner_id: z.string().uuid().nullable().optional(),
  stage_id: z.string().uuid().nullable().optional(),
  next_follow_up_at: z.string().nullable().optional(),
});

export type ProspectInput = z.input<typeof prospectSchema> & { socials?: string[] };

export async function createProspect(input: ProspectInput): Promise<ActionResult<{ id: string }>> {
  const me = await requireUser();
  const parsed = prospectSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (!d.full_name && !d.linkedin) return { ok: false, error: "Add a name or a LinkedIn profile." };
  const owner = me.role === "rep" ? me.id : d.owner_id || me.id;
  const socials = cleanSocials(input.socials ?? []);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("prospects")
    .insert({ ...d, owner_id: owner, socials, next_follow_up_at: d.next_follow_up_at || null, created_by: me.id })
    .select("id")
    .single();
  if (error) return { ok: false, error: rlsMessage(error.message, "You can only add prospects for yourself or your team.") };
  revalidatePath("/outreach");
  return { ok: true, data: { id: data.id } };
}

export async function updateProspect(id: string, input: Partial<ProspectInput>): Promise<ActionResult> {
  await requireUser();
  const parsed = prospectSchema.partial().safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const patch: Record<string, unknown> = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => k in input));
  if ("next_follow_up_at" in patch && !patch.next_follow_up_at) patch.next_follow_up_at = null;
  if ("socials" in input) patch.socials = cleanSocials(input.socials ?? []);

  const supabase = await createClient();
  const { data, error } = await supabase.from("prospects").update(patch).eq("id", id).select("id");
  if (error) return { ok: false, error: rlsMessage(error.message, "You can't edit this prospect.") };
  if (!data?.length) return { ok: false, error: "You can't edit this prospect." };
  refresh();
  return { ok: true, message: "Saved" };
}

export async function updateProspectSocials(id: string, links: string[]): Promise<ActionResult> {
  return updateProspect(id, { socials: links });
}

/** Board drag: new stage (logs its event) and sort position. */
export async function moveProspect(id: string, stageId: string, position: number): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("prospects").update({ stage_id: stageId, position }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function assignProspects(ids: string[], ownerId: string): Promise<ActionResult> {
  const me = await requireUser();
  if (me.role === "rep") return { ok: false, error: "Only managers and admins can reassign prospects." };
  if (!ids.length) return { ok: false, error: "Select at least one prospect." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("prospects").update({ owner_id: ownerId }).in("id", ids).select("id");
  if (error) return { ok: false, error: rlsMessage(error.message, "You can only assign prospects to people on your team.") };
  refresh();
  return { ok: true, message: `Reassigned ${data?.length ?? 0} prospect${data?.length === 1 ? "" : "s"}` };
}

export async function deleteProspects(ids: string[]): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("prospects").delete().in("id", ids);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true, message: "Deleted" };
}

export async function deleteProspectAndReturn(id: string) {
  const res = await deleteProspects([id]);
  if (res.ok) redirect("/outreach/prospects");
  return res;
}

const logSchema = z.object({
  type: z.enum(["note", "connection_sent", "connected", "message_sent", "replied", "meeting_booked"]),
  content: z.string().trim().max(5000).optional(),
});

/**
 * Logs an outreach step. If the prospect is still behind the stage tied to that step,
 * it moves forward (the database logs the event once); otherwise the step is logged
 * directly (e.g. a second follow-up message).
 */
export async function logOutreach(prospectId: string, input: z.input<typeof logSchema>): Promise<ActionResult> {
  const me = await requireUser();
  const parsed = logSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { type, content } = parsed.data;
  if (type === "note" && !content) return { ok: false, error: "Write something first." };

  const supabase = await createClient();
  const { data: p } = await supabase.from("prospects").select("id, stage_id").eq("id", prospectId).maybeSingle();
  if (!p) return { ok: false, error: "Prospect not found." };

  let advanced = false;
  if (type !== "note") {
    const { data: stages } = await supabase.from("outreach_stages").select("id, kind, position, event").order("position");
    const current = stages?.find((s) => s.id === p.stage_id);
    const target = stages?.find((s) => s.event === type);
    const { count } = await supabase
      .from("prospect_activities")
      .select("id", { count: "exact", head: true })
      .eq("prospect_id", prospectId)
      .eq("type", type);
    if (target && (!current || (current.kind === "open" && current.position < target.position)) && !count) {
      const { error } = await supabase.from("prospects").update({ stage_id: target.id }).eq("id", prospectId);
      if (error) return { ok: false, error: error.message };
      advanced = true;
    }
  }

  if (!advanced || content) {
    const { error } = await supabase
      .from("prospect_activities")
      .insert({ prospect_id: prospectId, user_id: me.id, type: advanced ? "note" : type, content: content || null });
    if (error) return { ok: false, error: rlsMessage(error.message, "You can't log activity on this prospect.") };
  }
  if (type === "connection_sent" || type === "message_sent") {
    await supabase.from("prospects").update({ last_contacted_at: new Date().toISOString() }).eq("id", prospectId);
  }
  refresh();
  return { ok: true };
}

export async function deleteProspectActivity(id: string): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("prospect_activities").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

/** Turns a prospect (e.g. one who booked a call) into a lead in the main CRM. */
export async function convertProspect(id: string): Promise<ActionResult<{ leadId: string }>> {
  const me = await requireUser();
  const supabase = await createClient();
  const { data: p } = await supabase.from("prospects").select("*").eq("id", id).maybeSingle();
  if (!p) return { ok: false, error: "Prospect not found." };
  if (p.converted_lead_id) return { ok: true, data: { leadId: p.converted_lead_id } };

  const socials = cleanSocials([...(p.linkedin ? [linkedinUrl(p.linkedin)] : []), ...((p.socials as string[]) ?? [])]);
  const owner = p.owner_id ?? me.id;
  const { data: lead, error } = await supabase
    .from("leads")
    .insert({
      name: p.full_name || p.linkedin || `Prospect #${p.number}`,
      email: p.emails?.[0] ?? null,
      phone: p.phones?.[0] ?? null,
      company: p.company,
      message: p.notes,
      tags: [...new Set(["outreach", ...(p.tags ?? [])])].slice(0, 20),
      assigned_to: owner,
      source: "outreach",
      socials,
      created_by: me.id,
      data: {
        ...(p.headline ? { headline: p.headline } : {}),
        ...(p.location ? { location: p.location } : {}),
        ...(p.emails?.length > 1 ? { other_emails: p.emails.slice(1).join(", ") } : {}),
        ...(p.phones?.length > 1 ? { other_phones: p.phones.slice(1).join(", ") } : {}),
      },
      meta: { prospect_id: p.id },
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: rlsMessage(error.message, "You can't create a lead for this owner.") };

  await supabase.from("prospects").update({ converted_lead_id: lead.id, converted_at: new Date().toISOString() }).eq("id", id);
  await supabase.from("prospect_activities").insert({ prospect_id: id, user_id: me.id, type: "note", content: "Converted to a lead in the CRM." });
  if (owner !== me.id) after(() => notifyAssignment([lead.id], owner, me.id));
  revalidatePath("/leads");
  refresh();
  return { ok: true, data: { leadId: lead.id }, message: "Converted to a lead" };
}

// --- CSV import -----------------------------------------------------------------
const importRow = z.object({
  full_name: z.string().max(200).optional(),
  linkedin: z.string().max(300).optional(),
  headline: z.string().max(300).optional(),
  company: z.string().max(200).optional(),
  location: z.string().max(200).optional(),
  emails: z.array(z.string().max(320)).max(10).optional(),
  phones: z.array(z.string().max(40)).max(10).optional(),
  socials: z.array(z.string().max(500)).max(15).optional(),
  notes: z.string().max(5000).optional(),
  tags: z.array(z.string().max(30)).max(20).optional(),
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function importProspects(
  rows: z.input<typeof importRow>[],
  opts: { ownerId?: string | null; stageId?: string | null },
): Promise<ActionResult<{ imported: number; duplicates: number; invalid: number }>> {
  const me = await requireUser();
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: "Nothing to import." };
  if (rows.length > 1000) return { ok: false, error: "Send at most 1,000 rows at a time." };
  const owner = me.role === "rep" ? me.id : opts.ownerId || me.id;

  let invalid = 0;
  const clean: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  let duplicates = 0;
  for (const raw of rows) {
    const r = importRow.safeParse(raw);
    if (!r.success) {
      invalid++;
      continue;
    }
    const d = r.data;
    const linkedin = linkedinUsername(d.linkedin);
    const full_name = (d.full_name ?? "").trim().slice(0, 200);
    if (!full_name && !linkedin) {
      invalid++;
      continue;
    }
    if (linkedin) {
      const key = linkedin.toLowerCase();
      if (seen.has(key)) {
        duplicates++;
        continue;
      }
      seen.add(key);
    }
    clean.push({
      full_name,
      linkedin,
      headline: d.headline?.trim() || null,
      company: d.company?.trim() || null,
      location: d.location?.trim() || null,
      emails: [...new Set((d.emails ?? []).map((e) => e.trim().toLowerCase()).filter((e) => EMAIL_RE.test(e)))],
      phones: [...new Set((d.phones ?? []).map((p) => p.trim()).filter((p) => /^[+()\d\s.\-x]{4,40}$/.test(p)))],
      socials: cleanSocials(d.socials ?? []),
      notes: d.notes?.trim() || null,
      tags: [...new Set((d.tags ?? []).map((t) => t.trim()).filter(Boolean))],
      owner_id: owner,
      stage_id: opts.stageId || null,
      created_by: me.id,
    });
  }

  const supabase = await createClient();
  // LinkedIn profiles are unique company-wide. Insert in batches; if a batch hits a
  // profile someone already has, retry it row by row and count the duplicates.
  let imported = 0;
  for (let i = 0; i < clean.length; i += 200) {
    const batch = clean.slice(i, i + 200);
    const { error } = await supabase.from("prospects").insert(batch);
    if (!error) {
      imported += batch.length;
      continue;
    }
    if (!error.message.includes("duplicate key")) return { ok: false, error: rlsMessage(error.message, "You can only import prospects for yourself or your team.") };
    for (const row of batch) {
      const { error: e } = await supabase.from("prospects").insert(row);
      if (!e) imported++;
      else if (e.message.includes("duplicate key")) duplicates++;
      else invalid++;
    }
  }
  revalidatePath("/outreach");
  return { ok: true, data: { imported, duplicates, invalid } };
}

// --- Targets ----------------------------------------------------------------------
export async function setOutreachTargets(userId: string, targets: Partial<Record<OutreachMetric, number>>): Promise<ActionResult> {
  const me = await requireUser();
  if (me.role === "rep") return { ok: false, error: "Only managers and admins can set targets." };
  const metrics: OutreachMetric[] = ["connection_sent", "message_sent", "replied", "meeting_booked"];
  const supabase = await createClient();
  for (const metric of metrics) {
    if (!(metric in targets)) continue;
    const value = Math.floor(Number(targets[metric]));
    if (!Number.isFinite(value) || value <= 0) {
      const { error } = await supabase.from("outreach_targets").delete().eq("user_id", userId).eq("metric", metric);
      if (error) return { ok: false, error: error.message };
    } else {
      const { error } = await supabase
        .from("outreach_targets")
        .upsert({ user_id: userId, metric, daily_target: Math.min(value, 100000), set_by: me.id }, { onConflict: "user_id,metric" });
      if (error) return { ok: false, error: rlsMessage(error.message, "You can only set targets for people on your team.") };
    }
  }
  refresh();
  return { ok: true, message: "Targets saved" };
}

// --- Stages (admin) -----------------------------------------------------------------
const stageSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(40),
  kind: z.enum(["open", "won", "lost"]),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  event: z.enum(["connection_sent", "connected", "message_sent", "replied", "meeting_booked"]).nullable(),
});

export async function saveOutreachStages(
  stages: { id?: string; name: string; kind: StageKind; color: string; event: OutreachEvent | null }[],
): Promise<ActionResult> {
  await requireRole("admin");
  const parsed = z.array(stageSchema).min(2).safeParse(stages);
  if (!parsed.success) return { ok: false, error: "Every stage needs a name, and you need at least two stages." };
  if (!parsed.data.some((s) => s.kind === "open")) return { ok: false, error: "Keep at least one open stage." };
  const events = parsed.data.map((s) => s.event).filter(Boolean);
  if (new Set(events).size !== events.length) return { ok: false, error: "Each outreach step can be tied to only one stage." };

  const supabase = await createClient();
  const { data: existing } = await supabase.from("outreach_stages").select("id");
  const keep = new Set(parsed.data.filter((s) => s.id).map((s) => s.id));
  const removed = (existing ?? []).filter((s) => !keep.has(s.id)).map((s) => s.id);
  if (removed.length) {
    const { count } = await supabase.from("prospects").select("id", { count: "exact", head: true }).in("stage_id", removed);
    if ((count ?? 0) > 0) return { ok: false, error: `Move the ${count} prospect(s) out of the stages you removed first.` };
    await supabase.from("outreach_stages").delete().in("id", removed);
  }
  for (const [position, s] of parsed.data.entries()) {
    const row = { name: s.name, kind: s.kind, color: s.color, event: s.event, position };
    const { error } = s.id
      ? await supabase.from("outreach_stages").update(row).eq("id", s.id)
      : await supabase.from("outreach_stages").insert(row);
    if (error) return { ok: false, error: error.message };
  }
  refresh();
  return { ok: true, message: "Outreach stages saved" };
}
