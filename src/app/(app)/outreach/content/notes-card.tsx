"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import type { ContentNote } from "@/lib/types";
import { addContentNote, deleteContentNote } from "../../actions/content";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Badge, Card, CardHeader } from "@/components/ui/misc";
import { Time } from "@/components/ui/time";

export function NotesCard({ userId, notes }: { userId: string; notes: ContentNote[] }) {
  const [body, setBody] = useState("");
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader title="What happened at work?" description="One or two real lines. Your next posts are built from these." />
      <form
        className="space-y-2 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await addContentNote(userId, body);
            if (!res.ok) return void toast.error(res.error);
            setBody("");
            toast.success(res.message);
          });
        }}
      >
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={3000} aria-label="Note" placeholder="A prospect told me they stopped using their CRM because…" />
        <div className="flex justify-end">
          <Button type="submit" size="sm" loading={pending} disabled={!body.trim()}>
            Add note
          </Button>
        </div>
      </form>
      {notes.length > 0 && (
        <ul className="scroll-thin max-h-72 divide-y divide-zinc-50 overflow-y-auto border-t border-zinc-100">
          {notes.map((n) => (
            <li key={n.id} className="flex items-start gap-2 px-5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm break-words whitespace-pre-wrap text-zinc-700">{n.body}</p>
                <p className="mt-1 flex items-center gap-2 text-[11px] text-zinc-400">
                  <Time value={n.created_at} mode="ago" />
                  {n.used_at && <Badge>Used in a post</Badge>}
                </p>
              </div>
              <button
                className="rounded p-1 text-zinc-400 hover:text-red-600"
                aria-label="Delete note"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const res = await deleteContentNote(n.id);
                    if (!res.ok) toast.error(res.error);
                  })
                }
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
