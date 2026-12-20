-- A página onde aconteceu cada interacção lenta (30/11).
--
-- As métricas de uma visita ficam na página onde ela começou (como na Google), e numa SPA a interacção lenta pode ser
-- noutra: a equipa entra pela página inicial e trabalha no /admin, e a INP de 976 ms do computador ia toda para a
-- inicial. O site passa a mandar, no INP, a página onde a pessoa tocou (lib/telemetry.js, `paginaDaInteraccao`; cortada
-- na Edge Function como a da visita), e public.site_health_causas devolve a mais frequente de cada causa (`pagina`).
--
-- O tipo de resultado muda, e por isso a função apaga-se e cria-se de novo (na mesma transacção da migração).
--
-- Reverter: a public.site_health_causas de 20261129090000_saude_com_a_causa.

drop function if exists public.site_health_causas(integer, text, text, text);
create or replace function public.site_health_causas(
  p_days integer default 7,
  p_page text default '*',
  p_device text default 'mobile',
  p_name text default 'LCP'
)
returns table (alvo text, amostras bigint, p75 double precision, partes jsonb, momento text, tipo text, pagina text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('manage_settings') then
    raise exception 'Sem permissão para ver a saúde do site.' using errcode = '42501';
  end if;
  return query
    with ev as (
      select e.value,
             coalesce(nullif(e.detail ->> 'target', ''), '') as alv,
             e.detail
        from private.site_events e
       where e.kind = 'vital'
         and e.name = upper(coalesce(p_name, 'LCP'))
         and e.device = coalesce(p_device, 'mobile')
         and e.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 30)))
         -- '*' é toda a loja sem o painel da equipa, como a linha de topo de site_health_vitals
         and (case when coalesce(p_page, '*') = '*' then e.page <> '/admin' and e.page not like '/admin/%'
                   else e.page = p_page end)
    ), grupos as (
      select ev.alv, count(*) as n, private.site_health_p75(array_agg(ev.value)) as p75v,
             mode() within group (order by ev.detail ->> 'momento') as mom,
             mode() within group (order by ev.detail ->> 'tipo') as tp,
             mode() within group (order by ev.detail ->> 'pagina') as pg
        from ev
       group by ev.alv
    ), medianas as (
      select ev.alv, k.key, percentile_cont(0.5) within group (order by k.value::double precision) as med
        from ev
        cross join lateral jsonb_each_text(case when jsonb_typeof(ev.detail -> 'partes') = 'object' then ev.detail -> 'partes' else '{}'::jsonb end) k
       where k.value ~ '^[0-9]+(\.[0-9]+)?$'
       group by ev.alv, k.key
    )
    select g.alv, g.n, g.p75v,
           coalesce((select jsonb_object_agg(m.key, round(m.med::numeric)) from medianas m where m.alv = g.alv), '{}'::jsonb),
           g.mom, g.tp, g.pg
      from grupos g
     order by g.n desc, g.p75v desc nulls last
     limit 12;
end;
$$;
revoke all on function public.site_health_causas(integer, text, text, text) from public, anon;
grant execute on function public.site_health_causas(integer, text, text, text) to authenticated;
