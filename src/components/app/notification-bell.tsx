"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Bell, BellOff, CheckCheck, Volume2, VolumeX } from "lucide-react";
import type { Notification } from "@/lib/types";
import { cn } from "@/lib/utils";
import { playDing, unlockAudio } from "@/lib/ding";
import { markNotificationRead, markNotificationsRead } from "@/app/(app)/actions/notifications";
import { Time } from "@/components/ui/time";

const POLL_MS = 15_000;
const SOUND_KEY = "crm:notification-sound";

export function NotificationBell({ initial }: { initial: Notification[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [unread, setUnread] = useState(() => initial.filter((n) => !n.read_at).length);
  const [open, setOpen] = useState(false);
  const [sound, setSound] = useState(true);
  const known = useRef(new Set(initial.map((n) => n.id)));
  const soundRef = useRef(true);
  const boxRef = useRef<HTMLDivElement>(null);

  // Sound preference (per browser).
  useEffect(() => {
    const on = localStorage.getItem(SOUND_KEY) !== "off";
    soundRef.current = on;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading a browser-only preference after mount
    setSound(on);
  }, []);

  // Browsers block audio until the user interacts with the page once.
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const poll = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok || !res.headers.get("content-type")?.includes("application/json")) return;
      const data = (await res.json()) as { items: Notification[]; unread: number };
      const fresh = data.items.filter((n) => !n.read_at && !known.current.has(n.id));
      data.items.forEach((n) => known.current.add(n.id));
      setItems(data.items);
      setUnread(data.unread);
      if (fresh.length) {
        if (soundRef.current) playDing();
        const first = fresh[0];
        toast(first.title, {
          description: fresh.length > 1 ? `${first.body ?? ""} (+${fresh.length - 1} more)` : (first.body ?? undefined),
          action: first.link ? { label: "Open", onClick: () => router.push(first.link!) } : undefined,
        });
      }
    } catch {
      // offline or signed out: try again next time
    }
  }, [router]);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void poll();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && void poll();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [poll]);

  function toggleSound() {
    const next = !sound;
    setSound(next);
    soundRef.current = next;
    localStorage.setItem(SOUND_KEY, next ? "on" : "off");
    if (next) playDing();
  }

  function readOne(n: Notification) {
    setOpen(false);
    if (n.read_at) return;
    const now = new Date().toISOString();
    setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read_at: now } : x)));
    setUnread((u) => Math.max(0, u - 1));
    void markNotificationRead(n.id);
  }

  function readAll() {
    const now = new Date().toISOString();
    setItems((list) => list.map((x) => (x.read_at ? x : { ...x, read_at: now })));
    setUnread(0);
    void markNotificationsRead();
  }

  return (
    <div ref={boxRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      >
        <Bell className="size-4.5" />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-red-500 px-1 text-center text-[10px] leading-4 font-semibold text-white ring-2 ring-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-[22rem] overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl">
          <div className="flex items-center gap-1 border-b border-zinc-100 px-4 py-2.5">
            <span className="flex-1 text-sm font-semibold">Notifications</span>
            <button
              onClick={toggleSound}
              className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
              title={sound ? "Sound on: click to mute" : "Sound off: click to turn on"}
              aria-label={sound ? "Mute notification sound" : "Turn notification sound on"}
            >
              {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
            </button>
            <button
              onClick={readAll}
              disabled={!unread}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40"
            >
              <CheckCheck className="size-3.5" /> Mark all read
            </button>
          </div>
          <div className="scroll-thin max-h-[26rem] overflow-y-auto">
            {items.length === 0 && (
              <p className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-zinc-500">
                <BellOff className="size-5 text-zinc-300" />
                You&apos;re all caught up.
              </p>
            )}
            {items.map((n) => (
              <Link
                key={n.id}
                href={n.link || "#"}
                onClick={() => readOne(n)}
                className={cn("flex gap-3 border-b border-zinc-50 px-4 py-3 hover:bg-zinc-50", !n.read_at && "bg-brand-50/40")}
              >
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-brand-600")} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-zinc-900">{n.title}</span>
                  {n.body && <span className="block truncate text-xs text-zinc-500">{n.body}</span>}
                  <Time value={n.created_at} mode="ago" className="mt-1 block text-[11px] text-zinc-400" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
