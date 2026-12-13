"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/types";

const taskSchema = z.object({
  title: z.string().trim().min(1, "Give the task a title").max(200),
  notes: z.string().max(2000).optional(),
  due_at: z.string().optional(),
  lead_id: z.string().uuid().nullable().optional(),
  assigned_to: z.string().uuid().optional(),
});

export async function createTask(input: z.input<typeof taskSchema>): Promise<ActionResult> {
  const me = await requireUser();
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").insert({
    title: parsed.data.title,
    notes: parsed.data.notes || null,
    due_at: parsed.data.due_at ? new Date(parsed.data.due_at).toISOString() : null,
    lead_id: parsed.data.lead_id || null,
    assigned_to: parsed.data.assigned_to || me.id,
    created_by: me.id,
  });
  if (error) return { ok: false, error: error.message.includes("row-level") ? "You can't assign tasks to that person." : error.message };
  refresh();
  return { ok: true, message: "Task added" };
}

export async function toggleTask(id: string, done: boolean): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").update({ completed_at: done ? new Date().toISOString() : null }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

export async function deleteTask(id: string): Promise<ActionResult> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("tasks").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}
