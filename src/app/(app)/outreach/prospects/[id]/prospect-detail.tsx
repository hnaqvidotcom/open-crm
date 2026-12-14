"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRightLeft,
  CalendarCheck,
  Check,
  CornerDownRight,
  ExternalLink,
  Handshake,
  Mail,
  MessageSquare,
  Phone,
  Sparkles,
  StickyNote,
  Trash2,
  UserPlus,
  UserRoundCheck,
} from "lucide-react";
import type { OutreachActivityType, OutreachEvent, OutreachStage, Profile, Prospect, ProspectActivity, Role } from "@/lib/types";
import { byIdClient, cn, toDateInput } from "@/lib/utils";
import { linkedinUrl } from "@/lib/socials";
import { ACTIVITY_LABEL, prospectName } from "@/lib/outreach";
import {
  convertProspect,
  deleteProspectActivity,
  deleteProspectAndReturn,
  logOutreach,
  updateProspect,
  updateProspectSocials,
} from "../../../actions/outreach";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Avatar, Badge, Card, CardHeader } from "@/components/ui/misc";
import { Owner } from "@/components/app/lead-bits";
import { FollowUp, OutreachStageBadge } from "@/components/app/outreach-bits";
import { SocialLinksCard } from "@/components/app/social-links";
import { Time } from "@/components/ui/time";

type Props = {
  me: { id: string; role: Role };
  prospect: Prospect;
  activities: ProspectActivity[];
  stages: OutreachStage[];
  profiles: Profile[];
  assignable: Profile[];
};

const QUICK: { type: OutreachEvent; label: string; icon: React.ElementType }[] = [
  { type: "connection_sent", label: "Connection sent", icon: UserPlus },
  { type: "connected", label: "Connected", icon: UserRoundCheck },
  { type: "message_sent", label: "Message sent", icon: MessageSquare },
  { type: "replied", label: "Replied", icon: CornerDownRight },
  { type: "meeting_booked", label: "Meeting booked", icon: CalendarCheck },
];

const ICON: Record<OutreachActivityType, React.ElementType> = {
  note: StickyNote,
  connection_sent: UserPlus,
  connected: UserRoundCheck,
  message_sent: MessageSquare,
  replied: CornerDownRight,
  meeting_booked: CalendarCheck,
  stage_change: ArrowRightLeft,
  assignment: UserPlus,
  created: Sparkles,
  converted: Handshake,
};

function addDaysInput(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toDateInput(d);
}

export function ProspectDetail({ me, prospect: p, activities, stages, profiles, assignable }: Props) {
  const router = useRouter();
  const people = byIdClient(profiles);
  const stage = stages.find((s) => s.id === p.stage_id);
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const name = prospectName(p);

  function run(fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, success?: string) {
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error);
      else if (success || res.message) toast.success(success || res.message);
    });
  }

  function setFollowUp(value: string) {
    run(() => updateProspect(p.id, { next_follow_up_at: value ? new Date(value).toISOString() : null }), value ? "Follow-up set" : "Follow-up cleared");
  }

  return (
    <div>
      <Link href="/outreach/prospects" className="mb-3 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-800">
        <ArrowLeft className="size-3.5" /> Prospects
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={name} id={p.id} size={48} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">{name}</h1>
              <span className="text-sm text-zinc-400">#{p.number}</span>
              <OutreachStageBadge stage={stage} />
              {p.converted_lead_id && (
                <Link href={`/leads/${p.converted_lead_id}`}>
                  <Badge tone="brand">Converted to lead →</Badge>
                </Link>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
              {p.headline && <span>{p.headline}</span>}
              {p.company && <span>{p.company}</span>}
              {p.location && <span>{p.location}</span>}
              <span>
                Added <Time value={p.created_at} mode="ago" />
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {p.linkedin && (
            <a
              href={linkedinUrl(p.linkedin)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0a66c2] px-3 text-sm font-medium text-white shadow-xs hover:bg-[#09579f]"
            >
              LinkedIn <ExternalLink className="size-3.5" />
            </a>
          )}
          {p.emails[0] && (
            <a href={`mailto:${p.emails[0]}`} className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 text-sm font-medium shadow-xs hover:bg-zinc-50">
              <Mail className="size-4" /> Email
            </a>
          )}
          {p.phones[0] && (
            <a href={`tel:${p.phones[0]}`} className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 text-sm font-medium shadow-xs hover:bg-zinc-50">
              <Phone className="size-4" /> Call
            </a>
          )}
          <Button
            variant="danger-ghost"
            size="icon"
            aria-label="Delete prospect"
            onClick={() => confirm("Delete this prospect and its history?") && run(() => deleteProspectAndReturn(p.id))}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>

      <Card className="mb-6 p-1.5">
        <div className="scroll-thin flex gap-1 overflow-x-auto">
          {stages.map((s) => {
            const current = s.id === p.stage_id;
            const passed = stage && s.kind === "open" && stage.kind !== "lost" && s.position < stage.position;
            return (
              <button
                key={s.id}
                disabled={pending || current}
                onClick={() => run(() => updateProspect(p.id, { stage_id: s.id }), `Moved to ${s.name}`)}
                className={cn(
                  "flex min-w-28 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition",
                  current ? "text-white shadow-sm" : passed ? "bg-zinc-100 text-zinc-700 hover:bg-zinc-200" : "text-zinc-500 hover:bg-zinc-100",
                )}
                style={current ? { background: s.color } : undefined}
              >
                {passed && <Check className="size-3.5" />}
                {s.name}
              </button>
            );
          })}
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Log outreach" description="Counts toward your daily targets. Moves the prospect forward when it's a new step." />
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap gap-2">
                {QUICK.map((q) => (
                  <Button key={q.type} variant="secondary" size="sm" disabled={pending} onClick={() => run(() => logOutreach(p.id, { type: q.type }), `Logged: ${q.label}`)}>
                    <q.icon className="size-3.5" /> {q.label}
                  </Button>
                ))}
              </div>
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    const res = await logOutreach(p.id, { type: "note", content: note });
                    if (res.ok) setNote("");
                    return res;
                  });
                }}
              >
                <Textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add a note: what you sent, what they said…"
                  rows={3}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
                  }}
                />
                <div className="flex justify-end">
                  <Button type="submit" size="sm" loading={pending} disabled={!note.trim()}>
                    Add note
                  </Button>
                </div>
              </form>
            </div>
          </Card>

          <Card>
            <CardHeader title="History" />
            <ul className="divide-y divide-zinc-50">
              {activities.length === 0 && <li className="px-5 py-6 text-center text-sm text-zinc-500">Nothing logged yet.</li>}
              {activities.map((a) => {
                const Icon = ICON[a.type] ?? StickyNote;
                const who = people.get(a.user_id ?? "");
                return (
                  <li key={a.id} className="group flex gap-3 px-5 py-3">
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-500">
                      <Icon className="size-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-zinc-800">
                        <span className="font-medium">{who?.full_name || who?.email || "System"}</span>{" "}
                        <span className="text-zinc-500">
                          {a.type === "stage_change"
                            ? `moved it from ${String(a.meta.from ?? "—")} to ${String(a.meta.to ?? "—")}`
                            : a.type === "assignment"
                              ? `gave it to ${people.get(String(a.meta.to ?? ""))?.full_name ?? "someone"}`
                              : a.type === "note"
                                ? "added a note"
                                : `· ${ACTIVITY_LABEL[a.type]}`}
                        </span>
                      </p>
                      {a.content && <p className="mt-1 text-sm break-words whitespace-pre-wrap text-zinc-700">{a.content}</p>}
                      <Time value={a.created_at} mode="datetime" className="mt-0.5 block text-[11px] text-zinc-400" />
                    </div>
                    {a.type === "note" && (a.user_id === me.id || me.role === "admin") && (
                      <button
                        className="self-start rounded p-1 text-zinc-300 opacity-0 group-hover:opacity-100 hover:text-red-600"
                        aria-label="Delete note"
                        onClick={() => confirm("Delete this note?") && run(() => deleteProspectActivity(a.id))}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Owner" />
            <div className="p-5">
              {me.role === "rep" ? (
                <Owner profile={people.get(p.owner_id ?? "")} size={28} />
              ) : (
                <Select value={p.owner_id ?? ""} disabled={pending} onChange={(e) => run(() => updateProspect(p.id, { owner_id: e.target.value }), "Owner changed")}>
                  {assignable.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name || u.email}
                    </option>
                  ))}
                  {p.owner_id && !assignable.some((u) => u.id === p.owner_id) && (
                    <option value={p.owner_id}>{people.get(p.owner_id)?.full_name ?? "Current owner"}</option>
                  )}
                </Select>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Next follow-up" action={<FollowUp at={p.next_follow_up_at} open={stage?.kind === "open"} />} />
            <div className="space-y-3 p-5">
              <div className="flex flex-wrap gap-1.5">
                {[
                  ["Tomorrow", 1],
                  ["In 3 days", 3],
                  ["Next week", 7],
                  ["In 2 weeks", 14],
                ].map(([label, days]) => (
                  <Button key={label} variant="secondary" size="sm" disabled={pending} onClick={() => setFollowUp(addDaysInput(days as number))}>
                    {label}
                  </Button>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  type="date"
                  key={p.next_follow_up_at ?? "none"}
                  defaultValue={p.next_follow_up_at ? toDateInput(new Date(p.next_follow_up_at)) : ""}
                  onChange={(e) => e.target.value && setFollowUp(e.target.value)}
                />
                {p.next_follow_up_at && (
                  <Button variant="ghost" size="sm" onClick={() => setFollowUp("")}>
                    Clear
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <DetailsCard prospect={p} />

          <SocialLinksCard links={p.socials ?? []} onSave={(links) => updateProspectSocials(p.id, links)} title="Other social profiles" />

          <Card>
            <CardHeader title="Main CRM" />
            <div className="space-y-3 p-5 text-sm">
              {p.converted_lead_id ? (
                <>
                  <p className="text-zinc-600">
                    Converted to a lead <Time value={p.converted_at} mode="ago" />.
                  </p>
                  <Link href={`/leads/${p.converted_lead_id}`} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                    Open the lead <ArrowLeft className="size-3.5 rotate-180" />
                  </Link>
                </>
              ) : (
                <>
                  <p className="text-xs text-zinc-500">
                    When they reply with interest or book a call, turn them into a lead in the main pipeline. Their details, links and notes are copied over.
                  </p>
                  <Button
                    className="w-full justify-center"
                    loading={pending}
                    onClick={() =>
                      start(async () => {
                        const res = await convertProspect(p.id);
                        if (!res.ok) return void toast.error(res.error);
                        toast.success("Converted to a lead");
                        router.push(`/leads/${res.data!.leadId}`);
                      })
                    }
                  >
                    <Handshake className="size-4" /> Convert to lead
                  </Button>
                </>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function DetailsCard({ prospect: p }: { prospect: Prospect }) {
  const [pending, start] = useTransition();
  const lines = (v: FormDataEntryValue | null) =>
    String(v ?? "")
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  return (
    <Card>
      <CardHeader title="Details" />
      <form
        className="grid grid-cols-2 gap-3 p-5"
        action={(fd) =>
          start(async () => {
            const res = await updateProspect(p.id, {
              full_name: String(fd.get("full_name") ?? ""),
              linkedin: String(fd.get("linkedin") ?? ""),
              headline: String(fd.get("headline") ?? ""),
              company: String(fd.get("company") ?? ""),
              location: String(fd.get("location") ?? ""),
              emails: lines(fd.get("emails")),
              phones: lines(fd.get("phones")),
              tags: String(fd.get("tags") ?? "")
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean),
              notes: String(fd.get("notes") ?? ""),
            });
            if (res.ok) toast.success("Prospect updated");
            else toast.error(res.error);
          })
        }
      >
        <Field label="Full name" className="col-span-2">
          <Input name="full_name" defaultValue={p.full_name} />
        </Field>
        <Field label="LinkedIn" className="col-span-2" hint="Profile URL or username">
          <Input name="linkedin" defaultValue={p.linkedin ? linkedinUrl(p.linkedin) : ""} />
        </Field>
        <Field label="Title / headline" className="col-span-2">
          <Input name="headline" defaultValue={p.headline ?? ""} />
        </Field>
        <Field label="Company">
          <Input name="company" defaultValue={p.company ?? ""} />
        </Field>
        <Field label="Location">
          <Input name="location" defaultValue={p.location ?? ""} />
        </Field>
        <Field label="Emails" className="col-span-2" hint="One per line">
          <Textarea name="emails" rows={2} defaultValue={p.emails.join("\n")} />
        </Field>
        <Field label="Phone numbers" className="col-span-2" hint="One per line">
          <Textarea name="phones" rows={2} defaultValue={p.phones.join("\n")} />
        </Field>
        <Field label="Tags" className="col-span-2" hint="Comma separated">
          <Input name="tags" defaultValue={p.tags.join(", ")} />
        </Field>
        <Field label="Notes" className="col-span-2">
          <Textarea name="notes" rows={3} defaultValue={p.notes ?? ""} />
        </Field>
        <div className="col-span-2 flex justify-end">
          <Button type="submit" size="sm" loading={pending}>
            Save details
          </Button>
        </div>
      </form>
    </Card>
  );
}
