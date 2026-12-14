// Social profile links, shared by leads and outreach prospects (client + server).

export const MAX_SOCIALS = 15;

const PLATFORMS: { match: RegExp; label: string; color: string }[] = [
  { match: /(^|\.)linkedin\.com$/, label: "LinkedIn", color: "#0a66c2" },
  { match: /(^|\.)(x|twitter)\.com$/, label: "X", color: "#18181b" },
  { match: /(^|\.)instagram\.com$/, label: "Instagram", color: "#d62976" },
  { match: /(^|\.)(facebook|fb)\.com$/, label: "Facebook", color: "#1877f2" },
  { match: /(^|\.)github\.com$/, label: "GitHub", color: "#24292f" },
  { match: /(^|\.)(youtube\.com|youtu\.be)$/, label: "YouTube", color: "#ff0000" },
  { match: /(^|\.)tiktok\.com$/, label: "TikTok", color: "#111111" },
  { match: /(^|\.)threads\.net$/, label: "Threads", color: "#111111" },
  { match: /(^|\.)behance\.net$/, label: "Behance", color: "#1769ff" },
  { match: /(^|\.)dribbble\.com$/, label: "Dribbble", color: "#ea4c89" },
  { match: /(^|\.)medium\.com$/, label: "Medium", color: "#111111" },
  { match: /(^|\.)(wa\.me|whatsapp\.com)$/, label: "WhatsApp", color: "#25d366" },
  { match: /(^|\.)t\.me$/, label: "Telegram", color: "#229ed9" },
  { match: /(^|\.)calendly\.com$/, label: "Calendly", color: "#006bff" },
];

/** Turns pasted text into a clean https URL, or null if it isn't a link. */
export function normalizeSocialUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s || /\s/.test(s) || s.length > 500) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return null;
    url.hash = "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** Normalizes, de-duplicates and caps a list of links. */
export function cleanSocials(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const item of list) {
    const url = typeof item === "string" ? normalizeSocialUrl(item) : null;
    if (url && !out.some((u) => u.toLowerCase() === url.toLowerCase())) out.push(url);
    if (out.length >= MAX_SOCIALS) break;
  }
  return out;
}

export function socialPlatform(url: string): { label: string; color: string; handle: string } {
  let host = "";
  let path = "";
  try {
    const u = new URL(url);
    host = u.hostname.replace(/^www\./, "").toLowerCase();
    path = u.pathname.replace(/\/$/, "");
  } catch {
    return { label: "Link", color: "#71717a", handle: url };
  }
  const p = PLATFORMS.find((x) => x.match.test(host));
  const last = path.split("/").filter(Boolean).pop();
  return {
    label: p?.label ?? host,
    color: p?.color ?? "#71717a",
    handle: p && last ? (last.startsWith("@") ? last : p.label === "LinkedIn" || p.label === "Facebook" || p.label === "GitHub" ? last : `@${last}`) : host + path,
  };
}

/** "https://www.linkedin.com/in/jane-doe-123/" or "jane-doe-123" -> "jane-doe-123". */
export function linkedinUsername(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const m = s.match(/linkedin\.com\/(?:in|pub)\/([^/?#\s]+)/i);
  let handle = m ? m[1] : /^[\w\-%.]+$/.test(s.replace(/^@/, "")) ? s.replace(/^@/, "") : null;
  if (!handle) return null;
  try {
    handle = decodeURIComponent(handle);
  } catch {
    // keep as-is
  }
  return handle.slice(0, 100) || null;
}

export function linkedinUrl(username: string) {
  return `https://www.linkedin.com/in/${encodeURIComponent(username)}`;
}
