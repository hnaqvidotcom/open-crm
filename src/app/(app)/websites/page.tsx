import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Globe, Shuffle, Users } from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getWebsites } from "@/lib/data";
import { startOfMonth } from "@/lib/utils";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/misc";
import { NewWebsiteButton } from "./website-dialogs";

export const metadata: Metadata = { title: "Websites & forms" };

export default async function WebsitesPage() {
  await requireRole("admin");
  const supabase = await createClient();
  const websites = await getWebsites();
  const [{ data: forms }, { data: members }, { data: leads }] = await Promise.all([
    supabase.from("forms").select("id, website_id"),
    supabase.from("website_members").select("website_id"),
    supabase.from("leads").select("website_id").gte("created_at", startOfMonth().toISOString()),
  ]);
  const count = (rows: { website_id: string | null }[] | null, id: string) => (rows ?? []).filter((r) => r.website_id === id).length;

  return (
    <>
      <PageHeader
        title="Websites & forms"
        description="Connect each website, build its forms and choose who works its leads."
        actions={<NewWebsiteButton />}
      />
      {websites.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Globe className="size-5" />}
            title="No websites yet"
            description="Add your first website to get a form and an API endpoint your site can post leads to."
            action={<NewWebsiteButton />}
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {websites.map((w) => (
            <Link key={w.id} href={`/websites/${w.id}`} className="group">
              <Card className="h-full p-5 transition group-hover:border-zinc-300 group-hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold text-white" style={{ background: w.color }}>
                      {w.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-zinc-900">{w.name}</p>
                      <p className="truncate text-xs text-zinc-500">{w.domain || "No domain set"}</p>
                    </div>
                  </div>
                  {!w.is_active && <Badge tone="red">Paused</Badge>}
                </div>
                <div className="mt-5 grid grid-cols-3 gap-2 border-t border-zinc-100 pt-4 text-xs text-zinc-500">
                  <span className="flex items-center gap-1.5">
                    <FileText className="size-3.5" /> {count(forms, w.id)} forms
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Users className="size-3.5" /> {count(members, w.id)} people
                  </span>
                  <span className="flex items-center gap-1.5 font-medium text-zinc-700">{count(leads, w.id)} leads / mo</span>
                </div>
                {w.auto_assign && (
                  <Badge tone="brand" className="mt-3">
                    <Shuffle className="size-3" /> Round-robin on
                  </Badge>
                )}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
