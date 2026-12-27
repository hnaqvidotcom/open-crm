// Checks a LinkedIn post for the things LinkedIn says it holds back (generic, recycled or
// engagement-bait posts) and for wording readers recognize as AI-written.
// No imports, so scripts/content.mjs can use this file directly.

export const LINKEDIN_MAX = 3000;

export interface PostGraphic {
  kind: "quote" | "checklist" | "stat";
  title: string;
  items?: string[];
  value?: string;
}

export interface CheckResult {
  /** Must be fixed before the post is saved by the daily task. */
  errors: string[];
  /** Worth a look, shown to the person while editing. */
  warnings: string[];
}

const CLICHES = [
  "game changer", "game-changer", "in today's fast-paced", "in today's digital", "ever-evolving", "ever-changing landscape",
  "let that sink in", "here's the thing", "here's the kicker", "the best part?", "the result?", "the truth?", "read that again",
  "delve", "leverage", "unlock your", "unlock the", "unlock new", "unleash", "elevate your", "supercharge", "revolutionize", "seamless", "cutting-edge",
  "navigate the complexities", "treasure trove", "testament to", "at the end of the day", "buckle up", "deep dive",
  "i'm thrilled to", "i'm excited to announce", "i'm humbled", "hot take", "unpopular opinion", "stop scrolling",
];

const BAIT: [RegExp, string][] = [
  [/\b[Cc]omment\s+["“'‘]?[A-Z]{2,}\b|\b([Cc]omment|[Tt]ype|[Dd]rop)\s+["“'‘]?([Yy]es|[Aa]gree|[Ii]nterested)\b/, "asks people to comment a keyword"],
  [/^\s*(agree|thoughts)\s*\?\s*$/im, "ends with a bare “Agree?” or “Thoughts?”"],
  [/\b(like|repost|share) (this )?if you\b|\btag (someone|a friend|a colleague)\b|\bfollow me for\b|\brepost (this )?to\b/i, "asks for likes, tags, follows or reposts"],
];

const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();

function shingles(s: string) {
  const words = norm(s).replace(/[^a-z0-9' ]/g, "").split(" ").filter(Boolean);
  const set = new Set<string>();
  for (let i = 0; i + 3 <= words.length; i++) set.add(words.slice(i, i + 3).join(" "));
  return set;
}

/** Share of three-word phrases two posts have in common (0 to 1, relative to the shorter one). */
export function similarity(a: string, b: string) {
  const x = shingles(a);
  const y = shingles(b);
  const min = Math.min(x.size, y.size);
  if (!min) return 0;
  let shared = 0;
  for (const s of x) if (y.has(s)) shared++;
  return shared / min;
}

export function checkPost(body: string, others: string[] = []): CheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const text = body.trim();
  const low = norm(text);

  if (text.length > LINKEDIN_MAX) errors.push(`It's ${text.length} characters. LinkedIn's limit is ${LINKEDIN_MAX}.`);
  else if (text.length > 1800) warnings.push("It's long. Most readers stop well before 1,800 characters.");
  if (text.length < 200) warnings.push("It's very short. Add the specific detail that makes it yours.");

  const first = text.split("\n")[0] ?? "";
  if (first.length > 200) warnings.push("The first line is long. LinkedIn cuts it off behind “see more”.");

  const found = CLICHES.filter((c) => new RegExp(`(^|[^a-z])${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(low));
  if (found.length) errors.push(`Uses worn-out phrases: ${found.map((f) => `“${f}”`).join(", ")}.`);

  // "It's not about leads, it's about trust." / "This isn't a tool. It's a system."
  if (/\b(it's not|it isn't|this isn't|this is not|that's not)\b[^.!?\n]{2,70}[.,;:—–-]\s*(it's|this is|that's)\b/.test(low)) {
    errors.push("Uses the “it's not X, it's Y” pattern. Say the point directly.");
  }
  for (const [re, why] of BAIT) if (re.test(text)) errors.push(`Engagement bait: it ${why}. LinkedIn reduces these.`);

  if (/\*\*|__|^#{1,3} |^\s*[-*] .*\*\*/m.test(text)) errors.push("Has Markdown formatting, which LinkedIn shows as plain symbols.");
  if (/\[[^\]\n]{2,40}\]|\{\{|<[a-z ]{3,30}>/i.test(text)) errors.push("Has an unfilled placeholder.");
  const tags = text.match(/(^|\s)#[\p{L}\d_]+/gu)?.length ?? 0;
  if (tags > 3) errors.push(`Has ${tags} hashtags. Keep it to 3 or fewer.`);
  const emojis = text.match(/\p{Extended_Pictographic}/gu)?.length ?? 0;
  if (emojis > 3) errors.push(`Has ${emojis} emojis. Keep it to 3 or fewer.`);
  const dashes = text.match(/—|–(?=\s)/g)?.length ?? 0;
  if (dashes > 1) errors.push("Has several long dashes, which readers associate with AI writing.");

  const lines = text.split(/\n+/).filter((l) => l.trim());
  if (lines.length >= 8 && lines.filter((l) => l.trim().split(/\s+/).length <= 6).length / lines.length > 0.6) {
    errors.push("Almost every line is a tiny fragment. Write some full sentences.");
  }
  if (!/\b(i|i'm|i've|i'd|my|we|our|me)\b/i.test(low)) warnings.push("It has no personal point of view. Add what you saw, did or think.");
  if (/https?:\/\//.test(text)) warnings.push("It has a link. Consider putting the link in the first comment.");

  const worst = Math.max(0, ...others.map((o) => similarity(text, o)));
  if (worst > 0.3) errors.push(`Repeats ${Math.round(worst * 100)}% of another recent post. LinkedIn reduces repetitive posts.`);
  return { errors, warnings };
}

export function checkGraphic(g: unknown): string | null {
  if (g == null) return null;
  const x = g as PostGraphic;
  if (typeof x !== "object" || !["quote", "checklist", "stat"].includes(x.kind)) return "graphic.kind must be quote, checklist or stat";
  if (typeof x.title !== "string" || !x.title.trim() || x.title.length > 160) return "graphic.title must be 1-160 characters";
  if (x.kind === "checklist" && (!Array.isArray(x.items) || x.items.length < 2 || x.items.length > 6 || x.items.some((i) => typeof i !== "string" || !i.trim() || i.length > 90)))
    return "a checklist needs 2-6 items of up to 90 characters";
  if (x.kind === "stat" && (typeof x.value !== "string" || !x.value.trim() || x.value.length > 12)) return "a stat needs a value of up to 12 characters";
  return null;
}
