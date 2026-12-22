-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Biblioteca: a imagem de cada livro (pedido do dono a 22/12). O que não a tiver mostra o ícone de PDF no site.
--
-- De onde vem, só para quem ainda não tem capa:
-- 1. um livro que a loja também vende: a capa que a loja já mostra (o mesmo título e o mesmo autor);
-- 2. um clássico do Internet Archive: a página de rosto do próprio livro, em domínio público, servida por eles.
-- As capas das outras editoras não se copiam.
--
-- Corre agora e de hora a hora com as novidades, para os livros que forem entrando. Uma capa posta no painel fica.
--
-- Desfazer: repor `private.run_library_update` (20261222130000), apagar as duas funções de baixo e pôr cover = '' onde for
-- «https://archive.org/download/%/page/%» ou igual à de um produto.

-- A mesma obra, escrita de maneiras diferentes na loja e na Biblioteca: «Mensagens Escolhidas Vol. 1» e «Mensagens Escolhidas
-- 1», «Carácter» e «Caráter», «Só para Jovens — Dicas para…» e «Só para Jovens». Com o apelido do autor no fim.
create or replace function private.library_same_book(p_title text, p_author text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(regexp_replace(replace(
           ' ' || private.texto_de_busca(split_part(coalesce(p_title, ''), ' — ', 1)) || ' ', 'caracter', 'carater'),
           '( (vol|volume|o|a|os|as))+(?= )', '', 'g'), ' +', ' ', 'g'))
         || '|' || regexp_replace(private.texto_de_busca(p_author), '^.* ', '');
$$;
revoke all on function private.library_same_book(text, text) from public, anon, authenticated;

create or replace function private.library_covers()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loja int := 0;
  v_arquivo int := 0;
begin
  if not exists (select 1 from public.downloads d where d.cover = '' and d.external_url <> '') then return 0; end if;

  update public.downloads d
     set cover = s.capa
    from (
      select distinct on (private.library_same_book(b.title, b.author)) private.library_same_book(b.title, b.author) as obra, b.cover as capa
        from public.stock_books b
       where b.active and b.cover ~ '^(https://|/images/)' and coalesce(btrim(b.author), '') <> ''
       order by 1, b.updated desc
    ) s
   where d.cover = '' and d.external_url <> '' and d.kind = 'livro' and d.language = 'pt'
     and private.library_same_book(d.title, d.author) = s.obra;
  get diagnostics v_loja = row_count;

  update public.downloads d
     set cover = regexp_replace(d.external_url, '^https://archive\.org/download/([A-Za-z0-9._-]+)/\1\.pdf$', 'https://archive.org/download/\1/page/title_w200.jpg')
   where d.cover = '' and d.external_url ~ '^https://archive\.org/download/([A-Za-z0-9._-]+)/\1\.pdf$';
  get diagnostics v_arquivo = row_count;
  return v_loja + v_arquivo;
end;
$$;
comment on function private.library_covers() is
  'Põe a capa nos livros da Biblioteca que não a têm: a da loja, se ela vende o livro, ou a página de rosto no Internet Archive. Devolve quantos mudaram.';
revoke all on function private.library_covers() from public, anon, authenticated;

select private.library_covers();

-- De hora a hora, antes de ir buscar novidades: os livros que entraram desde a última vez ganham a capa.
do $$
declare
  v_def text := pg_get_functiondef('private.run_library_update()'::regprocedure);
  v_novo text;
begin
  if v_def like '%private.library_covers()%' then return; end if;
  v_novo := regexp_replace(v_def, E'\nbegin\n', E'\nbegin\n  perform private.library_covers();\n');
  if v_novo = v_def then raise exception 'run_library_update mudou: ponha lá a chamada a private.library_covers()'; end if;
  execute v_novo;
end
$$;
