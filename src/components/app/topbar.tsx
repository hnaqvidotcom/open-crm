"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Bell, LogOut, Search, Settings } from "lucide-react";
import type { Notification, Role } from "@/lib/types";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/app/(auth)/actions";
import { markNotificationsRead } from "@/app/(app)/actions/notifications";
import { Avatar } from "@/components/ui/misc";
import { Time } from "@/components/ui/time";

type Me = { id: string; name: string; email: string; role: Role };

function useOutside(onOutside: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onOutside]);
  return ref;
}

export function Topbar({ me, notifications }: { me: Me; notifications: Notification[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [openBell, setOpenBell] = useState(false);
  const [openUser, setOpenUser] = useState(false);
  const [, startTransition] = useTransition();
  const bellRef = useOutside(() => setOpenBell(false));
  const userRef = useOutside(() => setOpenUser(false));
  const unread = notifications.filter((n) => !n.read_at).length;

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-zinc-200/80 bg-white/80 px-4 pl-14 backdrop-blur sm:px-8 lg:pl-8">
      <form
        className="relative max-w-md flex-1"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(q.trim() ? `/leads?q=${encodeURIComponent(q.trim())}` : "/leads");
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search leads by name, email, company…"
          className="h-9 w-full rounded-lg border border-transparent bg-zinc-100/80 pr-3 pl-9 text-sm placeholder:text-zinc-400 focus:border-zinc-200 focus:bg-white focus:outline-none"
        />
      </form>

      <div className="ml-auto flex items-center gap-1">
        <div ref={bellRef} className="relative">
          <button
            onClick={() => {
              setOpenBell((v) => !v);
              if (!openBell && unread) startTransition(() => markNotificationsRead());
            }}
            className="relative rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
            aria-label="Notifications"
          >
            <Bell className="size-4.5" />
            {unread > 0 && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-red-500 ring-2 ring-white" />}
          </button>
          {openBell && (
            <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xl">
              <div className="border-b border-zinc-100 px-4 py-3 text-sm font-semibold">Notifications</div>
              <div className="scroll-thin max-h-96 overflow-y-auto">
                {notifications.length === 0 && <p className="px-4 py-8 text-center text-sm text-zinc-500">You&apos;re all caught up.</p>}
                {notifications.map((n) => (
                  <Link
                    key={n.id}
                    href={n.link || "#"}
                    onClick={() => setOpenBell(false)}
                    className={cn("block border-b border-zinc-50 px-4 py-3 hover:bg-zinc-50", !n.read_at && "bg-brand-50/40")}
                  >
                    <p className="text-sm font-medium text-zinc-900">{n.title}</p>
                    {n.body && <p className="truncate text-xs text-zinc-500">{n.body}</p>}
                    <Time value={n.created_at} mode="ago" className="mt-1 block text-[11px] text-zinc-400" />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        <div ref={userRef} className="relative">
          <button onClick={() => setOpenUser((v) => !v)} className="rounded-full p-0.5 hover:bg-zinc-100" aria-label="Account menu">
            <Avatar name={me.name} id={me.id} size={30} />
          </button>
          {openUser && (
            <div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1 shadow-xl">
              <div className="px-3 py-2">
                <p className="truncate text-sm font-medium">{me.name}</p>
                <p className="truncate text-xs text-zinc-500">{me.email}</p>
              </div>
              <Link href="/settings" onClick={() => setOpenUser(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50">
                <Settings className="size-4" /> Settings
              </Link>
              <form action={logoutAction}>
                <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50">
                  <LogOut className="size-4" /> Sign out
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
