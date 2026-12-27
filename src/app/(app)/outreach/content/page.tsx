import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, PenLine } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { assignableUsers, getProfiles, getWebsites } from "@/lib/data";
import { addDays, dayKey } from "@/lib/tz";
import type { ContentNote, ContentPost, ContentProfile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Avatar, Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/misc";
import { NotesCard } from "./notes-card";
import { PostCard } from "./post-card";
import { EditContentProfile } from "./profile-dialog";

export const metadata: Metadata = { title: "Content" };

const DEFAULT_TZ = "America/New_York";
const ready = (c: ContentProfile | undefined) => Boolean(c?.enabled && c.niche.trim() && c.audience.trim());

export default async function ContentPage({ searchParams }: PageProps<"/outreach/content">) {
  const me = await requireUser();
  const sp = (await searchParams) as { user?: string; date?: string };
  const supabase = await createClient();
  const [profiles, websites] = await Promise.all([getProfiles(), getWebsites()]);
  const team = assignableUsers(me, profiles);
  const person = team.find((p) => p.id === sp.user) ?? me;
  const isMe = person.id === me.id;
  const isLead = me.role !== "rep";

  const { data: contentRows } = await supabase.from("content_profiles").select("*");
  const content = new Map(((contentRows ?? []) as ContentProfile[]).map((c) => [c.user_id, c]));
  const profile = content.get(person.id);
  const tz = profile?.time_zone ?? DEFAULT_TZ;
  const now = new Date();
  const today = dayKey(now, tz);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") && !Number.isNaN(Date.parse(sp.date!)) ? sp.date! : today;

  const [{ data: postRows }, { data: noteRows }, { data: recent }] = await Promise.all([
    supabase.from("content_posts").select("*").eq("user_id", person.id).eq("post_date", date).order("slot"),
    supabase.from("content_notes").select("*").eq("user_id", person.id).order("created_at", { ascending: false }).limit(20),
    isLead
      ? supabase.from("content_posts").select("user_id, post_date, status").gte("post_date", addDays(today, -7)).limit(10000)
      : Promise.resolve({ data: [] as { user_id: string; post_date: string; status: string }[] }),
  ]);
  const posts = (postRows ?? []) as ContentPost[];

  // Short-lived links to photos of posts this user can already see.
  const paths = posts.flatMap((p) => (p.photo_path ? [p.photo_path] : []));
  const { data: signed } = paths.length ? await createAdminClient().storage.from("content").createSignedUrls(paths, 3600) : { data: [] };
  const photo = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  const href = (d: string) => `/outreach/content?date=${d}${isMe ? "" : `&user=${person.id}`}`;
  const dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" }).format(new Date(`${date}T12:00:00Z`));
  const relative = date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : date === addDays(today, -1) ? "Yesterday" : null;
  const name = person.full_name || person.email;

  return (
    <>
      <PageHeader
        title={isMe ? "Content" : `Content for ${name}`}
        description="LinkedIn posts written for you each day. Make them sound like you, then post them."
        actions={
          <>
            {!isMe && (
              <Link href="/outreach/content" className="text-sm font-medium text-brand-700 hover:underline">
                Back to mine
              </Link>
            )}
            <EditContentProfile key={person.id} userId={person.id} name={name} isMe={isMe} profile={profile ?? null} websites={websites.map((w) => ({ id: w.id, name: w.name }))} />
          </>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Link href={href(addDays(date, -1))} className="rounded-lg border border-zinc-200 bg-white p-2 text-zinc-500 hover:bg-zinc-50" aria-label="Previous day">
              <ChevronLeft className="size-4" />
            </Link>
            <Link href={href(addDays(date, 1))} className="rounded-lg border border-zinc-200 bg-white p-2 text-zinc-500 hover:bg-zinc-50" aria-label="Next day">
              <ChevronRight className="size-4" />
            </Link>
            <p className="ml-1 text-sm font-semibold text-zinc-900">
              {relative && `${relative}, `}
              {dayLabel}
            </p>
            {date !== today && (
              <Link href={href(today)} className="ml-auto text-xs font-medium text-brand-700 hover:underline">
                Go to today
              </Link>
            )}
          </div>

          {posts.map((p) => (
            <PostCard key={p.id} post={p} timeZone={tz} photoUrl={p.photo_path ? (photo.get(p.photo_path) ?? null) : null} />
          ))}
          {posts.length === 0 && (
            <Card>
              {ready(profile) ? (
                <EmptyState
                  icon={<PenLine className="size-5" />}
                  title="No posts for this day"
                  description={date < today ? "Nothing was written for this day." : "Posts are written once a day. Add a note about something that happened at work so there's fresh material."}
                />
              ) : profile && !profile.enabled ? (
                <EmptyState icon={<PenLine className="size-5" />} title="Daily posts are off" description="Turn them on in the content profile to start getting posts." />
              ) : (
                <EmptyState
                  icon={<PenLine className="size-5" />}
                  title="Set up the content profile first"
                  description="Add at least the niche and who the posts are for. Real experience and past posts make them sound like a person, which is what LinkedIn shows to more people."
                />
              )}
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <NotesCard key={person.id} userId={person.id} notes={(noteRows ?? []) as ContentNote[]} />
          {isLead && (
            <Card>
              <CardHeader title="Team" description="Posts published today and in the 7 days before." />
              <ul className="divide-y divide-zinc-50">
                {team.map((p) => {
                  const c = content.get(p.id);
                  const day = dayKey(now, c?.time_zone ?? DEFAULT_TZ);
                  const mine = (recent ?? []).filter((r) => r.user_id === p.id);
                  const due = mine.filter((r) => r.post_date === day);
                  const week = mine.filter((r) => r.post_date < day && r.status === "posted").length;
                  return (
                    <li key={p.id}>
                      <Link href={p.id === me.id ? "/outreach/content" : `/outreach/content?user=${p.id}`} className={cn("flex items-center gap-3 px-5 py-2.5 hover:bg-zinc-50", p.id === person.id && "bg-brand-50/40")}>
                        <Avatar name={p.full_name || p.email} id={p.id} size={26} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-zinc-800">{p.full_name || p.email}</span>
                          <span className="block text-xs text-zinc-500 tabular-nums">{week} posted in 7 days</span>
                        </span>
                        {ready(c) ? (
                          <span className="text-xs font-medium text-zinc-700 tabular-nums">
                            {due.filter((r) => r.status === "posted").length} of {due.length} today
                          </span>
                        ) : (
                          <Badge tone={c && !c.enabled ? "zinc" : "amber"}>{c && !c.enabled ? "Off" : "Needs profile"}</Badge>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
