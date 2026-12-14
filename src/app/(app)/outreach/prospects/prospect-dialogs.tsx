"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Plus } from "lucide-react";
import { toast } from "sonner";
import type { OutreachStage, Profile, Role } from "@/lib/types";
import { COLUMN_LABEL, guessColumn, parseCsv, type ProspectColumn } from "@/lib/csv";
import { createProspect, importProspects } from "../../actions/outreach";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";

const splitList = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

function OwnerSelect({ me, assignable, name = "owner_id" }: { me: { id: string; role: Role }; assignable: Profile[]; name?: string }) {
  if (me.role === "rep") return null;
  return (
    <Field label="Owner">
      <Select name={name} defaultValue={me.id}>
        {assignable.map((p) => (
          <option key={p.id} value={p.id}>
            {p.full_name || p.email}
            {p.id === me.id ? " (me)" : ""}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function NewProspectButton({
  me,
  stages,
  assignable,
}: {
  me: { id: string; role: Role };
  stages: OutreachStage[];
  assignable: Profile[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="size-4" /> New prospect
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New prospect" description="Someone you're reaching out to on LinkedIn or elsewhere." className="max-w-2xl">
        <form
          className="grid gap-4 sm:grid-cols-2"
          action={(fd) =>
            start(async () => {
              const res = await createProspect({
                full_name: String(fd.get("full_name") ?? ""),
                linkedin: String(fd.get("linkedin") ?? ""),
                headline: String(fd.get("headline") ?? ""),
                company: String(fd.get("company") ?? ""),
                location: String(fd.get("location") ?? ""),
                emails: splitList(fd.get("emails")),
                phones: splitList(fd.get("phones")),
                socials: splitList(fd.get("socials")),
                notes: String(fd.get("notes") ?? ""),
                owner_id: (fd.get("owner_id") as string) || null,
                stage_id: (fd.get("stage_id") as string) || null,
                next_follow_up_at: fd.get("next_follow_up_at") ? new Date(String(fd.get("next_follow_up_at"))).toISOString() : null,
              });
              if (!res.ok) return void toast.error(res.error);
              setOpen(false);
              router.push(`/outreach/prospects/${res.data!.id}`);
            })
          }
        >
          <Field label="Full name">
            <Input name="full_name" autoFocus />
          </Field>
          <Field label="LinkedIn profile" hint="Paste the profile URL or the username">
            <Input name="linkedin" placeholder="linkedin.com/in/jane-doe" />
          </Field>
          <Field label="Title / headline">
            <Input name="headline" placeholder="Head of Growth" />
          </Field>
          <Field label="Company">
            <Input name="company" />
          </Field>
          <Field label="Emails" hint="One per line or comma separated">
            <Textarea name="emails" rows={2} />
          </Field>
          <Field label="Phone numbers" hint="One per line or comma separated">
            <Textarea name="phones" rows={2} />
          </Field>
          <Field label="Other social links" className="sm:col-span-2" hint="X, Instagram, website… one per line">
            <Textarea name="socials" rows={2} />
          </Field>
          <Field label="Location">
            <Input name="location" />
          </Field>
          <Field label="Stage">
            <Select name="stage_id" defaultValue={stages.find((s) => s.kind === "open")?.id}>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <OwnerSelect me={me} assignable={assignable} />
          <Field label="Next follow-up">
            <Input name="next_follow_up_at" type="date" />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <Textarea name="notes" rows={3} />
          </Field>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              Add prospect
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

type Row = Record<string, unknown>;

function buildRows(data: string[][], mapping: ProspectColumn[]): Row[] {
  return data.map((cells) => {
    const r: { full_name?: string; first?: string; last?: string; linkedin?: string; emails: string[]; phones: string[]; socials: string[]; tags: string[]; [k: string]: unknown } = {
      emails: [],
      phones: [],
      socials: [],
      tags: [],
    };
    mapping.forEach((col, i) => {
      const v = (cells[i] ?? "").trim();
      if (!col || !v) return;
      if (col === "email") r.emails.push(...v.split(/[\s,;]+/).filter(Boolean));
      else if (col === "phone") r.phones.push(...v.split(/[,;]+/).map((s) => s.trim()).filter(Boolean));
      else if (col === "social") r.socials.push(...v.split(/\s+/).filter(Boolean));
      else if (col === "tags") r.tags.push(...v.split(/[,;]+/).map((s) => s.trim()).filter(Boolean));
      else if (col === "first_name") r.first = v;
      else if (col === "last_name") r.last = v;
      else r[col] = r[col] ? `${r[col]} ${v}` : v;
    });
    const full_name = (r.full_name as string | undefined) || [r.first, r.last].filter(Boolean).join(" ");
    return {
      full_name,
      linkedin: r.linkedin,
      headline: r.headline,
      company: r.company,
      location: r.location,
      notes: r.notes,
      emails: r.emails.slice(0, 10),
      phones: r.phones.slice(0, 10),
      socials: r.socials.slice(0, 15),
      tags: r.tags.slice(0, 20),
    };
  });
}

export function ImportProspectsButton({
  me,
  stages,
  assignable,
}: {
  me: { id: string; role: Role };
  stages: OutreachStage[];
  assignable: Profile[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [headers, setHeaders] = useState<string[]>([]);
  const [data, setData] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ProspectColumn[]>([]);
  const [fileName, setFileName] = useState("");
  const [owner, setOwner] = useState(me.id);
  const [stage, setStage] = useState(stages.find((s) => s.kind === "open")?.id ?? "");
  const [pending, start] = useTransition();
  const [progress, setProgress] = useState("");

  const rows = useMemo(() => buildRows(data, mapping), [data, mapping]);
  const usable = rows.filter((r) => r.full_name || r.linkedin).length;

  function reset() {
    setHeaders([]);
    setData([]);
    setMapping([]);
    setFileName("");
    setProgress("");
  }

  async function onFile(file: File) {
    if (file.size > 10 * 1024 * 1024) return void toast.error("That file is over 10 MB.");
    const parsed = parseCsv(await file.text());
    if (parsed.length < 2) return void toast.error("The file needs a header row and at least one prospect.");
    if (parsed.length > 5001) return void toast.error("Import up to 5,000 prospects at a time.");
    setFileName(file.name);
    setHeaders(parsed[0]);
    setData(parsed.slice(1));
    setMapping(parsed[0].map(guessColumn));
  }

  function runImport() {
    start(async () => {
      const toSend = rows.filter((r) => r.full_name || r.linkedin);
      let imported = 0;
      let duplicates = 0;
      let invalid = rows.length - toSend.length;
      for (let i = 0; i < toSend.length; i += 500) {
        setProgress(`Importing ${Math.min(i + 500, toSend.length)} of ${toSend.length}…`);
        const res = await importProspects(toSend.slice(i, i + 500), { ownerId: owner, stageId: stage || null });
        if (!res.ok) {
          toast.error(res.error);
          setProgress("");
          return;
        }
        imported += res.data!.imported;
        duplicates += res.data!.duplicates;
        invalid += res.data!.invalid;
      }
      toast.success(
        `Imported ${imported} prospect${imported === 1 ? "" : "s"}` +
          (duplicates ? `, skipped ${duplicates} already in the CRM` : "") +
          (invalid ? `, ${invalid} without a name or LinkedIn` : ""),
      );
      setOpen(false);
      reset();
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <FileUp className="size-4" /> Import CSV
      </Button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          reset();
        }}
        title="Import prospects"
        description="Upload a CSV, for example an export from Sales Navigator, Apollo or a spreadsheet. Each row needs a name or a LinkedIn profile."
        className="max-w-2xl"
        footer={
          headers.length > 0 ? (
            <>
              <span className="mr-auto self-center text-xs text-zinc-500">{progress || `${usable} of ${rows.length} rows ready`}</span>
              <Button variant="secondary" onClick={reset} disabled={pending}>
                Choose another file
              </Button>
              <Button onClick={runImport} loading={pending} disabled={!usable}>
                Import {usable}
              </Button>
            </>
          ) : undefined
        }
      >
        {headers.length === 0 ? (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-zinc-200 px-6 py-10 text-center hover:border-brand-300 hover:bg-brand-50/30">
            <FileUp className="size-6 text-zinc-400" />
            <span className="text-sm font-medium text-zinc-800">Choose a CSV file</span>
            <span className="text-xs text-zinc-500">Columns like Name, LinkedIn URL, Email, Phone, Company, Title are detected automatically.</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
                e.target.value = "";
              }}
            />
          </label>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-zinc-500">
              <span className="font-medium text-zinc-700">{fileName}</span>: check what each column holds. LinkedIn profiles already in the CRM are skipped.
            </p>
            <div className="scroll-thin max-h-72 overflow-y-auto rounded-lg border border-zinc-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-zinc-50 text-zinc-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Column in your file</th>
                    <th className="px-3 py-2 font-medium">Example</th>
                    <th className="px-3 py-2 font-medium">Import as</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {headers.map((h, i) => (
                    <tr key={`${h}-${i}`}>
                      <td className="px-3 py-1.5 font-medium text-zinc-800">{h || `Column ${i + 1}`}</td>
                      <td className="max-w-48 truncate px-3 py-1.5 text-zinc-500">{data.find((r) => r[i]?.trim())?.[i] ?? ""}</td>
                      <td className="px-3 py-1.5">
                        <Select
                          className="h-7 text-xs"
                          value={mapping[i] ?? ""}
                          onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? (e.target.value as ProspectColumn) : m)))}
                        >
                          <option value="">Don&apos;t import</option>
                          {Object.entries(COLUMN_LABEL).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </Select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Start in stage">
                <Select value={stage} onChange={(e) => setStage(e.target.value)}>
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
              {me.role !== "rep" && (
                <Field label="Owner">
                  <Select value={owner} onChange={(e) => setOwner(e.target.value)}>
                    {assignable.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name || p.email}
                        {p.id === me.id ? " (me)" : ""}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
