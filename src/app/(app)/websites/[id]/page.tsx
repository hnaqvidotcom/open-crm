import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronRight, FileText, Plus } from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getProfiles } from "@/lib/data";
import { appUrl } from "@/lib/env";
import type { Website } from "@/lib/types";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createForm } from "../../actions/websites";
import { RegenerateKeyButton } from "../website-dialogs";
import { FollowupSettings, MembersEditor, WebsiteSettingsForm } from "./website-settings";
import { Time } from "@/components/ui/time";

export const metadata: Metadata = { title: "Website" };

export default async function WebsitePage({ params }: PageProps<"/websites/[id]">) {
  await requireRole("admin");
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: website }, { data: forms }, { data: members }, profiles, { data: leadRows }] = await Promise.all([
    supabase.from("websites").select("*").eq("id", id).maybeSingle(),
    supabase.from("forms").select("id, name, is_active, updated_at, fields").eq("website_id", id).order("created_at"),
    supabase.from("website_members").select("user_id").eq("website_id", id),
    getProfiles(),
    supabase.from("leads").select("form_id").eq("website_id", id),
  ]);
  if (!website) notFound();
  const w = website as Website;
  const leadCount = (formId: string) => (leadRows ?? []).filter((l) => l.form_id === formId).length;

  return (
    <>
      <Link href="/websites" className="mb-3 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-800">
        <ArrowLeft className="size-3.5" /> All websites
      </Link>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            <span className="size-3 rounded-full" style={{ background: w.color }} />
            {w.name}
            {!w.is_active && <Badge tone="red">Paused</Badge>}
          </span>
        }
        description={w.domain || undefined}
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Forms"
              description="Each form gets its own endpoint. Fields you define are validated and saved on the lead."
              action={
                <form action={createForm.bind(null, w.id, "New form")}>
                  <SubmitButton size="sm">
                    <Plus className="size-3.5" /> New form
                  </SubmitButton>
                </form>
              }
            />
            {(forms ?? []).length === 0 ? (
              <EmptyState icon={<FileText className="size-5" />} title="No forms yet" />
            ) : (
              <ul className="divide-y divide-zinc-100">
                {(forms ?? []).map((f) => (
                  <li key={f.id}>
                    <Link href={`/websites/${w.id}/forms/${f.id}`} className="flex items-center gap-4 px-5 py-3.5 hover:bg-zinc-50">
                      <FileText className="size-4 text-zinc-400" />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-zinc-900">{f.name}</p>
                        <p className="text-xs text-zinc-500">
                          {(f.fields as unknown[]).length} fields · {leadCount(f.id)} leads · edited <Time value={f.updated_at} mode="ago" />
                        </p>
                      </div>
                      {f.is_active ? <Badge tone="green">Live</Badge> : <Badge>Off</Badge>}
                      <ChevronRight className="size-4 text-zinc-300" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="When a lead comes in" description="Confirmation email to the lead, and a Slack alert to your team." />
            <div className="p-5">
              <FollowupSettings website={w} slackReady={Boolean(process.env.SLACK_BOT_TOKEN)} defaultChannel={Boolean(process.env.SLACK_CHANNEL_ID)} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Settings" />
            <div className="p-5">
              <WebsiteSettingsForm website={w} />
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Who works this website" description="These people can see and be assigned its leads." />
            <div className="p-5">
              <MembersEditor
                websiteId={w.id}
                selected={(members ?? []).map((m) => m.user_id)}
                people={profiles
                  .filter((p) => p.is_active && p.role !== "admin")
                  .map((p) => ({ id: p.id, name: p.full_name || p.email, role: p.role, all: p.all_websites }))}
              />
            </div>
          </Card>

          <Card>
            <CardHeader title="Server-side API key" description="For posting leads from your backend, bypassing origin checks." />
            <div className="space-y-3 p-5">
              <div className="flex items-center gap-2">
                <Input readOnly value={w.secret_key_hint ? `crm_sk_••••••••••••${w.secret_key_hint}` : "No key"} className="font-mono text-xs" />
              </div>
              <RegenerateKeyButton websiteId={w.id} />
              <p className="text-xs text-zinc-500">
                Base URL: <code className="rounded bg-zinc-100 px-1">{appUrl()}/api/v1</code>
              </p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
