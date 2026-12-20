-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
-- ---------------------------------------------------------------------------------------------
-- As guias do colportor emitidas no KanGest (pedido do dono, 19/12: «a loja emite a guia»).
--
-- No KanGest, a loja escolhe o colportor e os livros e emite a guia de consignação (ou de devolução, ou de compra). O
-- KanGest chama estas funções com a sessão do site da pessoa (sinc/pessoa.rs), com as permissões dela, e depois emite o
-- seu documento de stock (SS na saída, ES na devolução), para o stock da loja descer ou subir. O colportor vê os livros
-- na app na hora (o aviso da guia, migração 20261219100000).
--
-- 1. public.colporteur_guias_kangest_lista(p_loja): os colportores a quem a loja pode passar uma guia, com o que têm em
--    mão. Os da loja primeiro.
-- 2. public.colporteur_em_mao_kangest(p_colporteur): os livros que o colportor tem à consignação, com a referência do
--    KanGest (stock_books.kigest_ref), para a devolução.
-- 3. public.colporteur_issue_document_kangest(p_colporteur, p_kind, p_lines, p_notes, p_loja): a guia pelas referências
--    do KanGest. Usa public.colporteur_issue_document (o mesmo stock, conta e limite do painel) e põe a guia na loja do
--    KanGest. Devolve a guia com as linhas e a referência de cada uma.
--
-- Só quem gere colportores (private.can_manage_colporteurs), como no painel. A loja é dada pelo nome (o que o site manda
-- ao posto, sinc_ligacao.loja), pelo código ou pelo id; sem ela, a guia fica na loja do colportor, como no painel.
-- ---------------------------------------------------------------------------------------------

create or replace function private.loja_por_nome(p_loja text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.id from public.physical_stores s
  where nullif(btrim(coalesce(p_loja, '')), '') is not null
    and (s.id = btrim(p_loja) or (s.codigo <> '' and s.codigo = upper(btrim(p_loja))) or lower(s.name) = lower(btrim(p_loja)))
  order by (s.id = btrim(p_loja)) desc, s.active desc
  limit 1;
$$;
revoke all on function private.loja_por_nome(text) from public, anon, authenticated;

create or replace function public.colporteur_guias_kangest_lista(p_loja text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_loja text := private.loja_por_nome(p_loja);
begin
  perform private.assert_colporteurs();
  return jsonb_build_object(
    'loja', (select jsonb_build_object('id', s.id, 'name', s.name) from public.physical_stores s where s.id = v_loja),
    'colportores', coalesce((
      select jsonb_agg(x order by x.da_loja desc, x.activo desc, x.nome)
      from (
        select c.id, c.code, c.full_name as nome, c.status, c.status = 'activo' as activo,
               s.name as loja, coalesce(c.store_id = v_loja, false) as da_loja,
               coalesce(m.unidades, 0) as em_mao, coalesce(m.valor, 0) as valor_em_mao,
               coalesce((select sum(l.amount) from public.colporteur_ledger l where l.colporteur_id = c.id), 0) as saldo
        from public.colporteurs c
        left join public.physical_stores s on s.id = c.store_id
        left join lateral (
          select sum(q.qty)::int as unidades, sum(q.qty * coalesce(b.price, 0)) as valor
          from (select book_id, sum(qty) as qty from public.colporteur_stock_moves where colporteur_id = c.id group by book_id) q
          join public.stock_books b on b.id = q.book_id
          where q.qty > 0
        ) m on true
        -- quem pode receber (activo) ou ainda tem livros para devolver
        where c.status = 'activo' or (c.status in ('suspenso', 'inactivo') and coalesce(m.unidades, 0) > 0)
      ) x
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.colporteur_guias_kangest_lista(text) from public, anon;
grant execute on function public.colporteur_guias_kangest_lista(text) to authenticated;

create or replace function public.colporteur_em_mao_kangest(p_colporteur uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_colporteurs();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'book_id', b.id, 'referencia', coalesce(b.kigest_ref, ''), 'title', b.title, 'book_code', b.book_code,
      'qty', q.qty, 'unit_price', round(coalesce(b.price, 0)::numeric, 2)
    ) order by b.title)
    from (select book_id, sum(qty)::int as qty from public.colporteur_stock_moves where colporteur_id = p_colporteur group by book_id) q
    join public.stock_books b on b.id = q.book_id
    where q.qty > 0
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.colporteur_em_mao_kangest(uuid) from public, anon;
grant execute on function public.colporteur_em_mao_kangest(uuid) to authenticated;

create or replace function public.colporteur_issue_document_kangest(
  p_colporteur uuid, p_kind text, p_lines jsonb, p_notes text default '', p_loja text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line jsonb;
  v_ref text;
  v_book public.stock_books;
  v_lines jsonb := '[]'::jsonb;
  v_refs jsonb := '{}'::jsonb;
  v_r jsonb;
  v_loja text := private.loja_por_nome(p_loja);
  v_notes text := btrim(coalesce(p_notes, ''));
begin
  perform private.assert_colporteurs();
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'A guia não tem livros.'; end if;
  if jsonb_array_length(p_lines) > 200 then raise exception 'Guia demasiado grande (máximo 200 linhas).'; end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_ref := btrim(coalesce(v_line ->> 'referencia', ''));
    if v_ref = '' then raise exception 'Uma linha da guia não tem a referência do artigo.'; end if;
    select * into v_book from public.stock_books where kigest_ref = v_ref;
    if v_book.id is null then
      raise exception 'O artigo % não está no site (nenhum produto com esta referência do KanGest).', v_ref;
    end if;
    v_lines := v_lines || jsonb_build_object('book_id', v_book.id, 'qty', v_line -> 'qty');
    v_refs := v_refs || jsonb_build_object(v_book.id, v_ref);
  end loop;

  v_r := public.colporteur_issue_document(p_colporteur, p_kind, v_lines,
    left(case when v_notes = '' then 'Emitida no KanGest' else v_notes end, 500));

  if v_loja is not null then
    update public.colporteur_documents set store_id = v_loja where id = (v_r ->> 'id')::uuid;
  end if;

  return v_r || jsonb_build_object(
    'store', (select s.name from public.colporteur_documents d left join public.physical_stores s on s.id = d.store_id where d.id = (v_r ->> 'id')::uuid),
    'lines', (
      select coalesce(jsonb_agg(l || jsonb_build_object('referencia', v_refs ->> (l ->> 'book_id'))), '[]'::jsonb)
      from public.colporteur_documents d, jsonb_array_elements(d.lines) l
      where d.id = (v_r ->> 'id')::uuid
    )
  );
end;
$$;
revoke all on function public.colporteur_issue_document_kangest(uuid, text, jsonb, text, text) from public, anon;
grant execute on function public.colporteur_issue_document_kangest(uuid, text, jsonb, text, text) to authenticated;
