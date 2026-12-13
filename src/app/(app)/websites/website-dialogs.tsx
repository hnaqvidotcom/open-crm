"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, KeyRound, Plus } from "lucide-react";
import { toast } from "sonner";
import { createWebsite, regenerateApiKey } from "../actions/websites";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
      {copied ? "Copied" : label}
    </Button>
  );
}

function ApiKeyReveal({ apiKey, onDone }: { apiKey: string; onDone: () => void }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-600">
        Copy this secret key now. It won&apos;t be shown again. Use it only from your servers, in the{" "}
        <code className="rounded bg-zinc-100 px-1 text-xs">X-Api-Key</code> header. Never put it in browser code.
      </p>
      <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2">
        <code className="flex-1 truncate font-mono text-xs">{apiKey}</code>
        <CopyButton value={apiKey} />
      </div>
      <div className="flex justify-end">
        <Button onClick={onDone}>Done</Button>
      </div>
    </div>
  );
}

export function NewWebsiteButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [created, setCreated] = useState<{ id: string; apiKey: string } | null>(null);

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="size-4" /> Add website
      </Button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          if (created) router.push(`/websites/${created.id}`);
          setCreated(null);
        }}
        title={created ? "Website created" : "Add a website"}
        description={created ? undefined : "We'll create a starter contact form for it."}
      >
        {created ? (
          <ApiKeyReveal
            apiKey={created.apiKey}
            onDone={() => {
              setOpen(false);
              router.push(`/websites/${created.id}`);
              setCreated(null);
            }}
          />
        ) : (
          <form
            className="space-y-4"
            action={(fd) =>
              start(async () => {
                const res = await createWebsite({
                  name: String(fd.get("name") ?? ""),
                  domain: String(fd.get("domain") ?? ""),
                  color: String(fd.get("color") ?? "#6366f1"),
                  allowed_origins: "",
                  auto_assign: fd.get("auto_assign") === "on",
                  is_active: true,
                });
                if (!res.ok) return void toast.error(res.error);
                setCreated(res.data!);
              })
            }
          >
            <Field label="Name" htmlFor="w-name">
              <Input id="w-name" name="name" required placeholder="Acme Solar" autoFocus />
            </Field>
            <Field label="Domain" htmlFor="w-domain" hint="Submissions are only accepted from this domain unless you add more origins later.">
              <Input id="w-domain" name="domain" placeholder="acmesolar.com" />
            </Field>
            <div className="flex items-end gap-4">
              <Field label="Color" htmlFor="w-color">
                <Input id="w-color" name="color" type="color" defaultValue="#6366f1" className="w-16 p-1" />
              </Field>
              <label className="mb-2 flex items-center gap-2 text-sm text-zinc-700">
                <input type="checkbox" name="auto_assign" className="size-4 accent-brand-600" />
                Auto-assign leads round-robin
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                Create website
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}

export function RegenerateKeyButton({ websiteId }: { websiteId: string }) {
  const [pending, start] = useTransition();
  const [key, setKey] = useState<string | null>(null);
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        loading={pending}
        onClick={() => {
          if (!confirm("Generate a new secret key? The old key stops working immediately.")) return;
          start(async () => {
            const res = await regenerateApiKey(websiteId);
            if (!res.ok) return void toast.error(res.error);
            setKey(res.data!.apiKey);
          });
        }}
      >
        <KeyRound className="size-3.5" /> Generate new key
      </Button>
      <Dialog open={!!key} onClose={() => setKey(null)} title="New secret key">
        {key && <ApiKeyReveal apiKey={key} onDone={() => setKey(null)} />}
      </Dialog>
    </>
  );
}
