"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { generateToken, hashApiKey } from "@/lib/auth/crypto";
import { defaultFields } from "@/lib/forms";
import { sendEmail } from "@/lib/email";
import { receiptEmail } from "@/lib/receipt-email";
import { mention, postSlackMessage, slackConfigured, slackUserIdFor } from "@/lib/slack";
import type { ActionResult, FormField, FormSettings } from "@/lib/types";

const websiteSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  domain: z.string().trim().max(200).optional().default(""),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).default("#6366f1"),
  allowed_origins: z.string().optional().default(""),
  auto_assign: z.boolean().default(false),
  is_active: z.boolean().default(true),
});

function parseOrigins(raw: string) {
  return raw
    .split(/[\s,]+/)
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean)
    .map((s) => (s.includes("://") ? s : `https://${s}`));
}

function newApiKey() {
  const key = `crm_sk_${generateToken(24)}`;
  return { key, hash: hashApiKey(key), hint: key.slice(-4) };
}

export async function createWebsite(input: z.input<typeof websiteSchema>): Promise<ActionResult<{ id: string; apiKey: string }>> {
  const me = await requireRole("admin");
  const parsed = websiteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const origins = parseOrigins(parsed.data.allowed_origins);
  if (!origins.length && parsed.data.domain) origins.push(...parseOrigins(parsed.data.domain));
  const { key, hash, hint } = newApiKey();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("websites")
    .insert({
      name: parsed.data.name,
      domain: parsed.data.domain || null,
      color: parsed.data.color,
      allowed_origins: origins,
      auto_assign: parsed.data.auto_assign,
      secret_key_hash: hash,
      secret_key_hint: hint,
      created_by: me.id,
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };

  // Every website starts with a ready-to-use contact form.
  await supabase.from("forms").insert({
    website_id: data.id,
    name: "Contact form",
    fields: defaultFields(),
    settings: { successMessage: "Thanks! We'll be in touch soon." },
    created_by: me.id,
  });

  revalidatePath("/websites");
  return { ok: true, data: { id: data.id, apiKey: key } };
}

export async function updateWebsite(id: string, input: z.input<typeof websiteSchema>): Promise<ActionResult> {
  await requireRole("admin");
  const parsed = websiteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase
    .from("websites")
    .update({
      name: parsed.data.name,
      domain: parsed.data.domain || null,
      color: parsed.data.color,
      allowed_origins: parseOrigins(parsed.data.allowed_origins),
      auto_assign: parsed.data.auto_assign,
      is_active: parsed.data.is_active,
    })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/websites/${id}`);
  revalidatePath("/websites");
  return { ok: true, message: "Website saved" };
}

export async function regenerateApiKey(id: string): Promise<ActionResult<{ apiKey: string }>> {
  await requireRole("admin");
  const { key, hash, hint } = newApiKey();
  const supabase = await createClient();
  const { error } = await supabase.from("websites").update({ secret_key_hash: hash, secret_key_hint: hint }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/websites/${id}`);
  return { ok: true, data: { apiKey: key } };
}

export async function deleteWebsite(id: string) {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("websites").delete().eq("id", id);
  revalidatePath("/websites");
  redirect("/websites");
}

export async function setWebsiteMembers(id: string, userIds: string[]): Promise<ActionResult> {
  await requireRole("admin");
  const supabase = await createClient();
  const { error: delError } = await supabase.from("website_members").delete().eq("website_id", id);
  if (delError) return { ok: false, error: delError.message };
  if (userIds.length) {
    const { error } = await supabase.from("website_members").insert(userIds.map((user_id) => ({ website_id: id, user_id })));
    if (error) return { ok: false, error: error.message };
  }
  revalidatePath(`/websites/${id}`);
  return { ok: true, message: "Team access updated" };
}

// -----------------------------------------------------------------------------
// Forms
// -----------------------------------------------------------------------------
export async function createForm(websiteId: string, name: string) {
  const me = await requireRole("admin");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forms")
    .insert({
      website_id: websiteId,
      name: name.trim() || "Untitled form",
      fields: defaultFields(),
      settings: { successMessage: "Thanks! We'll be in touch soon." },
      created_by: me.id,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  redirect(`/websites/${websiteId}/forms/${data.id}`);
}

const fieldSchema = z.object({
  id: z.string(),
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{0,39}$/, "Field keys must start with a letter and use only a-z, 0-9 and _"),
  label: z.string().trim().min(1, "Every field needs a label").max(120),
  type: z.enum(["text", "email", "phone", "textarea", "number", "select", "radio", "checkbox", "date", "url", "hidden"]),
  required: z.boolean(),
  placeholder: z.string().max(200).optional(),
  options: z.array(z.string().trim().min(1)).max(100).optional(),
  mapTo: z.enum(["name", "first_name", "last_name", "email", "phone", "company", "message", "value"]).nullable().optional(),
});

const formSchema = z.object({
  name: z.string().trim().min(1, "Form name is required").max(100),
  description: z.string().max(500).optional(),
  is_active: z.boolean(),
  fields: z.array(fieldSchema).min(1, "Add at least one field").max(50),
  settings: z.object({
    successMessage: z.string().max(300).optional(),
    redirectUrl: z.union([z.url(), z.literal("")]).optional(),
    notifyEmails: z.array(z.email()).max(10).optional(),
    defaultTags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
    turnstile: z
      .object({
        mode: z.enum(["off", "log", "enforce"]),
        action: z
          .string()
          .trim()
          .max(32)
          .regex(/^[A-Za-z0-9_-]*$/, "Turnstile action can only use letters, numbers, - and _")
          .optional(),
      })
      .optional(),
  }),
});

export async function saveForm(
  id: string,
  input: { name: string; description?: string; is_active: boolean; fields: FormField[]; settings: FormSettings },
): Promise<ActionResult> {
  await requireRole("admin");
  const parsed = formSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const keys = parsed.data.fields.map((f) => f.key);
  const dup = keys.find((k, i) => keys.indexOf(k) !== i);
  if (dup) return { ok: false, error: `Two fields use the key "${dup}". Keys must be unique.` };
  const mappings = parsed.data.fields.map((f) => f.mapTo).filter(Boolean);
  const dupMap = mappings.find((m, i) => mappings.indexOf(m) !== i);
  if (dupMap) return { ok: false, error: `Only one field can map to "${dupMap}".` };
  for (const f of parsed.data.fields) {
    if (["select", "radio"].includes(f.type) && !f.options?.length) {
      return { ok: false, error: `"${f.label}" needs at least one option.` };
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forms")
    .update({
      name: parsed.data.name,
      description: parsed.data.description || null,
      is_active: parsed.data.is_active,
      fields: parsed.data.fields,
      settings: { ...parsed.data.settings, redirectUrl: parsed.data.settings.redirectUrl || undefined },
    })
    .eq("id", id)
    .select("website_id")
    .single();
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/websites/${data.website_id}`);
  return { ok: true, message: "Form saved" };
}

export async function duplicateForm(id: string) {
  const me = await requireRole("admin");
  const supabase = await createClient();
  const { data: form } = await supabase.from("forms").select("*").eq("id", id).single();
  if (!form) throw new Error("Form not found");
  const { data, error } = await supabase
    .from("forms")
    .insert({
      website_id: form.website_id,
      name: `${form.name} (copy)`,
      description: form.description,
      fields: form.fields,
      settings: form.settings,
      created_by: me.id,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  redirect(`/websites/${form.website_id}/forms/${data.id}`);
}

export async function deleteForm(id: string) {
  await requireRole("admin");
  const supabase = await createClient();
  const { data } = await supabase.from("forms").delete().eq("id", id).select("website_id").single();
  revalidatePath("/websites");
  redirect(data ? `/websites/${data.website_id}` : "/websites");
}

// --- Follow-ups: receipt email + Slack ------------------------------------------
const FROM_RE = /^([^<>]{1,80}<\s*)?[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+(\s*>)?$/;

const followupSchema = z.object({
  receipt_enabled: z.boolean(),
  receipt_from: z
    .string()
    .trim()
    .max(200)
    .refine((v) => !v || FROM_RE.test(v), "Sender must look like: Hurtech <hello@hurtechllc.com>"),
  receipt_reply_to: z.union([z.email("Reply-to must be an email address"), z.literal("")]),
  booking_url: z.union([z.url({ protocol: /^https$/, message: "Booking link must start with https://" }), z.literal("")]),
  slack_channel: z
    .string()
    .trim()
    .max(40)
    .refine((v) => !v || /^[CGD][A-Z0-9]{6,}$/.test(v), "Use the channel ID (starts with C, e.g. C0123ABCD), not its name"),
});

export async function updateWebsiteFollowups(id: string, input: z.input<typeof followupSchema>): Promise<ActionResult> {
  await requireRole("admin");
  const parsed = followupSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.receipt_enabled && !d.receipt_from && !process.env.EMAIL_FROM) return { ok: false, error: "Add a sender address first." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("websites")
    .update({
      receipt_enabled: d.receipt_enabled,
      receipt_from: d.receipt_from || null,
      receipt_reply_to: d.receipt_reply_to || null,
      booking_url: d.booking_url || null,
      slack_channel: d.slack_channel || null,
    })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/websites/${id}`);
  return { ok: true, message: "Follow-up settings saved" };
}

/** Sends the receipt email for this website to the signed-in admin, as a preview. */
export async function sendReceiptPreview(id: string): Promise<ActionResult> {
  const me = await requireRole("admin");
  const supabase = await createClient();
  const { data: w } = await supabase
    .from("websites")
    .select("name, color, domain, receipt_from, receipt_reply_to, booking_url")
    .eq("id", id)
    .maybeSingle();
  if (!w) return { ok: false, error: "Website not found" };
  const mail = receiptEmail({
    brand: w.name,
    color: w.color,
    domain: w.domain,
    leadName: me.full_name || "Preview",
    leadEmail: me.email,
    bookingUrl: w.booking_url,
    canReply: Boolean(w.receipt_reply_to),
  });
  const res = await sendEmail({ to: me.email, ...mail, subject: `[Preview] ${mail.subject}`, from: w.receipt_from, replyTo: w.receipt_reply_to });
  return res.ok ? { ok: true, message: `Preview sent to ${me.email}` } : { ok: false, error: res.error ?? "Could not send" };
}

/** Posts a test message to this website's Slack channel, tagging the signed-in admin. */
export async function sendSlackTest(id: string): Promise<ActionResult> {
  const me = await requireRole("admin");
  if (!slackConfigured()) return { ok: false, error: "Slack isn't connected: set SLACK_BOT_TOKEN in your hosting and redeploy." };
  const supabase = await createClient();
  const { data: w } = await supabase.from("websites").select("name, slack_channel").eq("id", id).maybeSingle();
  if (!w) return { ok: false, error: "Website not found" };
  const tag = await slackUserIdFor(me.id);
  const res = await postSlackMessage({
    channel: w.slack_channel,
    text: `${mention(tag, me.full_name || me.email)} Test from the CRM: new leads from ${w.name} will be posted here.`,
  });
  if (!res.ok) return { ok: false, error: `Slack: ${res.error}` };
  return {
    ok: true,
    message: tag ? "Posted to Slack and tagged you" : "Posted to Slack, but couldn't find your Slack account by email. Set your Slack member ID in Settings.",
  };
}
