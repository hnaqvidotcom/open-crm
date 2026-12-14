import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Slack notifications through a Slack app's bot token.
 * Needs SLACK_BOT_TOKEN (scopes: chat:write, users:read, users:read.email) and a channel:
 * SLACK_CHANNEL_ID, or a per-website channel set in the CRM.
 */
const API = "https://slack.com/api";
const TIMEOUT_MS = 6000;

export function slackConfigured() {
  return Boolean(process.env.SLACK_BOT_TOKEN);
}

/** Escapes text for Slack mrkdwn so user input can't create mentions or links. */
export function slackEscape(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function call<T>(method: string, body: Record<string, unknown>, asForm = false): Promise<T & { ok: boolean; error?: string }> {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) return { ok: false, error: "not_configured" } as T & { ok: boolean; error?: string };
  const init: RequestInit = asForm
    ? {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(body as Record<string, string>),
      }
    : {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(body),
      };
  try {
    const res = await fetch(`${API}/${method}`, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!res.ok) return { ok: false, error: `http_${res.status}` } as T & { ok: boolean; error?: string };
    return (await res.json()) as T & { ok: boolean; error?: string };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.name : "network_error" } as T & { ok: boolean; error?: string };
  }
}

/**
 * The Slack member ID for a CRM user: the one saved on their profile, or looked up by
 * email in Slack (then saved, so we only ask once).
 */
export async function slackUserIdFor(profileId: string | null | undefined): Promise<string | null> {
  if (!profileId || !slackConfigured()) return null;
  const admin = createAdminClient();
  const { data: p } = await admin.from("profiles").select("email, slack_user_id").eq("id", profileId).maybeSingle();
  if (!p) return null;
  if (p.slack_user_id) return p.slack_user_id;
  const res = await call<{ user?: { id: string } }>("users.lookupByEmail", { email: p.email }, true);
  if (!res.ok || !res.user?.id) {
    if (res.error && res.error !== "users_not_found") console.warn("[slack] lookupByEmail failed:", res.error);
    return null;
  }
  await admin.from("profiles").update({ slack_user_id: res.user.id }).eq("id", profileId);
  return res.user.id;
}

export async function postSlackMessage(opts: {
  channel?: string | null;
  text: string;
  blocks?: unknown[];
}): Promise<{ ok: boolean; error?: string; ts?: string }> {
  const channel = opts.channel || process.env.SLACK_CHANNEL_ID;
  if (!slackConfigured()) return { ok: false, error: "SLACK_BOT_TOKEN not set" };
  if (!channel) return { ok: false, error: "No Slack channel (set SLACK_CHANNEL_ID or a channel on the website)" };
  const res = await call<{ ts?: string }>("chat.postMessage", {
    channel,
    text: opts.text,
    blocks: opts.blocks,
    unfurl_links: false,
    unfurl_media: false,
  });
  if (!res.ok) {
    const hint =
      res.error === "not_in_channel"
        ? "not_in_channel: invite the CRM app to the channel (/invite @YourApp)"
        : res.error === "channel_not_found"
          ? "channel_not_found: check the channel ID"
          : res.error;
    console.error("[slack] chat.postMessage failed:", hint);
    return { ok: false, error: hint };
  }
  return { ok: true, ts: res.ts };
}

/** A tag for a person: "<@U123>" if we know their Slack account, otherwise their name in bold. */
export function mention(slackId: string | null, name: string) {
  return slackId ? `<@${slackId}>` : `*${slackEscape(name)}*`;
}
