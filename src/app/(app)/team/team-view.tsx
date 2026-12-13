"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Mail, MoreHorizontal, UserPlus } from "lucide-react";
import type { Profile, Role, Website } from "@/lib/types";
import { ROLE_LABEL, byIdClient } from "@/lib/utils";
import { inviteUser, revokeInvite, setMemberActive, updateMember } from "../actions/team";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { Avatar, Badge, Card, CardHeader } from "@/components/ui/misc";
import { CopyButton } from "../websites/website-dialogs";
import { Time } from "@/components/ui/time";

type Me = { id: string; role: Role; all_websites: boolean };

function WebsitePicker({ websites, selected, onChange }: { websites: Website[]; selected: Set<string>; onChange: (s: Set<string>) => void }) {
  if (!websites.length) return <p className="text-xs text-zinc-500">No websites yet.</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {websites.map((w) => {
        const on = selected.has(w.id);
        return (
          <button
            type="button"
            key={w.id}
            onClick={() => {
              const next = new Set(selected);
              if (on) next.delete(w.id);
              else next.add(w.id);
              onChange(next);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${on ? "border-brand-500 bg-brand-50 text-brand-700" : "border-zinc-200 text-zinc-600 hover:border-zinc-300"}`}
          >
            <span className="size-2 rounded-full" style={{ background: w.color }} /> {w.name}
          </button>
        );
      })}
    </div>
  );
}

export function TeamView({
  me,
  people,
  allProfiles,
  websites,
  memberships,
  invites,
}: {
  me: Me;
  people: Profile[];
  allProfiles: Profile[];
  websites: Website[];
  memberships: { website_id: string; user_id: string }[];
  invites: { id: string; email: string; role: Role; expires_at: string; created_at: string }[];
}) {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [, start] = useTransition();
  const profileMap = byIdClient(allProfiles);
  const siteMap = byIdClient(websites);
  const managers = allProfiles.filter((p) => p.role === "manager" && p.is_active);
  const sitesFor = (uid: string) => memberships.filter((m) => m.user_id === uid).map((m) => m.website_id);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title={`${people.filter((p) => p.is_active).length} active members`}
          action={
            <Button size="sm" onClick={() => setInviteOpen(true)}>
              <UserPlus className="size-3.5" /> Invite
            </Button>
          }
        />
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-zinc-100 text-left text-xs text-zinc-500">
                <th className="px-5 py-2.5 font-medium">Person</th>
                <th className="px-5 py-2.5 font-medium">Role</th>
                <th className="px-5 py-2.5 font-medium">Manager</th>
                <th className="px-5 py-2.5 font-medium">Websites</th>
                <th className="px-5 py-2.5 font-medium">Status</th>
                <th className="w-12 px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-50">
              {people.map((p) => {
                const sites = sitesFor(p.id);
                return (
                  <tr key={p.id} className={p.is_active ? "" : "opacity-50"}>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={p.full_name || p.email} id={p.id} size={30} />
                        <div className="min-w-0">
                          <p className="truncate font-medium">
                            {p.full_name || "—"} {p.id === me.id && <span className="text-xs font-normal text-zinc-400">(you)</span>}
                          </p>
                          <p className="truncate text-xs text-zinc-500">{p.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={p.role === "admin" ? "brand" : p.role === "manager" ? "sky" : "zinc"}>{ROLE_LABEL[p.role]}</Badge>
                    </td>
                    <td className="px-5 py-3 text-xs text-zinc-600">{p.manager_id ? profileMap.get(p.manager_id)?.full_name ?? "—" : "—"}</td>
                    <td className="px-5 py-3">
                      {p.all_websites || p.role === "admin" ? (
                        <Badge tone="brand">All websites</Badge>
                      ) : sites.length ? (
                        <div className="flex flex-wrap gap-1">
                          {sites.map((s) => (
                            <Badge key={s} dot={siteMap.get(s)?.color}>
                              {siteMap.get(s)?.name ?? "—"}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-amber-700">None</span>
                      )}
                    </td>
                    <td className="px-5 py-3">{p.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Deactivated</Badge>}</td>
                    <td className="px-5 py-3 text-right">
                      {me.role === "admin" && p.id !== me.id && (
                        <Button variant="ghost" size="icon" onClick={() => setEditing(p)} aria-label={`Edit ${p.full_name}`}>
                          <MoreHorizontal className="size-4" />
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {invites.length > 0 && (
        <Card>
          <CardHeader title="Pending invitations" />
          <ul className="divide-y divide-zinc-50">
            {invites.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-5 py-3">
                <span className="grid size-8 place-items-center rounded-full bg-zinc-100 text-zinc-500">
                  <Mail className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{i.email}</p>
                  <p className="text-xs text-zinc-500">
                    {ROLE_LABEL[i.role]} · sent <Time value={i.created_at} mode="ago" />
                    {new Date(i.expires_at) < new Date() && <span className="text-red-600"> · expired</span>}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    start(async () => {
                      const res = await revokeInvite(i.id);
                      if (!res.ok) toast.error(res.error);
                    })
                  }
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} me={me} managers={managers} websites={websites} />
      {editing && (
        <EditMemberDialog
          key={editing.id}
          person={editing}
          onClose={() => setEditing(null)}
          managers={managers.filter((m) => m.id !== editing.id)}
          websites={websites}
          currentSites={sitesFor(editing.id)}
        />
      )}
    </div>
  );
}

function InviteDialog({ open, onClose, me, managers, websites }: { open: boolean; onClose: () => void; me: Me; managers: Profile[]; websites: Website[] }) {
  const [role, setRole] = useState<Role>("rep");
  const [all, setAll] = useState(false);
  const [sites, setSites] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [link, setLink] = useState<string | null>(null);

  function close() {
    onClose();
    setLink(null);
    setSites(new Set());
    setAll(false);
    setRole("rep");
  }

  return (
    <Dialog open={open} onClose={close} title={link ? "Invitation created" : "Invite a teammate"} description={link ? undefined : "They'll get an email with a link to set their password."}>
      {link ? (
        <div className="space-y-4">
          <p className="text-sm text-zinc-600">You can also share this link directly. It works once and expires in 7 days.</p>
          <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2">
            <code className="flex-1 truncate text-xs">{link}</code>
            <CopyButton value={link} />
          </div>
          <div className="flex justify-end">
            <Button onClick={close}>Done</Button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-4"
          action={(fd) =>
            start(async () => {
              const res = await inviteUser({
                email: String(fd.get("email") ?? ""),
                role,
                manager_id: (fd.get("manager_id") as string) || null,
                all_websites: all,
                website_ids: [...sites],
              });
              if (!res.ok) return void toast.error(res.error);
              toast.success(res.message);
              setLink(res.data!.link);
            })
          }
        >
          <Field label="Email" htmlFor="inv-email">
            <Input id="inv-email" name="email" type="email" required autoFocus placeholder="name@company.com" />
          </Field>
          {me.role === "admin" && (
            <Field label="Role">
              <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="rep">Sales rep / SDR: works their own leads</option>
                <option value="manager">Manager: assigns leads, sets team targets</option>
                <option value="admin">Admin: full access</option>
              </Select>
            </Field>
          )}
          {me.role === "admin" && role === "rep" && (
            <Field label="Reports to">
              <Select name="manager_id" defaultValue="">
                <option value="">No manager</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name || m.email}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {role !== "admin" && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-700">Websites</p>
              {(me.role === "admin" || me.all_websites) && <Checkbox label="All websites, including future ones" checked={all} onChange={(e) => setAll(e.target.checked)} />}
              {!all && <WebsitePicker websites={websites} selected={sites} onChange={setSites} />}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              Send invitation
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function EditMemberDialog({
  person,
  onClose,
  managers,
  websites,
  currentSites,
}: {
  person: Profile;
  onClose: () => void;
  managers: Profile[];
  websites: Website[];
  currentSites: string[];
}) {
  const [role, setRole] = useState<Role>(person.role);
  const [manager, setManager] = useState(person.manager_id ?? "");
  const [all, setAll] = useState(person.all_websites);
  const [sites, setSites] = useState(new Set(currentSites));
  const [pending, start] = useTransition();

  return (
    <Dialog
      open
      onClose={onClose}
      title={person.full_name || person.email}
      description={person.email}
      footer={
        <>
          <Button
            variant={person.is_active ? "danger-ghost" : "secondary"}
            className="mr-auto"
            loading={pending}
            onClick={() => {
              if (person.is_active && !confirm("Deactivate this person? They won't be able to sign in. Their leads stay assigned until you reassign them.")) return;
              start(async () => {
                const res = await setMemberActive(person.id, !person.is_active);
                if (res.ok) {
                  toast.success(res.message);
                  onClose();
                } else toast.error(res.error);
              });
            }}
          >
            {person.is_active ? "Deactivate" : "Reactivate"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={pending}
            onClick={() =>
              start(async () => {
                const res = await updateMember(person.id, { role, manager_id: manager || null, all_websites: all, website_ids: all ? [] : [...sites] });
                if (res.ok) {
                  toast.success(res.message);
                  onClose();
                } else toast.error(res.error);
              })
            }
          >
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Role">
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="rep">Sales rep / SDR</option>
            <option value="manager">Manager</option>
            <option value="admin">Admin</option>
          </Select>
        </Field>
        {role === "rep" && (
          <Field label="Reports to">
            <Select value={manager} onChange={(e) => setManager(e.target.value)}>
              <option value="">No manager</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name || m.email}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {role !== "admin" && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-700">Websites</p>
            <Checkbox label="All websites, including future ones" checked={all} onChange={(e) => setAll(e.target.checked)} />
            {!all && <WebsitePicker websites={websites} selected={sites} onChange={setSites} />}
          </div>
        )}
      </div>
    </Dialog>
  );
}
