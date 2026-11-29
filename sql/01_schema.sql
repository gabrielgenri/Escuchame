-- ============================================================================
-- ESCÚCHAME (BLOG PADRE) - ESQUEMA RELACIONAL COMPLETO (13 TABLAS)
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. USUARIOS
create table if not exists public.usuarios (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null default '',
  biografia text default '',
  foto_perfil text default '',
  facebook text default '',
  gorjeo text default '',
  linkedin text default '',
  instagram text default '',
  admin boolean not null default false,
  save_list uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. CATEGORÍAS
create table if not exists public.categorias (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  biografia text default '',
  imagen text default '',
  imagen_fondo text default '',
  "delete" boolean not null default false,
  created_at timestamptz not null default now()
);

-- 3. HISTORIAS
create table if not exists public.historias (
  id uuid primary key default gen_random_uuid(),
  creador_id uuid not null references public.usuarios(id) on delete cascade,
  categoria_id uuid references public.categorias(id) on delete set null,
  titulo text not null,
  subtitulo text default '',
  contenido text not null default '',
  nota text default '',
  imagen_generada text default '',
  publicated boolean not null default false,
  estado text not null default 'borrador',
  "delete" boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. RESPUESTAS
create table if not exists public.respuestas (
  id uuid primary key default gen_random_uuid(),
  historia_id uuid not null references public.historias(id) on delete cascade,
  creador_id uuid not null references public.usuarios(id) on delete cascade,
  contenido text not null,
  created_at timestamptz not null default now()
);

-- 5. ME GUSTA LA HISTORIA
create table if not exists public.me_gusta_historia (
  id uuid primary key default gen_random_uuid(),
  historia_id uuid not null references public.historias(id) on delete cascade,
  creador_id uuid not null references public.usuarios(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (historia_id, creador_id)
);

-- 6. RESPUESTA DE ME GUSTA
create table if not exists public.respuesta_me_gusta (
  id uuid primary key default gen_random_uuid(),
  respuesta_id uuid not null references public.respuestas(id) on delete cascade,
  creador_id uuid not null references public.usuarios(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (respuesta_id, creador_id)
);

-- 7. VISTAS
create table if not exists public.vistas (
  id uuid primary key default gen_random_uuid(),
  historia_id uuid not null references public.historias(id) on delete cascade,
  usuario_id uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 8. SEGUIDORES
create table if not exists public.seguidores (
  id uuid primary key default gen_random_uuid(),
  creador_id uuid not null references public.usuarios(id) on delete cascade,
  usuario_seguido_id uuid not null references public.usuarios(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (creador_id, usuario_seguido_id),
  check (creador_id <> usuario_seguido_id)
);

-- 9. SEGUIDORES DE GATOS (Seguidores de Categorías)
create table if not exists public.seguidores_de_gatos (
  id uuid primary key default gen_random_uuid(),
  creador_id uuid not null references public.usuarios(id) on delete cascade,
  categoria_id uuid not null references public.categorias(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (creador_id, categoria_id)
);

-- 10. AUTORES SILENCIADOS
create table if not exists public.autores_silenciados (
  id uuid primary key default gen_random_uuid(),
  creador_id uuid not null references public.usuarios(id) on delete cascade,
  autor_silenciado_id uuid not null references public.usuarios(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (creador_id, autor_silenciado_id)
);

-- 11. PUBLICACIONES SILENCIADAS
create table if not exists public.publicaciones_silenciadas (
  id uuid primary key default gen_random_uuid(),
  creador_id uuid not null references public.usuarios(id) on delete cascade,
  historia_id uuid not null references public.historias(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (creador_id, historia_id)
);

-- 12. REPORTAJE (Reportes de Historias)
create table if not exists public.reportaje (
  id uuid primary key default gen_random_uuid(),
  creador_id uuid not null references public.usuarios(id) on delete cascade,
  historia_id uuid not null references public.historias(id) on delete cascade,
  tipo text not null default 'Contenido inapropiado',
  revisado boolean not null default false,
  created_at timestamptz not null default now()
);

-- 13. INFORMAR AL USUARIO (Reportes de Perfiles)
create table if not exists public.informar_al_usuario (
  id uuid primary key default gen_random_uuid(),
  creador_id uuid not null references public.usuarios(id) on delete cascade,
  usuario_reportado_id uuid not null references public.usuarios(id) on delete cascade,
  motivo text not null default '',
  revisado boolean not null default false,
  created_at timestamptz not null default now()
);

-- Trigger automático para crear perfil en public.usuarios al registrarse en auth.users
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.usuarios (id, nombre)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'nombre', ''), split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Vista pública segura de autores (sin exponer admin ni save_list)
create or replace view public.perfiles_publicos as
select
  id,
  nombre,
  biografia,
  foto_perfil,
  facebook,
  gorjeo,
  linkedin,
  instagram,
  created_at
from public.usuarios;

grant select on public.perfiles_publicos to anon, authenticated;

-- Habilitar RLS en todas las tablas
alter table public.usuarios enable row level security;
alter table public.categorias enable row level security;
alter table public.historias enable row level security;
alter table public.respuestas enable row level security;
alter table public.me_gusta_historia enable row level security;
alter table public.respuesta_me_gusta enable row level security;
alter table public.vistas enable row level security;
alter table public.seguidores enable row level security;
alter table public.seguidores_de_gatos enable row level security;
alter table public.autores_silenciados enable row level security;
alter table public.publicaciones_silenciadas enable row level security;
alter table public.reportaje enable row level security;
alter table public.informar_al_usuario enable row level security;

-- Categorías iniciales semilla
insert into public.categorias (nombre, biografia)
values
  ('Cultura y Sociedad', 'Crónicas, ensayos y miradas sobre la vida contemporánea.'),
  ('Tecnología e IA', 'Transformación digital, software libre y cultura algorítmica.'),
  ('Literatura y Ensayo', 'Relatos breves, crítica literaria y escritura creativa.'),
  ('Política y Territorio', 'Debates públicos, comunidad y pensamiento crítico.')
on conflict (nombre) do nothing;
