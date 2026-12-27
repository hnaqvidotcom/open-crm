# Open CRM

A lean, open-source internal CRM for sales teams that sell through **several websites**.
Every website gets its own forms and API endpoint. Submissions land in one shared pipeline,
managers assign them to reps, and every rep works their own Kanban board with targets set by their manager.

Built with **Next.js 16**, **Tailwind CSS 4**, **Supabase** (Postgres, auth, row level security) and **Resend** (email).
Free to self-host. MIT licensed.

---

## Features

**Lead capture**
- Unlimited websites, each with its own color, allowed origins, team and server-side API key
- Form builder per website: drag-to-reorder fields, 11 field types, required fields, options, live preview
- Map any field onto the lead (name, first/last name, email, phone, company, message, deal value); everything else is kept as raw submission data
- Public submit API that accepts JSON, URL-encoded and multipart data, so plain HTML forms work with no JavaScript
- Origin allow-list, honeypot spam trap, per-IP rate limiting, validation errors returned per field
- Optional Cloudflare Turnstile bot check, verified on the server (off, log only, or enforce per form)
- UTM, `gclid`/`fbclid`, page URL and referrer tracking
- Copy-paste snippets for HTML, `fetch` and cURL on every form

**Sales workflow**
- Leads table with search, filters (status, stage, website, owner), sorting, bulk assign and delete, and CSV export
- Lead page with a stage stepper, activity timeline (notes, calls, emails, meetings, plus automatic stage and assignment history), tasks, deal value, priority, tags and follow-up date
- Manual or **round-robin auto-assignment** per website
- **Kanban pipeline**:
  - *Team board* for managers and admins (filter by rep or website)
  - *My board* for everyone, where each rep can add **personal columns** under any official stage (for example "Left voicemail" under *Contacted*)
- Tasks and follow-ups (overdue, today, this week)
- **Targets**: deals won, revenue, activities and leads contacted, per person and period, with live progress and pacing
- Dashboards for admins, managers and reps
- In-app notifications with a sound for new leads, and email on assignment and on new submissions
- Paste a lead's social profiles (LinkedIn, X, Instagram…) onto the lead page

**When a lead comes in**
- Optional **receipt email** to the person who filled in the form ("we've received your request, we'll be in touch within 24 hours"), with a **Book a meeting** button (Calendly or any link). From, reply-to and booking link are set per website; at most one receipt per email address per 24 hours
- **Slack** message in a channel, tagging the assigned rep (matched to Slack by email). If the lead is assigned later, the rep is tagged then

**LinkedIn / cold outreach** (a separate section, apart from website leads)
- Prospects with LinkedIn username, emails, phone numbers, other social links, notes and tags
- Outreach stages (Identified → Connection sent → Connected → Messaged → Replied → Meeting booked), editable by admins
- One-click logging of connection requests, messages, replies and meetings; a board to drag prospects between stages
- **Daily outreach targets** per person, with a team view for managers
- Follow-up reminders, **CSV import** (Sales Navigator, Apollo or any spreadsheet) and **convert to lead** to move a prospect into the main pipeline

**Daily LinkedIn content**
- Each person gets posts for the day in the **Content** tab, with the time to publish in both their own and their prospects' time zone, and a reminder when a post is due
- Posts are written from a content profile (niche, audience, voice, real experience) and quick work notes, so they don't read as generic
- Live checks for engagement bait, worn-out phrases, repetition and other things LinkedIn holds back
- Branded graphics to download, photo upload, one-click copy, and a team view of what was published
- Written by Claude Code on your own plan, with no API key. People publish by hand; nothing automates LinkedIn

**Security**
- Invite-only accounts with three roles: **Admin**, **Manager** and **Sales rep / SDR**
- Email + password, then a **one-time code by email on every login** (sent through Resend)
- The browser gets no session until the code is confirmed
- Every permission is enforced in Postgres with row level security, not only in the UI

## Roles

| | Admin | Manager | Sales rep / SDR |
|---|---|---|---|
| See leads | All | Their team's leads, plus unassigned leads on their websites | Only leads assigned to them |
| Assign leads | To anyone | To themselves and their reps | — |
| Kanban | Team board + My board | Team board + My board | My board (with personal columns) |
| Set targets | For anyone | For their reps | — (sees their own) |
| Invite people | Any role | Reps, onto their own team | — |
| Outreach prospects | All | Their team's, plus their own | Only their own |
| LinkedIn content and profiles | All | Their team's, plus their own | Only their own |
| Set daily outreach targets | For anyone | For their reps | — (sees their own) |
| Websites, forms, pipeline and outreach stages | ✓ | — | — |

People can be linked to specific websites, or to **all websites**, including ones added later.

---

## Setup

You need Node 20.9 or newer, a free [Supabase](https://supabase.com) project and a free [Resend](https://resend.com) account.

### 1. Database

1. Create a Supabase project.
2. Open **SQL Editor**, paste the contents of [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) and run it.
   This creates the tables, the security rules and a default pipeline.
   Then do the same with [`supabase/migrations/0002_followups_outreach.sql`](supabase/migrations/0002_followups_outreach.sql) (receipt emails, Slack, social links and the outreach section),
   and then [`supabase/migrations/0003_content.sql`](supabase/migrations/0003_content.sql) (daily LinkedIn content).
   Run migrations in order, once each. When you update the CRM, run any new migration **before** deploying the new code.
3. Go to **Authentication → Sign In / Providers**. Turn off **Allow new users to sign up**, but keep the **Email** provider itself enabled — the CRM signs people in with email + password.
   Accounts are created only through invitations, which the server creates with the service key.

### 2. Email

1. In Resend, add and verify your sending domain.
2. Create an API key.

### 3. Environment

```bash
cp .env.example .env.local
```

| Variable | Where to find it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Same page: the anon / publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Same page: the service_role / secret key. **Server only.** |
| `RESEND_API_KEY` | Resend → API Keys. If you leave it empty in development, emails print to the terminal. |
| `EMAIL_FROM` | For example `Acme CRM <crm@acme.com>`, on your verified domain |
| `AUTH_SECRET` | `openssl rand -base64 32` |
| `NEXT_PUBLIC_APP_URL` | The URL the CRM runs on. It's used in emails and form snippets. |
| `INITIAL_ADMIN_EMAIL` | Your email. Only this address can create the first admin. |
| `TURNSTILE_SECRET_KEY` | Optional. Cloudflare → Turnstile → your widget's **secret key**. Needed only if a form uses bot protection. |
| `SLACK_BOT_TOKEN` | Optional. The `xoxb-…` token of your Slack app (see [Slack](#slack-notifications) below). |
| `SLACK_CHANNEL_ID` | Optional. Default channel for new-lead messages, for example `C0123ABCDEF`. Each website can override it. |
| `APP_TIMEZONE` | Optional. Your office time zone for daily outreach targets, for example `Asia/Karachi`. Defaults to `UTC`. |

### 4. Run it

```bash
npm install
npm run dev
```

Open <http://localhost:3000/setup> to create the first admin account, then sign in.
From there:

1. **Websites & forms → Add website.** Copy the secret key it shows you once.
2. Edit the starter **Contact form**, or create more forms.
3. **Team → Invite** your managers and reps, and choose their websites.
4. Paste a snippet from the form's **Integrate** tab into your website.

### Receipt emails

On **Websites → your website → When a lead comes in**, turn on the receipt email and set:

- **From**: an address on a domain verified in Resend, for example `Acme <hello@acme.com>`
- **Reply-to** (optional): where replies to the receipt should go
- **Booking link** (optional): your Calendly (or other) link. The lead's name and email are filled in for them.

Use **Email me a preview** to see it before turning it on.

### Slack notifications

1. Go to <https://api.slack.com/apps> → **Create New App → From scratch**, and pick your workspace.
2. **OAuth & Permissions → Bot Token Scopes**: add `chat:write`, `users:read` and `users:read.email`.
3. **Install to Workspace**, then copy the **Bot User OAuth Token** (`xoxb-…`) into `SLACK_BOT_TOKEN`.
4. In Slack, open the channel, type `/invite @your-app-name`, and copy the channel ID from the channel's details (bottom of the **About** tab) into `SLACK_CHANNEL_ID`.
5. Redeploy, then use **Send Slack test** on a website's page.

Reps are tagged by matching their CRM email to their Slack email. If someone uses a different email in Slack, they can paste their Slack member ID under **Settings → Your profile**.

### Daily LinkedIn content

Posts are written by [Claude Code](https://claude.com/claude-code) running on your computer, and saved straight to Supabase.

1. In the CRM, open **Outreach → Content** and fill in a content profile for each person. Niche and audience are required; real experience and sample posts make the biggest difference.
2. In Claude Code, open this project folder (it needs `.env.local` and Node 22.18 or newer) and run `/linkedin-posts`.
3. To run it every day, ask Claude Code to schedule the `linkedin-posts` skill each morning. The computer has to be on and online. Each run fills any empty slots for today and tomorrow, and never overwrites an existing post.

The writing rules are in [`.claude/skills/linkedin-posts/SKILL.md`](.claude/skills/linkedin-posts/SKILL.md). The wording checks are in [`src/lib/content-check.ts`](src/lib/content-check.ts).

### Deploy

Any Node host works. On **Vercel**: import the repository, add the same environment variables
(set `NEXT_PUBLIC_APP_URL` to the production URL), and deploy.

---

## Website integration (API)

Base URL: `https://your-crm.example.com/api/v1`

### Submit a form

`POST /forms/{formId}/submit`

```js
await fetch("https://your-crm.example.com/api/v1/forms/FORM_ID/submit", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    name: "Jane Cooper",
    email: "jane@acme.com",
    message: "I'd like a quote",
    utm_source: "google", // optional tracking: utm_*, gclid, fbclid, page_url, referrer
  }),
});
```

Or with no JavaScript at all:

```html
<form action="https://your-crm.example.com/api/v1/forms/FORM_ID/submit" method="POST">
  <input name="name" required />
  <input name="email" type="email" required />
  <input name="_hp" style="display:none" tabindex="-1" autocomplete="off" /> <!-- spam trap -->
  <button>Send</button>
</form>
```

| Response | Meaning |
|---|---|
| `201 { ok, id, message }` | Lead created |
| `422 { ok: false, fields: { key: message } }` | Validation failed, or the Turnstile check failed (`fields.turnstile_token`) |
| `403` | The request came from an origin that isn't in the website's allowed origins |
| `401` | The `X-Api-Key` header was sent but is wrong |
| `404` | The form doesn't exist, or the form or website is switched off |
| `429` | Too many submissions from this IP (15 per website per 10 minutes) |

Plain HTML posts get a thank-you page, or a redirect if you set **Redirect URL** in the form settings.

**From your server:** send the website's secret key as `X-Api-Key: crm_sk_…`. This skips the origin check
and the rate limit, and marks the lead's source as `api`. Never put this key in browser code.

### Bot protection (Cloudflare Turnstile)

The submit endpoint is public, so a bot can post to it without loading your website. To stop that:

1. Cloudflare → **Turnstile → Add widget**. Add your website's hostnames and copy the site key and secret key.
2. On your website, render the widget with the **site key** (optionally `data-action="contact"`) and send its token
   as `turnstile_token` in the JSON body. Plain HTML forms can rely on the widget's own `cf-turnstile-response` input.
3. In the CRM, set `TURNSTILE_SECRET_KEY` to the **secret key** and redeploy.
4. Open the form → **Settings → Bot protection**. Start with **Log only**, then switch to **Enforce**.

The CRM accepts a token only if Cloudflare confirms it, it was issued on one of the website's allowed origins, and its
action matches the form's **Expected action** (if set). In **Enforce** mode a missing or rejected token returns `422`
with `fields.turnstile_token`. If Cloudflare can't be reached, the lead is still saved and marked `unverified`, so no
real customer is lost. Every lead shows the result under **Source → turnstile**. Requests with a valid `X-Api-Key` skip
the check. For local testing use Cloudflare's test keys: secret `1x0000000000000000000000000000000AA` with the token
`XXXX.DUMMY.TOKEN.XXXX`.

### Get a form's definition

`GET /forms/{formId}` returns the fields (key, label, type, required, options), so a site can render the form dynamically.

---

## How login works

1. The user enters an email and password. The server checks them with Supabase without creating a browser session.
2. The server emails a 6-digit code through Resend. The pending Supabase session is encrypted (AES-256-GCM) and stored server-side.
3. The user enters the code. It's valid for 10 minutes, allows 5 attempts, and can be resent after 30 seconds. Only then is the session written to the browser's cookies.

Password reset and invitations use single-use, hashed tokens that are also emailed through Resend.
The Supabase built-in emails are never used.

## Project structure

```
src/
  app/
    (auth)/            login, OTP verify, invite, password reset, first-run setup
    (app)/             signed-in app: dashboard, leads, pipeline, tasks, targets, websites, team, settings
      actions/         server actions (each one re-checks the user)
    api/v1/forms/      public form API
  components/          UI kit + app components
  lib/                 Supabase clients, auth, email, form validation, helpers
  proxy.ts             session refresh + auth redirects
supabase/
  migrations/          schema, triggers, row level security
  tests/               permission tests (run with `npm run test:db`)
```

## Development

```bash
npm run lint        # ESLint
npm run typecheck   # TypeScript
npm run test:db     # run the migration in an in-memory Postgres and test every permission rule
npm run build
```

## Contributing

Issues and pull requests are welcome. Please run the checks above before opening a PR.
If you change the database, add a new numbered migration in `supabase/migrations`
rather than editing `0001_init.sql`, and extend `supabase/tests/rls.test.mjs`.

## License

[MIT](LICENSE)
