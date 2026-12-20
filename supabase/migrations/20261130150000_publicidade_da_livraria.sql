-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- A publicidade da livraria nos espaços do site (docs/PUBLICIDADE.md). O dono, a 30/11:
--   «publicidades nos espaços vazios do sistema do site, fluidas, bonitas, vários estilos flutuantes; um visual
--    extremamente premium, cores chamativas, rostos bem trabalhados; modelos já prontos em que seja só trocar alguns
--    elementos» e «quem anuncia é só a livraria; os rostos podem ser rostos reais, como colportores».
--
-- Cada anúncio é um modelo (livro, rosto, campanha, app, faixa) com um estilo de cores, o conteúdo que se troca
-- (textos, imagem, ligação, o livro ou o colportor), as posições do site onde aparece, as datas e a prioridade.
-- O site lê só pela anuncios_publicos(), que junta os dados de agora:
--   * o livro: o título, a capa e o preço actuais, e só enquanto estiver à venda;
--   * o colportor: a fotografia e o primeiro nome, e só com a autorização dele (photo_ads, 20261130140000).
-- Gere-os quem tem «Marketing» (manage_marketing), no painel: Catálogo → Publicidade.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Os anúncios
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.anuncios (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(btrim(nome)) between 1 and 120),
  modelo text not null check (modelo in ('livro', 'rosto', 'campanha', 'app', 'faixa')),
  estilo text not null default 'noite'
    check (estilo in ('noite', 'oceano', 'coral', 'esmeralda', 'ouro', 'vinho', 'marca')),
  conteudo jsonb not null default '{}'::jsonb
    check (jsonb_typeof(conteudo) = 'object' and pg_column_size(conteudo) <= 8192),
  posicoes text[] not null default '{}'
    check (posicoes <@ array['inicio-topo', 'inicio-meio', 'inicio-fim', 'loja-topo', 'produto', 'lateral', 'flutuante']::text[]),
  prioridade integer not null default 0 check (prioridade between -100 and 100),
  inicio timestamptz,
  fim timestamptz,
  activo boolean not null default true,
  cliques integer not null default 0 check (cliques >= 0),
  criado_por uuid references public.profiles (id) on delete set null default auth.uid(),
  criado timestamptz not null default now(),
  actualizado timestamptz not null default now(),
  constraint anuncios_datas_check check (fim is null or inicio is null or fim > inicio)
);
comment on table public.anuncios is
  'A publicidade da livraria no site (docs/PUBLICIDADE.md). O site lê pela anuncios_publicos(); a equipa (manage_marketing) gere.';
create index if not exists anuncios_criado_por_idx on public.anuncios (criado_por);
create index if not exists anuncios_em_vigor_idx on public.anuncios (prioridade desc, actualizado desc) where activo;

-- O «actualizado» muda com o anúncio, e não com os cliques.
create or replace function private.anuncios_actualizado()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.nome, new.modelo, new.estilo, new.conteudo, new.posicoes, new.prioridade, new.inicio, new.fim, new.activo)
     is distinct from
     (old.nome, old.modelo, old.estilo, old.conteudo, old.posicoes, old.prioridade, old.inicio, old.fim, old.activo) then
    new.actualizado := now();
  end if;
  return new;
end;
$$;
revoke all on function private.anuncios_actualizado() from public, anon, authenticated;
drop trigger if exists anuncios_actualizado on public.anuncios;
create trigger anuncios_actualizado before update on public.anuncios
  for each row execute function private.anuncios_actualizado();

-- Quem gere a publicidade: «Marketing» (os administradores podem tudo).
create or replace function private.can_manage_anuncios()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_permission('manage_marketing');
$$;
revoke all on function private.can_manage_anuncios() from public;
grant execute on function private.can_manage_anuncios() to authenticated, service_role;

alter table public.anuncios enable row level security;
drop policy if exists "anuncios: a equipa do marketing lê" on public.anuncios;
create policy "anuncios: a equipa do marketing lê" on public.anuncios for select to authenticated
  using ((select private.can_manage_anuncios()));
drop policy if exists "anuncios: a equipa do marketing cria" on public.anuncios;
create policy "anuncios: a equipa do marketing cria" on public.anuncios for insert to authenticated
  with check ((select private.can_manage_anuncios()));
drop policy if exists "anuncios: a equipa do marketing edita" on public.anuncios;
create policy "anuncios: a equipa do marketing edita" on public.anuncios for update to authenticated
  using ((select private.can_manage_anuncios())) with check ((select private.can_manage_anuncios()));
drop policy if exists "anuncios: a equipa do marketing apaga" on public.anuncios;
create policy "anuncios: a equipa do marketing apaga" on public.anuncios for delete to authenticated
  using ((select private.can_manage_anuncios()));
revoke all on public.anuncios from anon;
grant select, insert, update, delete on public.anuncios to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. O que o site mostra
-- ---------------------------------------------------------------------------------------------------------------
-- Os anúncios em vigor (ligados, dentro das datas e com posições), os de mais prioridade primeiro, com os dados de
-- agora. Um livro que deixou de estar à venda, ou um colportor que retirou a autorização, tiram o anúncio do site sem
-- ninguém lhe mexer.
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
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'modelo', a.modelo, 'estilo', a.estilo, 'posicoes', to_jsonb(a.posicoes), 'prioridade', a.prioridade,
           'conteudo', a.conteudo
             || coalesce((select jsonb_build_object('livro', jsonb_build_object(
                            'id', b.id, 'title', b.title, 'author', b.author, 'cover', b.cover, 'cover_image', b.cover_image,
                            'price', b.price, 'sale_price', b.sale_price))
                            from public.stock_books b
                           where a.modelo = 'livro' and b.id = a.conteudo ->> 'produto_id'), '{}'::jsonb)
             || coalesce((select jsonb_build_object('colportor', jsonb_build_object(
                            'nome', split_part(btrim(c.full_name), ' ', 1),
                            'foto', c.photo,
                            'provincia', (select p.name from public.angola_provinces p where p.id = c.province_id)))
                            from public.colporteurs c
                           where c.id::text = a.conteudo ->> 'colportor_id'), '{}'::jsonb)
         ) order by a.prioridade desc, a.actualizado desc), '[]'::jsonb)
    from em_vigor a;
$$;
revoke all on function public.anuncios_publicos() from public;
grant execute on function public.anuncios_publicos() to anon, authenticated, service_role;

-- Um clique num anúncio (para a equipa saber o que resulta). Só conta nos que estão ligados.
create or replace function public.anuncio_clique(p_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.anuncios set cliques = cliques + 1 where id = p_id and activo;
$$;
revoke all on function public.anuncio_clique(uuid) from public;
grant execute on function public.anuncio_clique(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. As imagens dos anúncios: media/anuncios/<id>/, de quem gere a publicidade
-- ---------------------------------------------------------------------------------------------------------------
-- A mesma função de 20261130140000_fotografias_dos_colportores, com a pasta nova.
create or replace function private.can_write_media(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case (storage.foldername(p_name))[1]
    when 'stock_books' then private.has_permission('manage_catalog')
    when 'book_collections' then private.has_permission('manage_catalog')
    when 'hero_slides' then private.has_permission('manage_catalog')
    when 'site_settings' then private.has_permission('manage_settings')
    when 'physical_stores' then private.has_permission('manage_settings')
    when 'payment_methods' then private.has_permission('manage_payments')
    when 'biblioteca' then private.can_manage_video_images()
    -- As fotografias dos colportores: a equipa da colportagem, ou o próprio na sua pasta.
    when 'colporteurs' then private.can_manage_colporteurs()
                         or exists (select 1 from public.colporteurs c
                                     where c.id::text = (storage.foldername(p_name))[2]
                                       and c.profile_id = (select auth.uid()))
    -- As imagens da publicidade.
    when 'anuncios' then private.can_manage_anuncios()
    -- Avatares: o próprio, ou quem gere utilizadores.
    when 'users' then (storage.foldername(p_name))[2] = (select auth.uid())::text
                      or private.has_permission('manage_users')
    else private.is_admin()
  end;
$$;
revoke all on function private.can_write_media(text) from public;
grant execute on function private.can_write_media(text) to authenticated, service_role;
