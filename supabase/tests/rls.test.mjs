// Runs the migration in an in-memory Postgres (PGlite) with a stand-in for
// Supabase's auth schema, then checks the row level security rules per role.
// Usage: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const db = new PGlite();
process.on("unhandledRejection", (e) => { console.error("ERROR:", e.message, e.where ?? "", e.position ?? ""); process.exit(1); });
const mig = readFileSync(fileURLToPath(new URL("../migrations/0001_init.sql", import.meta.url)), "utf8");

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
await db.exec(mig);
console.log("migration OK");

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

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
