-- ============================================================================
-- ESCÚCHAME - VISTAS ANALÍTICAS PARA EL PANEL DEL CREADOR
-- ============================================================================

create or replace view public.metricas_historias as
select
  h.id as historia_id,
  h.creador_id,
  h.titulo,
  h.publicated,
  h.estado,
  h.created_at,
  count(distinct v.id)::int as total_vistas,
  count(distinct mg.id)::int as total_me_gusta,
  count(distinct r.id)::int as total_respuestas
from public.historias h
left join public.vistas v on v.historia_id = h.id
left join public.me_gusta_historia mg on mg.historia_id = h.id
left join public.respuestas r on r.historia_id = h.id
where h."delete" = false
group by h.id, h.creador_id, h.titulo, h.publicated, h.estado, h.created_at;

create or replace view public.comparativa_creadores as
with resumen_por_autor as (
  select
    u.id as creador_id,
    count(mh.historia_id) filter (where mh.publicated = true and mh.estado <> 'oculta')::int as historias_publicadas,
    coalesce(sum(mh.total_vistas), 0)::int as visitas_totales,
    coalesce(sum(mh.total_me_gusta), 0)::int as me_gusta_totales,
    case
      when count(mh.historia_id) filter (where mh.publicated = true and mh.estado <> 'oculta') > 0
      then round(
        (sum(mh.total_vistas) filter (where mh.publicated = true and mh.estado <> 'oculta'))::numeric
        / count(mh.historia_id) filter (where mh.publicated = true and mh.estado <> 'oculta'),
        1
      )
      else 0
    end as promedio_vistas_por_historia
  from public.usuarios u
  left join public.metricas_historias mh on mh.creador_id = u.id
  group by u.id
)
select
  a.creador_id,
  a.historias_publicadas,
  a.visitas_totales,
  a.me_gusta_totales,
  a.promedio_vistas_por_historia,
  coalesce(
    (
      select round(avg(o.promedio_vistas_por_historia), 1)
      from resumen_por_autor o
      where o.creador_id <> a.creador_id
        and o.historias_publicadas > 0
    ),
    0
  ) as promedio_vistas_otros_escritores,
  round(
    a.promedio_vistas_por_historia - coalesce(
      (
        select avg(o.promedio_vistas_por_historia)
        from resumen_por_autor o
        where o.creador_id <> a.creador_id
          and o.historias_publicadas > 0
      ),
      0
    ),
    1
  ) as diferencia_vs_otros,
  case
    when coalesce(
      (
        select avg(o.promedio_vistas_por_historia)
        from resumen_por_autor o
        where o.creador_id <> a.creador_id
          and o.historias_publicadas > 0
      ),
      0
    ) > 0
    then round(
      (
        (
          a.promedio_vistas_por_historia - (
            select avg(o.promedio_vistas_por_historia)
            from resumen_por_autor o
            where o.creador_id <> a.creador_id
              and o.historias_publicadas > 0
          )
        ) / (
          select avg(o.promedio_vistas_por_historia)
          from resumen_por_autor o
          where o.creador_id <> a.creador_id
            and o.historias_publicadas > 0
        )
      ) * 100,
      1
    )
    else null
  end as variacion_porcentual_vs_otros
from resumen_por_autor a;

grant select on public.metricas_historias to authenticated;
grant select on public.comparativa_creadores to authenticated;
