"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import type { Profile, Role, Stage, Website } from "@/lib/types";
import { createLead } from "../actions/leads";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";

export function NewLeadButton({
  me,
  stages,
  websites,
  assignable,
}: {
  me: { id: string; role: Role };
  stages: Stage[];
  websites: Website[];
  assignable: Profile[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="size-4" /> New lead
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New lead" description="Add a lead by hand, for example from a phone call or event.">
        <form
          className="grid gap-4 sm:grid-cols-2"
          action={(fd) =>
            start(async () => {
              const res = await createLead({
                name: String(fd.get("name") ?? ""),
                email: String(fd.get("email") ?? ""),
                phone: String(fd.get("phone") ?? ""),
                company: String(fd.get("company") ?? ""),
                message: String(fd.get("message") ?? ""),
                value: Number(fd.get("value") || 0),
                priority: fd.get("priority") as "low" | "medium" | "high",
                website_id: (fd.get("website_id") as string) || null,
                assigned_to: (fd.get("assigned_to") as string) || null,
                stage_id: (fd.get("stage_id") as string) || null,
              });
              if (!res.ok) return void toast.error(res.error);
              setOpen(false);
              router.push(`/leads/${res.data!.id}`);
            })
          }
        >
          <Field label="Name" htmlFor="nl-name">
            <Input id="nl-name" name="name" required autoFocus />
          </Field>
          <Field label="Company" htmlFor="nl-company">
            <Input id="nl-company" name="company" />
          </Field>
          <Field label="Email" htmlFor="nl-email">
            <Input id="nl-email" name="email" type="email" />
          </Field>
          <Field label="Phone" htmlFor="nl-phone">
            <Input id="nl-phone" name="phone" type="tel" />
          </Field>
          <Field label="Website" htmlFor="nl-website">
            <Select id="nl-website" name="website_id" defaultValue={websites[0]?.id ?? ""}>
              <option value="">None</option>
              {websites.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Stage" htmlFor="nl-stage">
            <Select id="nl-stage" name="stage_id" defaultValue={stages[0]?.id}>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Deal value (USD)" htmlFor="nl-value">
            <Input id="nl-value" name="value" type="number" min={0} step="1" placeholder="0" />
          </Field>
          <Field label="Priority" htmlFor="nl-priority">
            <Select id="nl-priority" name="priority" defaultValue="medium">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </Select>
          </Field>
          {me.role !== "rep" && (
            <Field label="Owner" htmlFor="nl-owner" className="sm:col-span-2">
              <Select id="nl-owner" name="assigned_to" defaultValue="">
                <option value="">Unassigned</option>
                {assignable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name || p.email}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Notes" htmlFor="nl-message" className="sm:col-span-2">
            <Textarea id="nl-message" name="message" />
          </Field>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              Create lead
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
