import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { assignableUsers, getProfiles, getStages, getWebsites } from "@/lib/data";
import { applyLeadFilters, type LeadFilters } from "@/lib/lead-query";
import type { Lead } from "@/lib/types";
import { PageHeader } from "@/components/ui/misc";
import { LeadFiltersBar } from "./filters";
import { LeadsTable } from "./leads-table";
import { NewLeadButton } from "./new-lead";

export const metadata: Metadata = { title: "Leads" };

const PAGE_SIZE = 50;

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const me = await requireUser();
  const sp = (await searchParams) as LeadFilters & { page?: string };
  const page = Math.max(1, Number(sp.page) || 1);
  const [stages, profiles, websites] = await Promise.all([getStages(), getProfiles(), getWebsites()]);

  const supabase = await createClient();
  const base = supabase
    .from("leads")
    .select("id, number, name, email, phone, company, value, currency, priority, stage_id, assigned_to, website_id, source, tags, created_at, next_follow_up_at", {
      count: "exact",
    });
  const { data, count } = await applyLeadFilters(base, sp, { userId: me.id, stages }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const assignable = assignableUsers(me, profiles);
  const exportQuery = new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "page" && typeof v === "string") as [string, string][]);

  return (
    <>
      <PageHeader
        title="Leads"
        description={`${count ?? 0} lead${count === 1 ? "" : "s"} you can see`}
        actions={
          <>
            <a
              href={`/leads/export?${exportQuery}`}
              className="inline-flex h-9 items-center rounded-lg border border-zinc-200 bg-white px-3.5 text-sm font-medium text-zinc-800 shadow-xs hover:bg-zinc-50"
            >
              Export CSV
            </a>
            <NewLeadButton me={{ id: me.id, role: me.role }} stages={stages} websites={websites} assignable={assignable} />
          </>
        }
      />
      <LeadFiltersBar stages={stages} websites={websites} owners={me.role === "rep" ? [] : assignable} />
      <LeadsTable
        leads={(data ?? []) as Lead[]}
        stages={stages}
        websites={websites}
        profiles={profiles}
        assignable={assignable}
        canAssign={me.role !== "rep"}
        page={page}
        pageCount={Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE))}
      />
    </>
  );
}
