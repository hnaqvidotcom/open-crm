import { APP_NAME } from "@/lib/env";
import { Logo } from "@/components/app/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-xs text-zinc-400">© {APP_NAME}. Internal use only.</p>
      </div>
      <div className="relative hidden overflow-hidden bg-zinc-950 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(99,102,241,0.45),transparent_45%),radial-gradient(circle_at_80%_70%,rgba(14,165,233,0.3),transparent_45%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:48px_48px]" />
        <div className="relative flex h-full flex-col justify-end p-14 text-white">
          <div className="mb-10 grid max-w-md grid-cols-3 gap-3">
            {["New", "Qualified", "Won"].map((s, i) => (
              <div key={s} className="rounded-xl border border-white/10 bg-white/5 p-3 backdrop-blur">
                <p className="text-[11px] text-white/60">{s}</p>
                <p className="mt-1 text-xl font-semibold">{[128, 46, 19][i]}</p>
              </div>
            ))}
          </div>
          <h2 className="max-w-md text-3xl font-semibold tracking-tight">Every lead from every website, in one pipeline.</h2>
          <p className="mt-3 max-w-md text-white/60">
            Capture form submissions, route them to the right rep and track every deal to close.
          </p>
        </div>
      </div>
    </div>
  );
}
