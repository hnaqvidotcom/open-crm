import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashApiKey } from "@/lib/auth/crypto";
import type { CrmForm, FormField } from "@/lib/types";

export interface LoadedForm {
  form: CrmForm;
  website: {
    id: string;
    name: string;
    domain: string | null;
    color: string;
    allowed_origins: string[];
    auto_assign: boolean;
    is_active: boolean;
    secret_key_hash: string | null;
    receipt_enabled: boolean;
    receipt_from: string | null;
    receipt_reply_to: string | null;
    booking_url: string | null;
    slack_channel: string | null;
  };
}

export async function loadForm(formId: string): Promise<LoadedForm | null> {
  if (!/^[0-9a-f-]{36}$/i.test(formId)) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("forms")
    .select(
      "*, website:websites(id, name, domain, color, allowed_origins, auto_assign, is_active, secret_key_hash, receipt_enabled, receipt_from, receipt_reply_to, booking_url, slack_channel)",
    )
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
