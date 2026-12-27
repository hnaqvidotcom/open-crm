import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** The signed-in user's latest notifications, polled by the bell in the top bar. */
export async function GET() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Turns LinkedIn posts that just came due into notifications, once each.
  await supabase.rpc("claim_content_reminders");

  const [{ data: items }, { count }] = await Promise.all([
    supabase.from("notifications").select("id, title, body, link, read_at, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(20),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null),
  ]);
  return NextResponse.json({ items: items ?? [], unread: count ?? 0 }, { headers: { "Cache-Control": "no-store" } });
}
