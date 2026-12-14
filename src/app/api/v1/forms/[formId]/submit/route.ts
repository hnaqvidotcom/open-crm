import { after, NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseSubmission } from "@/lib/forms";
import { allowedOrigin, apiKeyMatches, ipHash, isRateLimited, loadForm } from "@/lib/submissions";
import { runNewLeadFollowups, type NewLead } from "@/lib/lead-followups";
import { hostnamesFromOrigins, verifyTurnstile, type TurnstileStatus } from "@/lib/turnstile";

const HONEYPOT_KEYS = ["_hp", "_gotcha", "website_url_hp"];

function corsHeaders(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin ?? "null",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Api-Key, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

async function readBody(request: NextRequest): Promise<{ body: Record<string, unknown>; isHtmlForm: boolean }> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const json = await request.json().catch(() => null);
    const body = json && typeof json === "object" && !Array.isArray(json) ? (json.fields ?? json) : {};
    return { body: body as Record<string, unknown>, isHtmlForm: false };
  }
  if (type.includes("form")) {
    const fd = await request.formData();
    const body: Record<string, unknown> = {};
    for (const key of new Set(fd.keys())) {
      const all = fd.getAll(key).filter((v): v is string => typeof v === "string");
      const clean = key.replace(/\[\]$/, "");
      body[clean] = all.length > 1 || key.endsWith("[]") ? all : all[0];
    }
    return { body, isHtmlForm: true };
  }
  return { body: {}, isHtmlForm: false };
}

function thankYouPage(message: string) {
  const safe = message.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return new NextResponse(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Thank you</title>
<body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#fafafa">
<div style="text-align:center;max-width:420px;padding:24px"><h1 style="font-size:22px">Thank you!</h1><p style="color:#52525b">${safe}</p>
<p><a href="javascript:history.back()" style="color:#4f46e5">Go back</a></p></div></body>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

export async function OPTIONS(request: NextRequest, ctx: RouteContext<"/api/v1/forms/[formId]/submit">) {
  const { formId } = await ctx.params;
  const loaded = await loadForm(formId);
  const origin = loaded ? allowedOrigin(loaded.website, request.headers.get("origin")) : null;
  return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
}

export async function POST(request: NextRequest, ctx: RouteContext<"/api/v1/forms/[formId]/submit">) {
  const { formId } = await ctx.params;
  const requestOrigin = request.headers.get("origin");
  const loaded = await loadForm(formId);

  if (!loaded || !loaded.form.is_active || !loaded.website.is_active) {
    return NextResponse.json({ ok: false, error: "Form not found or inactive" }, { status: 404, headers: corsHeaders(requestOrigin) });
  }

  const { form, website } = loaded;
  const apiKey = request.headers.get("x-api-key") ?? request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
  const trusted = apiKeyMatches(website, apiKey);
  if (apiKey && !trusted) {
    return NextResponse.json({ ok: false, error: "Invalid API key" }, { status: 401, headers: corsHeaders(requestOrigin) });
  }

  const origin = allowedOrigin(website, requestOrigin);
  const headers = corsHeaders(trusted ? requestOrigin : origin);
  if (!trusted && !origin) {
    return NextResponse.json(
      { ok: false, error: "This origin is not allowed to submit this form. Add it in the website settings or send an X-Api-Key header." },
      { status: 403, headers },
    );
  }

  const { body, isHtmlForm } = await readBody(request);
  const successMessage = form.settings.successMessage || "Thanks! We'll be in touch soon.";

  // Spam trap: pretend everything went fine.
  if (HONEYPOT_KEYS.some((k) => typeof body[k] === "string" && (body[k] as string).trim() !== "")) {
    return isHtmlForm && !form.settings.redirectUrl
      ? thankYouPage(successMessage)
      : NextResponse.json({ ok: true, message: successMessage }, { headers });
  }

  const ip = (request.headers.get("x-forwarded-for")?.split(",")[0] ?? request.headers.get("x-real-ip") ?? "unknown").trim();
  if (!trusted && (await isRateLimited(website.id, ip))) {
    return NextResponse.json({ ok: false, error: "Too many submissions. Please try again later." }, { status: 429, headers });
  }

  // Bot check: Cloudflare Turnstile. Server-to-server calls with a valid API key skip it.
  let turnstileStatus: TurnstileStatus | undefined;
  const turnstile = form.settings.turnstile;
  if (!trusted && turnstile && turnstile.mode !== "off") {
    const rawToken = body.turnstile_token ?? body["cf-turnstile-response"];
    const result = await verifyTurnstile({
      token: typeof rawToken === "string" ? rawToken : null,
      remoteIp: request.headers.get("cf-connecting-ip") ?? ip,
      hostnames: hostnamesFromOrigins(website.allowed_origins),
      action: turnstile.action || null,
    });
    turnstileStatus = result.status;
    if (result.status !== "verified") {
      const log = result.status === "not_configured" ? console.error : console.warn;
      log(`[submit] turnstile ${result.status} (mode=${turnstile.mode}, form=${form.id})`, result.errors.join(",") || "");
    }
    // Only a missing or rejected token blocks. If Cloudflare is unreachable or the secret
    // isn't set, keep the lead (flagged) rather than lose a possibly real customer.
    if (turnstile.mode === "enforce" && (result.status === "missing" || result.status === "failed")) {
      return NextResponse.json(
        {
          ok: false,
          error: "Validation failed",
          fields: { turnstile_token: "We couldn't verify you're human. Please try again." },
        },
        { status: 422, headers },
      );
    }
  }

  const parsed = parseSubmission(form.fields, body);
  if (Object.keys(parsed.errors).length) {
    return NextResponse.json({ ok: false, error: "Validation failed", fields: parsed.errors }, { status: 422, headers });
  }

  const admin = createAdminClient();
  let assignedTo: string | null = null;
  if (website.auto_assign) {
    const { data } = await admin.rpc("next_round_robin_assignee", { p_website: website.id });
    assignedTo = (data as string | null) ?? null;
  }

  const { data: lead, error } = await admin
    .from("leads")
    .insert({
      website_id: website.id,
      form_id: form.id,
      ...parsed.lead,
      tags: form.settings.defaultTags ?? [],
      assigned_to: assignedTo,
      source: trusted ? "api" : "form",
      data: parsed.data,
      meta: {
        ...parsed.tracking,
        ip_hash: ipHash(ip),
        user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
        origin: requestOrigin,
        referrer: parsed.tracking.referrer ?? request.headers.get("referer"),
        ...(turnstileStatus ? { turnstile: turnstileStatus } : {}),
      },
    })
    .select("id, number, name, email, phone, company, message, meta")
    .single();

  if (error || !lead) {
    console.error("[submit] insert failed", error);
    return NextResponse.json({ ok: false, error: "Could not save your submission. Please try again." }, { status: 500, headers });
  }

  // Receipt email, team notifications and Slack run after the response is sent.
  after(() =>
    runNewLeadFollowups({ lead: lead as NewLead, assignedTo, loaded, data: parsed.data }).catch((e) =>
      console.error("[submit] follow-ups failed", e),
    ),
  );

  if (isHtmlForm) {
    if (form.settings.redirectUrl) return NextResponse.redirect(form.settings.redirectUrl, 303);
    return thankYouPage(successMessage);
  }
  return NextResponse.json({ ok: true, id: lead.id, message: successMessage }, { status: 201, headers });
}
