-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- A Biblioteca dentro da Comunidade (pedido do dono a 22/12: «permita leitura, comentários, gosto, avaliações e partilhas
-- pelo WhatsApp com link da livraria, tudo dentro do módulo Comunidade; que cada nova actualização e novos livros sejam
-- copiados; só baixa quem for cliente e comprar um livro de destaque ou outros seleccionados»).
--
-- 1. library_likes e library_ratings: um gosto e uma avaliação (1 a 5) por conta e por livro. Os totais ficam em
--    downloads (likes_count, rating_sum, rating_count) e só os gatilhos lhes mexem.
-- 2. Comentar um livro da Biblioteca é para qualquer conta: a regra «criar publicações é dos Leitores» continua no resto.
-- 3. Ler é para todos. Descarregar os livros da Biblioteca segue `site_settings.library_download_rule`:
--      todos    — qualquer pessoa;
--      conta    — quem tem sessão;
--      clientes — quem já pagou uma encomenda;
--      compra   — quem já pagou um livro em destaque ou um dos `library_download_books` (o que vem de origem).
--    O direito ganha-se uma vez e não se perde quando o livro sai do destaque (private.library_clients). Os materiais que a
--    loja junta a um produto (excertos, guias) não entram nesta regra, nem os livros digitais comprados, que têm a sua.
-- 4. library_sources: os catálogos que a tarefa «biblioteca-novidades» lê de hora a hora (POST /cron/biblioteca). O que é
--    novo entra por library_add; o que vem de uma pesquisa geral entra por publicar, para a equipa confirmar.
-- 5. Copiar os PDF: só os que estão em domínio público ou têm licença Creative Commons (downloads.license), até ao limite de
--    `site_settings.library_copy_mb`. Os outros continuam a abrir na casa que os oferece.
--
-- Reverter: drop das tabelas library_likes, library_ratings, library_sources e private.library_clients; das funções
-- library_* deste ficheiro; repor private.community_posts_reader_gate de 20261108131000 e start_download de 20261222110000.

-- ---------------------------------------------------------------------------
-- 1. Gostos e avaliações
-- ---------------------------------------------------------------------------
create table if not exists public.library_likes (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  download_id text not null references public.downloads (id) on delete cascade,
  created timestamptz not null default now(),
  primary key (user_id, download_id)
);
create index if not exists library_likes_download_idx on public.library_likes (download_id);
create table if not exists public.library_ratings (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  download_id text not null references public.downloads (id) on delete cascade,
  stars smallint not null,
  created timestamptz not null default now(),
  updated timestamptz not null default now(),
  primary key (user_id, download_id),
  constraint library_ratings_stars check (stars between 1 and 5)
);
create index if not exists library_ratings_download_idx on public.library_ratings (download_id);

alter table public.library_likes enable row level security;
alter table public.library_ratings enable row level security;
revoke all on public.library_likes, public.library_ratings from anon;
grant select, insert, delete on public.library_likes to authenticated;
grant select, insert, update, delete on public.library_ratings to authenticated;
drop policy if exists "gostos dos livros: os próprios" on public.library_likes;
create policy "gostos dos livros: os próprios" on public.library_likes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "avaliações dos livros: as próprias" on public.library_ratings;
create policy "avaliações dos livros: as próprias" on public.library_ratings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function private.library_ratings_before()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated := now();
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.download_id := old.download_id;
    new.created := old.created;
  end if;
  return new;
end;
$$;
revoke all on function private.library_ratings_before() from public, anon, authenticated;
drop trigger if exists library_ratings_before on public.library_ratings;
create trigger library_ratings_before before insert or update on public.library_ratings
  for each row execute function private.library_ratings_before();

create or replace function private.library_counts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := case when tg_op = 'DELETE' then old.download_id else new.download_id end;
begin
  perform set_config('app.download_count', 'on', true);
  if tg_table_name = 'library_likes' then
    update public.downloads d set likes_count = greatest(d.likes_count + case when tg_op = 'INSERT' then 1 else -1 end, 0)
    where d.id = v_id;
  elsif tg_op = 'INSERT' then
    update public.downloads d set rating_sum = d.rating_sum + new.stars, rating_count = d.rating_count + 1 where d.id = v_id;
  elsif tg_op = 'UPDATE' then
    update public.downloads d set rating_sum = d.rating_sum + new.stars - old.stars where d.id = v_id;
  else
    update public.downloads d set rating_sum = greatest(d.rating_sum - old.stars, 0), rating_count = greatest(d.rating_count - 1, 0)
    where d.id = v_id;
  end if;
  perform set_config('app.download_count', 'off', true);
  return null;
end;
$$;
revoke all on function private.library_counts() from public, anon, authenticated;
drop trigger if exists library_likes_counts on public.library_likes;
create trigger library_likes_counts after insert or delete on public.library_likes
  for each row execute function private.library_counts();
drop trigger if exists library_ratings_counts on public.library_ratings;
create trigger library_ratings_counts after insert or update of stars or delete on public.library_ratings
  for each row execute function private.library_counts();

-- ---------------------------------------------------------------------------
-- 2. Comentar um livro da Biblioteca
-- ---------------------------------------------------------------------------
create or replace function private.community_posts_reader_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_level text;
begin
  if new.parent_id is not null or auth.uid() is null or private.is_staff() then
    return new;
  end if;
  -- Um comentário a um livro da Biblioteca é para qualquer conta (o limite por hora continua).
  if new.download_id is not null
     and exists (select 1 from public.downloads d where d.id = new.download_id and d.published and d.access = 'free') then
    return new;
  end if;
  select p.reader_level into v_level from public.profiles p where p.id = auth.uid();
  if coalesce(v_level, 'novo') = 'novo' then
    raise exception 'Criar publicações é para os Leitores da comunidade: entra ao comprar o primeiro livro, ou ao fim de algum tempo a participar. Até lá, pode ler, gostar, comentar os livros da Biblioteca e responder.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.community_posts_reader_gate() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Quem pode descarregar
-- ---------------------------------------------------------------------------
alter table public.site_settings
  add column if not exists library_download_rule text not null default 'compra',
  add column if not exists library_download_books text[] not null default '{}',
  add column if not exists library_copy_mb int not null default 500;
alter table public.site_settings drop constraint if exists site_settings_library_rule_check;
alter table public.site_settings add constraint site_settings_library_rule_check check (
  library_download_rule in ('todos', 'conta', 'clientes', 'compra')
  and cardinality(library_download_books) <= 200 and library_copy_mb between 0 and 100000
);
comment on column public.site_settings.library_download_rule is 'Quem descarrega os livros da Biblioteca: todos, conta, clientes ou compra (de um livro em destaque ou escolhido)';
comment on column public.site_settings.library_download_books is 'Livros à venda que, além dos em destaque, dão direito a descarregar';
comment on column public.site_settings.library_copy_mb is 'Espaço máximo (MB) para as cópias dos PDF livres no bucket downloads; 0 desliga as cópias';

create table if not exists private.library_clients (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  book_id text,
  created timestamptz not null default now()
);
revoke all on private.library_clients from public, anon, authenticated;

-- O artigo que dá o direito, entre os das encomendas pagas desta conta (ou null).
create or replace function private.library_client_book(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select i.v ->> 'book_id'
  from public.site_settings s
  join public.orders o on private.order_belongs_to(o, p_user) and private.order_unlocks(o)
  cross join lateral jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) i (v)
  left join public.stock_books b on b.id = i.v ->> 'book_id'
  where p_user is not null
    and (s.library_download_rule = 'clientes' or b.featured or b.id = any(s.library_download_books))
  limit 1;
$$;
revoke all on function private.library_client_book(uuid) from public, anon, authenticated;

create or replace function private.library_can_save()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_staff() or coalesce((
    select case s.library_download_rule
      when 'todos' then true
      when 'conta' then auth.uid() is not null
      else auth.uid() is not null and (
        exists (select 1 from private.library_clients c where c.user_id = auth.uid())
        or private.library_client_book(auth.uid()) is not null)
    end from public.site_settings s limit 1), false);
$$;
revoke all on function private.library_can_save() from public, anon, authenticated;

-- Uma encomenda paga com um livro em destaque (ou escolhido) dá o direito logo, e ele fica.
create or replace function private.orders_library_client()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_book text;
begin
  begin
    v_book := private.library_client_book(new.customer_id);
    if v_book is not null then
      insert into private.library_clients (user_id, book_id) values (new.customer_id, v_book) on conflict (user_id) do nothing;
    end if;
  exception when others then
    raise warning 'biblioteca: %', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function private.orders_library_client() from public, anon, authenticated;
drop trigger if exists orders_library_client_ins on public.orders;
create trigger orders_library_client_ins after insert on public.orders
  for each row when (new.payment_status = 'paid' and new.customer_id is not null)
  execute function private.orders_library_client();
drop trigger if exists orders_library_client_upd on public.orders;
create trigger orders_library_client_upd after update on public.orders
  for each row when (new.payment_status = 'paid' and new.customer_id is not null
    and (old.payment_status is distinct from new.payment_status or old.items is distinct from new.items
         or old.customer_id is distinct from new.customer_id))
  execute function private.orders_library_client();

-- O que o site mostra a quem quer descarregar: se pode e, se não, que livros lho dão.
create or replace function public.library_access()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rule text;
  v_can boolean := private.library_can_save();
  v_book text;
  v_books jsonb := '[]'::jsonb;
begin
  select s.library_download_rule into v_rule from public.site_settings s limit 1;
  v_rule := coalesce(v_rule, 'compra');
  if v_can and auth.uid() is not null and v_rule in ('clientes', 'compra') and not private.is_staff() then
    v_book := private.library_client_book(auth.uid());
    if v_book is not null then
      insert into private.library_clients (user_id, book_id) values (auth.uid(), v_book) on conflict (user_id) do nothing;
    end if;
  end if;
  if not v_can and v_rule in ('clientes', 'compra') then
    select coalesce(jsonb_agg(x.id order by x.escolhido desc, x.sort), '[]'::jsonb) into v_books
    from (
      select b.id, b.id = any(s.library_download_books) as escolhido, row_number() over (order by b.created desc) as sort
      from public.stock_books b cross join public.site_settings s
      where b.active and coalesce(b.stock, 0) > 0 and (b.featured or b.id = any(s.library_download_books))
      order by 2 desc, 3 limit 12
    ) x;
  end if;
  return jsonb_build_object('allowed', v_can, 'rule', v_rule, 'signed_in', auth.uid() is not null, 'books', v_books);
end;
$$;
revoke all on function public.library_access() from public;
grant execute on function public.library_access() to anon, authenticated;

create or replace function public.start_download(p_id text, p_mode text default 'download')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.downloads;
  v_client text := coalesce(auth.uid()::text, private.request_ip(), 'anonimo');
  v_mode text := case when p_mode = 'open' then 'open' else 'download' end;
  v_fora boolean;
  v_conta boolean;
begin
  select * into v from public.downloads where id = p_id;
  if not found or (not v.published and not private.has_permission('manage_catalog'))
     or (v.file_path = '' and v.external_url = '') then
    raise exception 'Este material já não está disponível.';
  end if;
  if not private.can_download(p_id) then
    if auth.uid() is null then
      raise exception 'Entre na sua conta para abrir o que comprou.';
    end if;
    if exists (select 1 from public.download_blocks b where b.download_id = p_id and b.user_id = auth.uid()) then
      raise exception 'O acesso a este livro foi bloqueado pela loja. Fale connosco para saber mais.';
    end if;
    raise exception 'Este livro abre quando o pagamento da encomenda estiver confirmado.';
  end if;
  -- Ler é para todos; descarregar um livro da Biblioteca é para os clientes, com a regra do painel.
  if v_mode = 'download' and v.access = 'free' and v.book_id is null and not private.library_can_save() then
    raise exception 'Descarregar os livros da Biblioteca é para clientes da livraria. Pode lê-lo aqui, sem pagar.'
      using errcode = '42501', hint = 'biblioteca';
  end if;

  -- Um PDF de fora é público e não gasta nada à loja: passado o limite, abre na mesma e só não conta.
  v_fora := v.file_path = '';
  v_conta := private.check_rate_limit('download', v_client, 30, interval '1 hour');
  if not v_conta and not v_fora then
    raise exception 'Muitos downloads seguidos. Tente daqui a pouco.';
  end if;

  if v_conta then
    perform set_config('app.download_count', 'on', true);
    update public.downloads set download_count = download_count + 1 where id = p_id;
    perform set_config('app.download_count', 'off', true);
  end if;
  if v.access = 'paid' and auth.uid() is not null then
    insert into public.download_events (download_id, user_id, mode) values (p_id, auth.uid(), v_mode);
  end if;

  return jsonb_build_object(
    'path', v.file_path,
    'url', case when v_fora then v.external_url else '' end,
    'file_name', coalesce(nullif(v.file_name, ''), 'material.pdf'),
    'mode', v_mode
  );
end;
$$;
revoke all on function public.start_download(text, text) from public;
grant execute on function public.start_download(text, text) to anon, authenticated;

-- Os livros por id, para a estante, os planos e os cartões (até 200).
create or replace function public.library_books(p_ids text[])
returns table (
  id text, slug text, title text, author text, kind text, cover text, area text, language text, collection text,
  external_url text, access text, pages int, year int, edition text, license text, stored boolean, book_id text, can_download boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.slug, d.title, d.author, d.kind, d.cover, d.area, d.language, d.collection, d.external_url, d.access, d.pages,
         d.year, d.edition, d.license, d.file_path <> '', d.book_id, private.can_download(d.id)
  from public.downloads d
  where d.id = any(coalesce(p_ids[1:200], array[]::text[])) and d.published and (d.file_path <> '' or d.external_url <> '');
$$;
revoke all on function public.library_books(text[]) from public;
grant execute on function public.library_books(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. As fontes que se lêem sozinhas
-- ---------------------------------------------------------------------------
create table if not exists public.library_sources (
  id text primary key,
  name text not null,
  shelf text not null,
  house text not null,
  kind text not null,
  url text not null,
  language text not null default 'pt',
  area text not null default '',
  only_adventist boolean not null default false,
  auto_publish boolean not null default true,
  enabled boolean not null default true,
  since date not null default date '2026-12-22',
  last_run timestamptz,
  last_ok timestamptz,
  last_new int not null default 0,
  total_new int not null default 0,
  last_error text not null default '',
  sort_order int not null default 0,
  constraint library_sources_id check (id ~ '^[a-z0-9-]{2,40}$'),
  constraint library_sources_kind check (kind in ('oai', 'arquivo')),
  constraint library_sources_url check (url ~ '^https://[a-z0-9.-]+/' and char_length(url) <= 900),
  constraint library_sources_len check (char_length(name) between 2 and 90 and char_length(shelf) <= 60 and char_length(house) <= 80)
);
alter table public.library_sources enable row level security;
revoke all on public.library_sources from anon, authenticated;
grant select on public.library_sources to authenticated;
grant update (enabled, auto_publish) on public.library_sources to authenticated;
drop policy if exists "fontes da biblioteca: a equipa do catálogo lê" on public.library_sources;
create policy "fontes da biblioteca: a equipa do catálogo lê" on public.library_sources for select to authenticated
  using ((select private.has_permission('manage_catalog')));
drop policy if exists "fontes da biblioteca: a equipa do catálogo muda" on public.library_sources;
create policy "fontes da biblioteca: a equipa do catálogo muda" on public.library_sources for update to authenticated
  using ((select private.has_permission('manage_catalog'))) with check ((select private.has_permission('manage_catalog')));

insert into public.library_sources (id, name, shelf, house, kind, url, language, area, only_adventist, auto_publish, sort_order) values
  ('kerygma', 'Kerygma', 'Kerygma', 'UNASP', 'oai', 'https://revistas.unasp.edu.br/kerygma/oai', 'pt', '', false, true, 1),
  ('docent-discunt', 'Docent Discunt', 'Docent Discunt', 'UNASP', 'oai', 'https://revistas.unasp.edu.br/rdd/oai', 'pt', 'educacao', true, true, 2),
  ('praxis-teologica', 'Práxis Teológica', 'Práxis Teológica', 'FADBA', 'oai', 'https://adventista.emnuvens.com.br/praxis/oai', 'pt', '', false, true, 3),
  ('davarlogos', 'DavarLogos', 'DavarLogos', 'UAP', 'oai', 'https://publicaciones.uap.edu.ar/index.php/davarlogos/oai', 'es', '', false, true, 4),
  ('berit-olam', 'Berit Olam', 'Berit Olam', 'UPeU', 'oai', 'https://revistas.upeu.edu.pe/index.php/r_berit/oai', 'es', '', false, true, 5),
  ('estrategias', 'Estrategias para el Cumplimiento de la Misión', 'Estrategias para la Misión', 'UPeU', 'oai', 'https://revistas.upeu.edu.pe/index.php/r_estrategias/oai', 'es', 'missao', false, true, 6),
  ('internet-archive', 'Internet Archive: livros adventistas até 1930', 'Novos no Internet Archive', 'Internet Archive', 'arquivo',
   'https://archive.org/advancedsearch.php?q=mediatype%3Atexts+AND+format%3A%22Text+PDF%22+AND+year%3A%5B1840+TO+1930%5D+AND+%28subject%3A%22Seventh-day+Adventists%22+OR+creator%3A%22White%2C+Ellen+Gould%22+OR+creator%3A%22Ellen+G+White%22%29',
   'en', 'doutrina', false, false, 7)
on conflict (id) do nothing;

-- Junta os títulos novos (só a Edge Function, com a chave de serviço). Um endereço que já cá esteja, ou o mesmo título do
-- mesmo autor, não entra duas vezes. Devolve quantos entraram.
create or replace function public.library_add(p_source text, p_items jsonb, p_error text default '')
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fonte public.library_sources;
  v_n int := 0;
  v_base int;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Sem permissão.' using errcode = '42501'; end if;
  select * into v_fonte from public.library_sources where id = p_source for update;
  if not found then raise exception 'Fonte desconhecida.'; end if;
  if coalesce(p_error, '') <> '' then
    update public.library_sources set last_run = now(), last_error = left(p_error, 300) where id = p_source;
    return 0;
  end if;
  select coalesce(max(d.sort_order), 20000) + 1 into v_base from public.downloads d where d.sort_order between 20000 and 900000;
  with entrada as (
    select e.v, e.n, btrim(e.v ->> 'title') as titulo, btrim(coalesce(e.v ->> 'author', '')) as autor
    from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) with ordinality e (v, n)
    where char_length(btrim(coalesce(e.v ->> 'title', ''))) between 3 and 200 and e.n <= 500
  ), novos as (
    insert into public.downloads (title, author, area, collection, language, year, pages, file_size, external_url, source, edition,
                                  license, sort_order, kind, access, published)
    select n.titulo, left(n.autor, 160), n.v ->> 'area', v_fonte.shelf, n.v ->> 'language', (n.v ->> 'year')::int, (n.v ->> 'pages')::int,
           coalesce((n.v ->> 'size')::bigint, 0), n.v ->> 'url', v_fonte.house, left(coalesce(n.v ->> 'edition', ''), 60),
           coalesce(n.v ->> 'license', ''), v_base + n.n, case when v_fonte.kind = 'oai' then 'estudo' else 'livro' end, 'free',
           v_fonte.auto_publish
    from entrada n
    where not exists (
      select 1 from public.downloads d
      where d.external_url <> '' and d.search_text = private.texto_de_busca(n.titulo || ' ' || left(n.autor, 160) || ' ' || v_fonte.shelf || ' '
        || left(coalesce(n.v ->> 'edition', ''), 60))
    )
    on conflict (external_url) where external_url <> '' do nothing
    returning 1
  )
  select count(*) into v_n from novos;
  update public.library_sources
  set last_run = now(), last_ok = now(), last_error = '', last_new = v_n, total_new = total_new + v_n,
      since = ((now() at time zone 'Africa/Luanda')::date - 2)
  where id = p_source;
  return v_n;
end;
$$;
revoke all on function public.library_add(text, jsonb, text) from public, anon, authenticated;
grant execute on function public.library_add(text, jsonb, text) to service_role;

-- ---------------------------------------------------------------------------
-- 5. As cópias
-- ---------------------------------------------------------------------------
alter table public.downloads add column if not exists copy_failed_at timestamptz;
-- O que falta copiar, dos mais lidos para os menos, enquanto houver espaço (só a Edge Function).
create or replace function public.library_copy_next(p_id text default null, p_limit int default 5)
returns table (id text, slug text, external_url text, room_bytes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with espaco as (
    select (select s.library_copy_mb from public.site_settings s limit 1)::bigint * 1048576
         - coalesce((select sum(d.file_size) from public.downloads d where d.copied_at is not null), 0) as livre
  )
  select d.id, d.slug, d.external_url, e.livre::bigint
  from public.downloads d cross join espaco e
  where auth.role() = 'service_role' and e.livre > 0
    and d.published and d.access = 'free' and d.license <> '' and d.file_path = '' and d.external_url <> ''
    and d.external_url ~ '^https://(www\.aplib\.org|revistas\.unasp\.edu\.br|adventista\.emnuvens\.com\.br|publicaciones\.uap\.edu\.ar|revistas\.upeu\.edu\.pe)/'
    and (p_id is null or d.id = p_id) and (p_id is not null or d.copy_failed_at is null or d.copy_failed_at < now() - interval '7 days')
  order by d.download_count desc, d.created desc, d.sort_order
  limit least(greatest(coalesce(p_limit, 5), 1), 20);
$$;

revoke all on function public.library_copy_next(text, int) from public, anon, authenticated;
grant execute on function public.library_copy_next(text, int) to service_role;

create or replace function private.run_library_update()
returns void
language plpgsql
security definer
set search_path = net, extensions
as $$
declare
  v_url text;
  v_token text;
begin
  -- Só acorda a função quando há uma fonte por ler (uma vez por dia cada) ou um PDF por copiar.
  if not exists (
    select 1 from public.library_sources s where s.enabled and (s.last_run is null or s.last_run < now() - interval '20 hours')
  ) and not exists (
    select 1 from public.downloads d cross join public.site_settings s
    where d.published and d.access = 'free' and d.license <> '' and d.file_path = '' and d.external_url <> ''
      and (d.copy_failed_at is null or d.copy_failed_at < now() - interval '7 days')
      and coalesce((select sum(c.file_size) from public.downloads c where c.copied_at is not null), 0) < s.library_copy_mb::bigint * 1048576
  ) then
    return;
  end if;
  -- O endereço e o token da fila de emails: troca-se só o fim, para não pedir mais um segredo.
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'email_queue_url' limit 1;
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'email_queue_token' limit 1;
  if v_url is null or v_token is null then
    raise notice 'Biblioteca: faltam os segredos do agendador no Vault.';
    return;
  end if;
  perform http_post(url := regexp_replace(v_url, '(/functions/v1/app).*$', '\1') || '/cron/biblioteca',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-queue-token', v_token),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
end;
$$;
revoke execute on function private.run_library_update() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'biblioteca-novidades') then
    perform cron.unschedule('biblioteca-novidades');
  end if;
  perform cron.schedule('biblioteca-novidades', '23 * * * *', 'select private.run_library_update();');
exception when others then
  raise notice 'Não foi possível agendar a Biblioteca (%): actualiza-se pelo painel.', sqlerrm;
end
$$;
