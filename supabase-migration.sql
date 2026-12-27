-- OrdemVerso: migração sugerida (executar no SQL Editor do Supabase com cuidado)
-- Objetivo: reduzir duplicação/perda silenciosa e preparar modelo por obra/fonte.
-- NÃO apaga dados existentes.

create extension if not exists pgcrypto;

-- Biblioteca do usuário (compatível com o app atual: user_id + client_id)
alter table if exists public.library_items add column if not exists work_id text;
alter table if exists public.library_items add column if not exists provider text;
alter table if exists public.library_items add column if not exists provider_id text;
alter table if exists public.library_items add column if not exists updated_at timestamptz not null default now();
alter table if exists public.library_items add column if not exists version integer not null default 1;

-- Garante unicidade por usuário + item cliente (já usado pelo app)
create unique index if not exists library_items_user_client_uidx
  on public.library_items (user_id, client_id);

-- Evita duplicar mesma fonte externa para o mesmo usuário quando provider_id existir
create unique index if not exists library_items_user_provider_uidx
  on public.library_items (user_id, provider, provider_id)
  where provider is not null and provider_id is not null;

-- Progresso de guias
alter table if exists public.guide_progress add column if not exists updated_at timestamptz not null default now();
create unique index if not exists guide_progress_user_guide_entry_uidx
  on public.guide_progress (user_id, guide_id, entry_index);

-- Cache de capas (leitura pública, escrita deve ser restrita idealmente por função/RLS)
create table if not exists public.catalog_cover_cache (
  title_key text primary key,
  title text,
  cover_url text not null,
  source text,
  updated_at timestamptz not null default now()
);

-- RLS recomendado (ajustar conforme políticas existentes)
alter table public.library_items enable row level security;
alter table public.guide_progress enable row level security;
alter table public.catalog_cover_cache enable row level security;

-- Políticas mínimas (não recria se já existirem com nomes diferentes; revisar antes)
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='library_items' and policyname='library_items_owner_select') then
    create policy library_items_owner_select on public.library_items for select using (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='library_items' and policyname='library_items_owner_insert') then
    create policy library_items_owner_insert on public.library_items for insert with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='library_items' and policyname='library_items_owner_update') then
    create policy library_items_owner_update on public.library_items for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='library_items' and policyname='library_items_owner_delete') then
    create policy library_items_owner_delete on public.library_items for delete using (auth.uid() = user_id);
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='guide_progress' and policyname='guide_progress_owner_select') then
    create policy guide_progress_owner_select on public.guide_progress for select using (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='guide_progress' and policyname='guide_progress_owner_insert') then
    create policy guide_progress_owner_insert on public.guide_progress for insert with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='guide_progress' and policyname='guide_progress_owner_update') then
    create policy guide_progress_owner_update on public.guide_progress for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='guide_progress' and policyname='guide_progress_owner_delete') then
    create policy guide_progress_owner_delete on public.guide_progress for delete using (auth.uid() = user_id);
  end if;
end $$;

-- catalog_cover_cache: leitura pública. Escrita pública é arriscada; prefira Edge Function.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='catalog_cover_cache' and policyname='catalog_cover_cache_public_select') then
    create policy catalog_cover_cache_public_select on public.catalog_cover_cache for select using (true);
  end if;
end $$;
