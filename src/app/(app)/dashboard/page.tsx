import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, Inbox } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getProfiles, getStages, getWebsites } from "@/lib/data";
import { METRIC_LABEL, byIdClient, cn, formatMoney, formatNumber } from "@/lib/utils";
import type { Lead, Target } from "@/lib/types";
import { Avatar, Badge, Card, CardHeader, EmptyState, PageHeader, Progress } from "@/components/ui/misc";
import { BarList, ColumnChart } from "@/components/app/charts";
import { RangePicker } from "./range-picker";
import { Time } from "@/components/ui/time";

export const metadata: Metadata = { title: "Dashboard" };

type Stats = {
  new_leads: number;
  unassigned: number;
  open_leads: number;
  open_value: number;
  won_count: number;
  won_value: number;
  lost_count: number;
  overdue_followups: number;
  by_day: { day: string; count: number }[];
  by_website: { website_id: string | null; count: number }[];
  by_stage: { stage_id: string; count: number; value: number }[];
  by_rep: { user_id: string; open: number; won: number; won_value: number; assigned: number }[];
};

const RANGES: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90 };

function rangeFor(key: string | undefined) {
  const now = new Date();
  if (key === "month") return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: now, days: now.getDate() };
  const days = RANGES[key ?? "30d"] ?? 30;
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1);
  return { from, to: now, days };
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: React.ReactNode; tone?: "warn" }) {
  return (
    <Card className="p-5">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p className={cn("mt-2 text-2xl font-semibold tracking-tight", tone === "warn" ? "text-amber-700" : "text-zinc-900")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </Card>
  );
}

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const me = await requireUser();
  const sp = (await searchParams) as { range?: string };
  const { from, to, days } = rangeFor(sp.range);
  const isRep = me.role === "rep";
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);

  const [{ data: statsRaw }, stages, profiles, websites, { data: targets }, { data: myTasks }, { data: fresh }] = await Promise.all([
    supabase.rpc("dashboard_stats", { p_from: from.toISOString(), p_to: new Date(to.getTime() + 1000).toISOString(), p_user: isRep ? me.id : null }),
    getStages(),
    getProfiles(),
    getWebsites(),
    supabase.from("targets").select("*").gte("period_end", today).lte("period_start", today),
    supabase
      .from("tasks")
      .select("id, title, due_at, lead_id")
      .eq("assigned_to", me.id)
      .is("completed_at", null)
      .lte("due_at", new Date(new Date().setHours(23, 59, 59, 999)).toISOString())
      .order("due_at")
      .limit(6),
    isRep
      ? supabase.from("leads").select("id, name, email, number, company, website_id, created_at, assigned_at").eq("assigned_to", me.id).order("assigned_at", { ascending: false }).limit(6)
      : supabase.from("leads").select("id, name, email, number, company, website_id, created_at").is("assigned_to", null).order("created_at", { ascending: false }).limit(6),
  ]);

  const stats = (statsRaw ?? {}) as Stats;
  const stageMap = byIdClient(stages);
  const siteMap = byIdClient(websites);
  const people = byIdClient(profiles);

  const targetIds = (targets ?? []).map((t) => t.id);
  const { data: progress } = targetIds.length ? await supabase.rpc("target_progress", { p_target_ids: targetIds }) : { data: [] };
  const achieved = new Map(((progress ?? []) as { target_id: string; achieved: number }[]).map((p) => [p.target_id, Number(p.achieved)]));
  const myTargets = ((targets ?? []) as Target[]).filter((t) => t.user_id === me.id);

  // Fill every day in range so gaps show as zero.
  const counts = new Map((stats.by_day ?? []).map((d) => [d.day, d.count]));
  const series = Array.from({ length: days }, (_, i) => {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { key, label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }), value: Number(counts.get(key) ?? 0) };
  });

  const closed = Number(stats.won_count ?? 0) + Number(stats.lost_count ?? 0);
  const winRate = closed ? Math.round((Number(stats.won_count) / closed) * 100) : null;

  const reps = (stats.by_rep ?? [])
    .map((r) => {
      const t = ((targets ?? []) as Target[]).filter((x) => x.user_id === r.user_id);
      return { ...r, profile: people.get(r.user_id), targets: t };
    })
    .filter((r) => r.profile)
    .sort((a, b) => Number(b.won_value) - Number(a.won_value) || b.won - a.won || b.open - a.open);

  const greeting = new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 18 ? "Good afternoon" : "Good evening";

  return (
    <>
      <PageHeader
        title={`${greeting}, ${me.full_name.split(" ")[0] || "there"}`}
        description={isRep ? "Here's how your pipeline is doing." : "Here's what's happening across your websites and team."}
        actions={<RangePicker />}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={isRep ? "Leads assigned to you" : "New leads"} value={formatNumber(isRep ? reps.find((r) => r.user_id === me.id)?.assigned ?? 0 : stats.new_leads)} hint={`in the last ${days} days`} />
        {isRep ? (
          <Stat label="Open leads" value={formatNumber(stats.open_leads)} hint={`${formatMoney(stats.open_value, "USD", true)} in pipeline`} />
        ) : (
          <Stat
            label="Unassigned"
            value={formatNumber(stats.unassigned)}
            tone={stats.unassigned > 0 ? "warn" : undefined}
            hint={
              stats.unassigned > 0 ? (
                <Link href="/leads?owner=unassigned" className="text-brand-600 hover:underline">
                  Assign them →
                </Link>
              ) : (
                "All leads have an owner"
              )
            }
          />
        )}
        <Stat label="Won" value={formatMoney(stats.won_value, "USD", true)} hint={`${stats.won_count} deal${stats.won_count === 1 ? "" : "s"}${winRate !== null ? ` · ${winRate}% win rate` : ""}`} />
        {isRep ? (
          <Stat label="Overdue follow-ups" value={formatNumber(stats.overdue_followups)} tone={stats.overdue_followups ? "warn" : undefined} hint="open leads past their follow-up date" />
        ) : (
          <Stat label="Open pipeline" value={formatMoney(stats.open_value, "USD", true)} hint={`${formatNumber(stats.open_leads)} open leads`} />
        )}
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Leads received" description={isRep ? "Your leads, by day created" : "All websites, by day"} />
          <div className="p-5">
            <ColumnChart data={series} label="Leads" />
          </div>
        </Card>
        <Card>
          <CardHeader title={isRep ? "Your targets" : "Leads by website"} description={isRep ? "Current period" : `Last ${days} days`} />
          <div className="p-5">
            {isRep ? (
              myTargets.length ? (
                <ul className="space-y-4">
                  {myTargets.map((t) => {
                    const a = achieved.get(t.id) ?? 0;
                    return (
                      <li key={t.id}>
                        <div className="mb-1.5 flex justify-between text-xs">
                          <span className="font-medium text-zinc-700">{METRIC_LABEL[t.metric]}</span>
                          <span className="text-zinc-500 tabular-nums">
                            <b className="text-zinc-900">{t.metric === "revenue" ? formatMoney(a, "USD", true) : a}</b> / {t.metric === "revenue" ? formatMoney(t.target_value, "USD", true) : t.target_value}
                          </span>
                        </div>
                        <Progress value={(a / t.target_value) * 100} />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="py-6 text-center text-xs text-zinc-500">No targets set for this period.</p>
              )
            ) : (
              <BarList
                rows={(stats.by_website ?? []).map((w) => ({
                  key: w.website_id ?? "none",
                  label: siteMap.get(w.website_id ?? "")?.name ?? "No website",
                  dot: siteMap.get(w.website_id ?? "")?.color ?? "#a1a1aa",
                  value: Number(w.count),
                }))}
                empty="No leads in this period"
              />
            )}
          </div>
        </Card>
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader title="Pipeline by stage" description="Open and closed leads you can see" />
          <div className="p-5">
            <BarList
              rows={stages
                .map((s) => {
                  const row = (stats.by_stage ?? []).find((b) => b.stage_id === s.id);
                  return { key: s.id, label: s.name, dot: s.color, value: Number(row?.count ?? 0), sub: row?.value ? formatMoney(Number(row.value), "USD", true) : undefined };
                })}
            />
          </div>
        </Card>

        {!isRep ? (
          <Card>
            <CardHeader title="Team leaderboard" description={`Won in the last ${days} days, with current targets`} action={<Link href="/targets" className="text-xs font-medium text-brand-600">Targets →</Link>} />
            {reps.length === 0 ? (
              <EmptyState title="No assigned leads yet" description="Assign leads to your reps to see how they're doing." />
            ) : (
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="border-b border-zinc-100 text-left text-xs text-zinc-500">
                      <th className="px-5 py-2.5 font-medium">Rep</th>
                      <th className="px-3 py-2.5 text-right font-medium">Assigned</th>
                      <th className="px-3 py-2.5 text-right font-medium">Open</th>
                      <th className="px-3 py-2.5 text-right font-medium">Won</th>
                      <th className="px-3 py-2.5 text-right font-medium">Revenue</th>
                      <th className="w-44 px-5 py-2.5 font-medium">Target</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-50">
                    {reps.slice(0, 10).map((r) => {
                      const t = r.targets.find((x) => x.metric === "revenue") ?? r.targets[0];
                      const a = t ? achieved.get(t.id) ?? 0 : 0;
                      return (
                        <tr key={r.user_id}>
                          <td className="px-5 py-2.5">
                            <Link href={`/pipeline?owner=${r.user_id}`} className="flex items-center gap-2.5 hover:text-brand-700">
                              <Avatar name={r.profile!.full_name || r.profile!.email} id={r.user_id} size={26} />
                              <span className="truncate font-medium">{r.profile!.full_name || r.profile!.email}</span>
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-right text-zinc-600 tabular-nums">{r.assigned}</td>
                          <td className="px-3 py-2.5 text-right text-zinc-600 tabular-nums">{r.open}</td>
                          <td className="px-3 py-2.5 text-right font-medium tabular-nums">{r.won}</td>
                          <td className="px-3 py-2.5 text-right font-medium tabular-nums">{formatMoney(Number(r.won_value), "USD", true)}</td>
                          <td className="px-5 py-2.5">
                            {t ? (
                              <div title={`${METRIC_LABEL[t.metric]}: ${a} of ${t.target_value}`}>
                                <div className="mb-1 flex justify-between text-[11px] text-zinc-500">
                                  <span>{METRIC_LABEL[t.metric]}</span>
                                  <span className="tabular-nums">{Math.round((a / t.target_value) * 100)}%</span>
                                </div>
                                <Progress value={(a / t.target_value) * 100} />
                              </div>
                            ) : (
                              <span className="text-xs text-zinc-400">No target</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        ) : (
          <MyTasks tasks={myTasks ?? []} />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={isRep ? "Recently assigned to you" : "Waiting for an owner"}
            action={
              <Link href={isRep ? "/leads?owner=me" : "/leads?owner=unassigned"} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600">
                View all <ArrowUpRight className="size-3" />
              </Link>
            }
          />
          {(fresh ?? []).length === 0 ? (
            <EmptyState icon={<Inbox className="size-5" />} title={isRep ? "No leads yet" : "Nothing waiting"} description={isRep ? "New leads assigned to you show up here." : "Every lead has an owner."} />
          ) : (
            <ul className="divide-y divide-zinc-50">
              {((fresh ?? []) as Pick<Lead, "id" | "name" | "email" | "number" | "company" | "website_id" | "created_at">[]).map((l) => (
                <li key={l.id}>
                  <Link href={`/leads/${l.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-zinc-50">
                    <Avatar name={l.name || l.email} id={l.id} size={30} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{l.name || l.email || `Lead #${l.number}`}</p>
                      <p className="truncate text-xs text-zinc-500">{[l.company, siteMap.get(l.website_id ?? "")?.name].filter(Boolean).join(" · ") || "—"}</p>
                    </div>
                    <Time value={l.created_at} mode="ago" className="text-xs text-zinc-400" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {!isRep && <MyTasks tasks={myTasks ?? []} />}
        {isRep && stats.overdue_followups > 0 && (
          <Card className="flex items-start gap-3 border-amber-200 bg-amber-50/60 p-5">
            <AlertTriangle className="mt-0.5 size-4 text-amber-700" />
            <div>
              <p className="text-sm font-medium text-amber-900">
                {stats.overdue_followups} lead{stats.overdue_followups === 1 ? " is" : "s are"} past the follow-up date
              </p>
              <Link href="/leads?owner=me&status=open&sort=next_follow_up_at.asc" className="text-xs font-medium text-amber-800 underline">
                Review them
              </Link>
            </div>
          </Card>
        )}
      </div>
      {stageMap.size === 0 && <Badge tone="red">Run the database migration to create pipeline stages.</Badge>}
    </>
  );
}

function MyTasks({ tasks }: { tasks: { id: string; title: string; due_at: string | null; lead_id: string | null }[] }) {
  return (
    <Card>
      <CardHeader title="Due today" action={<Link href="/tasks" className="text-xs font-medium text-brand-600">All tasks →</Link>} />
      {tasks.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-zinc-500">Nothing due. Nice work.</p>
      ) : (
        <ul className="divide-y divide-zinc-50">
          {tasks.map((t) => {
            const overdue = t.due_at && new Date(t.due_at) < new Date();
            return (
              <li key={t.id} className="flex items-center gap-3 px-5 py-3">
                <span className={cn("size-2 rounded-full", overdue ? "bg-red-500" : "bg-brand-500")} />
                <Link href={t.lead_id ? `/leads/${t.lead_id}` : "/tasks"} className="flex-1 truncate text-sm hover:text-brand-700">
                  {t.title}
                </Link>
                <span className={cn("text-xs", overdue ? "text-red-600" : "text-zinc-400")}>
                  <Time value={t.due_at} mode="time" />
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
