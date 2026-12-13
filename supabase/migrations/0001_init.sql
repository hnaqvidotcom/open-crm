-- =============================================================================
-- Open CRM — initial schema
-- Run this once in the Supabase SQL editor (or with `supabase db push`).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.user_role as enum ('admin', 'manager', 'rep');
create type public.stage_kind as enum ('open', 'won', 'lost');
create type public.activity_type as enum (
  'note', 'call', 'email', 'meeting', 'stage_change', 'assignment', 'created', 'updated'
);
create type public.target_metric as enum ('deals_won', 'revenue', 'activities', 'leads_contacted');
create type public.lead_priority as enum ('low', 'medium', 'high');

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null unique,
  full_name     text not null default '',
  title         text,
  phone         text,
  role          public.user_role not null default 'rep',
  manager_id    uuid references public.profiles (id) on delete set null,
  all_websites  boolean not null default false,
  is_active     boolean not null default true,
  email_notifications boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.websites (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  domain           text,
  color            text not null default '#6366f1',
  allowed_origins  text[] not null default '{}',
  secret_key_hash  text,
  secret_key_hint  text,
  auto_assign      boolean not null default false,
  rr_last_user     uuid references public.profiles (id) on delete set null,
  is_active        boolean not null default true,
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.website_members (
  website_id  uuid not null references public.websites (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (website_id, user_id)
);

create table public.forms (
  id           uuid primary key default gen_random_uuid(),
  website_id   uuid not null references public.websites (id) on delete cascade,
  name         text not null,
  description  text,
  fields       jsonb not null default '[]'::jsonb,
  settings     jsonb not null default '{}'::jsonb,
  is_active    boolean not null default true,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.pipeline_stages (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  kind        public.stage_kind not null default 'open',
  position    integer not null default 0,
  color       text not null default '#64748b',
  created_at  timestamptz not null default now()
);

-- Personal sub-stages a rep adds under an official stage on their own board.
create table public.personal_stages (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  stage_id    uuid not null references public.pipeline_stages (id) on delete cascade,
  name        text not null,
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);

create table public.leads (
  id                  uuid primary key default gen_random_uuid(),
  number              bigint generated always as identity unique,
  website_id          uuid references public.websites (id) on delete set null,
  form_id             uuid references public.forms (id) on delete set null,
  name                text not null default '',
  email               text,
  phone               text,
  company             text,
  message             text,
  value               numeric(14, 2) not null default 0,
  currency            text not null default 'USD',
  priority            public.lead_priority not null default 'medium',
  tags                text[] not null default '{}',
  stage_id            uuid references public.pipeline_stages (id) on delete restrict,
  personal_stage_id   uuid references public.personal_stages (id) on delete set null,
  assigned_to         uuid references public.profiles (id) on delete set null,
  assigned_at         timestamptz,
  source              text not null default 'manual',
  data                jsonb not null default '{}'::jsonb,
  meta                jsonb not null default '{}'::jsonb,
  position            double precision not null default 0,
  next_follow_up_at   timestamptz,
  first_contacted_at  timestamptz,
  won_at              timestamptz,
  lost_at             timestamptz,
  lost_reason         text,
  created_by          uuid references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index leads_assigned_idx on public.leads (assigned_to);
create index leads_website_idx on public.leads (website_id);
create index leads_stage_idx on public.leads (stage_id);
create index leads_created_idx on public.leads (created_at desc);
create index leads_email_idx on public.leads (lower(email));

create table public.activities (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references public.leads (id) on delete cascade,
  user_id     uuid references public.profiles (id) on delete set null,
  type        public.activity_type not null,
  content     text,
  meta        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index activities_lead_idx on public.activities (lead_id, created_at desc);
create index activities_user_idx on public.activities (user_id, created_at desc);

create table public.tasks (
  id            uuid primary key default gen_random_uuid(),
  lead_id       uuid references public.leads (id) on delete cascade,
  title         text not null,
  notes         text,
  due_at        timestamptz,
  completed_at  timestamptz,
  assigned_to   uuid not null references public.profiles (id) on delete cascade,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index tasks_assignee_idx on public.tasks (assigned_to, completed_at, due_at);

create table public.targets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  metric        public.target_metric not null,
  period_start  date not null,
  period_end    date not null,
  target_value  numeric(14, 2) not null check (target_value > 0),
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  check (period_end >= period_start)
);
create index targets_user_idx on public.targets (user_id, period_end desc);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  title       text not null,
  body        text,
  link        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- Server-only tables (no RLS policies => only the service role can touch them)
create table public.invitations (
  id            uuid primary key default gen_random_uuid(),
  email         text not null,
  role          public.user_role not null default 'rep',
  manager_id    uuid references public.profiles (id) on delete set null,
  all_websites  boolean not null default false,
  website_ids   uuid[] not null default '{}',
  token_hash    text not null unique,
  invited_by    uuid references public.profiles (id) on delete set null,
  expires_at    timestamptz not null,
  accepted_at   timestamptz,
  created_at    timestamptz not null default now()
);

create table public.login_challenges (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  email         text not null,
  code_hash     text not null,
  payload       text not null,
  attempts      integer not null default 0,
  expires_at    timestamptz not null,
  last_sent_at  timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

create table public.password_resets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Helper functions used by RLS (security definer avoids recursive RLS lookups)
-- -----------------------------------------------------------------------------
create or replace function public.auth_role()
returns public.user_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.auth_role() = 'admin', false)
$$;

create or replace function public.is_manager()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.auth_role() = 'manager', false)
$$;

-- The caller plus every rep who reports to them.
create or replace function public.team_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select auth.uid()
  union
  select id from public.profiles where manager_id = auth.uid()
$$;

create or replace function public.my_website_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select w.id from public.websites w
  where public.is_admin()
     or exists (select 1 from public.profiles p where p.id = auth.uid() and p.all_websites and p.is_active)
     or exists (select 1 from public.website_members m where m.website_id = w.id and m.user_id = auth.uid())
$$;

create or replace function public.can_view_lead(p_assigned uuid, p_website uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then false
    when public.auth_role() is null then false
    when public.is_admin() then true
    when p_assigned = auth.uid() then true
    when public.is_manager() then
      (p_assigned is not null and p_assigned in (select public.team_ids()))
      or (p_assigned is null and p_website in (select public.my_website_ids()))
    else false
  end
$$;

create or replace function public.can_view_lead_id(p_lead uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.leads l
    where l.id = p_lead and public.can_view_lead(l.assigned_to, l.website_id)
  )
$$;

-- Can the caller manage (assign / set targets for) this user?
create or replace function public.can_manage_user(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or (public.is_manager() and p_user in (select public.team_ids()))
$$;

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger websites_touch before update on public.websites for each row execute function public.touch_updated_at();
create trigger forms_touch before update on public.forms for each row execute function public.touch_updated_at();
create trigger leads_touch before update on public.leads for each row execute function public.touch_updated_at();

-- Non-admins may only edit their own name/title/phone/notification settings.
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.role is distinct from old.role
     or new.manager_id is distinct from old.manager_id
     or new.all_websites is distinct from old.all_websites
     or new.is_active is distinct from old.is_active
     or new.email is distinct from old.email then
    raise exception 'Only admins can change roles, teams or access';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function public.guard_profile_update();

-- Lead defaults + lifecycle timestamps
create or replace function public.leads_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_kind public.stage_kind;
  v_first uuid;
begin
  select id into v_first from public.pipeline_stages where kind = 'open' order by position limit 1;

  if new.stage_id is null then
    new.stage_id := v_first;
  end if;

  if tg_op = 'INSERT' then
    if new.assigned_to is not null then new.assigned_at := now(); end if;
    if new.position = 0 then new.position := extract(epoch from now()); end if;
  end if;

  if tg_op = 'UPDATE' and new.assigned_to is distinct from old.assigned_to then
    new.assigned_at := case when new.assigned_to is null then null else now() end;
    -- personal sub-stages belong to the previous owner
    new.personal_stage_id := null;
  end if;

  if tg_op = 'INSERT' or new.stage_id is distinct from old.stage_id then
    select kind into v_kind from public.pipeline_stages where id = new.stage_id;
    new.won_at := case when v_kind = 'won' then coalesce(new.won_at, now()) else null end;
    new.lost_at := case when v_kind = 'lost' then coalesce(new.lost_at, now()) else null end;
    if new.stage_id is distinct from v_first then
      new.first_contacted_at := coalesce(new.first_contacted_at, now());
    end if;
    -- a personal sub-stage must sit under the lead's official stage
    if new.personal_stage_id is not null and not exists (
      select 1 from public.personal_stages ps
      where ps.id = new.personal_stage_id and ps.stage_id = new.stage_id
    ) then
      new.personal_stage_id := null;
    end if;
  end if;

  return new;
end $$;
create trigger leads_before_write before insert or update on public.leads
  for each row execute function public.leads_before_write();

-- Activity log + notifications
create or replace function public.leads_after_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_from text;
  v_to text;
  v_label text;
begin
  v_label := coalesce(nullif(new.name, ''), new.email, 'Lead #' || new.number);

  if tg_op = 'INSERT' then
    insert into public.activities (lead_id, user_id, type, content, meta)
    values (new.id, auth.uid(), 'created', null, jsonb_build_object('source', new.source));
    if new.assigned_to is not null then
      insert into public.activities (lead_id, user_id, type, meta)
      values (new.id, auth.uid(), 'assignment', jsonb_build_object('to', new.assigned_to));
      if new.assigned_to is distinct from auth.uid() then
        insert into public.notifications (user_id, title, body, link)
        values (new.assigned_to, 'New lead assigned', v_label, '/leads/' || new.id);
      end if;
    end if;
    return new;
  end if;

  if new.stage_id is distinct from old.stage_id then
    select name into v_from from public.pipeline_stages where id = old.stage_id;
    select name into v_to from public.pipeline_stages where id = new.stage_id;
    insert into public.activities (lead_id, user_id, type, meta)
    values (new.id, auth.uid(), 'stage_change', jsonb_build_object('from', v_from, 'to', v_to));
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    insert into public.activities (lead_id, user_id, type, meta)
    values (new.id, auth.uid(), 'assignment', jsonb_build_object('from', old.assigned_to, 'to', new.assigned_to));
    if new.assigned_to is not null and new.assigned_to is distinct from auth.uid() then
      insert into public.notifications (user_id, title, body, link)
      values (new.assigned_to, 'Lead assigned to you', v_label, '/leads/' || new.id);
    end if;
  end if;

  return new;
end $$;
create trigger leads_after_write after insert or update on public.leads
  for each row execute function public.leads_after_write();

-- -----------------------------------------------------------------------------
-- Round-robin auto assignment (called by the public submit API)
-- -----------------------------------------------------------------------------
create or replace function public.next_round_robin_assignee(p_website uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_last uuid;
  v_next uuid;
begin
  select rr_last_user into v_last from public.websites where id = p_website for update;

  with candidates as (
    select p.id from public.profiles p
    where p.role = 'rep' and p.is_active
      and (p.all_websites or exists (
        select 1 from public.website_members m where m.website_id = p_website and m.user_id = p.id
      ))
  )
  select coalesce(
    (select id from candidates where v_last is not null and id > v_last order by id limit 1),
    (select id from candidates order by id limit 1)
  ) into v_next;

  if v_next is not null then
    update public.websites set rr_last_user = v_next where id = p_website;
  end if;
  return v_next;
end $$;
revoke execute on function public.next_round_robin_assignee(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Reporting (security invoker => respects RLS, so everyone sees only their scope)
-- -----------------------------------------------------------------------------
create or replace function public.dashboard_stats(p_from timestamptz, p_to timestamptz, p_user uuid default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  with scoped as (
    select l.*, s.kind as stage_kind
    from public.leads l
    left join public.pipeline_stages s on s.id = l.stage_id
    where p_user is null or l.assigned_to = p_user
  ),
  in_range as (
    select * from scoped where created_at >= p_from and created_at < p_to
  )
  select jsonb_build_object(
    'new_leads',        (select count(*) from in_range),
    'unassigned',       (select count(*) from scoped where assigned_to is null and stage_kind = 'open'),
    'open_leads',       (select count(*) from scoped where stage_kind = 'open'),
    'open_value',       (select coalesce(sum(value), 0) from scoped where stage_kind = 'open'),
    'won_count',        (select count(*) from scoped where won_at >= p_from and won_at < p_to),
    'won_value',        (select coalesce(sum(value), 0) from scoped where won_at >= p_from and won_at < p_to),
    'lost_count',       (select count(*) from scoped where lost_at >= p_from and lost_at < p_to),
    'overdue_followups',(select count(*) from scoped where stage_kind = 'open' and next_follow_up_at < now()),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'count', d.c) order by d.day)
      from (
        select date_trunc('day', created_at)::date as day, count(*) as c
        from in_range group by 1
      ) d
    ), '[]'::jsonb),
    'by_website', coalesce((
      select jsonb_agg(jsonb_build_object('website_id', x.website_id, 'count', x.c) order by x.c desc)
      from (select website_id, count(*) as c from in_range group by 1) x
    ), '[]'::jsonb),
    'by_stage', coalesce((
      select jsonb_agg(jsonb_build_object('stage_id', x.stage_id, 'count', x.c, 'value', x.v))
      from (select stage_id, count(*) as c, coalesce(sum(value), 0) as v from scoped group by 1) x
    ), '[]'::jsonb),
    'by_rep', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', x.assigned_to, 'open', x.open, 'won', x.won, 'won_value', x.won_value, 'assigned', x.assigned
      ))
      from (
        select assigned_to,
          count(*) filter (where stage_kind = 'open') as open,
          count(*) filter (where won_at >= p_from and won_at < p_to) as won,
          coalesce(sum(value) filter (where won_at >= p_from and won_at < p_to), 0) as won_value,
          count(*) filter (where assigned_at >= p_from and assigned_at < p_to) as assigned
        from scoped where assigned_to is not null group by 1
      ) x
    ), '[]'::jsonb)
  )
$$;

-- Progress for a list of targets. Uses security definer so it can count
-- everything for a user, but only for users the caller is allowed to see.
create or replace function public.target_progress(p_target_ids uuid[])
returns table (target_id uuid, achieved numeric)
language sql stable security definer set search_path = public as $$
  select t.id,
    case t.metric
      when 'deals_won' then (
        select count(*)::numeric from public.leads l
        where l.assigned_to = t.user_id
          and l.won_at >= t.period_start and l.won_at < t.period_end + 1)
      when 'revenue' then (
        select coalesce(sum(l.value), 0) from public.leads l
        where l.assigned_to = t.user_id
          and l.won_at >= t.period_start and l.won_at < t.period_end + 1)
      when 'activities' then (
        select count(*)::numeric from public.activities a
        where a.user_id = t.user_id and a.type in ('note', 'call', 'email', 'meeting')
          and a.created_at >= t.period_start and a.created_at < t.period_end + 1)
      when 'leads_contacted' then (
        select count(*)::numeric from public.leads l
        where l.assigned_to = t.user_id
          and l.first_contacted_at >= t.period_start and l.first_contacted_at < t.period_end + 1)
    end
  from public.targets t
  where t.id = any (p_target_ids)
    and (t.user_id = auth.uid() or public.can_manage_user(t.user_id))
$$;

-- -----------------------------------------------------------------------------
-- Row level security
-- -----------------------------------------------------------------------------
alter table public.profiles         enable row level security;
alter table public.websites         enable row level security;
alter table public.website_members  enable row level security;
alter table public.forms            enable row level security;
alter table public.pipeline_stages  enable row level security;
alter table public.personal_stages  enable row level security;
alter table public.leads            enable row level security;
alter table public.activities       enable row level security;
alter table public.tasks            enable row level security;
alter table public.targets          enable row level security;
alter table public.notifications    enable row level security;
alter table public.invitations      enable row level security;
alter table public.login_challenges enable row level security;
alter table public.password_resets  enable row level security;

-- profiles: everyone in the company can see the directory
create policy profiles_select on public.profiles for select to authenticated using (true);
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- websites
create policy websites_select on public.websites for select to authenticated
  using (id in (select public.my_website_ids()));
create policy websites_admin on public.websites for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy website_members_select on public.website_members for select to authenticated using (true);
create policy website_members_admin on public.website_members for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- forms
create policy forms_select on public.forms for select to authenticated
  using (website_id in (select public.my_website_ids()));
create policy forms_admin on public.forms for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- pipeline stages
create policy stages_select on public.pipeline_stages for select to authenticated using (true);
create policy stages_admin on public.pipeline_stages for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- personal stages
create policy personal_stages_select on public.personal_stages for select to authenticated
  using (user_id = auth.uid() or public.can_manage_user(user_id));
create policy personal_stages_own on public.personal_stages for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- leads
create policy leads_select on public.leads for select to authenticated
  using (public.can_view_lead(assigned_to, website_id));
create policy leads_insert on public.leads for insert to authenticated
  with check (
    public.auth_role() is not null
    and (website_id is null or website_id in (select public.my_website_ids()))
    and (
      public.is_admin()
      or assigned_to = auth.uid()
      or (public.is_manager() and (assigned_to is null or assigned_to in (select public.team_ids())))
    )
  );
create policy leads_update on public.leads for update to authenticated
  using (public.can_view_lead(assigned_to, website_id))
  with check (public.can_view_lead(assigned_to, website_id));
create policy leads_delete on public.leads for delete to authenticated
  using (public.is_admin() or (public.is_manager() and public.can_view_lead(assigned_to, website_id)));

-- activities
create policy activities_select on public.activities for select to authenticated
  using (public.can_view_lead_id(lead_id));
create policy activities_insert on public.activities for insert to authenticated
  with check (user_id = auth.uid() and type in ('note', 'call', 'email', 'meeting') and public.can_view_lead_id(lead_id));
create policy activities_modify on public.activities for update to authenticated
  using (user_id = auth.uid() and type in ('note', 'call', 'email', 'meeting'))
  with check (user_id = auth.uid());
create policy activities_delete on public.activities for delete to authenticated
  using ((user_id = auth.uid() and type in ('note', 'call', 'email', 'meeting')) or public.is_admin());

-- tasks
create policy tasks_select on public.tasks for select to authenticated
  using (assigned_to = auth.uid() or created_by = auth.uid() or public.can_manage_user(assigned_to));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (
    created_by = auth.uid()
    and (assigned_to = auth.uid() or public.can_manage_user(assigned_to))
    and (lead_id is null or public.can_view_lead_id(lead_id))
  );
create policy tasks_update on public.tasks for update to authenticated
  using (assigned_to = auth.uid() or created_by = auth.uid() or public.can_manage_user(assigned_to))
  with check (assigned_to = auth.uid() or public.can_manage_user(assigned_to));
create policy tasks_delete on public.tasks for delete to authenticated
  using (created_by = auth.uid() or public.can_manage_user(assigned_to));

-- targets: managers set them for their team, admins for anyone
create policy targets_select on public.targets for select to authenticated
  using (user_id = auth.uid() or public.can_manage_user(user_id));
create policy targets_write on public.targets for all to authenticated
  using (public.is_admin() or (public.is_manager() and user_id <> auth.uid() and public.can_manage_user(user_id)))
  with check (public.is_admin() or (public.is_manager() and user_id <> auth.uid() and public.can_manage_user(user_id)));

-- notifications
create policy notifications_own on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- invitations: admins can read/revoke; creation happens server-side
create policy invitations_admin_select on public.invitations for select to authenticated
  using (public.is_admin() or (public.is_manager() and invited_by = auth.uid()));
create policy invitations_admin_delete on public.invitations for delete to authenticated
  using (public.is_admin() or (public.is_manager() and invited_by = auth.uid()));

-- login_challenges / password_resets: no policies, service role only.

-- -----------------------------------------------------------------------------
-- Seed: default pipeline
-- -----------------------------------------------------------------------------
insert into public.pipeline_stages (name, kind, position, color) values
  ('New',         'open', 0, '#6366f1'),
  ('Contacted',   'open', 1, '#0ea5e9'),
  ('Qualified',   'open', 2, '#14b8a6'),
  ('Proposal',    'open', 3, '#f59e0b'),
  ('Negotiation', 'open', 4, '#f97316'),
  ('Won',         'won',  5, '#22c55e'),
  ('Lost',        'lost', 6, '#ef4444');
