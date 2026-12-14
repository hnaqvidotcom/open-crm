import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl } from "@/lib/env";
import { leadAssignedEmail, newSubmissionEmail, sendEmail } from "@/lib/email";
import { receiptEmail } from "@/lib/receipt-email";
import { mention, postSlackMessage, slackConfigured, slackEscape, slackUserIdFor } from "@/lib/slack";
import type { LoadedForm } from "@/lib/submissions";

type Admin = ReturnType<typeof createAdminClient>;

export interface NewLead {
  id: string;
  number: number;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  message: string | null;
  meta: Record<string, unknown>;
}

function leadLabel(l: Pick<NewLead, "name" | "email" | "number">) {
  return l.name || l.email || `Lead #${l.number}`;
}

/** Runs one step and never lets it throw: email, Slack and notifications are independent. */
async function step(name: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    console.error(`[followup] ${name} failed:`, e instanceof Error ? e.message : e);
  }
}

async function recordDelivery(admin: Admin, row: { lead_id: string; channel: "receipt" | "slack"; status: string; recipient?: string | null; detail?: string | null; external_id?: string | null }) {
  const { error } = await admin.from("lead_deliveries").insert(row);
  if (error) console.error("[followup] could not record delivery:", error.message);
}

/**
 * Everything that happens after a website lead is accepted. Runs in the background
 * (after the form has already got its 201), and each step fails on its own.
 */
export async function runNewLeadFollowups(opts: { lead: NewLead; assignedTo: string | null; loaded: LoadedForm; data: Record<string, unknown> }) {
  const admin = createAdminClient();
  await Promise.all([
    step("team notifications", () => notifyTeam(admin, opts)),
    step("assignee email", () => emailAssignee(admin, opts)),
    step("form notify emails", () => emailFormRecipients(opts)),
    step("receipt email", () => sendReceipt(admin, opts)),
    step("slack", () => slackNewLead(admin, opts)),
  ]);
}

// --- In-app ---------------------------------------------------------------------
async function notifyTeam(admin: Admin, opts: { lead: NewLead; assignedTo: string | null; loaded: LoadedForm }) {
  const { website } = opts.loaded;
  let assigneeManager: string | null = null;
  let assigneeName = "";
  if (opts.assignedTo) {
    const { data } = await admin.from("profiles").select("manager_id, full_name, email").eq("id", opts.assignedTo).maybeSingle();
    assigneeManager = data?.manager_id ?? null;
    assigneeName = data?.full_name || data?.email || "";
  }
  // Everyone who can open this lead: admins, the managers who cover it, and the assignee
  // (the assignee already gets "New lead assigned" from the database trigger).
  const { data: people } = await admin
    .from("profiles")
    .select("id, role, all_websites, website_members(website_id)")
    .in("role", ["admin", "manager"])
    .eq("is_active", true);
  const recipients = (people ?? [])
    .filter((p: { id: string; role: string; all_websites: boolean; website_members: { website_id: string }[] }) => {
      if (p.id === opts.assignedTo) return false;
      if (p.role === "admin") return true;
      if (opts.assignedTo) return p.id === assigneeManager;
      return p.all_websites || p.website_members?.some((m) => m.website_id === website.id);
    })
    .map((p: { id: string }) => p.id);
  if (!recipients.length) return;

  const body = [leadLabel(opts.lead), opts.lead.company, assigneeName ? `→ ${assigneeName}` : "Unassigned"].filter(Boolean).join(" · ");
  const { error } = await admin.from("notifications").insert(
    recipients.map((id: string) => ({ user_id: id, title: `New lead from ${website.name}`, body, link: `/leads/${opts.lead.id}` })),
  );
  if (error) throw new Error(error.message);
}

async function emailAssignee(admin: Admin, opts: { lead: NewLead; assignedTo: string | null; loaded: LoadedForm }) {
  if (!opts.assignedTo) return;
  const { data: rep } = await admin.from("profiles").select("email, email_notifications").eq("id", opts.assignedTo).maybeSingle();
  if (!rep?.email_notifications) return;
  await sendEmail({ to: rep.email, ...leadAssignedEmail({ leadName: leadLabel(opts.lead), website: opts.loaded.website.name, leadId: opts.lead.id }) });
}

async function emailFormRecipients(opts: { lead: NewLead; loaded: LoadedForm; data: Record<string, unknown> }) {
  const { form, website } = opts.loaded;
  const notify = form.settings.notifyEmails?.filter(Boolean) ?? [];
  if (!notify.length) return;
  const labels = new Map(form.fields.map((f) => [f.key, f.label]));
  const fields = Object.entries(opts.data).map(([k, v]) => [labels.get(k) ?? k, Array.isArray(v) ? v.join(", ") : String(v)] as [string, string]);
  await sendEmail({
    to: notify,
    ...newSubmissionEmail({ leadName: leadLabel(opts.lead), formName: form.name, website: website.name, leadId: opts.lead.id, fields }),
  });
}

// --- Receipt email to the lead ---------------------------------------------------
async function sendReceipt(admin: Admin, opts: { lead: NewLead; loaded: LoadedForm }) {
  const { website } = opts.loaded;
  const to = opts.lead.email?.trim().toLowerCase();
  if (!website.receipt_enabled || !to) return;

  // At most one receipt per address per 24 hours (atomic, in the database).
  const { data: deliveryId, error } = await admin.rpc("claim_receipt", { p_lead: opts.lead.id, p_email: to });
  if (error) throw new Error(`claim_receipt: ${error.message}`);
  if (!deliveryId) return; // skipped, already recorded

  const mail = receiptEmail({
    brand: website.name,
    color: website.color,
    domain: website.domain,
    leadName: opts.lead.name,
    leadEmail: to,
    bookingUrl: website.booking_url,
    canReply: Boolean(website.receipt_reply_to),
  });
  const res = await sendEmail({ to, ...mail, from: website.receipt_from, replyTo: website.receipt_reply_to });
  await admin
    .from("lead_deliveries")
    .update(res.ok ? { status: "sent", external_id: res.id ?? null } : { status: "failed", detail: (res.error ?? "Unknown error").slice(0, 500) })
    .eq("id", deliveryId as string);
}

// --- Slack ----------------------------------------------------------------------
function sourceOf(meta: Record<string, unknown>) {
  if (typeof meta.utm_source === "string" && meta.utm_source) return meta.utm_source;
  if (typeof meta.referrer === "string" && meta.referrer) {
    try {
      return new URL(meta.referrer).hostname.replace(/^www\./, "");
    } catch {
      // ignore
    }
  }
  return "Website form";
}

async function slackNewLead(admin: Admin, opts: { lead: NewLead; assignedTo: string | null; loaded: LoadedForm; data: Record<string, unknown> }) {
  if (!slackConfigured()) return;
  const { lead, loaded } = opts;
  const { form, website } = loaded;
  const url = `${appUrl()}/leads/${lead.id}`;
  const name = leadLabel(lead);

  let assignee = "";
  let tag: string | null = null;
  if (opts.assignedTo) {
    const { data } = await admin.from("profiles").select("full_name, email").eq("id", opts.assignedTo).maybeSingle();
    assignee = data?.full_name || data?.email || "their owner";
    tag = await slackUserIdFor(opts.assignedTo);
  }

  // Up to 4 extra form answers (service, budget, …), with their labels.
  const mapped = new Set(form.fields.filter((f) => f.mapTo).map((f) => f.key));
  const labels = new Map(form.fields.map((f) => [f.key, f.label]));
  const extras = Object.entries(opts.data)
    .filter(([k]) => !mapped.has(k))
    .slice(0, 4)
    .map(([k, v]) => ({ type: "mrkdwn", text: `*${slackEscape(labels.get(k) ?? k)}*\n${slackEscape((Array.isArray(v) ? v.join(", ") : String(v)).slice(0, 150))}` }));

  const fields = [
    { type: "mrkdwn", text: `*Email*\n${slackEscape(lead.email || "—")}` },
    { type: "mrkdwn", text: `*Phone*\n${slackEscape(lead.phone || "—")}` },
    { type: "mrkdwn", text: `*Website*\n${slackEscape(website.name)}` },
    { type: "mrkdwn", text: `*Source*\n${slackEscape(sourceOf(lead.meta))}` },
    ...extras,
  ].slice(0, 10);

  const owner = opts.assignedTo ? `Assigned to ${mention(tag, assignee)}` : "Unassigned: a manager needs to assign it";
  const header = `New lead: ${name}${lead.company ? ` (${lead.company})` : ""}`.slice(0, 150);
  const blocks: unknown[] = [
    { type: "header", text: { type: "plain_text", text: header, emoji: true } },
    { type: "section", fields },
  ];
  if (lead.message) {
    const excerpt = lead.message.length > 300 ? `${lead.message.slice(0, 300)}…` : lead.message;
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `>${slackEscape(excerpt).replace(/\n/g, "\n>")}` } });
  }
  blocks.push(
    { type: "section", text: { type: "mrkdwn", text: `:bust_in_silhouette: ${owner}` } },
    { type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: "Open in CRM" }, url, style: "primary" }] },
  );

  const text = `${tag ? `<@${tag}> ` : ""}New lead from ${slackEscape(website.name)}: ${slackEscape(name)}${lead.company ? ` (${slackEscape(lead.company)})` : ""}`;
  const res = await postSlackMessage({ channel: website.slack_channel, text, blocks });
  await recordDelivery(admin, {
    lead_id: lead.id,
    channel: "slack",
    status: res.ok ? "sent" : "failed",
    recipient: website.slack_channel || process.env.SLACK_CHANNEL_ID || null,
    detail: res.ok ? (opts.assignedTo ? `New lead, tagged ${assignee}${tag ? "" : " (no Slack account found)"}` : "New lead, unassigned") : res.error,
    external_id: res.ts ?? null,
  });
}

/**
 * When someone assigns leads later: email the rep (if they want it) and tag them in Slack.
 * Runs in the background.
 */
export async function notifyAssignment(leadIds: string[], assigneeId: string, actorId: string) {
  if (!leadIds.length || assigneeId === actorId) return;
  const admin = createAdminClient();
  const [{ data: rep }, { data: actor }, { data: leads }] = await Promise.all([
    admin.from("profiles").select("email, full_name, email_notifications").eq("id", assigneeId).maybeSingle(),
    admin.from("profiles").select("full_name, email").eq("id", actorId).maybeSingle(),
    admin.from("leads").select("id, name, email, number, company, website:websites(name, slack_channel)").in("id", leadIds.slice(0, 25)),
  ]);
  if (!rep || !leads?.length) return;
  type Row = { id: string; name: string; email: string | null; number: number; company: string | null; website: { name: string; slack_channel: string | null } | null };
  const rows = leads as unknown as Row[];
  const actorName = actor?.full_name || actor?.email || "Someone";

  await Promise.all([
    step("assignment email", async () => {
      if (!rep.email_notifications) return;
      if (rows.length === 1) {
        await sendEmail({ to: rep.email, ...leadAssignedEmail({ leadName: leadLabel(rows[0]), website: rows[0].website?.name, leadId: rows[0].id }) });
      } else {
        await sendEmail({
          to: rep.email,
          subject: `${leadIds.length} leads were assigned to you`,
          html: `<p>${leadIds.length} leads were assigned to you. <a href="${appUrl()}/leads">Open the CRM</a> to see them.</p>`,
          text: `${leadIds.length} leads were assigned to you. ${appUrl()}/leads`,
        });
      }
    }),
    step("assignment slack", async () => {
      if (!slackConfigured()) return;
      const tag = await slackUserIdFor(assigneeId);
      const who = mention(tag, rep.full_name || rep.email);
      const channel = rows[0].website?.slack_channel ?? null;
      let text: string;
      let blocks: unknown[];
      if (rows.length === 1) {
        const l = rows[0];
        const label = slackEscape(leadLabel(l));
        text = `${who}, ${slackEscape(actorName)} assigned you a lead: ${label}`;
        blocks = [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: `:point_right: ${who}, *${slackEscape(actorName)}* assigned you a lead: *<${appUrl()}/leads/${l.id}|${label}>*${l.company ? ` (${slackEscape(l.company)})` : ""}${l.website ? `\nWebsite: ${slackEscape(l.website.name)}` : ""}`,
            },
          },
          { type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: "Open in CRM" }, url: `${appUrl()}/leads/${l.id}` }] },
        ];
      } else {
        text = `${who}, ${slackEscape(actorName)} assigned you ${leadIds.length} leads`;
        blocks = [
          { type: "section", text: { type: "mrkdwn", text: `:point_right: ${who}, *${slackEscape(actorName)}* assigned you *${leadIds.length} leads*.` } },
          { type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: "Open my leads" }, url: `${appUrl()}/leads` }] },
        ];
      }
      const res = await postSlackMessage({ channel, text, blocks });
      for (const l of rows) {
        await recordDelivery(admin, {
          lead_id: l.id,
          channel: "slack",
          status: res.ok ? "sent" : "failed",
          recipient: channel || process.env.SLACK_CHANNEL_ID || null,
          detail: res.ok ? `Assigned to ${rep.full_name || rep.email}${tag ? "" : " (no Slack account found)"}` : res.error,
          external_id: res.ts ?? null,
        });
      }
    }),
  ]);
}
