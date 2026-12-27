"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { LINKEDIN_MAX } from "@/lib/content-check";
import { zonedTime } from "@/lib/tz";
import type { ActionResult } from "@/lib/types";

const BUCKET = "content";
const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function validZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const text = (max: number) => z.string().trim().max(max, `Keep each answer under ${max.toLocaleString("en-US")} characters.`);
const profileSchema = z.object({
  enabled: z.boolean(),
  website_id: z.string().uuid().nullable(),
  niche: text(500),
  audience: text(1000),
  offer: text(1000),
  voice: text(2000),
  experience: text(8000),
  avoid: text(1000),
  sample_posts: text(10000),
  time_zone: z.string().refine(validZone, "Pick a valid time zone."),
  post_times: z
    .array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a valid time."))
    .min(1, "Add at least one posting time.")
    .max(5, "Use up to 5 posting times.")
    .refine((t) => new Set(t).size === t.length, "Each posting time must be different."),
  post_days: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one posting day.").max(7),
});

export async function saveContentProfile(userId: string, input: z.input<typeof profileSchema>): Promise<ActionResult> {
  await requireUser();
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = { ...parsed.data, post_times: [...parsed.data.post_times].sort(), post_days: [...new Set(parsed.data.post_days)].sort() };

  const supabase = await createClient();
  const { error } = await supabase.from("content_profiles").upsert({ user_id: userId, ...d }, { onConflict: "user_id" });
  if (error) return { ok: false, error: error.message.includes("row-level") ? "You can't edit this person's content profile." : error.message };

  // Move posts that are already waiting to the new times.
  const { data: waiting } = await supabase
    .from("content_posts")
    .select("id, post_date, slot, scheduled_at")
    .eq("user_id", userId)
    .eq("status", "ready")
    .gt("scheduled_at", new Date().toISOString());
  for (const p of waiting ?? []) {
    const time = d.post_times[p.slot - 1];
    if (!time) continue;
    const at = zonedTime(p.post_date, time, d.time_zone);
    if (at.getTime() !== new Date(p.scheduled_at).getTime()) {
      await supabase.from("content_posts").update({ scheduled_at: at.toISOString(), reminded_at: null }).eq("id", p.id);
    }
  }
  refresh();
  return { ok: true, message: "Content profile saved" };
}

export async function addContentNote(userId: string, body: string): Promise<ActionResult> {
  await requireUser();
  const clean = body.trim();
  if (!clean) return { ok: false, error: "Write something first." };
  if (clean.length > 3000) return { ok: false, error: "Keep a note under 3,000 characters." };
  const supabase = await createClient();
  const { error } = await supabase.from("content_notes").insert({ user_id: userId, body: clean });
  if (error) return { ok: false, error: error.message.includes("row-level") ? "You can't add notes for this person." : error.message };
  refresh();
  return { ok: true, message: "Saved. It can show up in the next posts." };
}

export async function deleteContentNote(id: string): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("content_notes").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

async function patchPost(id: string, patch: Record<string, unknown>): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.from("content_posts").update(patch).eq("id", id).select("id");
  if (error) return { ok: false, error: error.message };
  if (!data?.length) return { ok: false, error: "You can't edit this post." };
  refresh();
  return { ok: true };
}

export async function saveContentPost(id: string, body: string): Promise<ActionResult> {
  const clean = body.trim();
  if (!clean) return { ok: false, error: "The post is empty." };
  if (clean.length > LINKEDIN_MAX) return { ok: false, error: `LinkedIn's limit is ${LINKEDIN_MAX} characters.` };
  return patchPost(id, { body: clean });
}

export async function setContentPostStatus(id: string, status: "ready" | "posted" | "skipped", url?: string): Promise<ActionResult> {
  if (!["ready", "posted", "skipped"].includes(status)) return { ok: false, error: "Unknown status." };
  let link: string | null = null;
  if (status === "posted" && url?.trim()) {
    try {
      const u = new URL(url.trim());
      if (u.protocol !== "https:" || !/(^|\.)linkedin\.com$/.test(u.hostname)) throw new Error();
      link = u.toString().slice(0, 500);
    } catch {
      return { ok: false, error: "Paste the full LinkedIn link to the post, or leave it empty." };
    }
  }
  return patchPost(id, { status, posted_at: status === "posted" ? new Date().toISOString() : null, posted_url: link });
}

/** The post, if the signed-in user can access it (checked by row level security). */
async function ownPost(id: string) {
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.from("content_posts").select("id, user_id, photo_path").eq("id", id).maybeSingle();
  return data;
}

export async function startPhotoUpload(id: string, type: string): Promise<ActionResult<{ url: string; path: string }>> {
  const post = await ownPost(id);
  if (!post) return { ok: false, error: "You can't edit this post." };
  const ext = PHOTO_TYPES[type];
  if (!ext) return { ok: false, error: "Use a JPG, PNG or WebP image." };
  const path = `${post.user_id}/${post.id}-${crypto.randomUUID()}.${ext}`;
  const { data, error } = await createAdminClient().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error) return { ok: false, error: `Couldn't start the upload: ${error.message}` };
  return { ok: true, data: { url: data.signedUrl, path } };
}

export async function attachPhoto(id: string, path: string | null): Promise<ActionResult> {
  const post = await ownPost(id);
  if (!post) return { ok: false, error: "You can't edit this post." };
  if (path !== null && !path.startsWith(`${post.user_id}/${post.id}-`)) return { ok: false, error: "That photo doesn't belong to this post." };
  const res = await patchPost(id, { photo_path: path });
  if (res.ok && post.photo_path && post.photo_path !== path) {
    await createAdminClient().storage.from(BUCKET).remove([post.photo_path]);
  }
  return res;
}
