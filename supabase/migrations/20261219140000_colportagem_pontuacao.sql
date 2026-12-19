-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- A pontuação dos colportores: pontos por mês (ou por ano), estrelas de 1 a 5 pelo desempenho, insígnias pelos marcos
-- de sempre e a classificação de todos (todos vêem a classificação; o detalhe de cada um, só o próprio e a equipa).
--
-- Os pontos (as regras ficam em colporteur_settings.pontuacao; a equipa muda-as no painel):
--   vendas          1 ponto por cada 1 000 Kz vendidos (relatórios validados)
--   horas           4 pontos por hora (relatórios validados)
--   trabalho        1 por visita, 10 por estudo bíblico, 5 por interessado, 50 por baptismo
--   disciplina      20 por relatório enviado a tempo (até terça-feira depois da semana), 1 por cada 2 000 Kz entregues
--                   à livraria (contas em dia), 15 por encomenda entregue a um cliente
--   avaliações      10 por cada avaliação de 4 estrelas e 15 por cada de 5 (as escondidas pela equipa não contam)
-- Um relatório conta no mês em que a semana acaba (domingo); o dinheiro, no dia do movimento; a entrega, no dia em que
-- se fez; a avaliação, no dia em que o cliente a escreveu.
--
-- As estrelas do mês: 1 estrela a partir de 100 pontos, 2 de 300, 3 de 600, 4 de 900, 5 de 1 300 (mudam-se no painel).
-- No ano, os limiares multiplicam-se pelos meses já passados.
-- As insígnias (de sempre): horas 100/500/1000/2000, vendas 1/5/10 milhões, estudos 10/50/100, baptismos 1/10/25,
-- relatórios a tempo 4/12/52, entregas 10/50/100, anos de colportagem 1/5/10 e avaliações (média 4,5 com 5 ou mais;
-- 4,8 com 20 ou mais). As avaliações dos clientes continuam à parte (as estrelas do cartão).
--
-- Reverter: drop function public.colportagem_classificacao(text, date); drop function private.pontuacao_regras();
--   drop function private.insignias_metas(); drop function private.insignias(jsonb);
--   alter table public.colporteur_settings drop column pontuacao;

alter table public.colporteur_settings add column if not exists pontuacao jsonb not null default '{}'::jsonb;
alter table public.colporteur_settings drop constraint if exists colporteur_settings_pontuacao_check;
alter table public.colporteur_settings add constraint colporteur_settings_pontuacao_check
  check (jsonb_typeof(pontuacao) = 'object' and char_length(pontuacao::text) <= 4000);
comment on column public.colporteur_settings.pontuacao is
  'As regras da pontuação dos colportores que mudam as de omissão (private.pontuacao_regras): pontos por categoria e os 5 limiares das estrelas do mês.';

-- ---------------------------------------------------------------------------------------------------------------
-- 1. As regras: as de omissão com as da equipa por cima (só os números que fazem sentido)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function private.pontuacao_regras()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with omissao as (
    select jsonb_build_object(
      'vendas_1000', 1, 'hora', 4, 'visita', 1, 'estudo', 10, 'interessado', 5, 'baptismo', 50,
      'relatorio_a_tempo', 20, 'pagamento_2000', 1, 'entrega', 15, 'avaliacao_4', 10, 'avaliacao_5', 15,
      'estrelas', jsonb_build_array(100, 300, 600, 900, 1300)) as r
  ), equipa as (
    select coalesce(jsonb_object_agg(e.k, e.v), '{}'::jsonb) as r
      from public.colporteur_settings s, jsonb_each(s.pontuacao) as e(k, v)
     where s.id = 1
       and ((e.k in ('vendas_1000', 'hora', 'visita', 'estudo', 'interessado', 'baptismo', 'relatorio_a_tempo', 'pagamento_2000',
                     'entrega', 'avaliacao_4', 'avaliacao_5')
             and jsonb_typeof(e.v) = 'number' and (e.v::text)::numeric between 0 and 10000)
            or (e.k = 'estrelas' and jsonb_typeof(e.v) = 'array' and jsonb_array_length(e.v) = 5
                and (select bool_and(jsonb_typeof(x) = 'number' and (x::text)::numeric between 1 and 1000000) from jsonb_array_elements(e.v) x)))
  )
  select omissao.r || equipa.r from omissao, equipa;
$$;
revoke all on function private.pontuacao_regras() from public, anon, authenticated;

-- As metas das insígnias (de sempre), por família.
create or replace function private.insignias_metas()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'horas', jsonb_build_array(100, 500, 1000, 2000),
    'vendas', jsonb_build_array(1000000, 5000000, 10000000),
    'estudos', jsonb_build_array(10, 50, 100),
    'baptismos', jsonb_build_array(1, 10, 25),
    'pontual', jsonb_build_array(4, 12, 52),
    'entregas', jsonb_build_array(10, 50, 100),
    'anos', jsonb_build_array(1, 5, 10),
    'avaliacao', jsonb_build_array(1, 2));
$$;
revoke all on function private.insignias_metas() from public, anon, authenticated;

-- O nível de cada insígnia ganha ({família: nível}) a partir dos totais de sempre.
create or replace function private.insignias(p_totais jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with metas as (select private.insignias_metas() as m),
  niveis as (
    select f.familia,
           case f.familia
             when 'avaliacao' then
               case when coalesce((p_totais ->> 'avaliacoes')::numeric, 0) >= 20 and coalesce((p_totais ->> 'media')::numeric, 0) >= 4.8 then 2
                    when coalesce((p_totais ->> 'avaliacoes')::numeric, 0) >= 5 and coalesce((p_totais ->> 'media')::numeric, 0) >= 4.5 then 1
                    else 0 end
             else (select count(*) from jsonb_array_elements(metas.m -> f.familia) x
                    where (x::text)::numeric <= coalesce((p_totais ->> f.familia)::numeric, 0))::int
           end as nivel
      from metas, jsonb_object_keys(metas.m) as f(familia)
  )
  select coalesce(jsonb_object_agg(familia, nivel) filter (where nivel > 0), '{}'::jsonb) from niveis;
$$;
revoke all on function private.insignias(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. A classificação de um mês (p_periodo 'mes') ou de um ano ('ano'), do período que contém p_ref (hoje por omissão)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.colportagem_classificacao(p_periodo text default 'mes', p_ref date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := private.meu_colportor();
  v_staff boolean := private.can_manage_colporteurs();
  v_missoes uuid[] := private.missoes_do_utilizador();
  v_hoje date := (now() at time zone 'Africa/Luanda')::date;
  v_ref date := coalesce(p_ref, (now() at time zone 'Africa/Luanda')::date);
  v_ini date;
  v_fim date;
  v_meses integer := 1;
  v_r jsonb := private.pontuacao_regras();
  v_lim numeric[];
  v_lista jsonb;
begin
  if v_eu is null and not v_staff and cardinality(v_missoes) = 0 then
    raise exception 'Só para colportores e para a equipa da colportagem.' using errcode = '42501';
  end if;
  if coalesce(p_periodo, '') not in ('mes', 'ano') then raise exception 'Período inválido.' using errcode = '22023'; end if;
  if p_periodo = 'ano' then
    v_ini := date_trunc('year', v_ref)::date;
    v_fim := (v_ini + interval '1 year' - interval '1 day')::date;
    v_meses := case when v_ini > v_hoje then 1
                    when v_fim >= v_hoje then extract(month from v_hoje)::int
                    else 12 end;
  else
    v_ini := date_trunc('month', v_ref)::date;
    v_fim := (v_ini + interval '1 month' - interval '1 day')::date;
  end if;
  select array_agg((x.v::text)::numeric * v_meses order by x.n) into v_lim
    from jsonb_array_elements(v_r -> 'estrelas') with ordinality as x(v, n);

  with c as (
    select k.id, k.code, k.full_name, k.photo, k.start_date,
           (select s.name from public.physical_stores s where s.id = k.store_id) as loja,
           (select f.name from public.church_fields f where f.id = private.missao_do_colportor(k.id)) as missao
      from public.colporteurs k
     where k.status = 'activo' and k.code is not null
  ),
  rel as (
    select r.colporteur_id, sum(r.sales_value) as vendas, sum(r.hours) as horas, sum(r.visits) as visitas,
           sum(r.bible_studies) as estudos, sum(r.interests) as interessados, sum(r.baptisms) as baptismos
      from public.colporteur_reports r
     where r.status = 'validado' and r.week_start + 6 between v_ini and v_fim
     group by 1
  ),
  pontual as (
    select r.colporteur_id, count(*) as n
      from public.colporteur_reports r
     where r.status in ('enviado', 'validado') and r.week_start + 6 between v_ini and v_fim
       and r.submitted_at is not null and (r.submitted_at at time zone 'Africa/Luanda')::date <= r.week_start + 8
     group by 1
  ),
  pag as (
    select l.colporteur_id, sum(-l.amount) as valor
      from public.colporteur_ledger l
     where l.kind = 'pagamento_recebido' and l.entry_date between v_ini and v_fim
     group by 1
  ),
  ent as (
    select d.colporteur_id, count(*) as n
      from public.colporteur_deliveries d
     where d.status = 'delivered' and d.delivered_at is not null
       and (d.delivered_at at time zone 'Africa/Luanda')::date between v_ini and v_fim
     group by 1
  ),
  av as (
    select v.colporteur_id, count(*) filter (where v.rating = 4) as n4, count(*) filter (where v.rating = 5) as n5
      from public.colporteur_reviews v
     where not v.hidden and (v.created at time zone 'Africa/Luanda')::date between v_ini and v_fim
     group by 1
  ),
  -- os totais de sempre (para as insígnias)
  vida_rel as (
    select r.colporteur_id, sum(r.hours) as horas, sum(r.sales_value) as vendas, sum(r.bible_studies) as estudos, sum(r.baptisms) as baptismos
      from public.colporteur_reports r where r.status = 'validado' group by 1
  ),
  vida_pontual as (
    select r.colporteur_id, count(*) as n
      from public.colporteur_reports r
     where r.status in ('enviado', 'validado') and r.submitted_at is not null
       and (r.submitted_at at time zone 'Africa/Luanda')::date <= r.week_start + 8
     group by 1
  ),
  vida_ent as (select d.colporteur_id, count(*) as n from public.colporteur_deliveries d where d.status = 'delivered' group by 1),
  vida_av as (
    select v.colporteur_id, count(*) as n, round(avg(v.rating)::numeric, 2) as media
      from public.colporteur_reviews v where not v.hidden group by 1
  ),
  base as (
    select c.*,
           coalesce(rel.vendas, 0) as vendas, coalesce(rel.horas, 0) as horas, coalesce(rel.visitas, 0) as visitas,
           coalesce(rel.estudos, 0) as estudos, coalesce(rel.interessados, 0) as interessados, coalesce(rel.baptismos, 0) as baptismos,
           coalesce(pontual.n, 0) as a_tempo, coalesce(pag.valor, 0) as pagamentos, coalesce(ent.n, 0) as entregas,
           coalesce(av.n4, 0) as av4, coalesce(av.n5, 0) as av5,
           jsonb_build_object(
             'horas', coalesce(vr.horas, 0), 'vendas', coalesce(vr.vendas, 0), 'estudos', coalesce(vr.estudos, 0),
             'baptismos', coalesce(vr.baptismos, 0), 'pontual', coalesce(vp.n, 0), 'entregas', coalesce(ve.n, 0),
             'avaliacoes', coalesce(va.n, 0), 'media', coalesce(va.media, 0),
             'anos', case when c.start_date is null then 0 else extract(year from age(v_hoje, c.start_date))::int end
           ) as vida
      from c
      left join rel on rel.colporteur_id = c.id
      left join pontual on pontual.colporteur_id = c.id
      left join pag on pag.colporteur_id = c.id
      left join ent on ent.colporteur_id = c.id
      left join av on av.colporteur_id = c.id
      left join vida_rel vr on vr.colporteur_id = c.id
      left join vida_pontual vp on vp.colporteur_id = c.id
      left join vida_ent ve on ve.colporteur_id = c.id
      left join vida_av va on va.colporteur_id = c.id
  ),
  calc as (
    select b.*,
           floor(b.vendas / 1000 * (v_r ->> 'vendas_1000')::numeric)::int as p_vendas,
           round(b.horas * (v_r ->> 'hora')::numeric)::int as p_horas,
           round(b.visitas * (v_r ->> 'visita')::numeric + b.estudos * (v_r ->> 'estudo')::numeric
                 + b.interessados * (v_r ->> 'interessado')::numeric + b.baptismos * (v_r ->> 'baptismo')::numeric)::int as p_trabalho,
           round(b.a_tempo * (v_r ->> 'relatorio_a_tempo')::numeric + floor(b.pagamentos / 2000) * (v_r ->> 'pagamento_2000')::numeric
                 + b.entregas * (v_r ->> 'entrega')::numeric)::int as p_disciplina,
           round(b.av4 * (v_r ->> 'avaliacao_4')::numeric + b.av5 * (v_r ->> 'avaliacao_5')::numeric)::int as p_avaliacoes
      from base b
  ),
  tot as (
    select calc.*, (p_vendas + p_horas + p_trabalho + p_disciplina + p_avaliacoes) as pontos from calc
  ),
  pos as (
    select tot.*, rank() over (order by pontos desc) as posicao,
           (select count(*) from unnest(v_lim) l where l <= tot.pontos)::int as estrelas
      from tot
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'code', p.code, 'nome', p.full_name, 'foto', nullif(p.photo, ''), 'loja', p.loja, 'missao', p.missao,
           'pontos', p.pontos, 'estrelas', p.estrelas, 'posicao', p.posicao, 'eu', p.id = v_eu,
           'insignias', private.insignias(p.vida)
         ) || case when v_staff or p.id = v_eu or private.can_missao_ver_colportor(p.id) then jsonb_build_object(
           'detalhe', jsonb_build_object(
             'vendas', jsonb_build_object('valor', p.vendas, 'pontos', p.p_vendas),
             'horas', jsonb_build_object('valor', p.horas, 'pontos', p.p_horas),
             'trabalho', jsonb_build_object('visitas', p.visitas, 'estudos', p.estudos, 'interessados', p.interessados,
                                            'baptismos', p.baptismos, 'pontos', p.p_trabalho),
             'disciplina', jsonb_build_object('a_tempo', p.a_tempo, 'pagamentos', p.pagamentos, 'entregas', p.entregas, 'pontos', p.p_disciplina),
             'avaliacoes', jsonb_build_object('quatro', p.av4, 'cinco', p.av5, 'pontos', p.p_avaliacoes)),
           'vida', p.vida)
           else '{}'::jsonb end
         order by p.posicao, p.full_name), '[]'::jsonb)
    into v_lista
    from pos p;

  return jsonb_build_object(
    'periodo', p_periodo, 'inicio', v_ini, 'fim', v_fim, 'meses', v_meses,
    'regras', v_r, 'limiares', to_jsonb(v_lim), 'metas', private.insignias_metas(),
    'lista', v_lista,
    'eu', (select x from jsonb_array_elements(v_lista) x where (x ->> 'eu')::boolean limit 1)
  );
end;
$$;
revoke all on function public.colportagem_classificacao(text, date) from public, anon;
grant execute on function public.colportagem_classificacao(text, date) to authenticated;
