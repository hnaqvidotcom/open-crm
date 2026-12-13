"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import type { Role, Website } from "@/lib/types";
import { ROLE_LABEL } from "@/lib/utils";
import { deleteWebsite, setWebsiteMembers, updateWebsite } from "../../actions/websites";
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
