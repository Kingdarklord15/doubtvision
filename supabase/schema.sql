-- DoubtVision — Supabase schema. Run in the Supabase SQL editor.
-- The server uses the service-role key, so RLS stays enabled with no public policies
-- (browsers never talk to these tables directly).

create table if not exists lessons (
  id          text primary key,              -- normalised cache key (meaning + level + language)
  title       text not null,
  level       text not null,
  data        jsonb not null,                -- full verified Lesson JSON
  created_at  timestamptz not null default now()
);

create table if not exists chat_messages (
  id          bigserial primary key,
  lesson_id   text not null,
  session_id  text not null,
  role        text not null check (role in ('user', 'assistant')),
  content     text not null,
  created_at  timestamptz not null default now()
);
create index if not exists chat_messages_lesson_idx on chat_messages (lesson_id, created_at);

create table if not exists reports (
  id          bigserial primary key,
  lesson_id   text not null,
  scene_id    text,
  message_id  text,
  kind        text not null check (kind in ('scene', 'chat')),
  note        text not null default '',
  context     jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists reports_lesson_idx on reports (lesson_id);

alter table lessons enable row level security;
alter table chat_messages enable row level security;
alter table reports enable row level security;

-- Doubts the clarify model judged clear (lets identical doubts skip the clarify LLM call).
create table if not exists doubt_aliases (
  key text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table doubt_aliases enable row level security;

-- Fully verified scenes, reusable when the same outline stub comes up again.
create table if not exists scene_cache (
  key text primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table scene_cache enable row level security;

-- Optional: natural-voice audio cache (TTS_PROVIDER != none). Create a PRIVATE
-- Storage bucket named "tts-audio" (Dashboard → Storage → New bucket). Without it,
-- clips are cached in memory only.
