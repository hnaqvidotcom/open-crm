import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { applyLeadFilters } from "@/lib/lead-query";

function csvCell(v: unknown) {
  const s = v === null || v === undefined ? "" : Array.isArray(v) ? v.join("; ") : typeof v === "object" ? JSON.stringify(v) : String(v);
  // Guard against spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  const me = await getCurrentUser();
  if (!me) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const [{ data: stages }, { data: profiles }, { data: websites }] = await Promise.all([
    supabase.from("pipeline_stages").select("*").order("position"),
    supabase.from("profiles").select("id, full_name, email"),
    supabase.from("websites").select("id, name"),
  ]);
  const filters = Object.fromEntries(request.nextUrl.searchParams.entries());
  const { data: leads, error } = await applyLeadFilters(supabase.from("leads").select("*"), filters, {
    userId: me.id,
    stages: stages ?? [],
  }).limit(10000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const stageName = new Map((stages ?? []).map((s) => [s.id, s.name]));
  const owner = new Map((profiles ?? []).map((p) => [p.id, p.full_name || p.email]));
  const site = new Map((websites ?? []).map((w) => [w.id, w.name]));
  const dataKeys = [...new Set((leads ?? []).flatMap((l) => Object.keys(l.data ?? {})))];

  const header = ["Number", "Name", "Email", "Phone", "Company", "Stage", "Owner", "Website", "Value", "Currency", "Priority", "Tags", "Source", "Created", "Next follow-up", "Won at", "Lost at", ...dataKeys.map((k) => `form:${k}`)];
  const rows = (leads ?? []).map((l) => [
    l.number, l.name, l.email, l.phone, l.company, stageName.get(l.stage_id), owner.get(l.assigned_to) ?? "", site.get(l.website_id) ?? "",
    l.value, l.currency, l.priority, l.tags, l.source, l.created_at, l.next_follow_up_at, l.won_at, l.lost_at,
    ...dataKeys.map((k) => l.data?.[k]),
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");

  return new NextResponse(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
