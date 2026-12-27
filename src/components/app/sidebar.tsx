"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Columns3,
  CheckSquare,
  Gauge,
  PenLine,
  Send,
  Globe,
  KanbanSquare,
  LayoutDashboard,
  Menu,
  Settings,
  Target,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import type { Role } from "@/lib/types";
import { cn, ROLE_LABEL } from "@/lib/utils";
import { Logo } from "./logo";
import { Avatar } from "@/components/ui/misc";

type Me = { id: string; name: string; email: string; role: Role };

const NAV: { href: string; label: string; icon: React.ElementType; roles?: Role[]; badge?: "tasks" }[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/leads", label: "Leads", icon: UsersRound },
  { href: "/pipeline", label: "Pipeline", icon: KanbanSquare },
  { href: "/tasks", label: "Tasks", icon: CheckSquare, badge: "tasks" },
  { href: "/targets", label: "Targets", icon: Target },
  { href: "/websites", label: "Websites & forms", icon: Globe, roles: ["admin"] },
  { href: "/team", label: "Team", icon: Users, roles: ["admin", "manager"] },
  { href: "/settings", label: "Settings", icon: Settings },
];

const OUTREACH_NAV: { href: string; label: string; icon: React.ElementType }[] = [
  { href: "/outreach", label: "Overview", icon: Gauge },
  { href: "/outreach/prospects", label: "Prospects", icon: Send },
  { href: "/outreach/board", label: "Outreach board", icon: Columns3 },
  { href: "/outreach/content", label: "Content", icon: PenLine },
];

export function Sidebar({ me, badges }: { me: Me; badges: { tasks: number } }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5">
      {NAV.filter((n) => !n.roles || n.roles.includes(me.role)).map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const count = item.badge ? badges[item.badge] : 0;
        return (
          <NavLink key={item.href} href={item.href} label={item.label} icon={item.icon} active={active} count={count} onClick={() => setOpen(false)} />
        );
      })}
      <p className="mt-5 mb-1 px-2.5 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">Outreach</p>
      {OUTREACH_NAV.map((item) => {
        const active =
          item.href === "/outreach" ? pathname === "/outreach" : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return <NavLink key={item.href} href={item.href} label={item.label} icon={item.icon} active={active} onClick={() => setOpen(false)} />;
      })}
    </nav>
  );

  const footer = (
    <div className="flex items-center gap-2.5 rounded-xl border border-zinc-200/80 p-2.5">
      <Avatar name={me.name} id={me.id} size={30} />
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-zinc-900">{me.name || me.email}</p>
        <p className="text-[11px] text-zinc-500">{ROLE_LABEL[me.role]}</p>
      </div>
    </div>
  );

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="fixed top-3.5 left-3 z-30 rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-600 shadow-xs lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="size-4" />
      </button>

      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-6 border-r border-zinc-200/80 bg-white px-3 py-5 lg:flex">
        <Link href="/dashboard" className="px-2">
          <Logo />
        </Link>
        {nav}
        {footer}
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-zinc-900/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col gap-6 bg-white px-3 py-5 shadow-xl">
            <div className="flex items-center justify-between px-2">
              <Logo />
              <button onClick={() => setOpen(false)} className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100" aria-label="Close menu">
                <X className="size-4" />
              </button>
            </div>
            {nav}
            {footer}
          </aside>
        </div>
      )}
    </>
  );
}

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  count = 0,
  onClick,
}: {
  href: string;
  label: string;
  icon: React.ElementType;
  active: boolean;
  count?: number;
  onClick: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={cn(
        "group flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
        active ? "bg-zinc-100 text-zinc-900" : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900",
      )}
    >
      <Icon className={cn("size-4", active ? "text-brand-600" : "text-zinc-400 group-hover:text-zinc-600")} />
      <span className="flex-1">{label}</span>
      {count > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-[10px] leading-4 font-semibold text-white">{count}</span>}
    </Link>
  );
}
