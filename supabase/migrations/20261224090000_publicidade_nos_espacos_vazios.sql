-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- A publicidade nos espaços vazios do site (docs/PUBLICIDADE.md). O dono, a 24/12: «melhorar as publicidades e colocar
-- bem posicionado, explorar espaços vazios».
--
-- 1. Quatro espaços novos: antes de «Mais para si» no início, entre os livros da loja, ao fundo da Biblioteca e nas
--    colunas e grelhas das páginas de ajuda, das lojas, das coleções e da Comunidade.
-- 2. As sugestões automáticas: quando a equipa não tem um anúncio para um destes espaços, o site mostra uma promoção
--    verdadeira do catálogo ou um serviço da livraria. As promoções saem daqui, pela anuncios_publicos(), marcadas com
--    `automatico`; os serviços estão no site (app/web/src/lib/sugestoesDaLivraria.js). A equipa desliga-as no painel.
--
-- Reverter: repor a anuncios_publicos() e o anuncios_posicoes_check de 20261130150000 (depois de tirar os espaços novos dos
-- anúncios), apagar a public.publicidade_sugestoes(boolean) e a coluna site_settings.ads_suggestions.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Os espaços
-- ---------------------------------------------------------------------------------------------------------------
alter table public.anuncios drop constraint if exists anuncios_posicoes_check;
alter table public.anuncios add constraint anuncios_posicoes_check
  check (posicoes <@ array['inicio-topo', 'inicio-meio', 'inicio-descoberta', 'inicio-fim', 'loja-topo', 'loja-meio',
                           'produto', 'biblioteca', 'coluna', 'lateral', 'flutuante']::text[]);

-- ---------------------------------------------------------------------------------------------------------------
-- 2. As sugestões automáticas
-- ---------------------------------------------------------------------------------------------------------------
alter table public.site_settings add column if not exists ads_suggestions boolean not null default true;
comment on column public.site_settings.ads_suggestions is
  'Preencher os espaços de publicidade sem anúncio com as promoções e os serviços da livraria (painel → Publicidade).';

-- Lê (sem argumento) ou muda (true/false) as sugestões automáticas. De quem gere a publicidade, que pode não ter as
-- Configurações do site.
create or replace function public.publicidade_sugestoes(p_ligar boolean default null)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ligadas boolean;
begin
  if not (select private.can_manage_anuncios()) then
    raise exception 'Sem permissão para a publicidade (precisa de «Marketing»).' using errcode = '42501';
  end if;
  if p_ligar is not null then
    update public.site_settings set ads_suggestions = p_ligar where ads_suggestions is distinct from p_ligar;
  end if;
  select bool_and(s.ads_suggestions) into v_ligadas from public.site_settings s;
  return coalesce(v_ligadas, true);
end;
$$;
revoke all on function public.publicidade_sugestoes(boolean) from public, anon;
grant execute on function public.publicidade_sugestoes(boolean) to authenticated, service_role;

-- Os anúncios em vigor, como em 20261130150000, e a seguir as promoções automáticas: os livros à venda, com stock e
-- capa, com um preço promocional em vigor e mais baixo do que o normal (os 12 de maior desconto). Ficam sempre atrás dos
-- anúncios da equipa (a prioridade deles vai de -100 a 100). Corrige também o anúncio de um livro: o preço promocional só
-- segue dentro das datas da promoção; antes, uma promoção que já tinha acabado continuava anunciada.
create or replace function public.anuncios_publicos()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with em_vigor as (
    select a.*
      from public.anuncios a
     where a.activo
       and cardinality(a.posicoes) > 0
       and (a.inicio is null or a.inicio <= now())
       and (a.fim is null or a.fim > now())
       and (a.modelo <> 'livro'
            or exists (select 1 from public.stock_books b where b.id = a.conteudo ->> 'produto_id' and b.active))
       and (coalesce(a.conteudo ->> 'colportor_id', '') = ''
            or exists (select 1 from public.colporteurs c
                        where c.id::text = a.conteudo ->> 'colportor_id'
                          and c.status = 'activo' and c.photo_ads and c.photo <> ''))
     order by a.prioridade desc, a.actualizado desc
     limit 50
  ), da_equipa as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', a.id, 'modelo', a.modelo, 'estilo', a.estilo, 'posicoes', to_jsonb(a.posicoes), 'prioridade', a.prioridade,
             'conteudo', a.conteudo
               || coalesce((select jsonb_build_object('livro', jsonb_build_object(
                              'id', b.id, 'title', b.title, 'author', b.author, 'cover', b.cover, 'cover_image', b.cover_image,
                              'price', b.price,
                              'sale_price', case when (b.sale_starts_at is null or b.sale_starts_at <= now())
                                                  and (b.sale_ends_at is null or b.sale_ends_at > now()) then b.sale_price end))
                              from public.stock_books b
                             where a.modelo = 'livro' and b.id = a.conteudo ->> 'produto_id'), '{}'::jsonb)
               || coalesce((select jsonb_build_object('colportor', jsonb_build_object(
                              'nome', split_part(btrim(c.full_name), ' ', 1),
                              'foto', c.photo,
                              'provincia', (select p.name from public.angola_provinces p where p.id = c.province_id)))
                              from public.colporteurs c
                             where c.id::text = a.conteudo ->> 'colportor_id'), '{}'::jsonb)
           ) order by a.prioridade desc, a.actualizado desc), '[]'::jsonb) as lista
      from em_vigor a
  ), promocoes as (
    select b.id, b.title, b.author, b.cover, b.cover_image, b.price, b.sale_price, 1 - b.sale_price / b.price as desconto
      from public.stock_books b
     where b.active and b.price > 0 and b.sale_price > 0 and b.sale_price < b.price
       and (b.sale_starts_at is null or b.sale_starts_at <= now())
       and (b.sale_ends_at is null or b.sale_ends_at > now())
       and coalesce(b.stock, 0) > 0
       and (coalesce(b.cover, '') <> '' or coalesce(b.cover_image, '') <> '')
       and not exists (select 1 from public.site_settings s where not s.ads_suggestions)
     order by 1 - b.sale_price / b.price desc, b.id
     limit 12
  ), automaticas as (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', 'promocao-' || p.id, 'modelo', 'livro', 'estilo', 'vinho', 'automatico', true, 'prioridade', -1000,
             'posicoes', jsonb_build_array('inicio-descoberta', 'loja-meio', 'biblioteca', 'coluna'),
             'conteudo', jsonb_build_object('etiqueta', 'Promoção', 'botao', 'Ver o livro', 'livro', jsonb_build_object(
               'id', p.id, 'title', p.title, 'author', p.author, 'cover', p.cover, 'cover_image', p.cover_image,
               'price', p.price, 'sale_price', p.sale_price))
           ) order by p.desconto desc, p.id), '[]'::jsonb) as lista
      from promocoes p
  )
  select e.lista || a.lista from da_equipa e, automaticas a;
$$;
revoke all on function public.anuncios_publicos() from public;
grant execute on function public.anuncios_publicos() to anon, authenticated, service_role;
