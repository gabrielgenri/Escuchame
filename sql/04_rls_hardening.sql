-- ============================================================================
-- ESCÚCHAME - ENDURECIMIENTO RLS Y PROTECCIÓN DE CAMPOS SENSIBLES (PRODUCCIÓN)
-- ============================================================================

create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select u.admin from public.usuarios u where u.id = auth.uid()),
    false
  );
$$;

grant execute on function public.es_admin() to anon, authenticated;

-- Protección de columna admin
create or replace function public.proteger_campos_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.admin is distinct from old.admin and not public.es_admin() then
    raise exception 'No tienes permisos para modificar el estado de administrador.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proteger_campos_usuario on public.usuarios;
create trigger trg_proteger_campos_usuario
  before update on public.usuarios
  for each row execute procedure public.proteger_campos_usuario();

-- Usuarios
drop policy if exists "usuarios_select_propio" on public.usuarios;
create policy "usuarios_select_propio"
  on public.usuarios for select
  to authenticated
  using (auth.uid() = id or public.es_admin());

drop policy if exists "usuarios_update_propio" on public.usuarios;
create policy "usuarios_update_propio"
  on public.usuarios for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Historias
drop policy if exists "historias_select_anon" on public.historias;
create policy "historias_select_anon"
  on public.historias for select
  to anon
  using ("delete" = false and publicated = true and estado <> 'oculta');

drop policy if exists "historias_select_authenticated" on public.historias;
create policy "historias_select_authenticated"
  on public.historias for select
  to authenticated
  using (
    ("delete" = false and publicated = true and estado <> 'oculta')
    or auth.uid() = creador_id
    or public.es_admin()
  );

drop policy if exists "historias_insert_authenticated" on public.historias;
create policy "historias_insert_authenticated"
  on public.historias for insert
  to authenticated
  with check (auth.uid() = creador_id);

drop policy if exists "historias_update_owner_or_admin" on public.historias;
create policy "historias_update_owner_or_admin"
  on public.historias for update
  to authenticated
  using (auth.uid() = creador_id or public.es_admin())
  with check (auth.uid() = creador_id or public.es_admin());

drop policy if exists "historias_delete_owner_or_admin" on public.historias;
create policy "historias_delete_owner_or_admin"
  on public.historias for delete
  to authenticated
  using (auth.uid() = creador_id or public.es_admin());

-- Categorías
drop policy if exists "categorias_select_public" on public.categorias;
create policy "categorias_select_public"
  on public.categorias for select
  using ("delete" = false);

drop policy if exists "categorias_admin_write" on public.categorias;
create policy "categorias_admin_write"
  on public.categorias for all
  to authenticated
  using (public.es_admin())
  with check (public.es_admin());

-- Respuestas
drop policy if exists "respuestas_select_public" on public.respuestas;
create policy "respuestas_select_public"
  on public.respuestas for select
  using (true);

drop policy if exists "respuestas_insert_auth" on public.respuestas;
create policy "respuestas_insert_auth"
  on public.respuestas for insert
  to authenticated
  with check (auth.uid() = creador_id);

drop policy if exists "respuestas_update_owner_or_admin" on public.respuestas;
create policy "respuestas_update_owner_or_admin"
  on public.respuestas for update
  to authenticated
  using (auth.uid() = creador_id or public.es_admin())
  with check (auth.uid() = creador_id or public.es_admin());

drop policy if exists "respuestas_delete_owner_or_admin" on public.respuestas;
create policy "respuestas_delete_owner_or_admin"
  on public.respuestas for delete
  to authenticated
  using (auth.uid() = creador_id or public.es_admin());

-- Me gusta historia
drop policy if exists "me_gusta_historia_select" on public.me_gusta_historia;
create policy "me_gusta_historia_select" on public.me_gusta_historia for select using (true);
drop policy if exists "me_gusta_historia_insert" on public.me_gusta_historia;
create policy "me_gusta_historia_insert" on public.me_gusta_historia for insert to authenticated with check (auth.uid() = creador_id);
drop policy if exists "me_gusta_historia_delete" on public.me_gusta_historia;
create policy "me_gusta_historia_delete" on public.me_gusta_historia for delete to authenticated using (auth.uid() = creador_id);

-- Respuesta me gusta
drop policy if exists "respuesta_me_gusta_select" on public.respuesta_me_gusta;
create policy "respuesta_me_gusta_select" on public.respuesta_me_gusta for select using (true);
drop policy if exists "respuesta_me_gusta_insert" on public.respuesta_me_gusta;
create policy "respuesta_me_gusta_insert" on public.respuesta_me_gusta for insert to authenticated with check (auth.uid() = creador_id);
drop policy if exists "respuesta_me_gusta_delete" on public.respuesta_me_gusta;
create policy "respuesta_me_gusta_delete" on public.respuesta_me_gusta for delete to authenticated using (auth.uid() = creador_id);

-- Vistas
drop policy if exists "vistas_select_public" on public.vistas;
create policy "vistas_select_public" on public.vistas for select using (true);
drop policy if exists "vistas_insert_controlled" on public.vistas;
create policy "vistas_insert_controlled" on public.vistas for insert
  with check (usuario_id is null or auth.uid() = usuario_id);

-- Seguidores
drop policy if exists "seguidores_select_public" on public.seguidores;
create policy "seguidores_select_public" on public.seguidores for select using (true);
drop policy if exists "seguidores_insert_own" on public.seguidores;
create policy "seguidores_insert_own" on public.seguidores for insert to authenticated with check (auth.uid() = creador_id);
drop policy if exists "seguidores_delete_own" on public.seguidores;
create policy "seguidores_delete_own" on public.seguidores for delete to authenticated using (auth.uid() = creador_id);

-- Seguidores de gatos
drop policy if exists "seguidores_de_gatos_select_public" on public.seguidores_de_gatos;
create policy "seguidores_de_gatos_select_public" on public.seguidores_de_gatos for select using (true);
drop policy if exists "seguidores_de_gatos_insert_own" on public.seguidores_de_gatos;
create policy "seguidores_de_gatos_insert_own" on public.seguidores_de_gatos for insert to authenticated with check (auth.uid() = creador_id);
drop policy if exists "seguidores_de_gatos_delete_own" on public.seguidores_de_gatos;
create policy "seguidores_de_gatos_delete_own" on public.seguidores_de_gatos for delete to authenticated using (auth.uid() = creador_id);

-- Autores silenciados
drop policy if exists "autores_silenciados_select_own" on public.autores_silenciados;
create policy "autores_silenciados_select_own" on public.autores_silenciados for select to authenticated using (auth.uid() = creador_id or public.es_admin());
drop policy if exists "autores_silenciados_insert_own" on public.autores_silenciados;
create policy "autores_silenciados_insert_own" on public.autores_silenciados for insert to authenticated with check (auth.uid() = creador_id);
drop policy if exists "autores_silenciados_delete_own" on public.autores_silenciados;
create policy "autores_silenciados_delete_own" on public.autores_silenciados for delete to authenticated using (auth.uid() = creador_id);

-- Publicaciones silenciadas
drop policy if exists "publicaciones_silenciadas_select_own" on public.publicaciones_silenciadas;
create policy "publicaciones_silenciadas_select_own" on public.publicaciones_silenciadas for select to authenticated using (auth.uid() = creador_id or public.es_admin());
drop policy if exists "publicaciones_silenciadas_insert_own" on public.publicaciones_silenciadas;
create policy "publicaciones_silenciadas_insert_own" on public.publicaciones_silenciadas for insert to authenticated with check (auth.uid() = creador_id);
drop policy if exists "publicaciones_silenciadas_delete_own" on public.publicaciones_silenciadas;
create policy "publicaciones_silenciadas_delete_own" on public.publicaciones_silenciadas for delete to authenticated using (auth.uid() = creador_id);

-- Reportaje
drop policy if exists "reportaje_select_owner_or_admin" on public.reportaje;
create policy "reportaje_select_owner_or_admin"
  on public.reportaje for select
  to authenticated
  using (auth.uid() = creador_id or public.es_admin());

drop policy if exists "reportaje_insert_auth" on public.reportaje;
create policy "reportaje_insert_auth"
  on public.reportaje for insert
  to authenticated
  with check (auth.uid() = creador_id and revisado = false);

drop policy if exists "reportaje_update_admin" on public.reportaje;
create policy "reportaje_update_admin"
  on public.reportaje for update
  to authenticated
  using (public.es_admin())
  with check (public.es_admin());

drop policy if exists "reportaje_delete_admin" on public.reportaje;
create policy "reportaje_delete_admin"
  on public.reportaje for delete
  to authenticated
  using (public.es_admin());

-- Informar al usuario
drop policy if exists "informar_al_usuario_select_owner_or_admin" on public.informar_al_usuario;
create policy "informar_al_usuario_select_owner_or_admin"
  on public.informar_al_usuario for select
  to authenticated
  using (auth.uid() = creador_id or public.es_admin());

drop policy if exists "informar_al_usuario_insert_auth" on public.informar_al_usuario;
create policy "informar_al_usuario_insert_auth"
  on public.informar_al_usuario for insert
  to authenticated
  with check (auth.uid() = creador_id and revisado = false);

drop policy if exists "informar_al_usuario_update_admin" on public.informar_al_usuario;
create policy "informar_al_usuario_update_admin"
  on public.informar_al_usuario for update
  to authenticated
  using (public.es_admin())
  with check (public.es_admin());

drop policy if exists "informar_al_usuario_delete_admin" on public.informar_al_usuario;
create policy "informar_al_usuario_delete_admin"
  on public.informar_al_usuario for delete
  to authenticated
  using (public.es_admin());
