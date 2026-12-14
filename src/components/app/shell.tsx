import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import type { Notification } from "@/lib/types";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

export async function AppShell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ data: notifications }, { count: openTasks }] = await Promise.all([
    supabase.from("notifications").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("assigned_to", user.id)
      .is("completed_at", null)
      .lte("due_at", new Date(new Date().setHours(23, 59, 59, 999)).toISOString()),
  ]);

  const me = { id: user.id, name: user.full_name, email: user.email, role: user.role };

  return (
    <div className="flex min-h-screen">
      <Sidebar me={me} badges={{ tasks: openTasks ?? 0 }} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar me={me} notifications={(notifications ?? []) as Notification[]} />
        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8">
          <div className="mx-auto max-w-[1400px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
