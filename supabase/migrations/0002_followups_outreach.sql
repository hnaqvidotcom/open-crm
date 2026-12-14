-- =============================================================================
-- Open CRM — 0002: lead follow-ups (receipt email, Slack), social links, and
-- the LinkedIn / cold outreach module.
-- Run this once in the Supabase SQL editor, after 0001_init.sql.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Websites: "we've received your request" email + Slack channel per website
-- -----------------------------------------------------------------------------
alter table public.websites
  add column receipt_enabled  boolean not null default false,
  add column receipt_from     text,   -- e.g. "Hurtech <hello@hurtechllc.com>" (domain verified in Resend)
  add column receipt_reply_to text,
  add column booking_url      text,   -- e.g. a Calendly link
  add column slack_channel    text;   -- Slack channel ID; falls back to SLACK_CHANNEL_ID

-- Slack member ID per person. Filled automatically by matching the email address in
-- Slack, or set by hand in Settings.
alter table public.profiles add column slack_user_id text;

-- Social profile links pasted on a lead: ["https://linkedin.com/in/…", …]
alter table public.leads add column socials jsonb not null default '[]'::jsonb;


-- -----------------------------------------------------------------------------
-- Delivery log: the receipt email and Slack message sent for each lead
-- -----------------------------------------------------------------------------
create table public.lead_deliveries (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid not null references public.leads (id) on delete cascade,
  channel      text not null check (channel in ('receipt', 'slack')),
  status       text not null check (status in ('sending', 'sent', 'skipped', 'failed')),
  recipient    text,
  detail       text,
  external_id  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index lead_deliveries_lead_idx on public.lead_deliveries (lead_id, created_at desc);
create index lead_deliveries_receipt_idx on public.lead_deliveries (lower(recipient), created_at desc) where channel = 'receipt';
create trigger lead_deliveries_touch before update on public.lead_deliveries
  for each row execute function public.touch_updated_at();

alter table public.lead_deliveries enable row level security;
create policy lead_deliveries_select on public.lead_deliveries for select to authenticated
  using (public.can_view_lead_id(lead_id));

-- At most one receipt email per address per 24 hours, so nobody can use a form to
-- flood a stranger's inbox. Returns the delivery id to send, or null to skip.
create or replace function public.claim_receipt(p_lead uuid, p_email text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('receipt:' || v_email));
  if exists (
    select 1 from public.lead_deliveries
    where channel = 'receipt' and lower(recipient) = v_email
      and status in ('sending', 'sent') and created_at > now() - interval '24 hours'
  ) then
    insert into public.lead_deliveries (lead_id, channel, status, recipient, detail)
    values (p_lead, 'receipt', 'skipped', v_email, 'Already sent to this address in the last 24 hours');
    return null;
  end if;
  insert into public.lead_deliveries (lead_id, channel, status, recipient)
  values (p_lead, 'receipt', 'sending', v_email)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.claim_receipt(uuid, text) from public, anon, authenticated;


-- -----------------------------------------------------------------------------
-- Outreach (LinkedIn / cold outreach). Kept separate from website leads.
-- -----------------------------------------------------------------------------
create type public.outreach_activity as enum (
  'note', 'connection_sent', 'connected', 'message_sent', 'replied', 'meeting_booked',
  'stage_change', 'assignment', 'created', 'converted'
);

create table public.outreach_stages (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  kind        public.stage_kind not null default 'open',
  position    integer not null default 0,
  color       text not null default '#64748b',
  -- Moving a prospect into this stage logs this event (counts toward targets).
  event       public.outreach_activity
              check (event is null or event in ('connection_sent', 'connected', 'message_sent', 'replied', 'meeting_booked')),
  created_at  timestamptz not null default now()
);

create table public.prospects (
  id                 uuid primary key default gen_random_uuid(),
  number             bigint generated always as identity unique,
  full_name          text not null default '',
  linkedin           text,   -- LinkedIn username (the part after linkedin.com/in/)
  headline           text,
  company            text,
  location           text,
  emails             text[] not null default '{}',
  phones             text[] not null default '{}',
  socials            jsonb not null default '[]'::jsonb,
  notes              text,
  tags               text[] not null default '{}',
  stage_id           uuid references public.outreach_stages (id) on delete restrict,
  owner_id           uuid references public.profiles (id) on delete set null,
  position           double precision not null default 0,
  next_follow_up_at  timestamptz,
  last_contacted_at  timestamptz,
  converted_lead_id  uuid references public.leads (id) on delete set null,
  converted_at       timestamptz,
  created_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create unique index prospects_linkedin_key on public.prospects (lower(linkedin)) where linkedin is not null and linkedin <> '';
create index prospects_owner_idx on public.prospects (owner_id);
create index prospects_stage_idx on public.prospects (stage_id);
create index prospects_follow_up_idx on public.prospects (next_follow_up_at) where next_follow_up_at is not null;
create index prospects_created_idx on public.prospects (created_at desc);

create table public.prospect_activities (
  id           uuid primary key default gen_random_uuid(),
  prospect_id  uuid not null references public.prospects (id) on delete cascade,
  user_id      uuid references public.profiles (id) on delete set null,
  type         public.outreach_activity not null,
  content      text,
  meta         jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index prospect_activities_prospect_idx on public.prospect_activities (prospect_id, created_at desc);
create index prospect_activities_user_idx on public.prospect_activities (user_id, type, created_at);

-- Daily outreach targets per person, set by their manager or an admin.
create table public.outreach_targets (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  metric        public.outreach_activity not null
                check (metric in ('connection_sent', 'message_sent', 'replied', 'meeting_booked')),
  daily_target  integer not null check (daily_target >= 0 and daily_target <= 100000),
  set_by        uuid references public.profiles (id) on delete set null,
  updated_at    timestamptz not null default now(),
  primary key (user_id, metric)
);

-- Who can see / work a prospect: the owner, their manager, and admins.
create or replace function public.can_access_prospect(p_owner uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null or public.auth_role() is null then false
    when public.is_admin() then true
    when p_owner = auth.uid() then true
    when public.is_manager() then p_owner is null or p_owner in (select public.team_ids())
    else false
  end
$$;

create or replace function public.can_access_prospect_id(p_prospect uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.prospects p where p.id = p_prospect and public.can_access_prospect(p.owner_id))
$$;

-- Defaults: first open stage, owner = creator, timestamps.
create or replace function public.prospects_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_event public.outreach_activity;
begin
  if tg_op = 'INSERT' then
    if new.stage_id is null then
      select id into new.stage_id from public.outreach_stages where kind = 'open' order by position limit 1;
    end if;
    new.owner_id := coalesce(new.owner_id, auth.uid());
    new.created_by := coalesce(new.created_by, auth.uid());
  else
    new.updated_at := now();
  end if;
  if tg_op = 'INSERT' or new.stage_id is distinct from old.stage_id then
    select event into v_event from public.outreach_stages where id = new.stage_id;
    if v_event in ('connection_sent', 'message_sent') then
      new.last_contacted_at := now();
    end if;
  end if;
  return new;
end $$;
create trigger prospects_before_write before insert or update on public.prospects
  for each row execute function public.prospects_before_write();

-- History: created, stage changes (+ the stage's event, once per prospect), owner changes.
create or replace function public.prospects_after_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_from text;
  v_to text;
  v_event public.outreach_activity;
begin
  if tg_op = 'INSERT' then
    insert into public.prospect_activities (prospect_id, user_id, type) values (new.id, auth.uid(), 'created');
  elsif new.stage_id is distinct from old.stage_id then
    select name into v_from from public.outreach_stages where id = old.stage_id;
    insert into public.prospect_activities (prospect_id, user_id, type, meta)
    values (new.id, auth.uid(), 'stage_change', jsonb_build_object('from', v_from, 'to', (select name from public.outreach_stages where id = new.stage_id)));
  end if;

  if tg_op = 'INSERT' or new.stage_id is distinct from old.stage_id then
    select event into v_event from public.outreach_stages where id = new.stage_id;
    if v_event is not null and not exists (
      select 1 from public.prospect_activities where prospect_id = new.id and type = v_event
    ) then
      insert into public.prospect_activities (prospect_id, user_id, type) values (new.id, auth.uid(), v_event);
    end if;
  end if;

  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id then
    insert into public.prospect_activities (prospect_id, user_id, type, meta)
    values (new.id, auth.uid(), 'assignment', jsonb_build_object('from', old.owner_id, 'to', new.owner_id));
    if new.owner_id is not null and new.owner_id is distinct from auth.uid() then
      v_to := coalesce(nullif(new.full_name, ''), new.linkedin, 'Prospect #' || new.number);
      insert into public.notifications (user_id, title, body, link)
      values (new.owner_id, 'Prospect assigned to you', v_to, '/outreach/prospects/' || new.id);
    end if;
  end if;
  return new;
end $$;
create trigger prospects_after_write after insert or update on public.prospects
  for each row execute function public.prospects_after_write();

create trigger outreach_targets_touch before update on public.outreach_targets
  for each row execute function public.touch_updated_at();

-- RLS
alter table public.outreach_stages     enable row level security;
alter table public.prospects           enable row level security;
alter table public.prospect_activities enable row level security;
alter table public.outreach_targets    enable row level security;

create policy outreach_stages_select on public.outreach_stages for select to authenticated using (true);
create policy outreach_stages_admin on public.outreach_stages for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy prospects_select on public.prospects for select to authenticated
  using (public.can_access_prospect(owner_id));
create policy prospects_insert on public.prospects for insert to authenticated
  with check (public.can_access_prospect(owner_id));
create policy prospects_update on public.prospects for update to authenticated
  using (public.can_access_prospect(owner_id)) with check (public.can_access_prospect(owner_id));
create policy prospects_delete on public.prospects for delete to authenticated
  using (public.can_access_prospect(owner_id));

create policy prospect_activities_select on public.prospect_activities for select to authenticated
  using (public.can_access_prospect_id(prospect_id));
create policy prospect_activities_insert on public.prospect_activities for insert to authenticated
  with check (
    user_id = auth.uid()
    and type in ('note', 'connection_sent', 'connected', 'message_sent', 'replied', 'meeting_booked')
    and public.can_access_prospect_id(prospect_id)
  );
create policy prospect_activities_delete on public.prospect_activities for delete to authenticated
  using ((user_id = auth.uid() and type = 'note') or public.is_admin());

create policy outreach_targets_select on public.outreach_targets for select to authenticated
  using (user_id = auth.uid() or public.can_manage_user(user_id));
create policy outreach_targets_write on public.outreach_targets for all to authenticated
  using (public.is_admin() or (public.is_manager() and user_id <> auth.uid() and public.can_manage_user(user_id)))
  with check (public.is_admin() or (public.is_manager() and user_id <> auth.uid() and public.can_manage_user(user_id)));

-- Default outreach stages
insert into public.outreach_stages (name, kind, position, color, event) values
  ('Identified',      'open', 0, '#94a3b8', null),
  ('Connection sent', 'open', 1, '#6366f1', 'connection_sent'),
  ('Connected',       'open', 2, '#0ea5e9', 'connected'),
  ('Messaged',        'open', 3, '#14b8a6', 'message_sent'),
  ('Replied',         'open', 4, '#f59e0b', 'replied'),
  ('Meeting booked',  'won',  5, '#22c55e', 'meeting_booked'),
  ('Not interested',  'lost', 6, '#ef4444', null);
