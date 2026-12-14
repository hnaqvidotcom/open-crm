import "server-only";
import { Resend } from "resend";
import { APP_NAME, appUrl } from "@/lib/env";

let client: Resend | null = null;

function resend() {
  if (!process.env.RESEND_API_KEY) return null;
  client ??= new Resend(process.env.RESEND_API_KEY);
  return client;
}

interface SendArgs {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  /** Defaults to EMAIL_FROM. Must be on a domain verified in Resend. */
  from?: string | null;
  replyTo?: string | null;
}

export async function sendEmail({ to, subject, html, text, from: fromOverride, replyTo }: SendArgs): Promise<{ ok: boolean; id?: string; error?: string }> {
  const r = resend();
  if (!r) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`\n[email] (RESEND_API_KEY not set, printing instead)\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
      return { ok: true };
    }
    return { ok: false, error: "Email is not configured (RESEND_API_KEY missing)." };
  }
  const from = fromOverride || process.env.EMAIL_FROM || `${APP_NAME} <onboarding@resend.dev>`;
  const { data, error } = await r.emails.send({ from, to, subject, html, text, ...(replyTo ? { replyTo } : {}) });
  if (error) {
    console.error("[email] Resend error", error);
    return { ok: false, error: error.message };
  }
  return { ok: true, id: data?.id };
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function layout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e4e4e7;border-radius:14px;padding:32px">
<tr><td style="font-size:13px;font-weight:600;letter-spacing:.02em;color:#4f46e5;padding-bottom:20px">${escapeHtml(APP_NAME)}</td></tr>
<tr><td style="font-size:20px;font-weight:600;padding-bottom:12px">${escapeHtml(title)}</td></tr>
<tr><td style="font-size:14px;line-height:22px;color:#3f3f46">${body}</td></tr>
</table>
<p style="font-size:12px;color:#a1a1aa;margin-top:16px">Sent by ${escapeHtml(APP_NAME)}. If you didn't expect this email you can ignore it.</p>
</td></tr></table></body></html>`;
}

function button(href: string, label: string) {
  return `<a href="${href}" style="display:inline-block;margin-top:20px;background:#4f46e5;color:#fff;text-decoration:none;padding:11px 18px;border-radius:9px;font-weight:600;font-size:14px">${escapeHtml(label)}</a>`;
}

export function otpEmail(code: string) {
  return {
    subject: `${code} is your ${APP_NAME} login code`,
    html: layout(
      "Your login code",
      `Enter this code to finish signing in. It expires in 10 minutes.
       <div style="margin:22px 0 6px;font-size:32px;font-weight:700;letter-spacing:10px;font-family:ui-monospace,Menlo,monospace">${code}</div>
       If you didn't try to sign in, change your password.`,
    ),
    text: `Your ${APP_NAME} login code is ${code}. It expires in 10 minutes.`,
  };
}

export function inviteEmail(opts: { inviterName: string; role: string; token: string }) {
  const link = `${appUrl()}/invite/${opts.token}`;
  return {
    subject: `You're invited to ${APP_NAME}`,
    html: layout(
      `Join ${APP_NAME}`,
      `${escapeHtml(opts.inviterName)} invited you to join as <b>${escapeHtml(opts.role)}</b>. The link is valid for 7 days.${button(link, "Accept invitation")}`,
    ),
    text: `${opts.inviterName} invited you to ${APP_NAME} as ${opts.role}. Accept: ${link}`,
  };
}

export function resetEmail(token: string) {
  const link = `${appUrl()}/reset-password/${token}`;
  return {
    subject: `Reset your ${APP_NAME} password`,
    html: layout("Reset your password", `Use the button below to choose a new password. The link expires in 1 hour.${button(link, "Reset password")}`),
    text: `Reset your password: ${link} (expires in 1 hour)`,
  };
}

export function leadAssignedEmail(opts: { leadName: string; website?: string | null; leadId: string }) {
  const link = `${appUrl()}/leads/${opts.leadId}`;
  const where = opts.website ? ` from <b>${escapeHtml(opts.website)}</b>` : "";
  return {
    subject: `New lead assigned: ${opts.leadName}`,
    html: layout("A lead was assigned to you", `<b>${escapeHtml(opts.leadName)}</b>${where} is now yours.${button(link, "Open lead")}`),
    text: `${opts.leadName} was assigned to you. ${link}`,
  };
}

export function newSubmissionEmail(opts: { leadName: string; formName: string; website: string; leadId: string; fields: [string, string][] }) {
  const link = `${appUrl()}/leads/${opts.leadId}`;
  const rows = opts.fields
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#71717a;vertical-align:top">${escapeHtml(k)}</td><td style="padding:4px 0">${escapeHtml(v)}</td></tr>`)
    .join("");
  return {
    subject: `New submission on ${opts.website}: ${opts.formName}`,
    html: layout(`New lead from ${opts.website}`, `<table style="font-size:14px">${rows}</table>${button(link, "Open in CRM")}`),
    text: `New lead ${opts.leadName} via ${opts.formName} on ${opts.website}. ${link}`,
  };
}
