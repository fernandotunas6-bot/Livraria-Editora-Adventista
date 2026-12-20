-- Os grupos da colportagem mostram aos colegas só o necessário (2026-12-03).
--
-- colportagem_campanhas_lista (20261202233000) devolvia a cada membro de um grupo as vendas, as visitas e os estudos
-- de cada colega, embora a aplicação só mostre as horas de cada um e os totais do grupo. As vendas de um colportor são
-- quase o que ele ganha: não são para os colegas.
--
-- Agora, por membro, vão a todos o nome, o código, a fotografia, se é o líder e as horas (as dos relatórios validados e
-- as contadas na aplicação: é a classificação do grupo). As visitas, os estudos e as vendas de cada um só vão a ele
-- mesmo, à livraria e à missão do grupo. Os totais do grupo (horas, visitas, estudos e vendas) contam-se aqui e vão a
-- todos os membros em `totais`.
--
-- Reverter: repor public.colportagem_campanhas_lista de 20261202233000.

create or replace function public.colportagem_campanhas_lista()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := private.meu_colportor();
begin
  if v_eu is null and not private.can_manage_colporteurs() and cardinality(private.missoes_do_utilizador()) = 0 then
    raise exception 'Só para colportores e para a equipa da colportagem.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'campanhas', coalesce((
      select jsonb_agg(to_jsonb(k) order by k.inicio desc)
        from public.colportagem_campanhas k
       where private.can_gerir_colportagem_da_missao(k.field_id)
          or (v_eu is not null and (k.field_id is null or k.field_id = private.missao_do_colportor(v_eu)))), '[]'::jsonb),
    'grupos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'nome', g.nome, 'campanha_id', g.campanha_id, 'field_id', g.field_id, 'lider_id', g.lider_id, 'activo', g.activo,
        'sou_lider', g.lider_id is not null and g.lider_id = v_eu,
        'sou_membro', exists (select 1 from public.colportagem_grupo_membros m where m.grupo_id = g.id and m.colporteur_id = v_eu),
        'conversa_id', (select c.id from public.colportagem_conversas c where c.grupo_id = g.id),
        'membros', n.membros,
        'totais', n.totais
      ) order by g.nome)
        -- só os grupos que quem pergunta pode ver; os números de cada um contam-se uma vez (os membros e os totais)
        from (select * from public.colportagem_grupos g0 where private.can_ver_grupo(g0.id)) g
        cross join lateral (
          select coalesce(jsonb_agg(
                   jsonb_build_object('id', x.id, 'code', x.code, 'full_name', x.full_name, 'photo', x.photo, 'lider', x.lider,
                                      'minutos', x.minutos, 'horas_relatorio', x.horas)
                   || case when x.ve_tudo then jsonb_build_object('visitas', x.visitas, 'visitas_contadas', x.visitas_contadas,
                                                                  'estudos', x.estudos, 'vendas', x.vendas)
                           else '{}'::jsonb end
                   order by x.full_name), '[]'::jsonb) as membros,
                 jsonb_build_object(
                   'horas', round(coalesce(sum(greatest(x.horas, x.minutos / 60.0)), 0), 1),
                   'visitas', coalesce(sum(greatest(x.visitas, x.visitas_contadas)), 0),
                   'estudos', coalesce(sum(x.estudos), 0),
                   'vendas', coalesce(sum(x.vendas), 0),
                   'membros', count(x.id)) as totais
            from private.colportagem_numeros_do_grupo(g.id, g.campanha_id) x
        ) n), '[]'::jsonb));
end;
$$;
revoke all on function public.colportagem_campanhas_lista() from public, anon;
grant execute on function public.colportagem_campanhas_lista() to authenticated;

-- Os números de cada membro no período da campanha (ou dos últimos 30 dias, sem campanha), e se quem pergunta pode ver
-- os de cada um (o próprio, a livraria e a missão do grupo).
create or replace function private.colportagem_numeros_do_grupo(p_grupo uuid, p_campanha uuid)
returns table (id uuid, code text, full_name text, photo text, lider boolean, minutos numeric, horas numeric,
               visitas numeric, visitas_contadas numeric, estudos numeric, vendas numeric, ve_tudo boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with periodo as (
    select coalesce((select ca.inicio from public.colportagem_campanhas ca where ca.id = p_campanha), current_date - 30) as inicio,
           coalesce((select ca.fim from public.colportagem_campanhas ca where ca.id = p_campanha), current_date) as fim
  ),
  gere as (
    select private.can_gerir_colportagem_da_missao((select g.field_id from public.colportagem_grupos g where g.id = p_grupo)) as sim
  )
  select k.id, k.code, k.full_name, coalesce(k.photo, ''), k.id = (select g.lider_id from public.colportagem_grupos g where g.id = p_grupo),
         coalesce(sess.minutos, 0), coalesce(rel.horas, 0), coalesce(rel.visitas, 0), coalesce(sess.visitas, 0),
         coalesce(rel.estudos, 0), coalesce(rel.vendas, 0),
         (select sim from gere) or k.id = private.meu_colportor()
    from public.colportagem_grupo_membros m
    join public.colporteurs k on k.id = m.colporteur_id
    cross join periodo p
    left join lateral (
      select sum(s.minutes) as minutos, sum(s.visits) as visitas from public.colporteur_work_sessions s
       where s.colporteur_id = k.id
         and s.started_at >= (p.inicio::timestamp at time zone 'Africa/Luanda')
         and s.started_at < ((p.fim + 1)::timestamp at time zone 'Africa/Luanda')
    ) sess on true
    left join lateral (
      select sum(r.hours) as horas, sum(r.visits) as visitas, sum(r.bible_studies) as estudos, sum(r.sales_value) as vendas
        from public.colporteur_reports r
       where r.colporteur_id = k.id and r.status = 'validado'
         and r.week_start + 6 >= p.inicio and r.week_start <= p.fim
    ) rel on true
   where m.grupo_id = p_grupo;
$$;
-- Só a chama a colportagem_campanhas_lista (security definer): ninguém a chama directamente.
revoke all on function private.colportagem_numeros_do_grupo(uuid, uuid) from public, anon, authenticated;
