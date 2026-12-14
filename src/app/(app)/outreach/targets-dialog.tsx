"use client";

import { useState, useTransition } from "react";
import { Target as TargetIcon } from "lucide-react";
import { toast } from "sonner";
import type { OutreachMetric } from "@/lib/types";
import { OUTREACH_METRICS } from "@/lib/outreach";
import { setOutreachTargets } from "../actions/outreach";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";

export function EditTargetsButton({ userId, name, current }: { userId: string; name: string; current: Partial<Record<OutreachMetric, number>> }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <TargetIcon className="size-3.5" /> Targets
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Daily targets for ${name}`} description="Leave a box empty or at 0 for no target.">
        <form
          className="grid gap-4 sm:grid-cols-2"
          action={(fd) =>
            start(async () => {
              const targets = Object.fromEntries(OUTREACH_METRICS.map((m) => [m.key, Number(fd.get(m.key) || 0)]));
              const res = await setOutreachTargets(userId, targets);
              if (!res.ok) return void toast.error(res.error);
              toast.success(res.message);
              setOpen(false);
            })
          }
        >
          {OUTREACH_METRICS.map((m) => (
            <Field key={m.key} label={`${m.label} per day`}>
              <Input name={m.key} type="number" min={0} max={100000} defaultValue={current[m.key] ?? ""} />
            </Field>
          ))}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              Save targets
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
