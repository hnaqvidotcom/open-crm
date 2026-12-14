"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import type { Role, Website } from "@/lib/types";
import { ROLE_LABEL } from "@/lib/utils";
import { deleteWebsite, sendReceiptPreview, sendSlackTest, setWebsiteMembers, updateWebsite, updateWebsiteFollowups } from "../../actions/websites";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/input";
import { Avatar, Badge } from "@/components/ui/misc";

export function WebsiteSettingsForm({ website }: { website: Website }) {
  const [pending, start] = useTransition();
  const [deleting, startDelete] = useTransition();

  return (
    <form
      className="space-y-4"
      action={(fd) =>
        start(async () => {
          const res = await updateWebsite(website.id, {
            name: String(fd.get("name") ?? ""),
            domain: String(fd.get("domain") ?? ""),
            color: String(fd.get("color") ?? "#6366f1"),
            allowed_origins: String(fd.get("allowed_origins") ?? ""),
            auto_assign: fd.get("auto_assign") === "on",
            is_active: fd.get("is_active") === "on",
          });
          if (res.ok) toast.success(res.message);
          else toast.error(res.error);
        })
      }
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto]">
        <Field label="Name" htmlFor="name">
          <Input id="name" name="name" defaultValue={website.name} required />
        </Field>
        <Field label="Domain" htmlFor="domain">
          <Input id="domain" name="domain" defaultValue={website.domain ?? ""} />
        </Field>
        <Field label="Color" htmlFor="color">
          <Input id="color" name="color" type="color" defaultValue={website.color} className="w-16 p-1" />
        </Field>
      </div>
      <Field
        label="Allowed origins"
        htmlFor="allowed_origins"
        hint="Browser submissions are accepted only from these origins (one per line). Leave empty to accept any origin, which isn't recommended."
      >
        <Textarea
          id="allowed_origins"
          name="allowed_origins"
          defaultValue={website.allowed_origins.join("\n")}
          placeholder={"https://acmesolar.com\nhttps://www.acmesolar.com"}
          className="font-mono text-xs"
        />
      </Field>
      <div className="flex flex-wrap gap-6">
        <Checkbox name="auto_assign" defaultChecked={website.auto_assign} label="Auto-assign new leads round-robin between this website's reps" />
        <Checkbox name="is_active" defaultChecked={website.is_active} label="Accept new submissions" />
      </div>
      <div className="flex items-center justify-between border-t border-zinc-100 pt-4">
        <Button
          variant="danger-ghost"
          size="sm"
          loading={deleting}
          onClick={() => {
            if (confirm(`Delete ${website.name} and all of its forms? Leads are kept but lose their website.`)) {
              startDelete(() => deleteWebsite(website.id));
            }
          }}
        >
          <Trash2 className="size-3.5" /> Delete website
        </Button>
        <Button type="submit" loading={pending}>
          Save changes
        </Button>
      </div>
    </form>
  );
}

export function MembersEditor({
  websiteId,
  selected,
  people,
}: {
  websiteId: string;
  selected: string[];
  people: { id: string; name: string; role: Role; all: boolean }[];
}) {
  const [ids, setIds] = useState(new Set(selected));
  const [pending, start] = useTransition();
  const dirty = ids.size !== selected.length || selected.some((s) => !ids.has(s));

  if (people.length === 0) return <p className="text-sm text-zinc-500">Invite managers and reps from the Team page first.</p>;

  return (
    <div className="space-y-3">
      <ul className="space-y-1">
        {people.map((p) => (
          <li key={p.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-zinc-50">
              <input
                type="checkbox"
                className="size-4 accent-brand-600"
                checked={p.all || ids.has(p.id)}
                disabled={p.all}
                onChange={(e) => {
                  const next = new Set(ids);
                  if (e.target.checked) next.add(p.id);
                  else next.delete(p.id);
                  setIds(next);
                }}
              />
              <Avatar name={p.name} id={p.id} size={24} />
              <span className="flex-1 truncate text-sm">{p.name}</span>
              {p.all ? <Badge tone="brand">All websites</Badge> : <Badge>{ROLE_LABEL[p.role]}</Badge>}
            </label>
          </li>
        ))}
      </ul>
      <Button
        size="sm"
        className="w-full justify-center"
        disabled={!dirty}
        loading={pending}
        onClick={() =>
          start(async () => {
            const res = await setWebsiteMembers(websiteId, [...ids]);
            if (res.ok) toast.success(res.message);
            else toast.error(res.error);
          })
        }
      >
        Save access
      </Button>
    </div>
  );
}

export function FollowupSettings({
  website,
  slackReady,
  defaultChannel,
}: {
  website: Website;
  slackReady: boolean;
  defaultChannel: boolean;
}) {
  const [pending, start] = useTransition();
  const [testing, startTest] = useTransition();
  const [enabled, setEnabled] = useState(Boolean(website.receipt_enabled));

  function test(fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) {
    startTest(async () => {
      const res = await fn();
      if (res.ok) toast.success(res.message);
      else toast.error(res.error);
    });
  }

  return (
    <form
      className="space-y-5"
      action={(fd) =>
        start(async () => {
          const res = await updateWebsiteFollowups(website.id, {
            receipt_enabled: fd.get("receipt_enabled") === "on",
            receipt_from: String(fd.get("receipt_from") ?? ""),
            receipt_reply_to: String(fd.get("receipt_reply_to") ?? ""),
            booking_url: String(fd.get("booking_url") ?? ""),
            slack_channel: String(fd.get("slack_channel") ?? ""),
          });
          if (res.ok) toast.success(res.message);
          else toast.error(res.error);
        })
      }
    >
      <div className="space-y-3">
        <Checkbox
          name="receipt_enabled"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          label={<span className="font-medium text-zinc-900">Email new leads a &ldquo;we&apos;ve received your request&rdquo; message</span>}
        />
        <p className="text-xs text-zinc-500">
          Tells them someone will contact them within 24 hours, with a button to book a meeting. At most one email per address every 24
          hours, so the form can&apos;t be used to spam someone.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Send from" hint="On a domain verified in Resend">
            <Input name="receipt_from" defaultValue={website.receipt_from ?? ""} placeholder={`${website.name} <hello@${website.domain || "yourdomain.com"}>`} />
          </Field>
          <Field label="Reply-to (optional)" hint="Where replies go. Leave empty if there's no inbox yet.">
            <Input name="receipt_reply_to" type="email" defaultValue={website.receipt_reply_to ?? ""} placeholder="sales@yourdomain.com" />
          </Field>
        </div>
        <Field label="Booking link" hint="Your Calendly (or other) link. The lead's name and email are pre-filled.">
          <Input name="booking_url" type="url" defaultValue={website.booking_url ?? ""} placeholder="https://calendly.com/you/discovery-call" />
        </Field>
      </div>

      <div className="space-y-3 border-t border-zinc-100 pt-5">
        <p className="text-sm font-medium text-zinc-900">Slack</p>
        {!slackReady ? (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Slack isn&apos;t connected yet. Add <code className="font-mono">SLACK_BOT_TOKEN</code> and <code className="font-mono">SLACK_CHANNEL_ID</code> in
            your hosting&apos;s environment variables and redeploy (see the README).
          </p>
        ) : (
          <p className="text-xs text-zinc-500">
            New leads are posted to Slack and the assigned rep is tagged (matched by email). Assigning a lead later tags the new owner.
          </p>
        )}
        <Field
          label="Channel ID for this website (optional)"
          hint={defaultChannel ? "Leave empty to use the default channel (SLACK_CHANNEL_ID)." : "No default channel set, so add one here or set SLACK_CHANNEL_ID."}
        >
          <Input name="slack_channel" defaultValue={website.slack_channel ?? ""} placeholder="C0123ABCD" className="font-mono" />
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-4">
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" loading={testing} onClick={() => test(() => sendReceiptPreview(website.id))}>
            Email me a preview
          </Button>
          <Button variant="secondary" size="sm" loading={testing} disabled={!slackReady} onClick={() => test(() => sendSlackTest(website.id))}>
            Send Slack test
          </Button>
        </div>
        <Button type="submit" loading={pending}>
          Save
        </Button>
      </div>
      <p className="text-xs text-zinc-500">Save first, then send a test. Tests use the saved settings.</p>
    </form>
  );
}
