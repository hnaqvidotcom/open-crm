import { APP_NAME } from "@/lib/env";
import { cn } from "@/lib/utils";

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-brand-500 to-sky-500 shadow-sm shadow-brand-600/30">
        <svg viewBox="0 0 24 24" className="size-4.5 text-white" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path d="M4 7h10M4 12h16M4 17h7" />
        </svg>
      </span>
      {!compact && <span className="text-[15px] font-semibold tracking-tight text-zinc-900">{APP_NAME}</span>}
    </div>
  );
}
