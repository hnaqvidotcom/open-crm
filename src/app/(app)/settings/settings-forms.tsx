"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import type { PersonalStage, Profile, Stage, StageKind } from "@/lib/types";
import { addPersonalStage, changePassword, deletePersonalStage, savePipeline, updateProfile } from "../actions/settings";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { Card, CardHeader } from "@/components/ui/misc";

export function ProfileCard({ profile }: { profile: Profile }) {
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader title="Your profile" description={profile.email} />
      <form
        className="space-y-4 p-5"
        action={(fd) =>
          start(async () => {
            const res = await updateProfile({
              full_name: String(fd.get("full_name") ?? ""),
              title: String(fd.get("title") ?? ""),
              phone: String(fd.get("phone") ?? ""),
              email_notifications: fd.get("email_notifications") === "on",
              slack_user_id: String(fd.get("slack_user_id") ?? ""),
            });
            if (res.ok) toast.success(res.message);
            else toast.error(res.error);
          })
        }
      >
        <Field label="Full name">
          <Input name="full_name" defaultValue={profile.full_name} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Job title">
            <Input name="title" defaultValue={profile.title ?? ""} />
          </Field>
          <Field label="Phone">
            <Input name="phone" defaultValue={profile.phone ?? ""} />
          </Field>
        </div>
        <Field
          label="Slack member ID (optional)"
          hint="Found automatically from your email. Only fill this in if your Slack email is different. Slack → your profile → ⋮ → Copy member ID."
        >
          <Input name="slack_user_id" defaultValue={profile.slack_user_id ?? ""} placeholder="U0123ABCD" className="font-mono" />
        </Field>
        <Checkbox name="email_notifications" defaultChecked={profile.email_notifications} label="Email me when a lead is assigned to me" />
        <div className="flex justify-end">
          <Button type="submit" loading={pending}>
            Save profile
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function PasswordCard() {
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader title="Password" description="You'll still get an email code every time you sign in." />
      <form
        className="space-y-4 p-5"
        action={(fd) =>
          start(async () => {
            if (fd.get("next") !== fd.get("confirm")) return void toast.error("New passwords don't match");
            const res = await changePassword({ current: String(fd.get("current") ?? ""), next: String(fd.get("next") ?? "") });
            if (res.ok) toast.success(res.message);
            else toast.error(res.error);
          })
        }
      >
        <Field label="Current password">
          <Input name="current" type="password" autoComplete="current-password" required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="New password">
            <Input name="next" type="password" autoComplete="new-password" minLength={8} required />
          </Field>
          <Field label="Confirm">
            <Input name="confirm" type="password" autoComplete="new-password" required />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" loading={pending}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function PersonalStagesCard({ stages, personal }: { stages: Stage[]; personal: PersonalStage[] }) {
  const [pending, start] = useTransition();
  const [stageId, setStageId] = useState(stages.find((s) => s.kind === "open")?.id ?? "");
  const [name, setName] = useState("");

  return (
    <Card>
      <CardHeader title="My board columns" description="Your own sub-stages inside the official stages. Only your personal board shows them." />
      <div className="space-y-4 p-5">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await addPersonalStage(stageId, name);
              if (!res.ok) return void toast.error(res.error);
              setName("");
            });
          }}
        >
          <Select value={stageId} onChange={(e) => setStageId(e.target.value)} className="w-36">
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Left voicemail" />
          <Button type="submit" loading={pending} disabled={!name.trim()} size="md">
            <Plus className="size-4" />
          </Button>
        </form>
        {personal.length === 0 ? (
          <p className="text-xs text-zinc-500">
            No personal columns yet. For example, add &ldquo;Left voicemail&rdquo; and &ldquo;Email sent&rdquo; under <i>Contacted</i>.
          </p>
        ) : (
          <ul className="space-y-3">
            {stages
              .filter((s) => personal.some((p) => p.stage_id === s.id))
              .map((s) => (
                <li key={s.id}>
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-zinc-600">
                    <span className="size-2 rounded-full" style={{ background: s.color }} /> {s.name}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {personal
                      .filter((p) => p.stage_id === s.id)
                      .map((p) => (
                        <span key={p.id} className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 py-1 pr-1 pl-2.5 text-xs">
                          {p.name}
                          <button
                            onClick={() => start(() => void deletePersonalStage(p.id))}
                            className="rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700"
                            aria-label={`Remove ${p.name}`}
                          >
                            <X className="size-3" />
                          </button>
                        </span>
                      ))}
                  </div>
                </li>
              ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

type EditableStage = { id?: string; name: string; kind: StageKind; color: string; key: string };

export function PipelineEditor({ stages }: { stages: Stage[] }) {
  const [rows, setRows] = useState<EditableStage[]>(stages.map((s) => ({ id: s.id, name: s.name, kind: s.kind, color: s.color, key: s.id })));
  const [pending, start] = useTransition();

  function move(i: number, d: number) {
    const next = [...rows];
    const [r] = next.splice(i, 1);
    next.splice(i + d, 0, r);
    setRows(next);
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader
        title="Pipeline stages"
        description="The official stages everyone shares. Managers' team boards and all reports use these."
        action={
          <Button size="sm" loading={pending} onClick={() => start(async () => {
            const res = await savePipeline(rows.map(({ id, name, kind, color }) => ({ id, name, kind, color })));
            if (res.ok) toast.success(res.message);
            else toast.error(res.error);
          })}>
            Save pipeline
          </Button>
        }
      />
      <div className="space-y-2 p-5">
        {rows.map((r, i) => (
          <div key={r.key} className="flex items-center gap-2">
            <div className="flex flex-col">
              <button disabled={i === 0} onClick={() => move(i, -1)} className="text-zinc-400 hover:text-zinc-700 disabled:opacity-30" aria-label="Move up">
                <ArrowUp className="size-3.5" />
              </button>
              <button disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="text-zinc-400 hover:text-zinc-700 disabled:opacity-30" aria-label="Move down">
                <ArrowDown className="size-3.5" />
              </button>
            </div>
            <Input type="color" value={r.color} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} className="w-12 p-1" />
            <Input value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="flex-1" />
            <Select value={r.kind} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, kind: e.target.value as StageKind } : x)))} className="w-32">
              <option value="open">Open</option>
              <option value="won">Won</option>
              <option value="lost">Lost</option>
            </Select>
            <Button variant="ghost" size="icon" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove stage">
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            const firstClosed = rows.findIndex((r) => r.kind !== "open");
            const at = firstClosed === -1 ? rows.length : firstClosed;
            const next = [...rows];
            next.splice(at, 0, { name: "New stage", kind: "open", color: "#64748b", key: `new-${Date.now()}` });
            setRows(next);
          }}
        >
          <Plus className="size-3.5" /> Add stage
        </Button>
        <p className="pt-2 text-xs text-zinc-500">New leads start in the first open stage. Moving a lead to a Won or Lost stage closes it.</p>
      </div>
    </Card>
  );
}
