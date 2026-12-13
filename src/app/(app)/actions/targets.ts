"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const targetSchema = z
  .object({
    user_ids: z.array(z.string().uuid()).min(1, "Pick at least one person"),
    metric: z.enum(["deals_won", "revenue", "activities", "leads_contacted"]),
    period_start: z.iso.date("Pick a start date"),
    period_end: z.iso.date("Pick an end date"),
    target_value: z.coerce.number().positive("Target must be above zero"),
  })
  .refine((v) => v.period_end >= v.period_start, { message: "End date must be after the start date" });

export async function createTargets(input: z.input<typeof targetSchema>): Promise<ActionResult> {
  const me = await requireUser();
  if (me.role === "rep") return { ok: false, error: "Only managers and admins can set targets." };
  const parsed = targetSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { user_ids, ...rest } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("targets").insert(user_ids.map((user_id) => ({ ...rest, user_id, created_by: me.id })));
  if (error) return { ok: false, error: error.message.includes("row-level") ? "You can only set targets for your own team." : error.message };
  refresh();
  return { ok: true, message: user_ids.length > 1 ? `Set ${user_ids.length} targets` : "Target set" };
}

export async function deleteTarget(id: string): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("targets").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}
