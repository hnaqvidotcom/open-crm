import "server-only";
import { escapeHtml } from "@/lib/email";

/** Adds ?name=&email= so Calendly (and most schedulers) pre-fill the booking form. */
export function bookingLink(base: string, name: string, email: string): string {
  try {
    const url = new URL(base);
    if (name) url.searchParams.set("name", name);
    if (email) url.searchParams.set("email", email);
    return url.toString();
  } catch {
    return base;
  }
}

function firstName(name: string) {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first.length > 1 && first.length <= 40 ? first : "there";
}

function hostOf(domain: string | null | undefined, fallback: string) {
  const d = (domain ?? "").trim();
  if (!d) return fallback;
  try {
    return new URL(d.includes("://") ? d : `https://${d}`).hostname.replace(/^www\./, "");
  } catch {
    return d;
  }
}

/**
 * "We've received your request" email sent to a new lead.
 * Every inserted value is HTML-escaped.
 */
export function receiptEmail(opts: {
  brand: string;
  color: string;
  domain: string | null;
  leadName: string;
  leadEmail: string;
  bookingUrl: string | null;
  canReply: boolean;
}) {
  const brand = opts.brand.trim() || "Our team";
  const color = /^#[0-9a-f]{6}$/i.test(opts.color) ? opts.color : "#0A7CFF";
  const first = firstName(opts.leadName);
  const site = hostOf(opts.domain, brand);
  const booking = opts.bookingUrl ? bookingLink(opts.bookingUrl, opts.leadName.trim(), opts.leadEmail) : null;
  const e = escapeHtml;

  const subject = `We've received your request — ${brand}`;
  const preheader = booking
    ? "One of our team will contact you within 24 hours, or book a meeting now."
    : "One of our team will contact you within 24 hours.";

  const bookingBlock = booking
    ? `<p style="margin:0 0 26px;font-size:16px;line-height:1.6;">Don't want to wait? Book a meeting with us at a time that suits you:</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="${color}" style="border-radius:999px;">
                    <a href="${e(booking)}" target="_blank" style="display:inline-block;padding:15px 30px;font:700 16px Arial,Helvetica,sans-serif;color:#ffffff;text-decoration:none;border-radius:999px;">Book a meeting</a>
                  </td>
                </tr>
              </table>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>We've received your request</title>
</head>
<body style="margin:0;padding:0;background:#f6f9fe;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f6f9fe;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
          <tr>
            <td style="padding:0 8px 20px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="36" height="36" align="center" valign="middle" style="width:36px;height:36px;background:${color};border-radius:10px;color:#ffffff;font:800 20px/36px Arial,Helvetica,sans-serif;">${e(brand.charAt(0).toUpperCase())}</td>
                  <td style="padding-left:10px;font:800 22px/36px Arial,Helvetica,sans-serif;color:#0A1628;letter-spacing:-0.5px;">${e(brand)}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background:#ffffff;border:1px solid #e3eaf5;border-radius:20px;padding:40px 36px;font-family:Arial,Helvetica,sans-serif;color:#33425a;">
              <h1 style="margin:0 0 14px;font:800 26px/1.25 Arial,Helvetica,sans-serif;color:#0A1628;">Thanks, ${e(first)} — we've received your request.</h1>
              <p style="margin:0 0 14px;font-size:16px;line-height:1.6;">
                We've recorded your submission. One of our team will contact you within the next 24 hours.
              </p>
              ${bookingBlock}
              ${opts.canReply ? `<p style="margin:30px 0 0;font-size:15px;line-height:1.6;">Want to add something? Just reply to this email.</p>` : ""}
              <p style="margin:18px 0 0;font-size:15px;line-height:1.6;">— The ${e(brand)} team</p>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 8px 0;font:13px/1.6 Arial,Helvetica,sans-serif;color:#5b6b82;">
              You're receiving this because this email address was used on the form at ${e(site)}.
              If that wasn't you, you can ignore this email — we won't contact you.<br><br>
              ${e(brand)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Thanks, ${first} — we've received your request.`,
    "",
    "We've recorded your submission. One of our team will contact you within the next 24 hours.",
    ...(booking ? ["", "Don't want to wait? Book a meeting with us at a time that suits you:", booking] : []),
    ...(opts.canReply ? ["", "Want to add something? Just reply to this email."] : []),
    "",
    `— The ${brand} team`,
    "",
    "---",
    `You're receiving this because this email address was used on the form at ${site}.`,
    "If that wasn't you, you can ignore this email — we won't contact you.",
    brand,
  ].join("\n");

  return { subject, html, text };
}
