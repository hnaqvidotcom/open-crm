import { AlertCircle, CheckCircle2 } from "lucide-react";

export function FormMessage({ error, message }: { error?: string; message?: string }) {
  if (!error && !message) return null;
  return error ? (
    <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-100" role="alert">
      <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
    </p>
  ) : (
    <p className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 ring-1 ring-emerald-100">
      <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> {message}
    </p>
  );
}

export function AuthHeading({ title, description }: { title: string; description?: React.ReactNode }) {
  return (
    <div className="mb-7">
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">{title}</h1>
      {description && <p className="mt-1.5 text-sm text-zinc-500">{description}</p>}
    </div>
  );
}
