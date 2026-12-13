import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashApiKey } from "@/lib/auth/crypto";
import { leadAssignedEmail, newSubmissionEmail, sendEmail } from "@/lib/email";
import type { CrmForm, FormField } from "@/lib/types";

export interface LoadedForm {
  form: CrmForm;
  website: { id: string; name: string; allowed_origins: string[]; auto_assign: boolean; is_active: boolean; secret_key_hash: string | null };
}

export async function loadForm(formId: string): Promise<LoadedForm | null> {
  if (!/^[0-9a-f-]{36}$/i.test(formId)) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("forms")
    .select("*, website:websites(id, name, allowed_origins, auto_assign, is_active, secret_key_hash)")
    .eq("id", formId)
    .maybeSingle();
  if (!data || !data.website) return null;
  const { website, ...form } = data as CrmForm & { website: LoadedForm["website"] };
  return { form: { ...form, fields: (form.fields ?? []) as FormField[], settings: form.settings ?? {} }, website };
}

function normalizeOrigin(o: string) {
  try {
    const u = new URL(o.includes("://") ? o : `https://${o}`);
    return `${u.protocol}//${u.host}`.toLowerCase();
  } catch {
    return o.toLowerCase();
  }
}

/** Returns the value for Access-Control-Allow-Origin, or null if this origin may not submit. */
export function allowedOrigin(website: LoadedForm["website"], origin: string | null): string | null {
  if (!website.allowed_origins?.length) return origin ?? "*";
  if (!origin) return null;
  const o = normalizeOrigin(origin);
  return website.allowed_origins.some((a) => normalizeOrigin(a) === o) ? origin : null;
}

export function apiKeyMatches(website: LoadedForm["website"], key: string | null) {
  return Boolean(key && website.secret_key_hash && hashApiKey(key) === website.secret_key_hash);
}

export function ipHash(ip: string) {
  return createHash("sha256").update(`ip:${ip}:${process.env.AUTH_SECRET ?? ""}`).digest("hex").slice(0, 32);
}

/** Simple DB-backed rate limit: max submissions per IP per website in 10 minutes. */
export async function isRateLimited(websiteId: string, ip: string, max = 15) {
  const admin = createAdminClient();
  const { count } = await admin
    .from("leads")
    .select("id", { count: "exact", head: true })
    .eq("website_id", websiteId)
    .eq("meta->>ip_hash", ipHash(ip))
    .gte("created_at", new Date(Date.now() - 10 * 60 * 1000).toISOString());
  return (count ?? 0) >= max;
}

/** Emails and in-app notifications after a lead is created. Runs after the response is sent. */
export async function notifyNewLead(opts: {
  leadId: string;
  leadName: string;
  assignedTo: string | null;
  loaded: LoadedForm;
  data: Record<string, unknown>;
}) {
  const admin = createAdminClient();
  const { form, website } = opts.loaded;

  if (opts.assignedTo) {
    const { data: rep } = await admin.from("profiles").select("email, email_notifications").eq("id", opts.assignedTo).maybeSingle();
    if (rep?.email_notifications) {
      await sendEmail({ to: rep.email, ...leadAssignedEmail({ leadName: opts.leadName, website: website.name, leadId: opts.leadId }) });
    }
  } else {
    // Unassigned: tell admins, and managers who cover this website, in-app.
    const { data: people } = await admin
      .from("profiles")
      .select("id, role, all_websites, website_members(website_id)")
      .in("role", ["admin", "manager"])
      .eq("is_active", true);
    const recipients = (people ?? []).filter(
      (p: { role: string; all_websites: boolean; website_members: { website_id: string }[] }) =>
        p.role === "admin" || p.all_websites || p.website_members?.some((m) => m.website_id === website.id),
    );
    if (recipients.length) {
      await admin.from("notifications").insert(
        recipients.map((p: { id: string }) => ({
          user_id: p.id,
          title: `New lead from ${website.name}`,
          body: `${opts.leadName} · ${form.name}`,
          link: `/leads/${opts.leadId}`,
        })),
      );
    }
  }

  const notify = form.settings.notifyEmails?.filter(Boolean) ?? [];
  if (notify.length) {
    const labels = new Map(form.fields.map((f) => [f.key, f.label]));
    const fields = Object.entries(opts.data).map(([k, v]) => [labels.get(k) ?? k, Array.isArray(v) ? v.join(", ") : String(v)] as [string, string]);
    await sendEmail({
      to: notify,
      ...newSubmissionEmail({ leadName: opts.leadName, formName: form.name, website: website.name, leadId: opts.leadId, fields }),
    });
  }
}
