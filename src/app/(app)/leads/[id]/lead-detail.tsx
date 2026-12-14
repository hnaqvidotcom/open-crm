"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRightLeft,
  Calendar,
  Check,
  Mail,
  MessageSquare,
  Phone,
  Sparkles,
  StickyNote,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import type { Activity, CrmForm, Lead, LeadDelivery, Profile, Role, Stage, Task, Website } from "@/lib/types";
import { byIdClient, cn, formatMoney, toDateInput } from "@/lib/utils";
import { addActivity, assignLeads, deleteActivity, deleteLeadAndReturn, updateLead, updateLeadSocials } from "../../actions/leads";
import { SocialLinksCard } from "@/components/app/social-links";
import { createTask, deleteTask, toggleTask } from "../../actions/tasks";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Avatar, Badge, Card, CardHeader } from "@/components/ui/misc";
import { Owner, PriorityBadge, StageBadge, WebsiteLabel } from "@/components/app/lead-bits";
import { Time } from "@/components/ui/time";

type Props = {
  me: { id: string; role: Role };
  lead: Lead;
  activities: Activity[];
  tasks: Task[];
  stages: Stage[];
  profiles: Profile[];
  websites: Website[];
  assignable: Profile[];
  form: Pick<CrmForm, "name" | "fields"> | null;
  deliveries: LeadDelivery[];
};

const ACTIVITY_TYPES = [
  { value: "note", label: "Note", icon: StickyNote },
  { value: "call", label: "Call", icon: Phone },
  { value: "email", label: "Email", icon: Mail },
  { value: "meeting", label: "Meeting", icon: Users },
] as const;

export function LeadDetail({ me, lead, activities, tasks, stages, profiles, websites, assignable, form, deliveries }: Props) {
  const people = byIdClient(profiles);
  const stageMap = byIdClient(stages);
  const website = websites.find((w) => w.id === lead.website_id);
  const stage = stageMap.get(lead.stage_id ?? "");
  const [pending, start] = useTransition();

  function run(fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, success?: string) {
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error);
      else if (success || res.message) toast.success(success || res.message);
    });
  }

  const title = lead.name || lead.email || `Lead #${lead.number}`;

  return (
    <div>
      <Link href="/leads" className="mb-3 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-800">
        <ArrowLeft className="size-3.5" /> Leads
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <Avatar name={title} id={lead.id} size={48} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
              <span className="text-sm text-zinc-400">#{lead.number}</span>
              <StageBadge stage={stage} />
              <PriorityBadge priority={lead.priority} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
              {lead.company && <span>{lead.company}</span>}
              <WebsiteLabel website={website} />
              {form && <span>via {form.name}</span>}
              <span>Created <Time value={lead.created_at} mode="datetime" /></span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {lead.email && (
            <a href={`mailto:${lead.email}`} className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 text-sm font-medium shadow-xs hover:bg-zinc-50">
              <Mail className="size-4" /> Email
            </a>
          )}
          {lead.phone && (
            <a href={`tel:${lead.phone}`} className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 text-sm font-medium shadow-xs hover:bg-zinc-50">
              <Phone className="size-4" /> Call
            </a>
          )}
          {me.role !== "rep" && (
            <Button
              variant="danger-ghost"
              size="icon"
              aria-label="Delete lead"
              onClick={() => confirm("Delete this lead and its history?") && run(() => deleteLeadAndReturn(lead.id))}
            >
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Stage stepper */}
      <Card className="mb-6 p-1.5">
        <div className="scroll-thin flex gap-1 overflow-x-auto">
          {stages.map((s) => {
            const current = s.id === lead.stage_id;
            const passed = stage && s.kind === "open" && stage.kind !== "lost" && s.position < stage.position;
            return (
              <button
                key={s.id}
                disabled={pending || current}
                onClick={() => {
                  if (s.kind === "lost") {
                    const reason = prompt("Why was this lead lost? (optional)") ?? undefined;
                    run(() => updateLead(lead.id, { stage_id: s.id, lost_reason: reason }), `Moved to ${s.name}`);
                  } else run(() => updateLead(lead.id, { stage_id: s.id }), `Moved to ${s.name}`);
                }}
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
          <Composer leadId={lead.id} />
          <Card>
            <CardHeader title="Activity" />
            <Timeline activities={activities} people={people} meId={me.id} isAdmin={me.role === "admin"} />
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Owner" />
            <div className="p-5">
              {me.role === "rep" ? (
                <Owner profile={people.get(lead.assigned_to ?? "")} size={28} />
              ) : (
                <Select
                  value={lead.assigned_to ?? ""}
                  disabled={pending}
                  onChange={(e) => run(() => assignLeads([lead.id], e.target.value || null))}
                >
                  <option value="">Unassigned</option>
                  {assignable.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name || p.email}
                    </option>
                  ))}
                  {lead.assigned_to && !assignable.some((p) => p.id === lead.assigned_to) && (
                    <option value={lead.assigned_to}>{people.get(lead.assigned_to)?.full_name ?? "Current owner"}</option>
                  )}
                </Select>
              )}
            </div>
          </Card>

          <DetailsCard lead={lead} />

          <SocialLinksCard links={lead.socials ?? []} onSave={(links) => updateLeadSocials(lead.id, links)} />

          <LeadTasks leadId={lead.id} tasks={tasks} people={people} assignable={assignable} meId={me.id} />

          {Object.keys(lead.data ?? {}).length > 0 && (
            <Card>
              <CardHeader title="Form submission" description={form?.name} />
              <dl className="divide-y divide-zinc-50 px-5 py-2 text-sm">
                {Object.entries(lead.data).map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[120px_1fr] gap-3 py-2">
                    <dt className="truncate text-xs text-zinc-500">{form?.fields.find((f) => f.key === k)?.label ?? k}</dt>
                    <dd className="text-sm break-words whitespace-pre-wrap text-zinc-800">{Array.isArray(v) ? v.join(", ") : String(v)}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          )}

          {deliveries.length > 0 && <FollowupsCard deliveries={deliveries} />}

          <TrackingCard meta={lead.meta} source={lead.source} />
        </div>
      </div>
    </div>
  );
}

function Composer({ leadId }: { leadId: string }) {
  const [type, setType] = useState<(typeof ACTIVITY_TYPES)[number]["value"]>("note");
  const [content, setContent] = useState("");
  const [pending, start] = useTransition();
  function submit() {
    if (!content.trim() || pending) return;
    start(async () => {
      const res = await addActivity(leadId, { type, content });
      if (!res.ok) return void toast.error(res.error);
      setContent("");
    });
  }
  return (
    <Card className="p-4">
      <div className="mb-3 flex gap-1">
        {ACTIVITY_TYPES.map((t) => (
          <button
            key={t.value}
            onClick={() => setType(t.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition",
              type === t.value ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100",
            )}
          >
            <t.icon className="size-3.5" /> {t.label}
          </button>
        ))}
      </div>
      <Textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={type === "note" ? "Add a note…" : type === "call" ? "How did the call go?" : type === "email" ? "Summarize the email…" : "Meeting notes…"}
        className="min-h-24"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
        }}
      />
      <div className="mt-3 flex items-center justify-between">
        <span className="text-xs text-zinc-400">⌘ + Enter to save</span>
        <Button
          size="sm"
          loading={pending}
          disabled={!content.trim()}
          onClick={submit}
        >
          Log {ACTIVITY_TYPES.find((t) => t.value === type)?.label.toLowerCase()}
        </Button>
      </div>
    </Card>
  );
}

function Timeline({ activities, people, meId, isAdmin }: { activities: Activity[]; people: Map<string, Profile>; meId: string; isAdmin: boolean }) {
  const [, start] = useTransition();
  if (!activities.length) return <p className="px-5 py-8 text-center text-sm text-zinc-500">No activity yet.</p>;

  return (
    <ol className="relative px-5 py-4">
      <span className="absolute top-6 bottom-6 left-[34px] w-px bg-zinc-100" />
      {activities.map((a) => {
        const who = a.user_id ? people.get(a.user_id) : null;
        const whoName = who ? who.full_name || who.email : "System";
        const Icon =
          a.type === "stage_change"
            ? ArrowRightLeft
            : a.type === "assignment"
              ? UserPlus
              : a.type === "created"
                ? Sparkles
                : (ACTIVITY_TYPES.find((t) => t.value === a.type)?.icon ?? MessageSquare);
        const manual = ["note", "call", "email", "meeting"].includes(a.type);
        let summary: React.ReactNode = null;
        if (a.type === "stage_change") {
          summary = (
            <>
              moved this lead from <b>{String(a.meta.from ?? "—")}</b> to <b>{String(a.meta.to ?? "—")}</b>
            </>
          );
        } else if (a.type === "assignment") {
          const to = a.meta.to ? people.get(String(a.meta.to)) : null;
          summary = a.meta.to ? (
            <>
              assigned this lead to <b>{to?.full_name || to?.email || "someone"}</b>
            </>
          ) : (
            "unassigned this lead"
          );
        } else if (a.type === "created") {
          summary = <>created this lead {a.meta.source ? `(${String(a.meta.source)})` : ""}</>;
        } else {
          summary = <>logged a {a.type}</>;
        }

        return (
          <li key={a.id} className="group relative flex gap-3 pb-5 last:pb-0">
            <span
              className={cn(
                "relative z-10 grid size-7 shrink-0 place-items-center rounded-full ring-4 ring-white",
                manual ? "bg-brand-50 text-brand-600" : "bg-zinc-100 text-zinc-500",
              )}
            >
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1 pt-1">
              <p className="text-sm text-zinc-600">
                <span className="font-medium text-zinc-900">{whoName}</span> {summary}
                <Time value={a.created_at} mode="ago" className="ml-2 text-xs text-zinc-400" />
              </p>
              {a.content && <div className="mt-1.5 rounded-lg bg-zinc-50 px-3 py-2 text-sm whitespace-pre-wrap text-zinc-800">{a.content}</div>}
            </div>
            {manual && (a.user_id === meId || isAdmin) && (
              <button
                onClick={() => confirm("Delete this entry?") && start(() => void deleteActivity(a.id))}
                className="self-start rounded p-1 text-zinc-300 opacity-0 group-hover:opacity-100 hover:text-red-600"
                aria-label="Delete activity"
              >
                <Trash2 className="size-3.5" />
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function DetailsCard({ lead }: { lead: Lead }) {
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader title="Details" />
      <form
        className="grid grid-cols-2 gap-3 p-5"
        action={(fd) =>
          start(async () => {
            const res = await updateLead(lead.id, {
              name: String(fd.get("name") ?? ""),
              email: String(fd.get("email") ?? ""),
              phone: String(fd.get("phone") ?? ""),
              company: String(fd.get("company") ?? ""),
              value: Number(fd.get("value") || 0),
              currency: String(fd.get("currency") || "USD").toUpperCase(),
              priority: fd.get("priority") as "low" | "medium" | "high",
              next_follow_up_at: fd.get("next_follow_up_at") ? new Date(String(fd.get("next_follow_up_at"))).toISOString() : null,
              tags: String(fd.get("tags") ?? "")
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean),
            });
            if (res.ok) toast.success("Lead updated");
            else toast.error(res.error);
          })
        }
      >
        <Field label="Name" className="col-span-2">
          <Input name="name" defaultValue={lead.name} required />
        </Field>
        <Field label="Email" className="col-span-2">
          <Input name="email" type="email" defaultValue={lead.email ?? ""} />
        </Field>
        <Field label="Phone">
          <Input name="phone" defaultValue={lead.phone ?? ""} />
        </Field>
        <Field label="Company">
          <Input name="company" defaultValue={lead.company ?? ""} />
        </Field>
        <Field label="Deal value">
          <Input name="value" type="number" min={0} step="any" defaultValue={lead.value || ""} />
        </Field>
        <Field label="Currency">
          <Input name="currency" maxLength={3} defaultValue={lead.currency} className="uppercase" />
        </Field>
        <Field label="Priority">
          <Select name="priority" defaultValue={lead.priority}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </Select>
        </Field>
        <Field label="Next follow-up">
          <Input name="next_follow_up_at" type="date" defaultValue={lead.next_follow_up_at ? toDateInput(new Date(lead.next_follow_up_at)) : ""} />
        </Field>
        <Field label="Tags" className="col-span-2" hint="Comma separated">
          <Input name="tags" defaultValue={lead.tags.join(", ")} />
        </Field>
        {lead.lost_reason && (
          <p className="col-span-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">Lost reason: {lead.lost_reason}</p>
        )}
        {lead.message && (
          <div className="col-span-2">
            <p className="mb-1 text-xs font-medium text-zinc-700">Message</p>
            <p className="rounded-lg bg-zinc-50 px-3 py-2 text-sm whitespace-pre-wrap text-zinc-700">{lead.message}</p>
          </div>
        )}
        <div className="col-span-2 flex items-center justify-between pt-1">
          <span className="text-xs text-zinc-400">{lead.value ? formatMoney(lead.value, lead.currency) : ""}</span>
          <Button type="submit" size="sm" loading={pending}>
            Save details
          </Button>
        </div>
      </form>
    </Card>
  );
}

function LeadTasks({ leadId, tasks, people, assignable, meId }: { leadId: string; tasks: Task[]; people: Map<string, Profile>; assignable: Profile[]; meId: string }) {
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState(false);
  return (
    <Card>
      <CardHeader
        title="Tasks"
        action={
          <Button variant="ghost" size="sm" onClick={() => setAdding((v) => !v)}>
            {adding ? "Cancel" : "+ Add"}
          </Button>
        }
      />
      {adding && (
        <form
          className="space-y-2 border-b border-zinc-100 p-4"
          action={(fd) =>
            start(async () => {
              const res = await createTask({
                title: String(fd.get("title") ?? ""),
                due_at: String(fd.get("due_at") ?? "") || undefined,
                assigned_to: String(fd.get("assigned_to") ?? "") || meId,
                lead_id: leadId,
              });
              if (!res.ok) return void toast.error(res.error);
              setAdding(false);
            })
          }
        >
          <Input name="title" placeholder="e.g. Send proposal" required autoFocus />
          <div className="flex gap-2">
            <Input name="due_at" type="datetime-local" className="flex-1" />
            {assignable.length > 1 && (
              <Select name="assigned_to" defaultValue={meId} className="flex-1">
                {assignable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name || p.email}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <Button type="submit" size="sm" loading={pending} className="w-full justify-center">
            Add task
          </Button>
        </form>
      )}
      {tasks.length === 0 && !adding ? (
        <p className="px-5 py-5 text-center text-xs text-zinc-500">No tasks for this lead.</p>
      ) : (
        <ul className="divide-y divide-zinc-50">
          {tasks.map((t) => {
            const overdue = !t.completed_at && t.due_at && new Date(t.due_at) < new Date();
            return (
              <li key={t.id} className="group flex items-start gap-3 px-5 py-3">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-brand-600"
                  checked={!!t.completed_at}
                  onChange={(e) => start(() => void toggleTask(t.id, e.target.checked))}
                />
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm", t.completed_at && "text-zinc-400 line-through")}>{t.title}</p>
                  <p className={cn("flex items-center gap-1 text-xs", overdue ? "text-red-600" : "text-zinc-500")}>
                    {t.due_at && (
                      <>
                        <Calendar className="size-3" /> <Time value={t.due_at} mode="datetime" /> ·
                      </>
                    )}{" "}
                    {people.get(t.assigned_to)?.full_name ?? ""}
                  </p>
                </div>
                <button onClick={() => start(() => void deleteTask(t.id))} className="text-zinc-300 opacity-0 group-hover:opacity-100 hover:text-red-600" aria-label="Delete task">
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function TrackingCard({ meta, source }: { meta: Record<string, unknown>; source: string }) {
  const keys = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "page_url", "referrer", "origin", "gclid", "fbclid", "turnstile"];
  const rows = keys.filter((k) => meta?.[k]).map((k) => [k, String(meta[k])]);
  return (
    <Card>
      <CardHeader title="Source" action={<Badge tone="brand">{source}</Badge>} />
      {rows.length === 0 ? (
        <p className="px-5 py-4 text-xs text-zinc-500">No tracking data.</p>
      ) : (
        <dl className="px-5 py-2">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[110px_1fr] gap-3 py-1.5 text-xs">
              <dt className="text-zinc-500">{k}</dt>
              <dd className="break-all text-zinc-800">{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

const DELIVERY_TONE = { sent: "green", sending: "zinc", skipped: "amber", failed: "red" } as const;

function FollowupsCard({ deliveries }: { deliveries: LeadDelivery[] }) {
  return (
    <Card>
      <CardHeader title="Follow-ups" description="Confirmation email to the lead and Slack alerts." />
      <ul className="divide-y divide-zinc-50 px-5 py-1">
        {deliveries.map((d) => (
          <li key={d.id} className="flex items-start gap-3 py-2.5">
            <span className="mt-0.5 w-16 shrink-0 text-xs font-medium text-zinc-500">{d.channel === "receipt" ? "Email" : "Slack"}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={DELIVERY_TONE[d.status]}>{d.status}</Badge>
                <Time value={d.created_at} mode="ago" className="text-[11px] text-zinc-400" />
              </div>
              <p className="mt-0.5 text-xs break-words text-zinc-600">
                {d.channel === "receipt" ? `To ${d.recipient ?? "—"}` : null}
                {d.detail ? `${d.channel === "receipt" ? " · " : ""}${d.detail}` : null}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
