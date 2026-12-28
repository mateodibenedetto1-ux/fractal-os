-- ============================================================
-- FRACTAL OS — esquema de base de datos (Supabase / Postgres)
-- Pegá este archivo completo en Supabase → SQL Editor → Run.
-- Es idempotente: se puede volver a correr sin romper nada.
-- ============================================================

create extension if not exists "pgcrypto";

-- ---------- Cuentas ----------
-- Una "organización" es una cuenta. Fractal es la cuenta principal (kind = 'agency')
-- y cada cliente es una subcuenta (kind = 'client') con parent_id = Fractal.
create table if not exists organizations (
  id            uuid primary key default gen_random_uuid(),
  parent_id     uuid references organizations(id) on delete cascade,
  kind          text not null default 'client' check (kind in ('agency','client')),
  name          text not null,
  slug          text not null unique,
  status        text not null default 'activo' check (status in ('onboarding','activo','pausado','finalizado')),
  offer         text,                       -- Consultoría, B2B, Contenido…
  program_month int,                        -- Mes 1..6
  start_date    date,
  next_step     text,
  contact_name  text,
  contact_email text,
  email_domains text[] not null default '{}', -- dominios/emails para asignar llamadas de Fathom automáticamente
  drive_url     text,
  tracker_url   text,
  program_url   text,
  notion_url    text,
  accent        text,                       -- color opcional del portal
  created_at    timestamptz not null default now()
);

create table if not exists profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  full_name  text,
  created_at timestamptz not null default now()
);

create table if not exists memberships (
  user_id    uuid not null references auth.users(id) on delete cascade,
  org_id     uuid not null references organizations(id) on delete cascade,
  role       text not null default 'client' check (role in ('owner','admin','member','client')),
  created_at timestamptz not null default now(),
  primary key (user_id, org_id)
);

-- ---------- Llamadas ----------
create table if not exists calls (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid references organizations(id) on delete cascade, -- null = sin asignar (bandeja)
  title          text not null,
  held_at        timestamptz not null default now(),
  source         text not null default 'manual' check (source in ('fathom','manual','notion')),
  recording_id   bigint unique,
  fathom_url     text,
  share_url      text,
  summary_md     text,
  transcript     jsonb,
  raw            jsonb,
  invitee_emails text[] not null default '{}',
  status         text not null default 'pendiente' check (status in ('pendiente','procesada','error')),
  error          text,
  notion_id      text unique,
  created_at     timestamptz not null default now()
);

-- ---------- Accionables ----------
create table if not exists action_items (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references organizations(id) on delete cascade,
  call_id       uuid references calls(id) on delete set null,
  parent_id     uuid references action_items(id) on delete cascade,
  title         text not null,
  why           text,             -- el "por qué" del accionable
  area          text,             -- Marketing, Contenido, Comercial, Operaciones…
  priority      text check (priority in ('critica','alta','media','baja')),
  owner         text not null default 'cliente' check (owner in ('cliente','fractal')),
  due_date      date,
  done          boolean not null default false,
  done_at       timestamptz,
  position      int not null default 0,
  source        text not null default 'manual' check (source in ('fathom','manual','notion','ia')),
  notion_id     text unique,
  created_at    timestamptz not null default now()
);

-- ---------- Recursos (links compartidos: docs, sheets, carpetas, videos) ----------
create table if not exists resources (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references organizations(id) on delete cascade,
  call_id     uuid references calls(id) on delete set null,
  title       text not null,
  url         text not null,
  kind        text not null default 'link' check (kind in ('doc','sheet','slides','folder','video','page','link')),
  description text,
  created_at  timestamptz not null default now(),
  unique (org_id, url)
);

-- ---------- Biblioteca (documentos escritos dentro del sistema) ----------
create table if not exists documents (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references organizations(id) on delete cascade,
  call_id    uuid references calls(id) on delete set null,
  title      text not null,
  kind       text not null default 'nota',
  body_md    text not null default '',
  visible_to_client boolean not null default true,
  notion_id  text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Roadmap (hitos) ----------
-- Tipos de documento (como constraint aparte para poder ampliarlos sin recrear la tabla)
alter table documents drop constraint if exists documents_kind_check;
alter table documents add constraint documents_kind_check
  check (kind in ('resumen','reporte','objetivos','sop','estrategia','diagnostico','nota'));

create table if not exists milestones (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references organizations(id) on delete cascade,
  title      text not null,
  detail     text,
  due_date   date,
  status     text not null default 'pendiente' check (status in ('pendiente','en_curso','listo')),
  position   int not null default 0,
  notion_id  text unique,
  created_at timestamptz not null default now()
);

-- ---------- Integraciones: un webhook de Fathom por persona del equipo ----------
create table if not exists fathom_connections (
  id             uuid primary key default gen_random_uuid(),
  label          text not null,
  webhook_secret text,                 -- whsec_… que da Fathom al crear el webhook
  last_event_at  timestamptz,
  created_at     timestamptz not null default now()
);

create index if not exists action_items_org_idx on action_items(org_id, done);
create index if not exists calls_org_idx on calls(org_id, held_at desc);
create index if not exists resources_org_idx on resources(org_id);
create index if not exists documents_org_idx on documents(org_id);

-- ============================================================
-- Permisos (Row Level Security)
-- Staff de Fractal (miembros de la cuenta 'agency') ve y edita todo.
-- Un cliente solo ve su propia subcuenta y solo puede marcar accionables.
-- ============================================================

create or replace function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m join organizations o on o.id = m.org_id
    where m.user_id = auth.uid() and o.kind = 'agency' and m.role in ('owner','admin','member')
  );
$$;

create or replace function can_see_org(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_staff() or exists (
    select 1 from memberships m where m.user_id = auth.uid() and m.org_id = target
  );
$$;

alter table organizations      enable row level security;
alter table profiles           enable row level security;
alter table memberships        enable row level security;
alter table calls              enable row level security;
alter table action_items       enable row level security;
alter table resources          enable row level security;
alter table documents          enable row level security;
alter table milestones         enable row level security;
alter table fathom_connections enable row level security;

do $$ declare t text; begin
  foreach t in array array['organizations','profiles','memberships','calls','action_items','resources','documents','milestones','fathom_connections'] loop
    execute format('drop policy if exists staff_all on %I', t);
    execute format('create policy staff_all on %I for all using (is_staff()) with check (is_staff())', t);
  end loop;
end $$;

drop policy if exists client_read on organizations;
create policy client_read on organizations for select using (can_see_org(id));

drop policy if exists self_read on profiles;
create policy self_read on profiles for select using (id = auth.uid());
drop policy if exists self_update on profiles;
create policy self_update on profiles for all using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists self_read on memberships;
create policy self_read on memberships for select using (user_id = auth.uid());

drop policy if exists client_read on calls;
create policy client_read on calls for select using (org_id is not null and can_see_org(org_id));

drop policy if exists client_read on action_items;
create policy client_read on action_items for select using (can_see_org(org_id));
drop policy if exists client_check on action_items;
create policy client_check on action_items for update using (can_see_org(org_id)) with check (can_see_org(org_id));

drop policy if exists client_read on resources;
create policy client_read on resources for select using (can_see_org(org_id));

drop policy if exists client_read on documents;
create policy client_read on documents for select using (can_see_org(org_id) and (visible_to_client or is_staff()));

drop policy if exists client_read on milestones;
create policy client_read on milestones for select using (can_see_org(org_id));

-- El cliente solo puede tocar "done" en sus accionables; el resto de columnas queda bloqueado.
create or replace function guard_client_action_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_staff() then
    if (new.title, new.org_id, new.call_id, new.parent_id, new.area, new.priority, new.owner, new.due_date, new.position, new.why)
       is distinct from
       (old.title, old.org_id, old.call_id, old.parent_id, old.area, old.priority, old.owner, old.due_date, old.position, old.why) then
      raise exception 'Solo podés marcar accionables como completados';
    end if;
  end if;
  new.done_at := case when new.done and not old.done then now() when not new.done then null else old.done_at end;
  return new;
end $$;

drop trigger if exists action_items_guard on action_items;
create trigger action_items_guard before update on action_items
  for each row execute function guard_client_action_update();

-- Perfil automático al crear un usuario
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, new.email, coalesce(
    new.raw_user_meta_data->>'full_name',
    initcap(regexp_replace(split_part(split_part(new.email, '@', 1), '.', 1), '[0-9_-]+', '', 'g'))
  ))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ============================================================
-- Cuenta principal de Fractal
-- ============================================================
insert into organizations (kind, name, slug)
values ('agency', 'Fractal', 'fractal')
on conflict (slug) do nothing;

-- Después de crear tu usuario (registrándote en /login), corré esto
-- reemplazando el email para hacerte dueño de Fractal:
--
-- insert into memberships (user_id, org_id, role)
-- select u.id, o.id, 'owner' from auth.users u, organizations o
-- where u.email = 'TU_EMAIL@gmail.com' and o.slug = 'fractal'
-- on conflict do nothing;
-- Fractal OS · 002 — roadmap por tiempo, conexión con Notion y Laboratorio
-- Idempotente: se puede volver a correr.

-- Bases de Notion de cada cliente
alter table organizations add column if not exists notion_tasks_db text;
alter table organizations add column if not exists notion_roadmap_db text;
alter table organizations add column if not exists notion_calendars jsonb not null default '[]'; -- [{ "id": "...", "label": "Andy" }]
alter table organizations add column if not exists last_synced_at timestamptz;

-- Roadmap: fases (con rango) e hitos (fecha puntual). El estado se calcula por fecha salvo que se fije a mano.
alter table milestones add column if not exists kind text not null default 'hito';
alter table milestones drop constraint if exists milestones_kind_check;
alter table milestones add constraint milestones_kind_check check (kind in ('fase','hito'));
alter table milestones add column if not exists auto_status boolean not null default true;

-- Laboratorio: copia en la app del Atlas de Notion (Notion queda como respaldo y editor alternativo)
create table if not exists lab_entries (
  id          uuid primary key default gen_random_uuid(),
  notion_id   text unique,
  title       text not null,
  tipo        text,      -- Feedback, Falla, Aprendizaje, Hipótesis, Experimento, Decisión, SOP
  area        text,      -- Servicio, Creatividad, Operaciones, Oferta, Comercial, Producto, Finanzas
  estado      text not null default 'Capturado',
  prioridad   text,
  cliente     text,
  responsable text,
  fecha       date,
  fuente      text,
  notas       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table lab_entries enable row level security;
drop policy if exists staff_all on lab_entries;
create policy staff_all on lab_entries for all using (is_staff()) with check (is_staff());
create index if not exists lab_entries_fecha_idx on lab_entries(fecha desc);

-- Fichas del Laboratorio (casos por cliente y criterios). Solo equipo.
create table if not exists lab_pages (
  id         uuid primary key default gen_random_uuid(),
  notion_id  text unique not null,
  section    text not null check (section in ('cliente','criterio')),
  client     text,
  title      text not null,
  happened   text,
  learning   text,
  rule       text,
  summary    text,
  position   int not null default 0
);
alter table lab_pages enable row level security;
drop policy if exists staff_all on lab_pages;
create policy staff_all on lab_pages for all using (is_staff()) with check (is_staff());
-- 003 · Responsable por accionable y cola de cambios pendientes de subir a Notion

alter table organizations add column if not exists responsables jsonb not null default '[]'::jsonb;
-- Cada elemento: { "name": "Marcela", "side": "cliente" | "fractal", "notion_user": "<uuid de usuario de Notion, opcional>" }

alter table action_items add column if not exists responsable text;
alter table action_items add column if not exists notion_dirty boolean not null default false;

create index if not exists action_items_dirty_idx on action_items (org_id) where notion_dirty;

-- El cliente solo puede marcar como hecho; el responsable también queda protegido
create or replace function guard_client_action_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_staff() then
    if (new.title, new.org_id, new.call_id, new.parent_id, new.area, new.priority, new.owner, new.due_date, new.position, new.why, new.responsable)
       is distinct from
       (old.title, old.org_id, old.call_id, old.parent_id, old.area, old.priority, old.owner, old.due_date, old.position, old.why, old.responsable) then
      raise exception 'Solo podés marcar accionables como completados';
    end if;
  end if;
  new.done_at := case when new.done and not old.done then now() when not new.done then null else old.done_at end;
  return new;
end $$;
-- 004 · Tracker interno de Fractal: tareas del equipo en la cuenta principal, con cliente opcional

alter table organizations add column if not exists notion_client_page text;
alter table action_items add column if not exists client_org_id uuid references organizations(id) on delete set null;
-- 005 · Clientes de Consulting y su Segundo cerebro

alter table organizations add column if not exists segment text not null default 'b2b';
alter table organizations drop constraint if exists organizations_segment_check;
alter table organizations add constraint organizations_segment_check check (segment in ('b2b', 'consulting'));

-- Respuestas del Segundo cerebro: un JSON por cliente con claves "seccion.campo"
create table if not exists client_brain (
  org_id     uuid primary key references organizations(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table client_brain enable row level security;
drop policy if exists brain_rw on client_brain;
create policy brain_rw on client_brain for all using (can_see_org(org_id)) with check (can_see_org(org_id));

-- Etapas del recorrido: a qué sección del Segundo cerebro corresponde cada fase y cada tarea
alter table milestones add column if not exists brain_section text;
alter table action_items add column if not exists brain_section text;
-- Las tareas del recorrido tienen su propio origen
alter table action_items drop constraint if exists action_items_source_check;
alter table action_items add constraint action_items_source_check check (source in ('fathom','manual','notion','ia','recorrido'));
-- 006 · Base de Conocimiento de Fractal (bóveda de documentos para la IA). Solo equipo.

create table if not exists kb_documents (
  id          uuid primary key default gen_random_uuid(),
  source_id   text unique,                -- id del archivo en Google Drive
  title       text not null,
  category    text,                       -- Ops, Setting, Closing, Ofertas…
  module      text,                       -- módulo del curso (icp, oferta, brand, …)
  source_url  text,
  kind        text,                       -- doc, sheet, pdf, docx
  content     text,
  chars       int generated always as (coalesce(length(content), 0)) stored,
  summary     text,
  status      text not null default 'ok', -- ok, sin_acceso, sin_texto
  note        text,
  updated_at  timestamptz not null default now()
);
alter table kb_documents enable row level security;
drop policy if exists staff_all on kb_documents;
create policy staff_all on kb_documents for all using (is_staff()) with check (is_staff());

-- Tokens para cargar documentos desde el navegador (se guarda solo el hash)
create table if not exists ingest_tokens (
  token_hash text primary key,
  label      text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table ingest_tokens enable row level security;

-- 007: API key de Anthropic propia de cada cliente de consultoría (cifrada; solo la lee el servidor)
create table if not exists ai_keys (
  org_id uuid primary key references organizations(id) on delete cascade,
  provider text not null default 'anthropic',
  key_enc text not null,
  key_hint text,
  verified_at timestamptz,
  updated_at timestamptz default now(),
  updated_by uuid
);
alter table ai_keys enable row level security;
-- Sin policies: solo el service role (servidor) puede leer o escribir.

-- 008: reuniones internas del equipo (daily, creativity core, editores) y su aprendizaje en el Laboratorio
alter table calls add column if not exists team_kind text;
alter table lab_entries add column if not exists call_id uuid references calls(id) on delete set null;
alter table organizations add column if not exists team_titles jsonb not null default '[]'::jsonb;

-- 009: roadmap personalizado con IA cuando el cliente completa su Segundo cerebro
alter table client_brain add column if not exists roadmap_status text;   -- generando | listo | error
alter table client_brain add column if not exists roadmap_at timestamptz;
alter table client_brain add column if not exists roadmap_error text;
alter table milestones add column if not exists source text;             -- 'ia' = hito del roadmap personalizado
alter table action_items drop constraint if exists action_items_source_check;
alter table action_items add constraint action_items_source_check check (source in ('fathom','manual','notion','ia','recorrido','roadmap'));

-- 010: cada hito y tarea del roadmap personalizado sabe a qué etapa (módulo) pertenece
alter table milestones add column if not exists module text;
alter table action_items add column if not exists module text;

-- 011: cada reunión del equipo queda también en "Llamadas del equipo" (Notion · Fulfillment)
alter table calls add column if not exists notion_page text;

-- 021 · Alumnos del programa Fractal (consultoría grupal evergreen)
alter table organizations drop constraint if exists organizations_segment_check;
alter table organizations add constraint organizations_segment_check check (segment in ('b2b', 'consulting', 'fractal'));
