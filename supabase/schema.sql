-- Water Polo Tournament — Supabase schema
-- Run this in the Supabase SQL editor (or via `supabase db push`).

create extension if not exists "pgcrypto";

-- ── Tables ────────────────────────────────────────────────────────────────

create table venues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location_tag text,
  address text
);

create table teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  venue_id uuid references venues(id) on delete set null,
  coach_name text,
  logo_large_scale int not null default 100,
  logo_large_x int not null default 50,
  logo_large_y int not null default 50,
  created_at timestamptz not null default now()
);

create table players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  cap_number int,
  photo_url text,
  position text check (position in ('portiere','difensore','centrovasca','centroboa','attaccante','universale')),
  goals_count int not null default 0
);

create table matches (
  id uuid primary key default gen_random_uuid(),
  home_team_id uuid not null references teams(id) on delete cascade,
  away_team_id uuid not null references teams(id) on delete cascade,
  venue_id uuid references venues(id) on delete set null,
  date_time timestamptz,
  status text not null default 'scheduled' check (status in ('scheduled','live','completed')),
  home_score int not null default 0,
  away_score int not null default 0,
  round_type text not null default 'andata' check (round_type in ('andata','ritorno')),
  giornata int not null default 1,
  stream_url text,
  check (home_team_id <> away_team_id)
);

create table match_goals (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches(id) on delete cascade,
  player_id uuid references players(id) on delete cascade,
  team_id uuid not null references teams(id) on delete cascade,
  quarter int,
  goal_time text,
  created_at timestamptz not null default now()
);

create table settings (
  id uuid primary key default gen_random_uuid(),
  tournament_title text not null default 'Serie B - Girone 3',
  tournament_subtitle text,
  logo_url text,
  home_bg_url text,
  header_bg_url text,
  primary_color text default '#e10f21',
  secondary_color text default '#d4af37',
  active_round text,
  info_text text,
  info_image_url text,
  info_email text,
  theme text not null default 'classic' check (theme in ('classic','lane','regulation','classic-light','lane-light','regulation-light'))
);

create table news_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  image_url text,
  created_at timestamptz not null default now()
);

-- Convenience indexes for the queries used by the app
create index matches_status_idx on matches(status);
create index matches_date_time_idx on matches(date_time);
create index matches_round_giornata_idx on matches(round_type, giornata);
create index players_team_id_idx on players(team_id);
create index match_goals_match_id_idx on match_goals(match_id);
create index news_posts_created_at_idx on news_posts(created_at desc);
create index teams_venue_id_idx on teams(venue_id);

-- ── Row Level Security ───────────────────────────────────────────────────
-- Public (anon) role: read-only access to everything.
-- Authenticated role (the tournament Admin): full read/write access.

alter table teams enable row level security;
alter table venues enable row level security;
alter table players enable row level security;
alter table matches enable row level security;
alter table match_goals enable row level security;
alter table settings enable row level security;
alter table news_posts enable row level security;

create policy "public read teams" on teams for select using (true);
create policy "public read venues" on venues for select using (true);
create policy "public read players" on players for select using (true);
create policy "public read matches" on matches for select using (true);
create policy "public read match_goals" on match_goals for select using (true);
create policy "public read settings" on settings for select using (true);
create policy "public read news_posts" on news_posts for select using (true);

create policy "admin write teams" on teams for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "admin write venues" on venues for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "admin write players" on players for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "admin write matches" on matches for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "admin write match_goals" on match_goals for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "admin write settings" on settings for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "admin write news_posts" on news_posts for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

-- ── Storage ──────────────────────────────────────────────────────────────
-- Public bucket for team logos, player photos, and branding images.

insert into storage.buckets (id, name, public)
values ('branding', 'branding', true)
on conflict (id) do nothing;

create policy "public read branding files" on storage.objects
  for select using (bucket_id = 'branding');

create policy "admin upload branding files" on storage.objects
  for insert to authenticated with check (bucket_id = 'branding');

create policy "admin update branding files" on storage.objects
  for update to authenticated using (bucket_id = 'branding');

create policy "admin delete branding files" on storage.objects
  for delete to authenticated using (bucket_id = 'branding');

-- ── Seed row for settings (branding needs exactly one row) ─────────────────
insert into settings (tournament_title, tournament_subtitle, active_round, info_text)
values ('Serie B - Girone 3', 'Stagione 2026', 'Girone di andata', '(c) 2026 Nicola De Santis - Waterpolo Shots. Tutti i diritti sono riservati.');

-- ── Realtime (optional but recommended for live scores) ────────────────────
alter publication supabase_realtime add table matches;
alter publication supabase_realtime add table match_goals;
alter publication supabase_realtime add table players;
alter publication supabase_realtime add table news_posts;

-- ── Migration for projects that already ran an earlier version of this
-- schema (safe to re-run — every statement is guarded) ─────────────────────
-- Adds: matches.giornata (matchday number), makes matches.date_time
-- nullable (auto-generated Ritorno fixtures start without a date), and
-- makes matches.round_type required with an 'andata' default.

alter table matches add column if not exists giornata int not null default 1;
alter table matches alter column date_time drop not null;
alter table matches alter column round_type set default 'andata';
update matches set round_type = 'andata' where round_type is null;
alter table matches alter column round_type set not null;

create index if not exists matches_round_giornata_idx on matches(round_type, giornata);

-- Adds: teams.venue_id (the team's home pool, editable in Admin → Squadre).
alter table teams add column if not exists venue_id uuid references venues(id) on delete set null;
create index if not exists teams_venue_id_idx on teams(venue_id);

-- Adds: teams.logo_large_scale/x/y — lets the admin resize and reposition
-- the large background team logo on the player card page.
alter table teams add column if not exists logo_large_scale int not null default 100;
alter table teams add column if not exists logo_large_x int not null default 50;
alter table teams add column if not exists logo_large_y int not null default 50;

-- Adds: teams.coach_name (allenatore), editable in Admin → Squadre.
alter table teams add column if not exists coach_name text;

-- Adds: matches.stream_url (optional live-stream link, editable in Admin → Partite).
alter table matches add column if not exists stream_url text;

-- Allows: match_goals.player_id to be null — a goal can be logged for a team
-- without a known/registered scorer, editable in Admin → Partite.
alter table match_goals alter column player_id drop not null;

-- Adds: settings.info_text / info_image_url / info_email (the "i" info
-- popup, editable in Admin → Impostazioni).
alter table settings add column if not exists info_text text;
alter table settings add column if not exists info_image_url text;
alter table settings add column if not exists info_email text;
update settings set info_text = '(c) 2026 Nicola De Santis - Waterpolo Shots. Tutti i diritti sono riservati.'
  where info_text is null;

-- Adds: settings.theme — now 6 options: 'classic', 'lane', 'regulation' and
-- their light counterparts 'classic-light', 'lane-light', 'regulation-light'
-- (same shapes/layout, white background + black text instead of dark).
-- Lets the admin switch the whole site's visual style at any time from
-- Admin → Impostazioni.
alter table settings add column if not exists theme text not null default 'classic';
alter table settings drop constraint if exists settings_theme_check;
alter table settings add constraint settings_theme_check
  check (theme in ('classic','lane','regulation','classic-light','lane-light','regulation-light'));

-- Adds: match_goals.created_at, so the per-match goal log (Admin → Partite →
-- modifica partita) can be listed in the order goals were actually added.
alter table match_goals add column if not exists created_at timestamptz not null default now();

-- Adds: two more player roles, 'centrovasca' and 'universale'. A player whose
-- role is unknown keeps players.position = NULL (the check allows NULL).
-- Needed for Admin → Giocatori: without it, saving a player with one of the
-- new roles fails with a check-constraint error.
alter table players drop constraint if exists players_position_check;
alter table players add constraint players_position_check
  check (position in ('portiere','difensore','centrovasca','centroboa','attaccante','universale'));

-- ══ MULTI-TOURNAMENT (several championships on the same site) ══════════════
-- Each row of `settings` is now ONE TOURNAMENT: its title/subtitle/branding
-- AND its public path (slug = Titolo torneo + Sottotitolo, e.g.
-- /serie-b-girone-3-stagione-2026). Teams, venues, matches and news belong
-- to a tournament through tournament_id; players hang off their team and
-- goals off their match, so they follow automatically.
--
-- !! REQUIRED: the site reads tournaments by slug, so until this block has
-- !! run the public pages show "database da aggiornare". Safe to re-run.
-- Existing data is assigned to the existing tournament (the oldest
-- `settings` row).

alter table settings add column if not exists created_at timestamptz not null default now();
alter table settings add column if not exists slug text;

-- Slug for tournaments that don't have one yet. Same rules as lib/slug.ts.
update settings
set slug = coalesce(
  nullif(
    trim(both '-' from regexp_replace(
      lower(translate(
        coalesce(tournament_title, '') || ' ' || coalesce(tournament_subtitle, ''),
        'àáâäèéêëìíîïòóôöùúûüçÀÁÂÄÈÉÊËÌÍÎÏÒÓÔÖÙÚÛÜÇ',
        'aaaaeeeeiiiioooouuuucAAAAEEEEIIIIOOOOUUUUC'
      )),
      '[^a-z0-9]+', '-', 'g'
    )),
    ''
  ),
  'torneo'
)
where slug is null;

alter table settings alter column slug set not null;
create unique index if not exists settings_slug_idx on settings(slug);

alter table teams     add column if not exists tournament_id uuid references settings(id) on delete cascade;
alter table venues    add column if not exists tournament_id uuid references settings(id) on delete cascade;
alter table matches   add column if not exists tournament_id uuid references settings(id) on delete cascade;
alter table news_posts add column if not exists tournament_id uuid references settings(id) on delete cascade;

update teams      set tournament_id = (select id from settings order by created_at, id limit 1) where tournament_id is null;
update venues     set tournament_id = (select id from settings order by created_at, id limit 1) where tournament_id is null;
update matches    set tournament_id = (select id from settings order by created_at, id limit 1) where tournament_id is null;
update news_posts set tournament_id = (select id from settings order by created_at, id limit 1) where tournament_id is null;

alter table teams      alter column tournament_id set not null;
alter table venues     alter column tournament_id set not null;
alter table matches    alter column tournament_id set not null;
alter table news_posts alter column tournament_id set not null;

create index if not exists teams_tournament_id_idx      on teams(tournament_id);
create index if not exists venues_tournament_id_idx     on venues(tournament_id);
create index if not exists matches_tournament_id_idx    on matches(tournament_id);
create index if not exists news_posts_tournament_id_idx on news_posts(tournament_id);

-- ══ PERFORMANCE (faster scorers ranking and goal lookups) ══════════════════
-- player_goal_totals: one row per scorer with their total goals. The site
-- reads this instead of downloading every goal ever scored to count them.
-- Optional but recommended: without it the site falls back to the slower
-- count. Safe to re-run.
create or replace view player_goal_totals as
  select player_id, count(*)::int as goals
  from match_goals
  where player_id is not null
  group by player_id;
grant select on player_goal_totals to anon, authenticated;

create index if not exists match_goals_player_id_idx on match_goals(player_id);
create index if not exists matches_tournament_status_date_idx on matches(tournament_id, status, date_time);

-- ══ CAP NUMBER OPTIONAL ════════════════════════════════════════════════════
-- A player may have no cap number (yet) and a team may have several players
-- with the same number. Without this, saving a player with an empty number
-- fails. Safe to re-run.
alter table players alter column cap_number drop not null;

-- ══ ACTIVE ROUND TEXT STYLE (Admin → Impostazioni → "Giornata attiva") ═════
-- Size, weight and colour of the "Giornata attiva" line shown on top of every
-- public page. NULL = keep the default look (12 px, normal, gold).
-- Optional: until this block runs the site works as before, and only
-- changing the style in the Admin is rejected. Safe to re-run.
alter table settings add column if not exists active_round_size int;
alter table settings add column if not exists active_round_weight text;
alter table settings add column if not exists active_round_color text;

alter table settings drop constraint if exists settings_active_round_size_check;
alter table settings add constraint settings_active_round_size_check
  check (active_round_size is null or active_round_size between 8 and 64);
alter table settings drop constraint if exists settings_active_round_weight_check;
alter table settings add constraint settings_active_round_weight_check
  check (active_round_weight is null or active_round_weight in ('normal', 'bold'));
alter table settings drop constraint if exists settings_active_round_color_check;
alter table settings add constraint settings_active_round_color_check
  check (active_round_color is null or active_round_color ~ '^#[0-9a-fA-F]{6}$');
