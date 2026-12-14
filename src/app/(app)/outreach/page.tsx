import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Send } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { assignableUsers, getOutreachStages, getProfiles } from "@/lib/data";
import { addDays, appTimeZone, dayKey, lastDays, startOfDay } from "@/lib/tz";
import { OUTREACH_METRICS, prospectName } from "@/lib/outreach";
import type { OutreachMetric, Prospect } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Avatar, Card, CardHeader, EmptyState, PageHeader, Progress } from "@/components/ui/misc";
import { FollowUp } from "@/components/app/outreach-bits";
import { EditTargetsButton } from "./targets-dialog";

export const metadata: Metadata = { title: "Outreach" };

type Counts = Record<OutreachMetric, number>;
const zero = (): Counts => ({ connection_sent: 0, message_sent: 0, replied: 0, meeting_booked: 0 });

export default async function OutreachPage() {
  const me = await requireUser();
  const tz = appTimeZone();
  const days = lastDays(7, tz);
  const today = days[days.length - 1];
  const supabase = await createClient();
  const [stages, profiles] = await Promise.all([getOutreachStages(), getProfiles()]);
  const openIds = stages.filter((s) => s.kind === "open").map((s) => s.id);
  const isLead = me.role !== "rep";

  const [{ data: acts }, { data: targetRows }, { data: due }, { data: stageRows }] = await Promise.all([
    supabase
      .from("prospect_activities")
      .select("user_id, type, created_at")
      .in("type", OUTREACH_METRICS.map((m) => m.key))
      .gte("created_at", startOfDay(days[0], tz).toISOString())
      .limit(20000),
    supabase.from("outreach_targets").select("user_id, metric, daily_target"),
    supabase
      .from("prospects")
      .select("id, number, full_name, linkedin, headline, company, stage_id, next_follow_up_at")
      .eq("owner_id", me.id)
      .in("stage_id", openIds.length ? openIds : ["00000000-0000-0000-0000-000000000000"])
      .lt("next_follow_up_at", startOfDay(addDays(today, 1), tz).toISOString())
      .order("next_follow_up_at")
      .limit(12),
    (isLead ? supabase.from("prospects").select("stage_id") : supabase.from("prospects").select("stage_id").eq("owner_id", me.id)).limit(20000),
  ]);

  // Per user: today's counts and the 7-day totals.
  const todayBy = new Map<string, Counts>();
  const weekBy = new Map<string, Counts>();
  const perDay = new Map<string, number>(days.map((d) => [d, 0]));
  for (const a of acts ?? []) {
    if (!a.user_id) continue;
    const key = dayKey(new Date(a.created_at), tz);
    const m = a.type as OutreachMetric;
    if (!weekBy.has(a.user_id)) weekBy.set(a.user_id, zero());
    weekBy.get(a.user_id)![m]++;
    if (a.user_id === me.id && (m === "connection_sent" || m === "message_sent")) perDay.set(key, (perDay.get(key) ?? 0) + 1);
    if (key === today) {
      if (!todayBy.has(a.user_id)) todayBy.set(a.user_id, zero());
      todayBy.get(a.user_id)![m]++;
    }
  }
  const targets = new Map<string, Partial<Counts>>();
  for (const t of targetRows ?? []) {
    if (!targets.has(t.user_id)) targets.set(t.user_id, {});
    targets.get(t.user_id)![t.metric as OutreachMetric] = t.daily_target;
  }

  const mineToday = todayBy.get(me.id) ?? zero();
  const mineWeek = weekBy.get(me.id) ?? zero();
  const myTargets = targets.get(me.id) ?? {};
  const stageCount = new Map<string, number>();
  for (const r of stageRows ?? []) stageCount.set(r.stage_id ?? "", (stageCount.get(r.stage_id ?? "") ?? 0) + 1);
  const totalProspects = stageRows?.length ?? 0;
  const maxDay = Math.max(1, ...perDay.values());

  const team = isLead ? assignableUsers(me, profiles).filter((p) => p.is_active) : [];
  const manageable = new Set(
    me.role === "admin" ? team.map((p) => p.id) : team.filter((p) => p.manager_id === me.id).map((p) => p.id),
  );
  const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "short", day: "numeric" }).format(new Date());

  return (
    <>
      <PageHeader
        title="Outreach"
        description={`LinkedIn and cold outreach, kept apart from website leads. Today is ${dateLabel} (${tz}).`}
        actions={
          <Link href="/outreach/prospects" className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand-600 px-3 text-sm font-medium text-white shadow-xs hover:bg-brand-700">
            <Send className="size-4" /> Prospects
          </Link>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {OUTREACH_METRICS.map((m) => {
          const done = mineToday[m.key];
          const goal = myTargets[m.key];
          return (
            <Card key={m.key} className="p-5">
              <p className="text-xs font-medium text-zinc-500">{m.label} today</p>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 tabular-nums">
                {done}
                {goal ? <span className="text-base font-medium text-zinc-400"> / {goal}</span> : null}
              </p>
              {goal ? (
                <Progress value={(done / goal) * 100} className="mt-3" color={done >= goal ? "#16a34a" : undefined} />
              ) : (
                <p className="mt-3 text-[11px] text-zinc-400">No daily target set</p>
              )}
              <p className="mt-2 text-[11px] text-zinc-500">{mineWeek[m.key]} in the last 7 days</p>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          {isLead && (
            <Card>
              <CardHeader title="Team today" description="Outreach logged today against each person's daily targets." />
              <div className="scroll-thin overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-zinc-100 text-xs text-zinc-500">
                      <th className="px-5 py-2.5 font-medium">Person</th>
                      {OUTREACH_METRICS.map((m) => (
                        <th key={m.key} className="px-3 py-2.5 font-medium">
                          {m.short}
                        </th>
                      ))}
                      <th className="px-5 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-50">
                    {team.map((p) => {
                      const c = todayBy.get(p.id) ?? zero();
                      const t = targets.get(p.id) ?? {};
                      return (
                        <tr key={p.id}>
                          <td className="px-5 py-2.5">
                            <span className="flex items-center gap-2">
                              <Avatar name={p.full_name || p.email} id={p.id} size={24} />
                              <span className="truncate font-medium text-zinc-800">{p.full_name || p.email}</span>
                            </span>
                          </td>
                          {OUTREACH_METRICS.map((m) => {
                            const goal = t[m.key];
                            const hit = goal ? c[m.key] >= goal : false;
                            return (
                              <td key={m.key} className="px-3 py-2.5 tabular-nums">
                                <span className={cn("font-medium", hit ? "text-green-700" : "text-zinc-800")}>{c[m.key]}</span>
                                {goal ? <span className="text-zinc-400"> / {goal}</span> : null}
                              </td>
                            );
                          })}
                          <td className="px-5 py-2.5 text-right">
                            {manageable.has(p.id) && <EditTargetsButton userId={p.id} name={p.full_name || p.email} current={t} />}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="Your last 7 days" description="Connection requests and messages you logged each day." />
            <div className="flex h-40 items-end gap-2 px-5 pt-4 pb-3">
              {days.map((d) => {
                const n = perDay.get(d) ?? 0;
                const label = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(new Date(`${d}T12:00:00Z`));
                return (
                  <div key={d} className="group flex flex-1 flex-col items-center gap-1.5" title={`${n} on ${d}`}>
                    <span className="text-[11px] font-medium text-zinc-600 tabular-nums">{n || ""}</span>
                    <div className="flex h-24 w-full items-end">
                      <div
                        className={cn("w-full rounded-t-[4px]", d === today ? "bg-brand-600" : "bg-brand-300 group-hover:bg-brand-400")}
                        style={{ height: `${n ? Math.max(4, (n / maxDay) * 100) : 0}%` }}
                      />
                    </div>
                    <span className={cn("text-[11px]", d === today ? "font-semibold text-zinc-800" : "text-zinc-500")}>{label}</span>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Follow-ups due"
              description="Your prospects to check in with today or earlier."
              action={
                <Link href="/outreach/prospects?due=today&owner=me" className="text-xs font-medium text-brand-700 hover:underline">
                  See all
                </Link>
              }
            />
            {(due ?? []).length === 0 ? (
              <EmptyState icon={<CalendarClock className="size-5" />} title="All caught up" description="No follow-ups due." />
            ) : (
              <ul className="divide-y divide-zinc-50">
                {((due ?? []) as Prospect[]).map((p) => (
                  <li key={p.id}>
                    <Link href={`/outreach/prospects/${p.id}`} className="flex items-center justify-between gap-3 px-5 py-2.5 hover:bg-zinc-50">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-zinc-800">{prospectName(p)}</span>
                        <span className="block truncate text-xs text-zinc-500">{[p.headline, p.company].filter(Boolean).join(" · ") || "—"}</span>
                      </span>
                      <span className="shrink-0 text-xs">
                        <FollowUp at={p.next_follow_up_at} open />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title={isLead ? "Prospects by stage" : "Your prospects by stage"} description={`${totalProspects} in total`} />
            <ul className="space-y-2.5 p-5">
              {stages.map((s) => {
                const n = stageCount.get(s.id) ?? 0;
                return (
                  <li key={s.id}>
                    <Link href={`/outreach/prospects?stage=${s.id}`} className="block">
                      <span className="mb-1 flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-medium text-zinc-700">
                          <span className="size-2 rounded-full" style={{ background: s.color }} />
                          {s.name}
                        </span>
                        <span className="text-zinc-500 tabular-nums">{n}</span>
                      </span>
                      <Progress value={totalProspects ? (n / totalProspects) * 100 : 0} color={s.color} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
