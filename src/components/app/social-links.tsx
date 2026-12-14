"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ExternalLink, Link2, Plus, X } from "lucide-react";
import { MAX_SOCIALS, normalizeSocialUrl, socialPlatform } from "@/lib/socials";
import { Card, CardHeader } from "@/components/ui/misc";

export function SocialChip({ url, onRemove }: { url: string; onRemove?: () => void }) {
  const p = socialPlatform(url);
  return (
    <span className="group inline-flex max-w-full items-center gap-1.5 rounded-lg border border-zinc-200 bg-white py-1 pr-1.5 pl-2 text-xs shadow-xs">
      <span className="size-2 shrink-0 rounded-full" style={{ background: p.color }} />
      <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="flex min-w-0 items-center gap-1 hover:underline">
        <span className="font-medium text-zinc-800">{p.label}</span>
        <span className="truncate text-zinc-500">{p.handle}</span>
        <ExternalLink className="size-3 shrink-0 text-zinc-400" />
      </a>
      {onRemove && (
        <button type="button" onClick={onRemove} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={`Remove ${p.label} link`}>
          <X className="size-3" />
        </button>
      )}
    </span>
  );
}

/** Paste-and-save list of social profile links (LinkedIn, X, Instagram, …). */
export function SocialLinksCard({
  links,
  onSave,
  title = "Social profiles",
}: {
  links: string[];
  onSave: (links: string[]) => Promise<{ ok: boolean; error?: string }>;
  title?: string;
}) {
  const [list, setList] = useState(links);
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();

  function save(next: string[], prev: string[]) {
    setList(next);
    start(async () => {
      const res = await onSave(next);
      if (!res.ok) {
        setList(prev);
        toast.error(res.error);
      }
    });
  }

  function add() {
    const parts = value.split(/[\s,]+/).filter(Boolean);
    const urls = parts.map(normalizeSocialUrl);
    if (!parts.length) return;
    if (urls.some((u) => !u)) {
      toast.error("That doesn't look like a link. Paste the full profile URL.");
      return;
    }
    const next = [...list];
    for (const u of urls as string[]) if (!next.some((x) => x.toLowerCase() === u.toLowerCase())) next.push(u);
    if (next.length > MAX_SOCIALS) {
      toast.error(`Up to ${MAX_SOCIALS} links.`);
      return;
    }
    setValue("");
    if (next.length !== list.length) save(next, list);
  }

  return (
    <Card>
      <CardHeader title={title} />
      <div className="space-y-3 p-5">
        {list.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {list.map((url) => (
              <SocialChip key={url} url={url} onRemove={() => save(list.filter((u) => u !== url), list)} />
            ))}
          </div>
        ) : (
          <p className="text-xs text-zinc-500">No profiles yet. Paste a LinkedIn, X, Instagram or any other link.</p>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Paste a profile link"
              className="h-8 w-full rounded-lg border border-zinc-200 bg-white pr-2 pl-8 text-xs shadow-xs placeholder:text-zinc-400 focus:border-brand-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={pending || !value.trim()}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-zinc-900 px-2.5 text-xs font-medium text-white disabled:opacity-40"
          >
            <Plus className="size-3.5" /> Add
          </button>
        </form>
      </div>
    </Card>
  );
}
