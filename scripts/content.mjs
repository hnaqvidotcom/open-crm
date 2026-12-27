// Reads who needs LinkedIn posts and saves the ones Claude writes. Used by the
// linkedin-posts skill (.claude/skills/linkedin-posts), on a machine with .env.local.
//
//   node --env-file=.env.local scripts/content.mjs brief [--days 2] [--user <email>]
//   node --env-file=.env.local scripts/content.mjs check posts.json
//   node --env-file=.env.local scripts/content.mjs push  posts.json
//
// Needs Node 22.18 or newer (it imports the app's TypeScript helpers directly).
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { checkGraphic, checkPost } from "../src/lib/content-check.ts";
import { addDays, dayKey, zonedTime } from "../src/lib/tz.ts";

const [cmd, ...args] = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

function die(message) {
  console.error(message);
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/rest\/v1\/?$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) die("Missing Supabase settings. Run from the project folder with --env-file=.env.local.");
const db = createClient(url, key, { auth: { persistSession: false } });

async function q(builder) {
  const { data, error } = await builder;
  if (error) {
    if (/content_(profiles|posts|notes)/.test(error.message) && /find the table|does not exist/.test(error.message)) {
      die("The content tables don't exist yet. Run supabase/migrations/0003_content.sql in the Supabase SQL editor first.");
    }
    die(`Database error: ${error.message}`);
  }
  return data;
}

async function loadPeople() {
  const [profiles, people] = await Promise.all([
    q(db.from("content_profiles").select("*").eq("enabled", true)),
    q(db.from("profiles").select("id, email, full_name, is_active").eq("is_active", true)),
  ]);
  const byId = new Map(people.map((p) => [p.id, p]));
  return profiles.filter((c) => byId.has(c.user_id)).map((c) => ({ ...c, person: byId.get(c.user_id) }));
}

const recentPosts = () =>
  q(db.from("content_posts").select("user_id, post_date, slot, format, body").gte("post_date", addDays(dayKey(new Date(), "UTC"), -30)).order("post_date", { ascending: false }).limit(3000));

/** Slots without a post, from today through `days` days, whose time hasn't passed. */
function openSlots(c, posts, days) {
  const today = dayKey(new Date(), c.time_zone);
  const taken = new Set(posts.filter((p) => p.user_id === c.user_id).map((p) => `${p.post_date}:${p.slot}`));
  const open = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    if (!c.post_days.includes(new Date(`${date}T12:00:00Z`).getUTCDay())) continue;
    [...c.post_times].sort().forEach((time, j) => {
      const at = zonedTime(date, time, c.time_zone);
      if (at > new Date() && !taken.has(`${date}:${j + 1}`)) open.push({ date, slot: j + 1, time });
    });
  }
  return open;
}

async function brief() {
  const days = Math.min(7, Math.max(1, Number(flag("--days")) || 2));
  const only = flag("--user")?.toLowerCase();
  const [people, posts, notes] = await Promise.all([
    loadPeople(),
    recentPosts(),
    q(db.from("content_notes").select("id, user_id, body, created_at").is("used_at", null).order("created_at", { ascending: false }).limit(1000)),
  ]);
  const out = { write_for: [], profile_incomplete: [], up_to_date: [] };
  for (const c of people) {
    if (only && c.person.email.toLowerCase() !== only) continue;
    const name = c.person.full_name || c.person.email;
    const missing = ["niche", "audience", "voice", "experience"].filter((k) => !c[k].trim());
    if (missing.includes("niche") || missing.includes("audience")) {
      out.profile_incomplete.push({ name, missing });
      continue;
    }
    const slots = openSlots(c, posts, days);
    if (!slots.length) {
      out.up_to_date.push(name);
      continue;
    }
    out.write_for.push({
      user_id: c.user_id,
      name,
      niche: c.niche,
      audience: c.audience,
      offer: c.offer,
      voice: c.voice,
      experience: c.experience,
      avoid: c.avoid,
      sample_posts: c.sample_posts,
      profile_gaps: missing,
      notes: notes.filter((n) => n.user_id === c.user_id).slice(0, 15).map(({ id, body, created_at }) => ({ id, body, created_at })),
      recent_posts: posts.filter((p) => p.user_id === c.user_id).slice(0, 21).map(({ post_date, format, body }) => ({ post_date, format, body })),
      slots,
    });
  }
  console.log(JSON.stringify(out, null, 2));
}

/** Input: [{ user_id, date, slot, format, body, graphic?, photo_idea?, note_ids? }] */
async function validate(file) {
  let posts;
  try {
    posts = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    die(`Can't read ${file}: ${e.message}`);
  }
  if (!Array.isArray(posts) || !posts.length) die("The file must be a JSON array of posts.");
  const [people, recent] = await Promise.all([loadPeople(), recentPosts()]);
  const byUser = new Map(people.map((c) => [c.user_id, c]));
  const good = [];
  const rejected = [];
  posts.forEach((p, i) => {
    const c = byUser.get(p.user_id);
    const problems = [];
    let at;
    if (!c) problems.push("unknown user_id, or content is turned off for this person");
    else {
      const time = [...c.post_times].sort()[p.slot - 1];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date ?? "") || !time) problems.push("date and slot must match one from the brief");
      else at = zonedTime(p.date, time, c.time_zone);
    }
    if (typeof p.body !== "string" || !p.body.trim()) problems.push("body is missing");
    else {
      const others = [...recent.map((r) => r.body), ...posts.filter((_, j) => j !== i).map((o) => String(o.body ?? ""))];
      problems.push(...checkPost(p.body, others).errors);
    }
    const g = checkGraphic(p.graphic);
    if (g) problems.push(g);
    if (problems.length) rejected.push({ index: i, person: c?.person.full_name, date: p.date, slot: p.slot, problems });
    else {
      good.push({
        note_ids: Array.isArray(p.note_ids) ? p.note_ids : [],
        row: {
          user_id: p.user_id,
          post_date: p.date,
          slot: p.slot,
          scheduled_at: at.toISOString(),
          format: String(p.format || "insight").slice(0, 40),
          body: p.body.trim(),
          graphic: p.graphic ?? null,
          photo_idea: p.photo_idea ? String(p.photo_idea).slice(0, 300) : null,
        },
      });
    }
  });
  return { good, rejected };
}

async function push(file, save) {
  const { good, rejected } = await validate(file);
  let saved = 0;
  if (save && good.length) {
    // ignoreDuplicates: never overwrite a post the person may have edited or published.
    const rows = await q(db.from("content_posts").upsert(good.map((g) => g.row), { onConflict: "user_id,post_date,slot", ignoreDuplicates: true }).select("user_id, post_date, slot"));
    saved = rows.length;
    const done = new Set(rows.map((r) => `${r.user_id}:${r.post_date}:${r.slot}`));
    for (const g of good) {
      if (!g.note_ids.length || !done.has(`${g.row.user_id}:${g.row.post_date}:${g.row.slot}`)) continue;
      await q(db.from("content_notes").update({ used_at: new Date().toISOString() }).in("id", g.note_ids).eq("user_id", g.row.user_id));
    }
  }
  console.log(JSON.stringify({ passed: good.length, ...(save ? { saved, already_filled: good.length - saved } : {}), rejected }, null, 2));
  if (rejected.length) process.exitCode = 2;
}

if (cmd === "brief") await brief();
else if ((cmd === "check" || cmd === "push") && args[0]) await push(args[0], cmd === "push");
else die("Usage: content.mjs brief [--days N] [--user email] | check <posts.json> | push <posts.json>");
