-- Saúde do site com a causa de cada métrica (análise de 29/11).
--
-- O painel da equipa (/admin) tinha, no computador, LCP p75 de 6,7 s, INP de 684 ms e CLS de 0,25 (14 dias até 29/11),
-- mas cada medição trazia só o valor: não se sabia que elemento demorava, nem o que a pessoa tocou. O site passa a
-- mandar a causa (lib/telemetry.js, `causaDaMetrica`; cortada na Edge Function, telemetry.ts, `cleanCause`) em
-- private.site_events.detail: o elemento (`target`), o tipo de interacção, o momento do carregamento e as partes do
-- tempo (`partes`, em ms).
--
-- public.site_health_causas junta as medições de uma métrica, numa página e num aparelho, pelo elemento: quantas, o
-- p75, e a mediana de cada parte do tempo. É o que o painel mostra ao carregar numa métrica (Sistema → Saúde do site).
-- As medições antigas, sem causa, ficam juntas em «sem elemento».
--
-- Reverter: drop function public.site_health_causas(integer, text, text, text).

create or replace function public.site_health_causas(
  p_days integer default 7,
  p_page text default '*',
  p_device text default 'mobile',
  p_name text default 'LCP'
)
returns table (alvo text, amostras bigint, p75 double precision, partes jsonb, momento text, tipo text)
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
             mode() within group (order by ev.detail ->> 'tipo') as tp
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
           g.mom, g.tp
      from grupos g
     order by g.n desc, g.p75v desc nulls last
     limit 12;
end;
$$;
revoke all on function public.site_health_causas(integer, text, text, text) from public, anon;
grant execute on function public.site_health_causas(integer, text, text, text) to authenticated;
