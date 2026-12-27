-- Daily LinkedIn content for each person: a profile (niche, voice, real experience),
-- quick notes as raw material, and the posts themselves with times and images.
-- Run once in the Supabase SQL editor, after 0002.

create table public.content_profiles (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  enabled        boolean not null default true,
  website_id     uuid references public.websites (id) on delete set null, -- brand name and color on graphics
  niche          text not null default '',
  audience       text not null default '',
  offer          text not null default '',
  voice          text not null default '',
  experience     text not null default '',
  avoid          text not null default '',
  sample_posts   text not null default '',
  time_zone      text not null default 'America/New_York',
  post_times     text[] not null default '{08:00,12:00,17:00}'
                 check (cardinality(post_times) between 1 and 5),
  post_days      smallint[] not null default '{0,1,2,3,4,5,6}' -- 0 = Sunday
                 check (cardinality(post_days) between 1 and 7 and post_days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  updated_at     timestamptz not null default now()
);

create table public.content_notes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 3000),
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index content_notes_user_idx on public.content_notes (user_id, created_at desc);

create table public.content_posts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  post_date     date not null,                 -- day in the person's audience time zone
  slot          smallint not null check (slot between 1 and 5),
  scheduled_at  timestamptz not null,
  format        text not null default 'insight' check (char_length(format) <= 40),
  body          text not null check (char_length(body) between 1 and 3000),
  graphic       jsonb,                         -- { kind: quote | checklist | stat, title, items?, value? }
  photo_idea    text,
  photo_path    text,                          -- file in the private "content" storage bucket
  status        text not null default 'ready' check (status in ('ready', 'posted', 'skipped')),
  posted_at     timestamptz,
  posted_url    text,
  reminded_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, post_date, slot)
);
create index content_posts_due_idx on public.content_posts (user_id, scheduled_at) where status = 'ready' and reminded_at is null;

create trigger content_profiles_touch before update on public.content_profiles
  for each row execute function public.touch_updated_at();
create trigger content_posts_touch before update on public.content_posts
  for each row execute function public.touch_updated_at();

-- A person's content is visible to them, their manager and admins.
create or replace function public.can_access_content(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null or public.auth_role() is null then false
    when public.is_admin() or p_user = auth.uid() then true
    when public.is_manager() then p_user in (select public.team_ids())
    else false
  end
$$;

-- "Time to post" notifications for the signed-in user. Called while the CRM is open;
-- each post reminds once, and posts more than 3 hours late stay quiet.
create or replace function public.claim_content_reminders()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  if auth.uid() is null or public.auth_role() is null then return 0; end if;
  with due as (
    update public.content_posts set reminded_at = now()
    where user_id = auth.uid() and status = 'ready' and reminded_at is null
      and scheduled_at <= now() and scheduled_at > now() - interval '3 hours'
    returning id, post_date, body
  )
  insert into public.notifications (user_id, title, body, link)
  select auth.uid(), 'Time to post on LinkedIn', left(split_part(body, E'\n', 1), 140), '/outreach/content?date=' || post_date
  from due;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.claim_content_reminders() from public, anon;
grant execute on function public.claim_content_reminders() to authenticated;

alter table public.content_profiles enable row level security;
alter table public.content_notes    enable row level security;
alter table public.content_posts    enable row level security;

create policy content_profiles_all on public.content_profiles for all to authenticated
  using (public.can_access_content(user_id)) with check (public.can_access_content(user_id));
create policy content_notes_all on public.content_notes for all to authenticated
  using (public.can_access_content(user_id)) with check (public.can_access_content(user_id));
create policy content_posts_all on public.content_posts for all to authenticated
  using (public.can_access_content(user_id)) with check (public.can_access_content(user_id));

-- Private bucket for post photos. The server checks access and hands out short-lived
-- links, so no storage policies are needed.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('content', 'content', false, 10485760, '{image/jpeg,image/png,image/webp}')
    on conflict (id) do nothing;
  end if;
end $$;
