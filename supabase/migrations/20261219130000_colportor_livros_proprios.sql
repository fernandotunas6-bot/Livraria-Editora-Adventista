-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Os livros próprios do colportor: os que comprou à livraria com desconto (as guias de compra, 20261107102000) e
-- vende por sua conta. Até aqui só os livros à consignação tinham conta (colporteur_stock_moves); as vendas «proprio»
-- dos relatórios entravam nas vendas, mas ninguém sabia quantos lhe restavam. Esta função junta, por livro:
--   comprados    pelas guias de compra;
--   vendidos     nos relatórios validados (vendas «proprio»);
--   por_validar  nos relatórios enviados ou devolvidos para corrigir;
--   em_mao       comprados − vendidos − por validar (nunca abaixo de 0; o que passa fica em a_mais: livros comprados
--                fora da livraria, ou um engano no relatório);
--   custo_medio  o que pagou por exemplar (preço − desconto), e o valor do que vendeu (o ganho estimado nos totais).
-- O colportor vê os seus; a equipa da colportagem e a missão do colportor vêem os de qualquer um.
--
-- Reverter: drop function public.colporteur_livros_proprios(uuid);

create or replace function public.colporteur_livros_proprios(p_colporteur uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_colp uuid;
  v_livros jsonb;
  v_totais jsonb;
  v_compras jsonb;
begin
  if p_colporteur is not null and (private.can_manage_colporteurs() or private.can_missao_ver_colportor(p_colporteur)) then
    v_colp := p_colporteur;
  else
    select c.id into v_colp from public.colporteurs c where c.profile_id = (select auth.uid()) limit 1;
    if v_colp is null then raise exception 'Esta conta não é de um colportor.' using errcode = '42501'; end if;
    if p_colporteur is not null and p_colporteur <> v_colp then
      raise exception 'Sem permissão para ver os livros deste colportor.' using errcode = '42501';
    end if;
  end if;

  with compras as (
    select l ->> 'book_id' as book_id,
           sum(greatest(coalesce((l ->> 'qty')::int, 0), 0)) as qtd,
           sum(greatest(coalesce((l ->> 'qty')::int, 0), 0) * coalesce((l ->> 'unit_price')::numeric, 0)
               * (1 - least(greatest(coalesce((l ->> 'pct')::numeric, 0), 0), 100) / 100)) as custo,
           max(d.created) as ultima
      from public.colporteur_documents d, jsonb_array_elements(d.lines) l
     where d.colporteur_id = v_colp and d.kind = 'compra' and coalesce(l ->> 'book_id', '') <> ''
     group by 1
  ), vendas as (
    select s ->> 'book_id' as book_id,
           sum(coalesce((s ->> 'qty')::int, 0)) filter (where r.status = 'validado') as vendidos,
           sum(coalesce((s ->> 'qty')::int, 0) * coalesce((s ->> 'unit_price')::numeric, 0)) filter (where r.status = 'validado') as valor,
           sum(coalesce((s ->> 'qty')::int, 0)) filter (where r.status in ('enviado', 'devolvido')) as por_validar,
           max(r.week_start) filter (where r.status = 'validado') as ultima_venda
      from public.colporteur_reports r, jsonb_array_elements(r.sales) s
     where r.colporteur_id = v_colp and s ->> 'source' = 'proprio' and coalesce(s ->> 'book_id', '') <> ''
     group by 1
  ), juntos as (
    select coalesce(c.book_id, v.book_id) as book_id,
           coalesce(c.qtd, 0) as comprados, coalesce(c.custo, 0) as custo, c.ultima,
           coalesce(v.vendidos, 0) as vendidos, coalesce(v.valor, 0) as vendido_valor, coalesce(v.por_validar, 0) as por_validar,
           v.ultima_venda
      from compras c full join vendas v on v.book_id = c.book_id
  ), linhas as (
    select j.*, b.title, b.book_code, b.product_type, round(coalesce(b.price, 0)::numeric, 2) as preco,
           greatest(j.comprados - j.vendidos - j.por_validar, 0) as em_mao,
           greatest(j.vendidos + j.por_validar - j.comprados, 0) as a_mais,
           case when j.comprados > 0 then round(j.custo / j.comprados, 2) end as custo_medio
      from juntos j left join public.stock_books b on b.id = j.book_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'book_id', l.book_id, 'title', coalesce(l.title, l.book_id), 'book_code', coalesce(l.book_code, ''),
           'product_type', l.product_type, 'unit_price', l.preco,
           'comprados', l.comprados, 'vendidos', l.vendidos, 'por_validar', l.por_validar, 'em_mao', l.em_mao, 'a_mais', l.a_mais,
           'valor_em_mao', round(l.em_mao * l.preco, 2), 'custo_medio', l.custo_medio, 'vendido_valor', round(l.vendido_valor, 2),
           'ultima_compra', l.ultima, 'ultima_venda', l.ultima_venda
         ) order by (l.em_mao > 0) desc, coalesce(l.title, l.book_id)), '[]'::jsonb),
         jsonb_build_object(
           'titulos', count(*) filter (where l.em_mao > 0),
           'comprados', coalesce(sum(l.comprados), 0),
           'vendidos', coalesce(sum(l.vendidos), 0),
           'por_validar', coalesce(sum(l.por_validar), 0),
           'em_mao', coalesce(sum(l.em_mao), 0),
           'valor_em_mao', round(coalesce(sum(l.em_mao * l.preco), 0), 2),
           'vendido_valor', round(coalesce(sum(l.vendido_valor), 0), 2),
           -- o ganho estimado: o que vendeu menos o que lhe custaram esses exemplares (só os que comprou à livraria)
           'ganho', round(coalesce(sum(case when l.custo_medio is not null then l.vendido_valor - least(l.vendidos, l.comprados) * l.custo_medio
                                            else 0 end), 0), 2)
         )
    into v_livros, v_totais
    from linhas l;

  select coalesce(jsonb_agg(x order by x ->> 'created' desc), '[]'::jsonb)
    into v_compras
    from (select jsonb_build_object('id', d.id, 'number', d.number, 'created', d.created,
                                    'qtd', (select coalesce(sum((l ->> 'qty')::int), 0) from jsonb_array_elements(d.lines) l),
                                    'total_value', d.total_value, 'discount_value', d.discount_value, 'amount', abs(d.amount),
                                    'store', (select s.name from public.physical_stores s where s.id = d.store_id)) as x
            from public.colporteur_documents d
           where d.colporteur_id = v_colp and d.kind = 'compra'
           order by d.created desc limit 30) t;

  return jsonb_build_object(
    'colporteur_id', v_colp,
    'livros', v_livros,
    'totais', v_totais || jsonb_build_object(
      'gasto', coalesce((select sum(abs(d.amount)) from public.colporteur_documents d where d.colporteur_id = v_colp and d.kind = 'compra'), 0),
      'compras', coalesce((select count(*) from public.colporteur_documents d where d.colporteur_id = v_colp and d.kind = 'compra'), 0)),
    'compras', v_compras
  );
end;
$$;
revoke all on function public.colporteur_livros_proprios(uuid) from public, anon;
grant execute on function public.colporteur_livros_proprios(uuid) to authenticated;
