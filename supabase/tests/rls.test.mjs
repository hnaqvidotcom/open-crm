// Runs the migration in an in-memory Postgres (PGlite) with a stand-in for
// Supabase's auth schema, then checks the row level security rules per role.
// Usage: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const db = new PGlite();
process.on("unhandledRejection", (e) => { console.error("ERROR:", e.message, e.where ?? "", e.position ?? ""); process.exit(1); });
const migrations = ["0001_init.sql", "0002_followups_outreach.sql", "0003_content.sql"].map((f) => readFileSync(fileURLToPath(new URL(`../migrations/${f}`, import.meta.url)), "utf8"));

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
`);
// Mirror Supabase: default privileges exist before the migration runs.
await db.exec(`
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`);
for (const mig of migrations) await db.exec(mig);
console.log("migrations OK");

const U = { A: "00000000-0000-0000-0000-00000000000a", M: "00000000-0000-0000-0000-00000000000b", R1: "00000000-0000-0000-0000-0000000000c1", R2: "00000000-0000-0000-0000-0000000000c2" };
for (const [k, id] of Object.entries(U)) await db.query(`insert into auth.users values ($1, $2)`, [id, k + "@x.com"]);
await db.exec(`
  insert into profiles (id, email, full_name, role, all_websites) values ('${U.A}','a@x.com','Admin','admin',true);
  insert into profiles (id, email, full_name, role) values ('${U.M}','m@x.com','Manager','manager');
  insert into profiles (id, email, full_name, role, manager_id) values ('${U.R1}','r1@x.com','Rep One','rep','${U.M}');
  insert into profiles (id, email, full_name, role) values ('${U.R2}','r2@x.com','Rep Two','rep');
  insert into websites (id, name) values ('10000000-0000-0000-0000-000000000001','W1'),('10000000-0000-0000-0000-000000000002','W2');
  insert into website_members values ('10000000-0000-0000-0000-000000000001','${U.M}'),('10000000-0000-0000-0000-000000000001','${U.R1}'),('10000000-0000-0000-0000-000000000002','${U.R2}');
  insert into leads (id, name, website_id, assigned_to) values
    ('20000000-0000-0000-0000-000000000001','L1 unassigned W1','10000000-0000-0000-0000-000000000001',null),
    ('20000000-0000-0000-0000-000000000002','L2 R1','10000000-0000-0000-0000-000000000001','${U.R1}'),
    ('20000000-0000-0000-0000-000000000003','L3 R2','10000000-0000-0000-0000-000000000002','${U.R2}'),
    ('20000000-0000-0000-0000-000000000004','L4 unassigned W2','10000000-0000-0000-0000-000000000002',null);
`);

async function as(user, sql, params = []) {
  await db.exec("reset role");
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ""]);
  await db.exec("set role authenticated");
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("reset role");
  }
}
let fails = 0;
function check(name, cond) { console.log(cond ? "PASS" : "FAIL", name); if (!cond) fails++; }
async function throws(user, sql) { try { await as(user, sql); return false; } catch (e) { return e.message; } }
const names = (r) => r.rows.map((x) => x.name).sort().join(",");

check("rep sees only own lead", names(await as(U.R1, "select name from leads")) === "L2 R1");
check("manager sees team + unassigned on own sites", names(await as(U.M, "select name from leads")) === "L1 unassigned W1,L2 R1");
check("admin sees all", (await as(U.A, "select name from leads")).rows.length === 4);
check("rep2 sees only own", names(await as(U.R2, "select name from leads")) === "L3 R2");

// rep cannot reassign
const r = await as(U.R1, `update leads set assigned_to='${U.R2}' where id='20000000-0000-0000-0000-000000000002' returning id`).catch((e) => e);
check("rep cannot reassign own lead", r instanceof Error);
// manager assigns L1 to team rep ok
const m1 = await as(U.M, `update leads set assigned_to='${U.R1}' where id='20000000-0000-0000-0000-000000000001' returning id`);
check("manager can assign to team rep", m1.rows.length === 1);
const m2 = await as(U.M, `update leads set assigned_to='${U.R2}' where id='20000000-0000-0000-0000-000000000001' returning id`).catch((e) => e);
check("manager cannot assign to other team", m2 instanceof Error);
// notification + activity created
const notes = await as(U.R1, "select title from notifications");
check("assignee notified (seed + manager assignment)", notes.rows.length === 2);
const acts = await as(U.R1, "select type from activities where lead_id='20000000-0000-0000-0000-000000000001'");
check("assignment logged", acts.rows.some((a) => a.type === "assignment"));

// stage changes
const won = (await db.query("select id from pipeline_stages where kind='won'")).rows[0].id;
const contacted = (await db.query("select id from pipeline_stages where name='Contacted'")).rows[0].id;
await as(U.R1, `update leads set stage_id='${contacted}' where id='20000000-0000-0000-0000-000000000002'`);
await as(U.R1, `update leads set stage_id='${won}', value=5000 where id='20000000-0000-0000-0000-000000000002'`);
const l2 = (await db.query("select won_at, first_contacted_at from leads where id='20000000-0000-0000-0000-000000000002'")).rows[0];
check("won_at + first_contacted_at set", l2.won_at && l2.first_contacted_at);
const sc = await as(U.R1, "select meta from activities where type='stage_change'");
check("stage changes logged", sc.rows.length === 2);

// notes
check("rep can add note on own lead", (await as(U.R1, `insert into activities (lead_id,user_id,type,content) values ('20000000-0000-0000-0000-000000000002','${U.R1}','note','hi') returning id`)).rows.length === 1);
check("rep cannot add note on other lead", !!(await throws(U.R1, `insert into activities (lead_id,user_id,type,content) values ('20000000-0000-0000-0000-000000000003','${U.R1}','note','hi')`)));
check("rep cannot fake system activity", !!(await throws(U.R1, `insert into activities (lead_id,user_id,type) values ('20000000-0000-0000-0000-000000000002','${U.R1}','stage_change')`)));

// profile guard
check("rep cannot promote self", !!(await throws(U.R1, `update profiles set role='admin' where id='${U.R1}'`)));
check("rep can edit own name", (await as(U.R1, `update profiles set full_name='R One' where id='${U.R1}' returning id`)).rows.length === 1);
check("rep cannot edit someone else", (await as(U.R1, `update profiles set full_name='x' where id='${U.R2}' returning id`)).rows.length === 0);

// targets
check("manager sets target for team rep", (await as(U.M, `insert into targets (user_id,metric,period_start,period_end,target_value) values ('${U.R1}','revenue',current_date - 5,current_date + 5,10000) returning id`)).rows.length === 1);
check("manager cannot target other team", !!(await throws(U.M, `insert into targets (user_id,metric,period_start,period_end,target_value) values ('${U.R2}','revenue',current_date,current_date,1)`)));
check("rep cannot set targets", !!(await throws(U.R1, `insert into targets (user_id,metric,period_start,period_end,target_value) values ('${U.R1}','revenue',current_date,current_date,1)`)));
const tid = (await db.query("select id from targets")).rows[0].id;
const tp = await as(U.R1, `select * from target_progress(array['${tid}']::uuid[])`);
check("target progress = 5000 revenue", Number(tp.rows[0]?.achieved) === 5000);
const tp2 = await as(U.R2, `select * from target_progress(array['${tid}']::uuid[])`);
check("other rep can't read progress", tp2.rows.length === 0);

// dashboard
const ds = await as(U.M, `select dashboard_stats(now() - interval '30 days', now() + interval '1 day') as s`);
const s = ds.rows[0].s;
check("dashboard scoped to manager (2 leads)", s.new_leads === 2 && Number(s.won_value) === 5000);
const dsA = await as(U.A, `select dashboard_stats(now() - interval '30 days', now() + interval '1 day') as s`);
check("dashboard admin sees 4", dsA.rows[0].s.new_leads === 4);

// websites visibility
check("rep2 sees only W2", names(await as(U.R2, "select name from websites")) === "W2");
check("rep cannot create website", !!(await throws(U.R1, `insert into websites (name) values ('x')`)));

// personal stages
const ps = await as(U.R1, `insert into personal_stages (user_id, stage_id, name) values ('${U.R1}','${contacted}','Voicemail') returning id`);
check("rep creates personal stage", ps.rows.length === 1);
check("rep cannot create stage for others", !!(await throws(U.R1, `insert into personal_stages (user_id, stage_id, name) values ('${U.R2}','${contacted}','x')`)));
// personal stage nulled when stage moves away
await as(U.R1, `update leads set stage_id='${contacted}', personal_stage_id='${ps.rows[0].id}' where id='20000000-0000-0000-0000-000000000001'`);
const ok1 = (await db.query("select personal_stage_id from leads where id='20000000-0000-0000-0000-000000000001'")).rows[0].personal_stage_id;
const qualified = (await db.query("select id from pipeline_stages where name='Qualified'")).rows[0].id;
await as(U.R1, `update leads set stage_id='${qualified}' where id='20000000-0000-0000-0000-000000000001'`);
const ok2 = (await db.query("select personal_stage_id from leads where id='20000000-0000-0000-0000-000000000001'")).rows[0].personal_stage_id;
check("personal stage kept within stage, cleared after move", ok1 && !ok2);

// round robin (service role = postgres superuser here)
await db.exec(`insert into profiles (id,email,full_name,role) select '00000000-0000-0000-0000-0000000000c3','r3@x.com','R3','rep' from (select 1) x where exists (select 1 from auth.users) on conflict do nothing`).catch(()=>{});
await db.query(`insert into auth.users values ('00000000-0000-0000-0000-0000000000c3','r3@x.com') on conflict do nothing`);
await db.exec(`insert into profiles (id,email,full_name,role) values ('00000000-0000-0000-0000-0000000000c3','r3@x.com','R3','rep') on conflict do nothing; insert into website_members values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000c3');`);
const picks = [];
for (let i = 0; i < 4; i++) picks.push((await db.query(`select next_round_robin_assignee('10000000-0000-0000-0000-000000000001') as u`)).rows[0].u);
check("round robin alternates W1 reps", picks[0] !== picks[1] && picks[0] === picks[2] && picks.every((p) => [U.R1, "00000000-0000-0000-0000-0000000000c3"].includes(p)));
check("authenticated can't call round robin", !!(await throws(U.A, `select next_round_robin_assignee('10000000-0000-0000-0000-000000000001')`)));

// server-only tables
check("login_challenges hidden", (await as(U.A, "select * from login_challenges")).rows.length === 0);

// --- 0002: receipt limit ------------------------------------------------------
const L2 = "20000000-0000-0000-0000-000000000002";
const c1 = (await db.query(`select claim_receipt('${L2}', 'Jane@Example.com') as id`)).rows[0].id;
const c2 = (await db.query(`select claim_receipt('${L2}', 'jane@example.com ') as id`)).rows[0].id;
check("first receipt claimed, second within 24h skipped", !!c1 && c2 === null);
check("skip is recorded", (await db.query(`select count(*)::int n from lead_deliveries where status='skipped'`)).rows[0].n === 1);
await db.exec(`update lead_deliveries set status='failed' where id='${c1}'`);
check("failed receipt doesn't block a retry", !!(await db.query(`select claim_receipt('${L2}', 'jane@example.com') as id`)).rows[0].id);
check("authenticated can't call claim_receipt", !!(await throws(U.A, `select claim_receipt('${L2}', 'x@y.com')`)));
check("rep sees deliveries of own lead only", (await as(U.R1, "select lead_id from lead_deliveries")).rows.every((r) => r.lead_id === L2) && (await as(U.R2, "select * from lead_deliveries")).rows.length === 0);
check("rep can save socials on own lead", (await as(U.R1, `update leads set socials='["https://linkedin.com/in/x"]' where id='${L2}' returning id`)).rows.length === 1);

// --- 0002: outreach ------------------------------------------------------------
const p1 = (await as(U.R1, `insert into prospects (full_name, linkedin) values ('P One','pone') returning id, owner_id, stage_id`)).rows[0];
check("rep creates prospect, owner defaults to self", p1.owner_id === U.R1 && !!p1.stage_id);
check("rep cannot create prospect for someone else", !!(await throws(U.R1, `insert into prospects (full_name, owner_id) values ('x','${U.R2}')`)));
await as(U.R2, `insert into prospects (full_name, linkedin) values ('P Two','ptwo')`);
check("duplicate LinkedIn username rejected", !!(await throws(U.R2, `insert into prospects (full_name, linkedin) values ('dupe','PONE')`)));
check("rep sees only own prospects", names(await as(U.R1, "select full_name as name from prospects")) === "P One");
check("manager sees team prospects", names(await as(U.M, "select full_name as name from prospects")) === "P One");
check("admin sees all prospects", (await as(U.A, "select id from prospects")).rows.length === 2);
check("rep can't move prospect to another owner", !!(await throws(U.R1, `update prospects set owner_id='${U.R2}' where id='${p1.id}'`)));
const sent = (await db.query("select id from outreach_stages where event='connection_sent'")).rows[0].id;
const msg = (await db.query("select id from outreach_stages where event='message_sent'")).rows[0].id;
await as(U.R1, `update prospects set stage_id='${sent}' where id='${p1.id}'`);
await as(U.R1, `update prospects set stage_id='${msg}' where id='${p1.id}'`);
await as(U.R1, `update prospects set stage_id='${sent}' where id='${p1.id}'`);
const pa = (await as(U.R1, `select type, user_id from prospect_activities where prospect_id='${p1.id}'`)).rows;
check("stage events logged once per prospect, by the user", pa.filter((a) => a.type === "connection_sent").length === 1 && pa.filter((a) => a.type === "message_sent").length === 1 && pa.find((a) => a.type === "connection_sent").user_id === U.R1);
check("last_contacted_at set by contact stages", !!(await db.query(`select last_contacted_at from prospects where id='${p1.id}'`)).rows[0].last_contacted_at);
check("rep logs a follow-up message", (await as(U.R1, `insert into prospect_activities (prospect_id,user_id,type) values ('${p1.id}','${U.R1}','message_sent') returning id`)).rows.length === 1);
check("rep can't fake a system activity", !!(await throws(U.R1, `insert into prospect_activities (prospect_id,user_id,type) values ('${p1.id}','${U.R1}','converted')`)));
check("rep can't log on others' prospects", !!(await throws(U.R2, `insert into prospect_activities (prospect_id,user_id,type) values ('${p1.id}','${U.R2}','note')`)));
check("manager reassigns within team", (await as(U.M, `update prospects set owner_id='${U.M}' where id='${p1.id}' returning id`)).rows.length === 1);
check("manager sets team rep outreach target", (await as(U.M, `insert into outreach_targets (user_id, metric, daily_target) values ('${U.R1}','connection_sent',25) returning user_id`)).rows.length === 1);
check("manager can't set other team's target", !!(await throws(U.M, `insert into outreach_targets (user_id, metric, daily_target) values ('${U.R2}','connection_sent',25)`)));
check("rep can't set own target", !!(await throws(U.R1, `insert into outreach_targets (user_id, metric, daily_target) values ('${U.R1}','message_sent',5)`)));
check("rep reads own target", (await as(U.R1, "select * from outreach_targets")).rows.length === 1);
check("rep can't edit outreach stages", !!(await throws(U.R1, `insert into outreach_stages (name) values ('x')`)));

// --- LinkedIn content ---
check("rep creates own content profile", (await as(U.R1, `insert into content_profiles (user_id, niche) values ('${U.R1}','SaaS') returning user_id`)).rows.length === 1);
check("rep can't create a profile for someone else", !!(await throws(U.R1, `insert into content_profiles (user_id) values ('${U.R2}')`)));
check("manager edits team rep's content profile", (await as(U.M, `update content_profiles set niche='Fintech' where user_id='${U.R1}' returning user_id`)).rows.length === 1);
check("manager can't create a profile for another team", !!(await throws(U.M, `insert into content_profiles (user_id) values ('${U.R2}')`)));
check("bad posting day rejected", !!(await throws(U.R1, `update content_profiles set post_days='{7}' where user_id='${U.R1}'`)));
await db.exec(`
  insert into content_posts (user_id, post_date, slot, scheduled_at, body) values
    ('${U.R1}', current_date, 1, now() - interval '10 minutes', E'Due now\n\nMore text'),
    ('${U.R1}', current_date, 2, now() + interval '2 hours', 'Later'),
    ('${U.R1}', current_date - 1, 1, now() - interval '1 day', 'Old'),
    ('${U.R2}', current_date, 1, now() - interval '10 minutes', 'Other rep');
`);
check("rep sees only own posts", (await as(U.R1, "select id from content_posts")).rows.length === 3);
check("manager sees team posts only", (await as(U.M, "select id from content_posts")).rows.length === 3);
check("admin sees all posts", (await as(U.A, "select id from content_posts")).rows.length === 4);
check("rep can't change another rep's post", (await as(U.R1, `update content_posts set body='x' where user_id='${U.R2}' returning id`)).rows.length === 0);
check("rep can't move a post to someone else", !!(await throws(U.R1, `update content_posts set user_id='${U.R2}', slot=4 where slot=2`)));
check("one post per slot", !!(await throws(U.R1, `insert into content_posts (user_id, post_date, slot, scheduled_at, body) values ('${U.R1}', current_date, 1, now(), 'dupe')`)));
check("reminder sent for the due post only", (await as(U.R1, "select claim_content_reminders() as n")).rows[0].n === 1);
check("reminder sent once", (await as(U.R1, "select claim_content_reminders() as n")).rows[0].n === 0);
const rem = (await as(U.R1, "select body, link from notifications where title='Time to post on LinkedIn'")).rows;
check("reminder shows the first line and links to the day", rem.length === 1 && rem[0].body === "Due now" && rem[0].link.startsWith("/outreach/content?date="));
check("other rep not reminded by someone else's call", (await as(U.R2, "select id from notifications where title='Time to post on LinkedIn'")).rows.length === 0);
check("rep adds own note, not others'", (await as(U.R1, `insert into content_notes (user_id, body) values ('${U.R1}','A client asked about pricing') returning id`)).rows.length === 1 && !!(await throws(U.R1, `insert into content_notes (user_id, body) values ('${U.R2}','x')`)));

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
