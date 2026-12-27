"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertTriangle, Camera, Check, Copy, Download, ExternalLink, ImagePlus, RotateCcw, Trash2 } from "lucide-react";
import type { ActionResult, ContentPost } from "@/lib/types";
import { checkPost, LINKEDIN_MAX } from "@/lib/content-check";
import { cn } from "@/lib/utils";
import { attachPhoto, saveContentPost, setContentPostStatus, startPhotoUpload } from "../../actions/content";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Badge, Card } from "@/components/ui/misc";
import { Time } from "@/components/ui/time";

const COMPOSER = "https://www.linkedin.com/feed/?shareActive=true";
const linkButton = "inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-medium text-zinc-700 shadow-xs hover:bg-zinc-50";

export function PostCard({ post, timeZone, photoUrl }: { post: ContentPost; timeZone: string; photoUrl: string | null }) {
  const [body, setBody] = useState(post.body);
  const [saved, setSaved] = useState(post.body);
  const [url, setUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);
  const dirty = body.trim() !== saved.trim();
  const posted = post.status === "posted";
  const closed = post.status !== "ready";
  const check = checkPost(body);
  const issues = [...check.errors, ...check.warnings];
  const zoneTime = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(post.scheduled_at));

  function run(fn: () => Promise<ActionResult>, success?: string) {
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error);
      else if (success) toast.success(success);
    });
  }

  async function save() {
    const res = await saveContentPost(post.id, body);
    if (res.ok) setSaved(body);
    return res;
  }

  async function copyAndOpen() {
    // Copy first: browsers refuse to copy once the new tab has taken focus.
    try {
      await navigator.clipboard.writeText(body.trim());
    } catch {
      return void toast.error("Couldn't copy. Select the text and copy it yourself.");
    }
    toast.success("Copied. Paste it into the LinkedIn box.");
    window.open(COMPOSER, "_blank", "noopener");
    if (dirty) run(save);
  }

  async function upload(f: File) {
    if (f.size > 10 * 1024 * 1024) return void toast.error("That photo is over 10 MB.");
    setUploading(true);
    try {
      const res = await startPhotoUpload(post.id, f.type);
      if (!res.ok) return void toast.error(res.error);
      const put = await fetch(res.data!.url, { method: "PUT", body: f, headers: { "Content-Type": f.type } });
      if (!put.ok) return void toast.error("The photo didn't upload. Try again.");
      const done = await attachPhoto(post.id, res.data!.path);
      if (!done.ok) toast.error(done.error);
      else toast.success("Photo added");
    } catch {
      toast.error("The photo didn't upload. Check your connection and try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card className={cn("overflow-hidden", post.status === "skipped" && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-zinc-100 px-5 py-3">
        <p className="text-sm font-semibold text-zinc-900">
          Post at <Time value={post.scheduled_at} mode="time" />
          <span className="ml-1.5 text-xs font-normal text-zinc-500">your time · {zoneTime}</span>
        </p>
        <span className="ml-auto flex items-center gap-2">
          <Badge>{post.format}</Badge>
          {posted && <Badge tone="green">Posted</Badge>}
          {post.status === "skipped" && <Badge>Skipped</Badge>}
        </span>
      </div>

      <div className={cn("grid gap-5 p-5", (post.graphic || photoUrl) && "lg:grid-cols-[minmax(0,1fr)_200px]")}>
        <div className="min-w-0 space-y-2">
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} readOnly={closed} rows={Math.min(18, Math.max(8, Math.ceil(body.length / 75) + body.split("\n").length / 2))} aria-label="Post text" />
          <div className="flex items-start gap-3 text-xs">
            <div className="min-w-0 flex-1 space-y-1">
              {!closed &&
                issues.map((i) => (
                  <p key={i} className="flex items-start gap-1.5 text-amber-700">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" /> {i}
                  </p>
                ))}
            </div>
            <span className={cn("shrink-0 tabular-nums", body.length > LINKEDIN_MAX ? "text-red-600" : "text-zinc-400")}>
              {body.length} / {LINKEDIN_MAX}
            </span>
          </div>
          {!photoUrl && post.photo_idea && !closed && (
            <p className="flex items-start gap-1.5 text-xs text-zinc-600">
              <Camera className="mt-0.5 size-3.5 shrink-0 text-zinc-400" /> Photo idea: {post.photo_idea}
            </p>
          )}
        </div>
        {(post.graphic || photoUrl) && (
          <div className="space-y-4">
            {photoUrl && (
              <figure className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                <img src={photoUrl} alt="Photo for this post" className="w-full rounded-lg border border-zinc-200" />
                <span className="flex gap-2">
                  <a href={photoUrl} target="_blank" rel="noopener noreferrer" className={linkButton}>
                    <Download className="size-3.5" /> Open photo
                  </a>
                  {!closed && (
                    <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => attachPhoto(post.id, null))} aria-label="Remove photo">
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </span>
              </figure>
            )}
            {post.graphic && (
              <figure className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- rendered on demand, private */}
                <img src={`/outreach/content/graphic/${post.id}`} alt={post.graphic.title} width={1080} height={1350} loading="lazy" className="h-auto w-full rounded-lg border border-zinc-200" />
                <a href={`/outreach/content/graphic/${post.id}?download=1`} className={linkButton}>
                  <Download className="size-3.5" /> Download graphic
                </a>
              </figure>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 px-5 py-3">
        {closed ? (
          <>
            {post.posted_url && (
              <a href={post.posted_url} target="_blank" rel="noopener noreferrer" className={linkButton}>
                <ExternalLink className="size-3.5" /> View on LinkedIn
              </a>
            )}
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setContentPostStatus(post.id, "ready"))}>
              <RotateCcw className="size-3.5" /> {posted ? "Not posted yet" : "Bring back"}
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" onClick={copyAndOpen} disabled={!body.trim()}>
              <Copy className="size-3.5" /> Copy and open LinkedIn
            </Button>
            {dirty && (
              <Button variant="secondary" size="sm" loading={pending} onClick={() => run(save, "Saved")}>
                Save changes
              </Button>
            )}
            <Button variant="secondary" size="sm" loading={uploading} onClick={() => file.current?.click()}>
              <ImagePlus className="size-3.5" /> {photoUrl ? "Replace photo" : "Add photo"}
            </Button>
            <input
              ref={file}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              tabIndex={-1}
              aria-label="Photo file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(f);
                e.target.value = "";
              }}
            />
            <form
              className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto"
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  if (dirty) {
                    const res = await save();
                    if (!res.ok) return res;
                  }
                  return setContentPostStatus(post.id, "posted", url);
                }, "Marked as posted");
              }}
            >
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Link to the post (optional)" aria-label="Link to the published post" className="h-8 text-xs sm:w-48" />
              <Button type="submit" variant="secondary" size="sm" disabled={pending} className="shrink-0">
                <Check className="size-3.5" /> Mark posted
              </Button>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setContentPostStatus(post.id, "skipped"))}>
                Skip
              </Button>
            </form>
          </>
        )}
      </div>
    </Card>
  );
}
