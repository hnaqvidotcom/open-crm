"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, Trash2 } from "lucide-react";
import type { Profile, Task } from "@/lib/types";
import { byIdClient, cn } from "@/lib/utils";
import { createTask, deleteTask, toggleTask } from "../actions/tasks";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Avatar, Card, EmptyState } from "@/components/ui/misc";
import { Time } from "@/components/ui/time";

type Row = Task & { lead: { id: string; name: string; email: string | null; number: number } | null };

function bucket(t: Row) {
  if (t.completed_at) return "Done";
  if (!t.due_at) return "No date";
  const due = new Date(t.due_at);
  const today = new Date();
  const endToday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const endWeek = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7);
  if (due < new Date(today.getFullYear(), today.getMonth(), today.getDate())) return "Overdue";
  if (due < endToday) return "Today";
  if (due < endWeek) return "This week";
  return "Later";
}

const ORDER = ["Overdue", "Today", "This week", "Later", "No date", "Done"];

export function TaskBoard({ tasks, profiles, assignable, meId, canSeeTeam }: { tasks: Row[]; profiles: Profile[]; assignable: Profile[]; meId: string; canSeeTeam: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const people = byIdClient(profiles);

  function set(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    router.push(`${pathname}?${next}`);
  }

  const groups = ORDER.map((name) => ({ name, items: tasks.filter((t) => bucket(t) === name) })).filter((g) => g.items.length);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {canSeeTeam && (
            <Select value={params.get("who") ?? ""} onChange={(e) => set("who", e.target.value)} className="w-auto">
              <option value="">My tasks</option>
              <option value="team">My team&apos;s tasks</option>
            </Select>
          )}
          <Select value={params.get("done") ?? ""} onChange={(e) => set("done", e.target.value)} className="w-auto">
            <option value="">Open</option>
            <option value="1">Completed</option>
          </Select>
        </div>
        {groups.length === 0 ? (
          <Card>
            <EmptyState icon={<CheckCircle2 className="size-5" />} title="Nothing to do" description="Tasks you add here or on a lead show up in this list." />
          </Card>
        ) : (
          groups.map((g) => (
            <Card key={g.name}>
              <div className={cn("border-b border-zinc-100 px-5 py-2.5 text-xs font-semibold", g.name === "Overdue" ? "text-red-600" : "text-zinc-600")}>
                {g.name} <span className="font-normal text-zinc-400">· {g.items.length}</span>
              </div>
              <ul className="divide-y divide-zinc-50">
                {g.items.map((t) => {
                  const owner = people.get(t.assigned_to);
                  return (
                    <li key={t.id} className="group flex items-center gap-3 px-5 py-3">
                      <input
                        type="checkbox"
                        className="size-4 accent-brand-600"
                        checked={!!t.completed_at}
                        onChange={(e) => start(() => void toggleTask(t.id, e.target.checked))}
                      />
                      <div className="min-w-0 flex-1">
                        <p className={cn("text-sm font-medium", t.completed_at && "text-zinc-400 line-through")}>{t.title}</p>
                        <p className="text-xs text-zinc-500">
                          {t.due_at ? <Time value={t.due_at} mode="datetime" /> : "No due date"}
                          {t.lead && (
                            <>
                              {" · "}
                              <Link href={`/leads/${t.lead.id}`} className="text-brand-600 hover:underline">
                                {t.lead.name || t.lead.email || `Lead #${t.lead.number}`}
                              </Link>
                            </>
                          )}
                        </p>
                      </div>
                      {owner && owner.id !== meId && <Avatar name={owner.full_name} id={owner.id} size={22} />}
                      <button onClick={() => start(() => void deleteTask(t.id))} className="text-zinc-300 opacity-0 group-hover:opacity-100 hover:text-red-600" aria-label="Delete task">
                        <Trash2 className="size-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ))
        )}
      </div>

      <Card className="h-fit p-5">
        <p className="mb-3 text-sm font-semibold">New task</p>
        <form
          className="space-y-3"
          action={(fd) =>
            start(async () => {
              const res = await createTask({
                title: String(fd.get("title") ?? ""),
                due_at: String(fd.get("due_at") ?? "") || undefined,
                assigned_to: String(fd.get("assigned_to") ?? "") || meId,
              });
              if (res.ok) toast.success(res.message);
              else toast.error(res.error);
            })
          }
        >
          <Input name="title" placeholder="What needs doing?" required />
          <Input name="due_at" type="datetime-local" />
          {assignable.length > 1 && (
            <Select name="assigned_to" defaultValue={meId}>
              {assignable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === meId ? "Me" : p.full_name || p.email}
                </option>
              ))}
            </Select>
          )}
          <Button type="submit" loading={pending} className="w-full justify-center">
            Add task
          </Button>
        </form>
      </Card>
    </div>
  );
}
