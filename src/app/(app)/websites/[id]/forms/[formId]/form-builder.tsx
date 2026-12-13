"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Copy, GripVertical, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import type { CrmForm, FieldType, FormField, FormSettings, TurnstileMode } from "@/lib/types";
import { FIELD_MAPPINGS, FIELD_TYPES } from "@/lib/forms";
import { cn, randomId, slugify } from "@/lib/utils";
import { deleteForm, duplicateForm, saveForm } from "@/app/(app)/actions/websites";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Badge, Card, CardHeader } from "@/components/ui/misc";
import { CopyButton } from "../../../website-dialogs";

type Tab = "fields" | "settings" | "integrate";

export function FormBuilder({
  form,
  websiteName,
  apiBase,
  turnstileConfigured,
}: {
  form: CrmForm;
  websiteName: string;
  apiBase: string;
  turnstileConfigured: boolean;
}) {
  const [name, setName] = useState(form.name);
  const [description, setDescription] = useState(form.description ?? "");
  const [active, setActive] = useState(form.is_active);
  const [fields, setFields] = useState<FormField[]>(form.fields);
  const [settings, setSettings] = useState<FormSettings>(form.settings ?? {});
  const [selected, setSelected] = useState<string | null>(form.fields[0]?.id ?? null);
  const [tab, setTab] = useState<Tab>("fields");
  const [menu, setMenu] = useState(false);
  const [saving, startSave] = useTransition();
  const [, startOther] = useTransition();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const dndId = useId();

  function update(id: string, patch: Partial<FormField>) {
    setFields((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }

  function addField(type: FieldType) {
    const id = randomId("f_");
    const label = FIELD_TYPES.find((t) => t.value === type)?.label ?? "Field";
    let key = slugify(label);
    let i = 2;
    while (fields.some((f) => f.key === key)) key = `${slugify(label)}_${i++}`;
    const field: FormField = {
      id,
      key,
      label,
      type,
      required: false,
      options: ["select", "radio", "checkbox"].includes(type) ? ["Option 1", "Option 2"] : undefined,
      mapTo: null,
    };
    setFields((fs) => [...fs, field]);
    setSelected(id);
  }

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    setFields((fs) => {
      const from = fs.findIndex((f) => f.id === e.active.id);
      const to = fs.findIndex((f) => f.id === e.over!.id);
      return arrayMove(fs, from, to);
    });
  }

  function save() {
    startSave(async () => {
      const res = await saveForm(form.id, { name, description, is_active: active, fields, settings });
      if (res.ok) toast.success(res.message);
      else toast.error(res.error);
    });
  }

  const current = fields.find((f) => f.id === selected);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1 text-xl font-semibold tracking-tight hover:border-zinc-200 focus:border-zinc-300 focus:bg-white focus:outline-none"
        />
        <Badge tone="zinc">{websiteName}</Badge>
        <label className="flex items-center gap-2 text-sm text-zinc-600">
          <button
            type="button"
            role="switch"
            aria-checked={active}
            onClick={() => setActive((v) => !v)}
            className={cn("relative h-5 w-9 rounded-full transition", active ? "bg-emerald-500" : "bg-zinc-300")}
          >
            <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow transition", active ? "left-4.5" : "left-0.5")} />
          </button>
          {active ? "Live" : "Off"}
        </label>
        <div className="relative">
          <Button variant="secondary" size="icon" onClick={() => setMenu((v) => !v)} aria-label="More">
            <MoreHorizontal className="size-4" />
          </Button>
          {menu && (
            <div className="absolute right-0 z-10 mt-1 w-44 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg" onMouseLeave={() => setMenu(false)}>
              <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-zinc-50" onClick={() => startOther(() => duplicateForm(form.id))}>
                <Copy className="size-4" /> Duplicate
              </button>
              <button
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                onClick={() => confirm("Delete this form? Existing leads are kept.") && startOther(() => deleteForm(form.id))}
              >
                <Trash2 className="size-4" /> Delete
              </button>
            </div>
          )}
        </div>
        <Button onClick={save} loading={saving}>
          Save form
        </Button>
      </div>

      <div className="mb-5 flex gap-1 border-b border-zinc-200">
        {(["fields", "settings", "integrate"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              "-mb-px border-b-2 px-3 pb-2.5 text-sm font-medium capitalize transition",
              tab === t ? "border-brand-600 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800",
            )}
          >
            {t === "integrate" ? "Integrate" : t}
          </button>
        ))}
      </div>

      {tab === "fields" && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <Card>
              <CardHeader title="Fields" description="Drag to reorder. Click a field to edit it." />
              <div className="p-3">
                <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                  <SortableContext items={fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
                    <ul className="space-y-1.5">
                      {fields.map((f) => (
                        <SortableField
                          key={f.id}
                          field={f}
                          active={f.id === selected}
                          onClick={() => setSelected(f.id)}
                          onRemove={() => {
                            setFields((fs) => fs.filter((x) => x.id !== f.id));
                            if (selected === f.id) setSelected(null);
                          }}
                        />
                      ))}
                    </ul>
                  </SortableContext>
                </DndContext>
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-zinc-100 pt-3">
                  {FIELD_TYPES.map((t) => (
                    <button
                      key={t.value}
                      onClick={() => addField(t.value)}
                      className="inline-flex items-center gap-1 rounded-md border border-dashed border-zinc-300 px-2 py-1 text-xs text-zinc-600 hover:border-brand-500 hover:text-brand-700"
                    >
                      <Plus className="size-3" /> {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </Card>

            {current && (
              <Card>
                <CardHeader title={`Edit “${current.label}”`} />
                <div className="grid gap-4 p-5 sm:grid-cols-2">
                  <Field label="Label">
                    <Input value={current.label} onChange={(e) => update(current.id, { label: e.target.value })} />
                  </Field>
                  <Field label="Key (API field name)" hint="Your website sends this name.">
                    <Input
                      value={current.key}
                      className="font-mono text-xs"
                      onChange={(e) => update(current.id, { key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })}
                    />
                  </Field>
                  <Field label="Type">
                    <Select
                      value={current.type}
                      onChange={(e) => {
                        const type = e.target.value as FieldType;
                        update(current.id, {
                          type,
                          options: ["select", "radio", "checkbox"].includes(type) ? current.options ?? ["Option 1"] : undefined,
                        });
                      }}
                    >
                      {FIELD_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Save to lead as" hint="Fills the lead's main columns.">
                    <Select
                      value={current.mapTo ?? ""}
                      onChange={(e) => update(current.id, { mapTo: (e.target.value || null) as FormField["mapTo"] })}
                    >
                      <option value="">Only keep in submission data</option>
                      {FIELD_MAPPINGS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {current.type !== "hidden" && current.type !== "checkbox" && (
                    <Field label="Placeholder" className="sm:col-span-2">
                      <Input value={current.placeholder ?? ""} onChange={(e) => update(current.id, { placeholder: e.target.value })} />
                    </Field>
                  )}
                  {["select", "radio", "checkbox"].includes(current.type) && (
                    <Field
                      label="Options (one per line)"
                      className="sm:col-span-2"
                      hint={current.type === "checkbox" ? "Leave empty for a single yes/no checkbox." : undefined}
                    >
                      <Textarea
                        value={(current.options ?? []).join("\n")}
                        onChange={(e) => update(current.id, { options: e.target.value.split("\n") })}
                        onBlur={(e) =>
                          update(current.id, {
                            options: e.target.value
                              .split("\n")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                      />
                    </Field>
                  )}
                  <Checkbox
                    label="Required"
                    checked={current.required}
                    onChange={(e) => update(current.id, { required: e.target.checked })}
                  />
                </div>
              </Card>
            )}
          </div>

          <div className="lg:sticky lg:top-20 lg:self-start">
            <Card>
              <CardHeader title="Preview" description="Roughly how the form looks with default styling." />
              <div className="p-5">
                <FormPreview name={name} description={description} fields={fields} />
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "settings" && (
        <Card className="max-w-2xl">
          <div className="grid gap-5 p-5">
            <Field label="Internal description">
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Where this form lives, e.g. pricing page footer" />
            </Field>
            <Field label="Success message" hint="Returned by the API and shown on the default thank-you page.">
              <Input value={settings.successMessage ?? ""} onChange={(e) => setSettings({ ...settings, successMessage: e.target.value })} />
            </Field>
            <Field label="Redirect URL after a plain HTML submit" hint="Optional. For example https://acme.com/thank-you">
              <Input
                type="url"
                value={settings.redirectUrl ?? ""}
                onChange={(e) => setSettings({ ...settings, redirectUrl: e.target.value })}
              />
            </Field>
            <Field label="Email these people on every submission" hint="Comma separated. Uses Resend credits.">
              <Input
                defaultValue={(settings.notifyEmails ?? []).join(", ")}
                onBlur={(e) =>
                  setSettings({
                    ...settings,
                    notifyEmails: e.target.value
                      .split(/[,\s]+/)
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
              />
            </Field>
            <Field label="Tags added to every lead" hint="Comma separated, e.g. pricing, enterprise">
              <Input
                defaultValue={(settings.defaultTags ?? []).join(", ")}
                onBlur={(e) =>
                  setSettings({
                    ...settings,
                    defaultTags: e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
              />
            </Field>
            <div className="grid gap-3 rounded-lg border border-zinc-200 p-4">
              <div>
                <p className="text-sm font-medium text-zinc-900">Bot protection (Cloudflare Turnstile)</p>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Your website sends a Turnstile token as <code className="font-mono">turnstile_token</code> (or the widget&apos;s{" "}
                  <code className="font-mono">cf-turnstile-response</code>). The CRM checks it with Cloudflare and only accepts tokens issued on
                  this website&apos;s allowed domains. Submissions with an API key skip the check.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Mode">
                  <Select
                    value={settings.turnstile?.mode ?? "off"}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        turnstile: { action: settings.turnstile?.action, mode: e.target.value as TurnstileMode },
                      })
                    }
                  >
                    <option value="off">Off</option>
                    <option value="log">Log only: record the result, never block</option>
                    <option value="enforce">Enforce: reject failed or missing tokens</option>
                  </Select>
                </Field>
                <Field label="Expected action" hint="Optional. Must match the widget's data-action, e.g. contact">
                  <Input
                    value={settings.turnstile?.action ?? ""}
                    placeholder="contact"
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        turnstile: { mode: settings.turnstile?.mode ?? "off", action: e.target.value.trim() || undefined },
                      })
                    }
                  />
                </Field>
              </div>
              {settings.turnstile && settings.turnstile.mode !== "off" && !turnstileConfigured && (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  TURNSTILE_SECRET_KEY isn&apos;t set on the server, so nothing is checked yet. Leads are saved and marked
                  &ldquo;not_configured&rdquo;. Add the secret key in your hosting environment variables and redeploy.
                </p>
              )}
            </div>
            <p className="text-xs text-zinc-500">Remember to save the form after changing settings.</p>
          </div>
        </Card>
      )}

      {tab === "integrate" && <Integrate formId={form.id} fields={fields} apiBase={apiBase} />}
    </div>
  );
}

function SortableField({ field, active, onClick, onRemove }: { field: FormField; active: boolean; onClick: () => void; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: field.id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "group flex items-center gap-2 rounded-lg border bg-white px-2 py-2 transition",
        active ? "border-brand-500 ring-3 ring-brand-500/10" : "border-zinc-200 hover:border-zinc-300",
        isDragging && "z-10 shadow-lg",
      )}
    >
      <button {...attributes} {...listeners} className="cursor-grab text-zinc-300 hover:text-zinc-500 active:cursor-grabbing" aria-label="Drag">
        <GripVertical className="size-4" />
      </button>
      <button onClick={onClick} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <span className="truncate text-sm font-medium">{field.label}</span>
        {field.required && <span className="text-red-500">*</span>}
        <code className="truncate text-[11px] text-zinc-400">{field.key}</code>
      </button>
      {field.mapTo && <Badge tone="brand">{FIELD_MAPPINGS.find((m) => m.value === field.mapTo)?.label}</Badge>}
      <Badge>{FIELD_TYPES.find((t) => t.value === field.type)?.label}</Badge>
      <button onClick={onRemove} className="rounded p-1 text-zinc-300 opacity-0 group-hover:opacity-100 hover:text-red-600" aria-label="Remove field">
        <Trash2 className="size-3.5" />
      </button>
    </li>
  );
}

function FormPreview({ name, description, fields }: { name: string; description: string; fields: FormField[] }) {
  return (
    <div className="space-y-4 rounded-xl border border-zinc-100 bg-zinc-50/50 p-5">
      <div>
        <p className="font-semibold">{name}</p>
        {description && <p className="text-xs text-zinc-500">{description}</p>}
      </div>
      {fields
        .filter((f) => f.type !== "hidden")
        .map((f) => (
          <div key={f.id}>
            {f.type !== "checkbox" || f.options?.length ? (
              <label className="mb-1.5 block text-xs font-medium text-zinc-700">
                {f.label} {f.required && <span className="text-red-500">*</span>}
              </label>
            ) : null}
            {f.type === "textarea" ? (
              <Textarea placeholder={f.placeholder} disabled />
            ) : f.type === "select" ? (
              <Select disabled>
                <option>{f.placeholder || "Choose…"}</option>
              </Select>
            ) : f.type === "radio" || (f.type === "checkbox" && f.options?.length) ? (
              <div className="flex flex-wrap gap-3">
                {(f.options ?? []).map((o) => (
                  <label key={o} className="flex items-center gap-1.5 text-sm text-zinc-600">
                    <input type={f.type === "radio" ? "radio" : "checkbox"} disabled /> {o}
                  </label>
                ))}
              </div>
            ) : f.type === "checkbox" ? (
              <label className="flex items-center gap-2 text-sm text-zinc-700">
                <input type="checkbox" disabled /> {f.label} {f.required && <span className="text-red-500">*</span>}
              </label>
            ) : (
              <Input type={f.type === "phone" ? "tel" : f.type} placeholder={f.placeholder} disabled />
            )}
          </div>
        ))}
      <Button disabled className="w-full justify-center">
        Submit
      </Button>
    </div>
  );
}

function Snippet({ title, code, hint }: { title: string; code: string; hint?: string }) {
  return (
    <Card>
      <CardHeader title={title} description={hint} action={<CopyButton value={code} />} />
      <pre className="scroll-thin overflow-x-auto rounded-b-xl bg-zinc-950 p-4 font-mono text-[12px] leading-relaxed text-zinc-100">{code}</pre>
    </Card>
  );
}

function Integrate({ formId, fields, apiBase }: { formId: string; fields: FormField[]; apiBase: string }) {
  const submitUrl = `${apiBase}/forms/${formId}/submit`;
  const example = useMemo(() => {
    const obj: Record<string, unknown> = {};
    for (const f of fields) {
      obj[f.key] =
        f.type === "email"
          ? "jane@example.com"
          : f.type === "phone"
            ? "+1 555 010 0200"
            : f.type === "number"
              ? 10
              : f.type === "checkbox"
                ? f.options?.length
                  ? [f.options[0]]
                  : true
                : f.options?.[0] ?? (f.type === "url" ? "https://example.com" : f.type === "date" ? "2026-01-31" : f.label);
    }
    return obj;
  }, [fields]);

  const htmlInputs = fields
    .map((f) => {
      const req = f.required ? " required" : "";
      if (f.type === "textarea") return `  <label>${f.label}\n    <textarea name="${f.key}"${req}></textarea>\n  </label>`;
      if (f.type === "select")
        return `  <label>${f.label}\n    <select name="${f.key}"${req}>\n${(f.options ?? []).map((o) => `      <option>${o}</option>`).join("\n")}\n    </select>\n  </label>`;
      if (f.type === "radio")
        return (f.options ?? []).map((o) => `  <label><input type="radio" name="${f.key}" value="${o}"${req}> ${o}</label>`).join("\n");
      if (f.type === "checkbox" && f.options?.length)
        return (f.options ?? []).map((o) => `  <label><input type="checkbox" name="${f.key}[]" value="${o}"> ${o}</label>`).join("\n");
      if (f.type === "checkbox") return `  <label><input type="checkbox" name="${f.key}"${req}> ${f.label}</label>`;
      if (f.type === "hidden") return `  <input type="hidden" name="${f.key}" value="">`;
      const type = f.type === "phone" ? "tel" : f.type;
      return `  <label>${f.label}\n    <input type="${type}" name="${f.key}"${req}>\n  </label>`;
    })
    .join("\n");

  const html = `<form action="${submitUrl}" method="POST">
${htmlInputs}
  <!-- spam trap: keep hidden and empty -->
  <input type="text" name="_hp" tabindex="-1" autocomplete="off" style="display:none">
  <button type="submit">Send</button>
</form>`;

  const js = `const res = await fetch("${submitUrl}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
${Object.entries(example)
  .map(([k, v]) => `    ${k}: ${JSON.stringify(v)},`)
  .join("\n")}
    // optional tracking
    utm_source: new URLSearchParams(location.search).get("utm_source"),
    page_url: location.href,
  }),
});
const result = await res.json();
// 201 { ok: true, id, message }
// 422 { ok: false, error, fields: { [key]: message } }`;

  const curl = `curl -X POST "${submitUrl}" \\
  -H "Content-Type: application/json" \\
  -H "X-Api-Key: $CRM_SECRET_KEY" \\
  -d '${JSON.stringify(example)}'`;

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <div className="space-y-6">
        <Card className="p-5">
          <p className="text-xs font-medium text-zinc-500">Submit endpoint</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 truncate rounded-lg bg-zinc-100 px-3 py-2 font-mono text-xs">POST {submitUrl}</code>
            <CopyButton value={submitUrl} />
          </div>
          <p className="mt-3 text-xs text-zinc-500">
            Accepts JSON, <code>application/x-www-form-urlencoded</code> and <code>multipart/form-data</code>. Browser requests must come from an
            allowed origin. Server requests can send the website&apos;s secret key in <code>X-Api-Key</code> instead. Field definitions:{" "}
            <code>GET {apiBase}/forms/{formId}</code>
          </p>
        </Card>
        <Snippet title="Plain HTML" hint="Works with no JavaScript. Shows a thank-you page or redirects." code={html} />
      </div>
      <div className="space-y-6">
        <Snippet title="JavaScript (fetch)" hint="For React, Next.js, Vue, or custom forms." code={js} />
        <Snippet title="Server-side (cURL)" hint="Use the secret key only from your backend." code={curl} />
      </div>
    </div>
  );
}
