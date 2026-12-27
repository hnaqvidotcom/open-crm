"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, UserRoundPen, X } from "lucide-react";
import type { ContentProfile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { saveContentProfile } from "../../actions/content";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const ZONES: [string, string][] = [
  ["America/New_York", "US Eastern (New York)"],
  ["America/Chicago", "US Central (Chicago)"],
  ["America/Denver", "US Mountain (Denver)"],
  ["America/Los_Angeles", "US Pacific (Los Angeles)"],
  ["Europe/London", "UK (London)"],
  ["Europe/Berlin", "Central Europe (Berlin)"],
  ["Asia/Dubai", "Gulf (Dubai)"],
  ["Asia/Karachi", "Pakistan (Karachi)"],
  ["Australia/Sydney", "Australia (Sydney)"],
];

export function EditContentProfile({
  userId,
  name,
  isMe,
  profile,
  websites,
}: {
  userId: string;
  name: string;
  isMe: boolean;
  profile: ContentProfile | null;
  websites: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={profile ? "secondary" : "primary"} onClick={() => setOpen(true)}>
        <UserRoundPen className="size-4" /> {profile ? "Content profile" : "Set up content profile"}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={isMe ? "Your content profile" : `Content profile for ${name}`}
        description="Posts are written from this. The more real detail it has, the less they read like AI."
        className="max-w-2xl"
      >
        <ProfileForm userId={userId} profile={profile} websites={websites} onDone={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function ProfileForm({ userId, profile, websites, onDone }: { userId: string; profile: ContentProfile | null; websites: { id: string; name: string }[]; onDone: () => void }) {
  const [times, setTimes] = useState(profile?.post_times ?? ["08:00", "12:00", "17:00"]);
  const [days, setDays] = useState(profile?.post_days ?? [0, 1, 2, 3, 4, 5, 6]);
  const [pending, start] = useTransition();
  const zone = profile?.time_zone ?? "America/New_York";
  // A brand the viewer isn't a member of stays selected instead of being cleared on save.
  const hiddenSite = profile?.website_id && !websites.some((w) => w.id === profile.website_id) ? profile.website_id : null;

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const s = (k: string) => String(fd.get(k) ?? "");
        start(async () => {
          const res = await saveContentProfile(userId, {
            enabled: fd.get("enabled") === "on",
            website_id: s("website_id") || null,
            niche: s("niche"),
            audience: s("audience"),
            offer: s("offer"),
            voice: s("voice"),
            experience: s("experience"),
            avoid: s("avoid"),
            sample_posts: s("sample_posts"),
            time_zone: s("time_zone"),
            post_times: times,
            post_days: days,
          });
          if (!res.ok) return void toast.error(res.error);
          toast.success(res.message);
          onDone();
        });
      }}
    >
      <Field label="Niche" htmlFor="cp-niche" className="sm:col-span-2">
        <Input id="cp-niche" name="niche" required maxLength={500} defaultValue={profile?.niche} placeholder="Websites and lead generation for home service companies" />
      </Field>
      <Field label="Who should read the posts?" htmlFor="cp-audience" hint="Job titles, company size, and what they struggle with.">
        <Textarea id="cp-audience" name="audience" required rows={3} maxLength={1000} defaultValue={profile?.audience} />
      </Field>
      <Field label="What do you help them with?" htmlFor="cp-offer">
        <Textarea id="cp-offer" name="offer" rows={3} maxLength={1000} defaultValue={profile?.offer} />
      </Field>
      <Field label="Real experience" htmlFor="cp-experience" className="sm:col-span-2" hint="Projects, results, mistakes, things prospects say on calls. Posts only use events written here or in notes, so nothing gets made up.">
        <Textarea id="cp-experience" name="experience" rows={5} maxLength={8000} defaultValue={profile?.experience} />
      </Field>
      <Field label="How do you talk?" htmlFor="cp-voice" hint="Direct, dry humor, short sentences, never formal…">
        <Textarea id="cp-voice" name="voice" rows={3} maxLength={2000} defaultValue={profile?.voice} />
      </Field>
      <Field label="Topics or words to avoid" htmlFor="cp-avoid">
        <Textarea id="cp-avoid" name="avoid" rows={3} maxLength={1000} defaultValue={profile?.avoid} />
      </Field>
      <Field label="Posts or messages you wrote yourself" htmlFor="cp-samples" className="sm:col-span-2" hint="Paste two or three. This is what the writing style is matched to.">
        <Textarea id="cp-samples" name="sample_posts" rows={4} maxLength={10000} defaultValue={profile?.sample_posts} />
      </Field>

      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-xs font-medium text-zinc-700">Posting times (one post each)</legend>
        <div className="flex flex-wrap items-center gap-2">
          {times.map((t, i) => (
            <span key={i} className="flex items-center gap-1">
              <Input type="time" required value={t} onChange={(e) => setTimes(times.map((x, j) => (j === i ? e.target.value : x)))} className="w-32" aria-label={`Posting time ${i + 1}`} />
              {times.length > 1 && (
                <button type="button" onClick={() => setTimes(times.filter((_, j) => j !== i))} className="rounded p-1 text-zinc-400 hover:text-red-600" aria-label={`Remove posting time ${i + 1}`}>
                  <X className="size-3.5" />
                </button>
              )}
            </span>
          ))}
          {times.length < 5 && (
            <Button variant="ghost" size="sm" onClick={() => setTimes([...times, ""])}>
              <Plus className="size-3.5" /> Add time
            </Button>
          )}
        </div>
      </fieldset>
      <Field label="Time zone of your prospects" htmlFor="cp-zone">
        <Select id="cp-zone" name="time_zone" defaultValue={zone}>
          {!ZONES.some(([z]) => z === zone) && <option value={zone}>{zone}</option>}
          {ZONES.map(([z, label]) => (
            <option key={z} value={z}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Brand on graphics" htmlFor="cp-site">
        <Select id="cp-site" name="website_id" defaultValue={profile?.website_id ?? (profile ? "" : (websites[0]?.id ?? ""))}>
          <option value="">No brand</option>
          {hiddenSite && <option value={hiddenSite}>Current brand</option>}
          {websites.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </Select>
      </Field>
      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-xs font-medium text-zinc-700">Posting days</legend>
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map((d, i) => {
            const on = days.includes(i);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => setDays(on ? days.filter((x) => x !== i) : [...days, i])}
                className={cn("rounded-lg border px-3 py-1.5 text-xs font-medium", on ? "border-brand-600 bg-brand-50 text-brand-800" : "border-zinc-200 text-zinc-500 hover:bg-zinc-50")}
              >
                {d}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <Checkbox name="enabled" defaultChecked={profile?.enabled ?? true} label="Write posts for this person every posting day" />
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          Save profile
        </Button>
      </div>
    </form>
  );
}
