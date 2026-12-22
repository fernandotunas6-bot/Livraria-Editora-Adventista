-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- A biblioteca livre (pedido do dono a 22/12: «colocar todos os livros de Ellen White em PDF nos materiais, bem organizado,
-- grátis para baixar e ler, e outros livros adventistas»).
--
-- Os livros são os PDF que o Ellen G. White Estate e o seu ramo no Brasil (Centro White) oferecem de graça. O texto em
-- português tem direitos de autor e a licença desses ficheiros não deixa publicá-los noutro servidor: por isso o ficheiro
-- NÃO vem para cá. O material guarda o endereço oficial (`external_url`), e é o navegador de quem lê que o vai buscar à
-- fonte — o leitor do site (/ler/<slug>) mostra-o na página. Com autorização escrita, a loja carrega o seu próprio PDF no
-- mesmo material e passa a servir esse: o ficheiro próprio tem sempre prioridade sobre o endereço.
--
-- 1. downloads ganha: external_url, author, collection (a estante), source (quem oferece o PDF) e slug (o endereço de leitura).
-- 2. Um material com endereço de fora é sempre gratuito; o endereço é https e só a equipa do catálogo o escreve. Mudá-lo
--    fica no registo de segurança, como já ficava trocar o ficheiro de um material.
-- 3. downloads_list devolve os campos novos e aceita `p_key` (o slug ou o id), para abrir um só livro.
-- 4. start_download devolve o endereço de fora, sem limite (é público): o limite só trava o contador.
--
-- 5. O pedido cresceu no mesmo dia («mais de mil livros… passar para cinco mil… também da UNASP e outros»): cada livro tem
--    área, língua, ano e páginas, e a biblioteca passa a ser lida por library_list (pesquisa, filtros e páginas no servidor)
--    e library_areas (quantos há em cada área). Os outros livros entram nas migrações 20261222111000 a 20261222114000.
--    downloads_list sem filtros devolve só o que a loja carregou, para as versões antigas do site não receberem milhares.
--
-- Reverter: apagar os materiais com external_url, repor as funções de 20261108160000 e 20261106230000 (downloads_list,
-- start_download, private.can_download, downloads_before_save, private.audit_downloads) e tirar as colunas novas.

-- ---------------------------------------------------------------------------
-- 1. As colunas
-- ---------------------------------------------------------------------------
alter table public.downloads
  add column if not exists external_url text not null default '',
  add column if not exists author text not null default '',
  add column if not exists collection text not null default '',
  add column if not exists source text not null default '',
  add column if not exists slug text,
  add column if not exists area text not null default '',
  add column if not exists language text not null default 'pt',
  add column if not exists year int,
  add column if not exists pages int,
  add column if not exists search_text text not null default '',
  add column if not exists license text not null default '',
  add column if not exists copied_at timestamptz,
  add column if not exists likes_count int not null default 0,
  add column if not exists rating_sum int not null default 0,
  add column if not exists rating_count int not null default 0;

alter table public.downloads drop constraint if exists downloads_external_https;
alter table public.downloads add constraint downloads_external_https check (
  external_url = '' or (
    char_length(external_url) <= 500
    and external_url ~ '^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}/[^[:space:]"<>\\]*$'
  )
);
alter table public.downloads drop constraint if exists downloads_external_free;
alter table public.downloads add constraint downloads_external_free check (external_url = '' or access = 'free');
alter table public.downloads drop constraint if exists downloads_shelf_len;
alter table public.downloads add constraint downloads_shelf_len check (
  char_length(author) <= 160 and char_length(collection) <= 60 and char_length(source) <= 80
);
alter table public.downloads drop constraint if exists downloads_slug_format;
alter table public.downloads add constraint downloads_slug_format check (
  slug is null or (char_length(slug) <= 90 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
alter table public.downloads drop constraint if exists downloads_area;
alter table public.downloads add constraint downloads_area check (area in ('', 'ellen-white', 'biblia', 'doutrina', 'salvacao',
  'profecia', 'sabado', 'historia', 'biografias', 'missao', 'vida', 'adoracao', 'educacao', 'saude', 'liberdade'));
alter table public.downloads drop constraint if exists downloads_language;
alter table public.downloads add constraint downloads_language check (language in ('pt', 'es', 'en'));
alter table public.downloads drop constraint if exists downloads_year_pages;
alter table public.downloads add constraint downloads_year_pages check (
  (year is null or year between 1400 and 2200) and (pages is null or pages between 1 and 20000)
);
alter table public.downloads drop constraint if exists downloads_kind;
alter table public.downloads add constraint downloads_kind
  check (kind in ('revista', 'licao', 'folheto', 'livro', 'estudo', 'guia', 'outro'));
-- Só o que está em domínio público ou tem licença Creative Commons se pode guardar na loja (20261222130000).
alter table public.downloads drop constraint if exists downloads_license;
alter table public.downloads add constraint downloads_license
  check (license in ('', 'dominio-publico', 'cc-by', 'cc-by-sa', 'cc-by-nc', 'cc-by-nd', 'cc-by-nc-sa', 'cc-by-nc-nd'));
create index if not exists downloads_area_idx on public.downloads (area, language, sort_order) where published;
create unique index if not exists downloads_external_url_key on public.downloads (external_url) where external_url <> '';
create unique index if not exists downloads_slug_key on public.downloads (slug) where slug is not null;

comment on column public.downloads.external_url is 'Endereço oficial de um PDF gratuito de outra casa; o ficheiro não é copiado para a loja';
comment on column public.downloads.license is 'A licença que deixa guardar uma cópia na loja; vazia: o PDF lê-se na casa que o oferece';
comment on column public.downloads.copied_at is 'Quando o PDF de outra casa foi copiado para o bucket da loja (só com licença)';
comment on column public.downloads.slug is 'O endereço de leitura no site: /ler/<slug>';

-- "Mente, Caráter e Personalidade 1" → "mente-carater-e-personalidade-1"
create or replace function private.slug_de(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(left(btrim(regexp_replace(
    translate(lower(coalesce(p_text, '')), 'áàâãäåéèêëíìîïóòôõöúùûüçñý', 'aaaaaaeeeeiiiiooooouuuucny'),
    '[^a-z0-9]+', '-', 'g'), '-'), 80), '-'), '');
$$;
revoke all on function private.slug_de(text) from public, anon, authenticated;

-- O que se pesquisa: título, autor e estante, sem acentos nem pontuação.
create or replace function private.texto_de_busca(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    translate(lower(coalesce(p_text, '')), 'áàâãäåéèêëíìîïóòôõöúùûüçñý', 'aaaaaaeeeeiiiiooooouuuucny'),
    '[^a-z0-9]+', ' ', 'g'));
$$;
revoke all on function private.texto_de_busca(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. As regras ao gravar
-- ---------------------------------------------------------------------------
create or replace function public.downloads_before_save()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base text;
  v_n int := 1;
begin
  if tg_op = 'INSERT' then
    new.created := now();
    new.download_count := 0;
    new.likes_count := 0;
    new.rating_sum := 0;
    new.rating_count := 0;
  else
    new.created := old.created;
    if pg_trigger_depth() <= 1 and current_setting('app.download_count', true) is distinct from 'on' then
      new.download_count := old.download_count;
      new.likes_count := old.likes_count;
      new.rating_sum := old.rating_sum;
      new.rating_count := old.rating_count;
    end if;
  end if;
  new.title := btrim(coalesce(new.title, ''));
  new.description := btrim(coalesce(new.description, ''));
  new.edition := btrim(coalesce(new.edition, ''));
  new.file_name := btrim(coalesce(new.file_name, ''));
  new.external_url := btrim(coalesce(new.external_url, ''));
  new.author := btrim(coalesce(new.author, ''));
  new.collection := btrim(coalesce(new.collection, ''));
  new.source := btrim(coalesce(new.source, ''));
  if new.access = 'free' then new.variant := null; end if;
  if new.book_id is null then new.variant := null; end if;
  if new.external_url <> '' and new.access <> 'free' then
    raise exception 'Um PDF de outro endereço é sempre gratuito. Para o vender, carregue o ficheiro.';
  end if;
  if new.published and coalesce(new.file_path, '') = '' and new.external_url = '' then
    raise exception 'Carregue o PDF ou indique o endereço oficial antes de publicar.';
  end if;

  -- O endereço de leitura: do título, uma vez. Mudar o título não parte as ligações já partilhadas.
  -- Um que não mudou fica tal e qual: voltar a cortá-lo tirava o «-2» aos títulos compridos repetidos, e chocava com o outro.
  if tg_op = 'UPDATE' and new.slug is not distinct from old.slug then
    new.slug := old.slug;
  else
    new.slug := private.slug_de(new.slug);
    if new.slug is null and tg_op = 'UPDATE' then new.slug := old.slug; end if;
  end if;
  if new.slug is null then
    v_base := coalesce(private.slug_de(btrim(new.title || ' ' || new.edition)), 'material');
    new.slug := v_base;
    while exists (select 1 from public.downloads d where d.slug = new.slug and d.id <> new.id) loop
      v_n := v_n + 1;
      new.slug := v_base || '-' || v_n;
    end loop;
  end if;
  new.search_text := private.texto_de_busca(new.title || ' ' || new.author || ' ' || new.collection || ' ' || new.edition);
  new.updated := now();
  return new;
end;
$$;
revoke all on function public.downloads_before_save() from public, anon, authenticated;

-- Trocar o endereço de um livro leva quem lê para outro sítio: fica registado, como trocar o ficheiro.
create or replace function private.audit_downloads()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changes jsonb;
begin
  v_changes := private.audit_diff(to_jsonb(old), to_jsonb(new), array['access', 'file_path', 'external_url']);
  if v_changes = '{}'::jsonb then
    return null;
  end if;
  perform private.audit_write('downloads', new.id, 'update',
    'Material para descarregar alterado: ' || coalesce(new.title, new.id), v_changes, false);
  return null;
end;
$$;
revoke execute on function private.audit_downloads() from public, anon, authenticated;

drop trigger if exists downloads_audit on public.downloads;
create trigger downloads_audit
  after update of access, file_path, external_url on public.downloads
  for each row execute function private.audit_downloads();

-- ---------------------------------------------------------------------------
-- 3. Quem abre, a lista e o pedido do ficheiro
-- ---------------------------------------------------------------------------
create or replace function private.can_download(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.downloads d
    where d.id = p_id
      and (d.file_path <> '' or d.external_url <> '')
      and (
        private.has_permission('manage_catalog')
        or (d.published and (
          d.access = 'free'
          or (
            private.bought_product(d.book_id, d.variant)
            and not exists (
              select 1 from public.download_blocks b where b.download_id = d.id and b.user_id = auth.uid()
            )
          )
        ))
      )
  );
$$;
revoke all on function private.can_download(text) from public;
grant execute on function private.can_download(text) to anon, authenticated, service_role;

-- Os materiais publicados: os que a loja carregou, os de um produto (`p_book_id`) ou um só (`p_key`: o slug ou o id). Os
-- milhares da biblioteca livre lêem-se por library_list, às páginas. O caminho do ficheiro no bucket nunca sai daqui; `external_url` é a casa que oferece
-- o PDF, e vai sempre (para o crédito e para «Abrir na fonte oficial»). `stored`: a loja tem o ficheiro.
drop function if exists public.downloads_list(text);
create or replace function public.downloads_list(p_book_id text default null, p_key text default null)
returns table (
  id text, title text, description text, kind text, edition text, cover text, file_size bigint,
  access text, book_id text, variant int, sort_order int, download_count int, created timestamptz,
  updated timestamptz, book_title text, can_download boolean,
  slug text, author text, collection text, source text, external_url text, area text, language text, year int, pages int,
  license text, stored boolean, likes_count int, rating numeric, rating_count int
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.title, d.description, d.kind, d.edition, d.cover, d.file_size, d.access, d.book_id,
         d.variant, d.sort_order, d.download_count, d.created, d.updated, b.title,
         private.can_download(d.id),
         d.slug, d.author, d.collection, d.source,
         d.external_url, d.area, d.language, d.year, d.pages, d.license, d.file_path <> '', d.likes_count,
         round(d.rating_sum::numeric / nullif(d.rating_count, 0), 1), d.rating_count
  from public.downloads d
  left join public.stock_books b on b.id = d.book_id and coalesce(b.active, true)
  where d.published and (d.file_path <> '' or d.external_url <> '') and (d.access = 'free' or b.id is not null)
    and (p_book_id is null or d.book_id = p_book_id)
    and (p_key is null or d.slug = p_key or d.id = p_key)
    and (p_book_id is not null or p_key is not null or d.external_url = '')
  order by d.sort_order asc, d.created desc
  limit 1000;
$$;
revoke all on function public.downloads_list(text, text) from public;
grant execute on function public.downloads_list(text, text) to anon, authenticated;

-- A biblioteca às páginas. Todas as palavras escritas têm de aparecer no título, no autor ou na estante. `total` é quantos
-- há com aqueles filtros. A ordem: o português primeiro, e dentro dele a das estantes; ou por título, ano e mais lidos.
create or replace function public.library_list(
  p_area text default null, p_language text default null, p_kind text default null, p_query text default null,
  p_sort text default null, p_offset int default 0, p_limit int default 24, p_shelf text default null
)
returns table (
  id text, slug text, title text, author text, description text, kind text, edition text, cover text, file_size bigint,
  access text, book_id text, area text, language text, year int, pages int, collection text, source text,
  external_url text, download_count int, created timestamptz, can_download boolean,
  license text, stored boolean, likes_count int, rating numeric, rating_count int, total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with palavras as (
    select array(select w from unnest(string_to_array(private.texto_de_busca(left(p_query, 120)), ' ')) w where w <> '' limit 8) as lista
  ), escolha as (
    select d.*, count(*) over () as quantos
    from public.downloads d
    left join public.stock_books b on b.id = d.book_id and coalesce(b.active, true)
    cross join palavras p
    where d.published and (d.file_path <> '' or d.external_url <> '') and (d.access = 'free' or b.id is not null)
      and (coalesce(p_area, '') = '' or d.area = p_area)
      and (coalesce(p_language, '') = '' or d.language = p_language)
      and (coalesce(p_kind, '') = '' or d.kind = p_kind)
      and (coalesce(p_shelf, '') = '' or d.collection = p_shelf)
      and not exists (select 1 from unnest(p.lista) w where position(w in d.search_text) = 0)
    order by
      case when p_sort = 'lidos' then -d.download_count end,
      case when p_sort = 'gostos' then -(d.likes_count * 2 + d.rating_sum) end,
      case when p_sort = 'novos' then d.created end desc,
      case when p_sort = 'titulo' then d.search_text end,
      case when p_sort = 'ano' then -coalesce(d.year, 0) end,
      case d.language when 'pt' then 0 when 'es' then 1 else 2 end, d.sort_order, d.id
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 24), 1), 60)
  )
  select e.id, e.slug, e.title, e.author, e.description, e.kind, e.edition, e.cover, e.file_size, e.access, e.book_id,
         e.area, e.language, e.year, e.pages, e.collection, e.source,
         e.external_url, e.download_count, e.created, private.can_download(e.id),
         e.license, e.file_path <> '', e.likes_count, round(e.rating_sum::numeric / nullif(e.rating_count, 0), 1), e.rating_count, e.quantos
  from escolha e
  order by
    case when p_sort = 'lidos' then -e.download_count end,
    case when p_sort = 'gostos' then -(e.likes_count * 2 + e.rating_sum) end,
    case when p_sort = 'novos' then e.created end desc,
    case when p_sort = 'titulo' then e.search_text end,
    case when p_sort = 'ano' then -coalesce(e.year, 0) end,
    case e.language when 'pt' then 0 when 'es' then 1 else 2 end, e.sort_order, e.id;
$$;
revoke all on function public.library_list(text, text, text, text, text, int, int, text) from public;
grant execute on function public.library_list(text, text, text, text, text, int, int, text) to anon, authenticated;

-- Quantos livros e estudos há em cada área e em cada língua: os números da página inicial da Biblioteca.
create or replace function public.library_areas()
returns table (area text, language text, books bigint, studies bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select d.area, d.language, count(*) filter (where d.kind <> 'estudo'), count(*) filter (where d.kind = 'estudo')
  from public.downloads d
  where d.published and d.area <> '' and d.access = 'free' and (d.file_path <> '' or d.external_url <> '')
  group by d.area, d.language;
$$;
revoke all on function public.library_areas() from public;
grant execute on function public.library_areas() to anon, authenticated;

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

-- ---------------------------------------------------------------------------
-- 4. Os livros
-- ---------------------------------------------------------------------------
-- Cada endereço foi confirmado a 22/12/2026 na fonte oficial (o tamanho é o que ela respondeu). Os autores dos pioneiros
-- vêm da folha de rosto de cada PDF. Um livro que a loja tenha apagado volta se esta migração correr outra vez; um que ela
-- tenha mudado fica como está.
insert into public.downloads
  (slug, title, author, collection, description, external_url, file_size, source, sort_order, kind, access, published)
select v.slug, v.title, v.author, v.collection, v.description, v.external_url, v.file_size, v.source, v.sort_order,
       'livro', 'free', true
from (values
  ('patriarcas-e-profetas', 'Patriarcas e Profetas', 'Ellen G. White', 'O Grande Conflito', 'Da criação ao reinado de David: o princípio da história entre o bem e o mal.', 'https://media4.egwwritings.org/pdf/pt_PP(PP).pdf', 2204425, 'Ellen G. White Estate', 1001),
  ('profetas-e-reis', 'Profetas e Reis', 'Ellen G. White', 'O Grande Conflito', 'De Salomão ao regresso do exílio, e a esperança do Messias prometido.', 'https://media4.egwwritings.org/pdf/pt_PR(PK).pdf', 1518197, 'Ellen G. White Estate', 1002),
  ('o-desejado-de-todas-as-nacoes', 'O Desejado de Todas as Nações', 'Ellen G. White', 'O Grande Conflito', 'A vida de Jesus, do nascimento em Belém à ascensão.', 'https://media4.egwwritings.org/pdf/pt_DTN(DA).pdf', 2235752, 'Ellen G. White Estate', 1003),
  ('atos-dos-apostolos', 'Atos dos Apóstolos', 'Ellen G. White', 'O Grande Conflito', 'A igreja dos primeiros cristãos, a partir do Pentecostes.', 'https://media4.egwwritings.org/pdf/pt_AA(AA).pdf', 1295597, 'Ellen G. White Estate', 1004),
  ('o-grande-conflito', 'O Grande Conflito', 'Ellen G. White', 'O Grande Conflito', 'Da queda de Jerusalém à nova Terra: a história da fé cristã e o seu desfecho.', 'https://media4.egwwritings.org/pdf/pt_GC(GC).pdf', 1877130, 'Ellen G. White Estate', 1005),
  ('o-grande-conflito-condensado', 'O Grande Conflito (condensado)', 'Ellen G. White', 'O Grande Conflito', 'A mesma história, numa edição mais curta.', 'https://media4.egwwritings.org/pdf/pt_GCC(GC).pdf', 1259728, 'Ellen G. White Estate', 1006),
  ('historia-da-redencao', 'História da Redenção', 'Ellen G. White', 'O Grande Conflito', 'O plano da salvação contado de forma breve, do princípio ao fim da Bíblia.', 'https://media4.egwwritings.org/pdf/pt_HR(SR).pdf', 1064361, 'Ellen G. White Estate', 1007),
  ('primeiros-escritos', 'Primeiros Escritos', 'Ellen G. White', 'O Grande Conflito', 'As primeiras visões e mensagens da autora aos crentes adventistas.', 'https://media4.egwwritings.org/pdf/pt_PE(EW).pdf', 991842, 'Ellen G. White Estate', 1008),
  ('caminho-a-cristo', 'Caminho a Cristo', 'Ellen G. White', 'Vida com Cristo', 'Como conhecer Jesus, confiar n''Ele e andar com Ele todos os dias. O livro para começar.', 'https://media4.egwwritings.org/pdf/pt_CC(SC).pdf', 507595, 'Ellen G. White Estate', 1101),
  ('caminho-a-cristo-nova-edicao', 'Caminho a Cristo (nova edição)', 'Ellen G. White', 'Vida com Cristo', 'O mesmo livro, em linguagem mais simples e actual.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Caminho-a-Cristo-nova-edicao.pdf', 424401, 'Centro White', 1102),
  ('o-maior-discurso-de-cristo', 'O Maior Discurso de Cristo', 'Ellen G. White', 'Vida com Cristo', 'O Sermão da Montanha explicado passo a passo.', 'https://media4.egwwritings.org/pdf/pt_MDC(MB).pdf', 599228, 'Ellen G. White Estate', 1103),
  ('parabolas-de-jesus', 'Parábolas de Jesus', 'Ellen G. White', 'Vida com Cristo', 'O que Jesus ensinou com histórias do campo, da casa e do mercado.', 'https://media4.egwwritings.org/pdf/pt_PJ(COL).pdf', 1094035, 'Ellen G. White Estate', 1104),
  ('vida-de-jesus', 'Vida de Jesus', 'Ellen G. White', 'Vida com Cristo', 'A vida de Jesus contada com palavras simples, para crianças e para ler em família.', 'https://media4.egwwritings.org/pdf/pt_VJ(SJ).pdf', 483040, 'Ellen G. White Estate', 1105),
  ('foi-por-voce', 'Foi por Você', 'Ellen G. White', 'Vida com Cristo', 'O sacrifício de Jesus, em poucas páginas.', 'https://media4.egwwritings.org/pdf/pt_FPV.pdf', 281864, 'Ellen G. White Estate', 1106),
  ('fe-e-obras', 'Fé e Obras', 'Ellen G. White', 'Vida com Cristo', 'Textos sobre a salvação pela fé e o lugar da obediência.', 'https://media4.egwwritings.org/pdf/pt_FO(FW).pdf', 458726, 'Ellen G. White Estate', 1107),
  ('santificacao', 'Santificação', 'Ellen G. White', 'Vida com Cristo', 'O que é a vida santificada, com o exemplo de Daniel e de João.', 'https://media4.egwwritings.org/pdf/pt_Sa(SL).pdf', 413952, 'Ellen G. White Estate', 1108),
  ('reavivamento-verdadeiro', 'Reavivamento Verdadeiro', 'Ellen G. White', 'Vida com Cristo', 'A maior necessidade da igreja: oração, arrependimento e vida nova.', 'https://media4.egwwritings.org/pdf/pt_RV(TR).pdf', 430285, 'Ellen G. White Estate', 1109),
  ('reavivamento-e-seus-resultados', 'Reavivamento e Seus Resultados', 'Ellen G. White', 'Vida com Cristo', 'O que muda na pessoa e na igreja quando o Espírito Santo actua.', 'https://media4.egwwritings.org/pdf/pt_RR(NL).pdf', 403546, 'Ellen G. White Estate', 1110),
  ('no-deserto-da-tentacao', 'No Deserto da Tentação', 'Ellen G. White', 'Vida com Cristo', 'A tentação de Jesus e como vencer as nossas.', 'https://media4.egwwritings.org/pdf/pt_DT(Con).pdf', 446772, 'Ellen G. White Estate', 1111),
  ('cristo-em-seu-santuario', 'Cristo em Seu Santuário', 'Ellen G. White', 'Vida com Cristo', 'O santuário, o sacerdócio de Cristo e o que Ele faz hoje por nós.', 'https://media4.egwwritings.org/pdf/pt_CS(CIHS).pdf', 627652, 'Ellen G. White Estate', 1112),
  ('a-verdade-sobre-os-anjos', 'A Verdade sobre os Anjos', 'Ellen G. White', 'Vida com Cristo', 'O que a Bíblia e a autora dizem sobre os anjos e a sua obra.', 'https://media4.egwwritings.org/pdf/pt_VA(TA).pdf', 843594, 'Ellen G. White Estate', 1113),
  ('eventos-finais', 'Eventos Finais', 'Ellen G. White', 'Vida com Cristo', 'Textos reunidos sobre os acontecimentos antes da volta de Jesus.', 'https://media4.egwwritings.org/pdf/pt_EF(LDE).pdf', 962460, 'Ellen G. White Estate', 1114),
  ('visoes-do-ceu', 'Visões do Céu', 'Ellen G. White', 'Vida com Cristo', 'A esperança do Céu e da nova Terra.', 'https://media4.egwwritings.org/pdf/pt_ViC(Hvn).pdf', 701410, 'Ellen G. White Estate', 1115),
  ('um-convite-a-diferenca', 'Um Convite à Diferença', 'Ellen G. White', 'Vida com Cristo', 'Textos escolhidos para uma geração que quer viver de outra maneira.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Um-Convite-a-Diferenca.pdf', 759113, 'Centro White', 1116),
  ('maranata-o-senhor-vem', 'Maranata, o Senhor Vem!', 'Ellen G. White', 'Meditações diárias', 'Uma leitura por dia sobre a volta de Jesus.', 'https://media4.egwwritings.org/pdf/pt_Ma(Mar).pdf', 1576102, 'Ellen G. White Estate', 1201),
  ('a-fe-pela-qual-eu-vivo', 'A Fé pela Qual Eu Vivo', 'Ellen G. White', 'Meditações diárias', 'As crenças da Bíblia, uma por dia, ao longo do ano.', 'https://media4.egwwritings.org/pdf/pt_FQV(FLB).pdf', 1514180, 'Ellen G. White Estate', 1202),
  ('nos-lugares-celestiais', 'Nos Lugares Celestiais', 'Ellen G. White', 'Meditações diárias', 'Uma leitura por dia sobre a vida em comunhão com Deus.', 'https://media4.egwwritings.org/pdf/pt_NLC(HP).pdf', 1469971, 'Ellen G. White Estate', 1203),
  ('para-conhece-lo', 'Para Conhecê-Lo', 'Ellen G. White', 'Meditações diárias', 'Um ano a conhecer melhor o Pai e o Filho.', 'https://media4.egwwritings.org/pdf/pt_PC(TMK).pdf', 1429060, 'Ellen G. White Estate', 1204),
  ('minha-consagracao-hoje', 'Minha Consagração Hoje', 'Ellen G. White', 'Meditações diárias', 'Conselhos para cada dia da vida cristã.', 'https://media4.egwwritings.org/pdf/pt_MCH(ML).pdf', 1376009, 'Ellen G. White Estate', 1205),
  ('filhos-e-filhas-de-deus', 'Filhos e Filhas de Deus', 'Ellen G. White', 'Meditações diárias', 'A lei de Deus e a vida de quem O tem por Pai.', 'https://media4.egwwritings.org/pdf/pt_FFD(SD).pdf', 1572346, 'Ellen G. White Estate', 1206),
  ('a-maravilhosa-graca-de-deus', 'A Maravilhosa Graça de Deus', 'Ellen G. White', 'Meditações diárias', 'Um ano de leituras sobre a graça.', 'https://media2.egwwritings.org/pdf/pt_MG(AG).pdf', 1490291, 'Ellen G. White Estate', 1207),
  ('nossa-alta-vocacao', 'Nossa Alta Vocação', 'Ellen G. White', 'Meditações diárias', 'O chamado de Deus e como responder-lhe.', 'https://media4.egwwritings.org/pdf/pt_AV(OHC).pdf', 1428501, 'Ellen G. White Estate', 1208),
  ('este-dia-com-deus', 'Este Dia com Deus', 'Ellen G. White', 'Meditações diárias', 'Leituras tiradas das cartas e dos manuscritos da autora.', 'https://media4.egwwritings.org/pdf/pt_EDD(TDG).pdf', 1564339, 'Ellen G. White Estate', 1209),
  ('olhando-para-o-alto', 'Olhando para o Alto', 'Ellen G. White', 'Meditações diárias', 'Trechos de cartas e manuscritos, um para cada dia.', 'https://media2.egwwritings.org/pdf/pt_OA(UL).pdf', 1578798, 'Ellen G. White Estate', 1210),
  ('exaltai-o', 'Exaltai-O', 'Ellen G. White', 'Meditações diárias', 'Um ano inteiro com os olhos em Jesus.', 'https://media4.egwwritings.org/pdf/pt_Ex(LHU).pdf', 1696206, 'Ellen G. White Estate', 1211),
  ('refletindo-a-cristo', 'Refletindo a Cristo', 'Ellen G. White', 'Meditações diárias', 'Como o carácter de Jesus se vê na vida de cada dia.', 'https://media4.egwwritings.org/pdf/pt_RC(RC).pdf', 1626980, 'Ellen G. White Estate', 1212),
  ('e-recebereis-poder', 'E Recebereis Poder', 'Ellen G. White', 'Meditações diárias', 'O Espírito Santo: quem é e o que faz em nós.', 'https://media4.egwwritings.org/pdf/pt_RP(YRP).pdf', 1443038, 'Ellen G. White Estate', 1213),
  ('cristo-triunfante', 'Cristo Triunfante', 'Ellen G. White', 'Meditações diárias', 'O conflito entre Cristo e Satanás, contado dia a dia.', 'https://media4.egwwritings.org/pdf/pt_CT(CTr).pdf', 1571196, 'Ellen G. White Estate', 1214),
  ('jesus-meu-modelo', 'Jesus, Meu Modelo', 'Ellen G. White', 'Meditações diárias', 'O exemplo de Jesus na oração, no trabalho, na saúde e nas amizades.', 'https://media4.egwwritings.org/pdf/pt_JMM(BLJ).pdf', 1453411, 'Ellen G. White Estate', 1215),
  ('o-cuidado-de-deus', 'O Cuidado de Deus', 'Ellen G. White', 'Meditações diárias', 'A bondade do Pai, para ler todos os dias.', 'https://media4.egwwritings.org/pdf/pt_CD(OFC).pdf', 1479945, 'Ellen G. White Estate', 1216),
  ('vidas-que-falam', 'Vidas que Falam', 'Ellen G. White', 'Meditações diárias', 'As personagens da Bíblia e o que aprendemos com elas.', 'https://media4.egwwritings.org/pdf/pt_VF(CC).pdf', 1548733, 'Ellen G. White Estate', 1217),
  ('o-lar-adventista', 'O Lar Adventista', 'Ellen G. White', 'Família e juventude', 'O namoro, o casamento, os filhos e a vida em casa.', 'https://media4.egwwritings.org/pdf/pt_LA(AH).pdf', 1594827, 'Ellen G. White Estate', 1301),
  ('orientacao-da-crianca', 'Orientação da Criança', 'Ellen G. White', 'Família e juventude', 'Como educar os filhos, do berço à juventude.', 'https://media4.egwwritings.org/pdf/pt_OC(CG).pdf', 1531540, 'Ellen G. White Estate', 1302),
  ('fundamentos-do-lar-cristao', 'Fundamentos do Lar Cristão', 'Ellen G. White', 'Família e juventude', 'O essencial para uma casa cristã feliz.', 'https://media4.egwwritings.org/pdf/pt_FC(FAH).pdf', 1302848, 'Ellen G. White Estate', 1303),
  ('mensagens-aos-jovens', 'Mensagens aos Jovens', 'Ellen G. White', 'Família e juventude', 'Conselhos para a fé, os estudos, as amizades e as escolhas dos jovens.', 'https://media4.egwwritings.org/pdf/pt_MJ(MYP).pdf', 1313625, 'Ellen G. White Estate', 1304),
  ('so-para-jovens', 'Só para Jovens', 'Ellen G. White', 'Família e juventude', 'Os conselhos aos jovens numa edição mais curta.', 'https://media4.egwwritings.org/pdf/pt_PH(MYP).pdf', 780792, 'Ellen G. White Estate', 1305),
  ('cartas-a-jovens-namorados', 'Cartas a Jovens Namorados', 'Ellen G. White', 'Família e juventude', 'Cartas sobre o namoro, a escolha e o casamento.', 'https://media4.egwwritings.org/pdf/pt_CJN(LYL).pdf', 412849, 'Ellen G. White Estate', 1306),
  ('filhas-de-deus', 'Filhas de Deus', 'Ellen G. White', 'Família e juventude', 'Mensagens para as mulheres e a sua missão.', 'https://media4.egwwritings.org/pdf/pt_FD(DG).pdf', 987746, 'Ellen G. White Estate', 1307),
  ('ser-mae-o-que-e', 'Ser Mãe, o Que É?', 'Ellen G. White', 'Família e juventude', 'A missão de uma mãe, em poucas páginas.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Ser-Mae-O-que-e.pdf', 574277, 'Centro White', 1308),
  ('conselhos-aos-idosos', 'Conselhos aos Idosos', 'Ellen G. White', 'Família e juventude', 'Ânimo e orientação para os anos da reforma.', 'https://media4.egwwritings.org/pdf/pt_CId(RY).pdf', 678651, 'Ellen G. White Estate', 1309),
  ('testemunhos-sobre-conduta-sexual-adulterio-e-divorcio', 'Testemunhos sobre Conduta Sexual, Adultério e Divórcio', 'Ellen G. White', 'Família e juventude', 'Orientação pastoral sobre pureza, casamento e restauração.', 'https://media4.egwwritings.org/pdf/pt_TCS(TSB).pdf', 871703, 'Ellen G. White Estate', 1310),
  ('a-ciencia-do-bom-viver', 'A Ciência do Bom Viver', 'Ellen G. White', 'Saúde', 'Jesus que cura, os remédios da natureza e a saúde do corpo e da alma.', 'https://media4.egwwritings.org/pdf/pt_CBV(MH).pdf', 1244945, 'Ellen G. White Estate', 1401),
  ('a-ciencia-do-bom-viver-condensado', 'A Ciência do Bom Viver (condensado)', 'Ellen G. White', 'Saúde', 'O mesmo livro, numa edição mais curta.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/A-Ciencia-do-Bom-Viver-condensado.pdf', 1083149, 'Centro White', 1402),
  ('conselhos-sobre-o-regime-alimentar', 'Conselhos sobre o Regime Alimentar', 'Ellen G. White', 'Saúde', 'A alimentação e a relação dela com a vida espiritual.', 'https://media4.egwwritings.org/pdf/pt_CRA(CD).pdf', 1471141, 'Ellen G. White Estate', 1403),
  ('conselhos-sobre-saude', 'Conselhos sobre Saúde', 'Ellen G. White', 'Saúde', 'Os princípios de saúde e a obra médica da igreja.', 'https://media2.egwwritings.org/pdf/pt_CSa(CH).pdf', 1720638, 'Ellen G. White Estate', 1404),
  ('medicina-e-salvacao', 'Medicina e Salvação', 'Ellen G. White', 'Saúde', 'O trabalho de quem cuida dos doentes como missão.', 'https://media4.egwwritings.org/pdf/pt_MS(MM).pdf', 1179700, 'Ellen G. White Estate', 1405),
  ('temperanca', 'Temperança', 'Ellen G. White', 'Saúde', 'O domínio próprio, o álcool, o tabaco e os vícios.', 'https://media4.egwwritings.org/pdf/pt_Te(Te).pdf', 950754, 'Ellen G. White Estate', 1406),
  ('mente-carater-e-personalidade-1', 'Mente, Caráter e Personalidade 1', 'Ellen G. White', 'Saúde', 'A mente e as emoções: primeiro volume.', 'https://media4.egwwritings.org/pdf/pt_MCP1(1MCP).pdf', 1324092, 'Ellen G. White Estate', 1407),
  ('mente-carater-e-personalidade-2', 'Mente, Caráter e Personalidade 2', 'Ellen G. White', 'Saúde', 'A mente e as emoções: segundo volume.', 'https://media4.egwwritings.org/pdf/pt_MCP2(2MCP).pdf', 1550431, 'Ellen G. White Estate', 1408),
  ('como-lidar-com-as-emocoes', 'Como Lidar com as Emoções', 'Ellen G. White', 'Saúde', 'Ajuda para a tristeza, o medo, a culpa e a ansiedade.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Como-Lidar-com-as-Emocoes.pdf', 421846, 'Centro White', 1409),
  ('vida-no-campo', 'Vida no Campo', 'Ellen G. White', 'Saúde', 'Porquê e como viver mais perto da natureza.', 'https://media4.egwwritings.org/pdf/pt_VC(CL).pdf', 454473, 'Ellen G. White Estate', 1410),
  ('educacao', 'Educação', 'Ellen G. White', 'Educação', 'O desenvolvimento harmonioso do corpo, da mente e do espírito.', 'https://media4.egwwritings.org/pdf/pt_Ed(Ed).pdf', 846454, 'Ellen G. White Estate', 1501),
  ('conselhos-aos-pais-professores-e-estudantes', 'Conselhos aos Pais, Professores e Estudantes', 'Ellen G. White', 'Educação', 'A escola cristã vista por quem ensina, por quem aprende e pela família.', 'https://media4.egwwritings.org/pdf/pt_CP(CT).pdf', 1269086, 'Ellen G. White Estate', 1502),
  ('fundamentos-da-educacao-crista', 'Fundamentos da Educação Cristã', 'Ellen G. White', 'Educação', 'Artigos sobre a educação cristã, da infância ao ensino superior.', 'https://media4.egwwritings.org/pdf/pt_FEC(FE).pdf', 1458494, 'Ellen G. White Estate', 1503),
  ('conselhos-sobre-educacao', 'Conselhos sobre Educação', 'Ellen G. White', 'Educação', 'Os conselhos dos Testemunhos sobre as escolas da igreja.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Conselhos-sobre-Educacao.pdf', 1330264, 'Centro White', 1504),
  ('conselhos-sobre-a-escola-sabatina', 'Conselhos sobre a Escola Sabatina', 'Ellen G. White', 'Educação', 'Para directores, professores e alunos da Escola Sabatina.', 'https://media4.egwwritings.org/pdf/pt_CES(CSW).pdf', 580598, 'Ellen G. White Estate', 1505),
  ('o-colportor-evangelista', 'O Colportor Evangelista', 'Ellen G. White', 'Igreja e missão', 'A obra de levar livros de porta em porta.', 'https://media4.egwwritings.org/pdf/pt_CEv(CM).pdf', 650066, 'Ellen G. White Estate', 1601),
  ('mensageiros-da-esperanca', 'Mensageiros da Esperança', 'Ellen G. White', 'Igreja e missão', 'Os conselhos aos colportores, numa edição mais recente.', 'https://media4.egwwritings.org/pdf/pt_ME(CM).pdf', 530693, 'Ellen G. White Estate', 1602),
  ('obreiros-evangelicos', 'Obreiros Evangélicos', 'Ellen G. White', 'Igreja e missão', 'O trabalho do pastor e de quem serve na igreja.', 'https://media4.egwwritings.org/pdf/pt_OE(GW).pdf', 1277176, 'Ellen G. White Estate', 1603),
  ('evangelismo', 'Evangelismo', 'Ellen G. White', 'Igreja e missão', 'Como levar o evangelho às cidades, às aldeias e a cada pessoa.', 'https://media4.egwwritings.org/pdf/pt_Ev(Ev).pdf', 1855484, 'Ellen G. White Estate', 1604),
  ('servico-cristao', 'Serviço Cristão', 'Ellen G. White', 'Igreja e missão', 'O que cada membro da igreja pode fazer.', 'https://media4.egwwritings.org/pdf/pt_SC(ChS).pdf', 1005073, 'Ellen G. White Estate', 1605),
  ('beneficencia-social', 'Beneficência Social', 'Ellen G. White', 'Igreja e missão', 'Servir quem precisa: os pobres, os doentes, as famílias.', 'https://media4.egwwritings.org/pdf/pt_BS(WM).pdf', 927882, 'Ellen G. White Estate', 1606),
  ('lideranca-crista', 'Liderança Cristã', 'Ellen G. White', 'Igreja e missão', 'O carácter e o modo de quem dirige.', 'https://media4.egwwritings.org/pdf/pt_LC(ChL).pdf', 522027, 'Ellen G. White Estate', 1607),
  ('conselhos-sobre-mordomia', 'Conselhos sobre Mordomia', 'Ellen G. White', 'Igreja e missão', 'O dízimo, as ofertas e o uso do que Deus nos confia.', 'https://media4.egwwritings.org/pdf/pt_CM(CS).pdf', 816167, 'Ellen G. White Estate', 1608),
  ('testemunhos-para-ministros-e-obreiros-evangelicos', 'Testemunhos para Ministros e Obreiros Evangélicos', 'Ellen G. White', 'Igreja e missão', 'Mensagens a pastores e dirigentes.', 'https://media4.egwwritings.org/pdf/pt_TM(TM).pdf', 1531202, 'Ellen G. White Estate', 1609),
  ('conselhos-para-a-igreja', 'Conselhos para a Igreja', 'Ellen G. White', 'Igreja e missão', 'Uma selecção dos Testemunhos para a vida da igreja e do lar.', 'https://media4.egwwritings.org/pdf/pt_CI(CCh).pdf', 1450659, 'Ellen G. White Estate', 1610),
  ('a-igreja-remanescente', 'A Igreja Remanescente', 'Ellen G. White', 'Igreja e missão', 'A igreja de Deus nos últimos dias.', 'https://media4.egwwritings.org/pdf/pt_IR.pdf', 489496, 'Ellen G. White Estate', 1611),
  ('o-outro-poder', 'O Outro Poder', 'Ellen G. White', 'Igreja e missão', 'Conselhos a escritores e editores.', 'https://media4.egwwritings.org/pdf/pt_OP(CW).pdf', 574473, 'Ellen G. White Estate', 1612),
  ('musica-sua-influencia-na-vida-do-cristao', 'Música: Sua Influência na Vida do Cristão', 'Ellen G. White', 'Igreja e missão', 'O lugar da música na adoração e no dia a dia.', 'https://media4.egwwritings.org/pdf/pt_MI(MRQI).pdf', 402865, 'Ellen G. White Estate', 1613),
  ('licoes-da-vida-de-neemias', 'Lições da Vida de Neemias', 'Ellen G. White', 'Igreja e missão', 'Trabalhar, orar e não desistir: a reconstrução de Jerusalém.', 'https://media4.egwwritings.org/pdf/pt_LVN.pdf', 360996, 'Ellen G. White Estate', 1614),
  ('a-obra-no-sul', 'A Obra no Sul', 'Ellen G. White', 'Igreja e missão', 'O apelo da autora ao trabalho com o povo negro no sul dos Estados Unidos.', 'https://centrowhite.org.br/wp-content/uploads/2024/11/A-OBRA-NO-SUL-Ellen-G.-White.pdf', 3768236, 'Centro White', 1615),
  ('vida-e-ensinos', 'Vida e Ensinos', 'Ellen G. White', 'Testemunhos e mensagens', 'A vida da autora contada por ela própria.', 'https://media4.egwwritings.org/pdf/pt_VE(CET).pdf', 725170, 'Ellen G. White Estate', 1701),
  ('testemunhos-para-a-igreja-1', 'Testemunhos para a Igreja 1', 'Ellen G. White', 'Testemunhos e mensagens', 'Cartas e conselhos à igreja: primeiro de nove volumes.', 'https://media4.egwwritings.org/pdf/pt_T1(1T).pdf', 1916116, 'Ellen G. White Estate', 1702),
  ('testemunhos-para-a-igreja-2', 'Testemunhos para a Igreja 2', 'Ellen G. White', 'Testemunhos e mensagens', 'Cartas e conselhos à igreja: segundo volume.', 'https://media4.egwwritings.org/pdf/pt_T2(2T).pdf', 1839269, 'Ellen G. White Estate', 1703),
  ('testemunhos-para-a-igreja-3', 'Testemunhos para a Igreja 3', 'Ellen G. White', 'Testemunhos e mensagens', 'Cartas e conselhos à igreja: terceiro volume.', 'https://media4.egwwritings.org/pdf/pt_T3(3T).pdf', 1626458, 'Ellen G. White Estate', 1704),
  ('testemunhos-para-a-igreja-4', 'Testemunhos para a Igreja 4', 'Ellen G. White', 'Testemunhos e mensagens', 'Cartas e conselhos à igreja: quarto volume.', 'https://media4.egwwritings.org/pdf/pt_T4(4T).pdf', 1850338, 'Ellen G. White Estate', 1705),
  ('testemunhos-para-a-igreja-5', 'Testemunhos para a Igreja 5', 'Ellen G. White', 'Testemunhos e mensagens', 'Cartas e conselhos à igreja: quinto volume.', 'https://media4.egwwritings.org/pdf/pt_T5(5T).pdf', 2066571, 'Ellen G. White Estate', 1706),
  ('testemunhos-para-a-igreja-6', 'Testemunhos para a Igreja 6', 'Ellen G. White', 'Testemunhos e mensagens', 'Cartas e conselhos à igreja: sexto volume.', 'https://media4.egwwritings.org/pdf/pt_T6(6T).pdf', 1276297, 'Ellen G. White Estate', 1707),
  ('testemunhos-para-a-igreja-7', 'Testemunhos para a Igreja 7', 'Ellen G. White', 'Testemunhos e mensagens', 'Cartas e conselhos à igreja: sétimo volume.', 'https://media4.egwwritings.org/pdf/pt_T7(7T).pdf', 855291, 'Ellen G. White Estate', 1708),
  ('testemunhos-para-a-igreja-8', 'Testemunhos para a Igreja 8', 'Ellen G. White', 'Testemunhos e mensagens', 'Cartas e conselhos à igreja: oitavo volume.', 'https://media4.egwwritings.org/pdf/pt_T8(8T).pdf', 991783, 'Ellen G. White Estate', 1709),
  ('testemunhos-para-a-igreja-9', 'Testemunhos para a Igreja 9', 'Ellen G. White', 'Testemunhos e mensagens', 'Cartas e conselhos à igreja: nono e último volume.', 'https://media4.egwwritings.org/pdf/pt_T9(9T).pdf', 842552, 'Ellen G. White Estate', 1710),
  ('testemunhos-seletos-1', 'Testemunhos Seletos 1', 'Ellen G. White', 'Testemunhos e mensagens', 'Uma selecção dos Testemunhos: primeiro de três volumes.', 'https://media4.egwwritings.org/pdf/pt_TS1(1TT).pdf', 1629734, 'Ellen G. White Estate', 1711),
  ('testemunhos-seletos-2', 'Testemunhos Seletos 2', 'Ellen G. White', 'Testemunhos e mensagens', 'Uma selecção dos Testemunhos: segundo volume.', 'https://media4.egwwritings.org/pdf/pt_TS2(2TT).pdf', 1568169, 'Ellen G. White Estate', 1712),
  ('testemunhos-seletos-3', 'Testemunhos Seletos 3', 'Ellen G. White', 'Testemunhos e mensagens', 'Uma selecção dos Testemunhos: terceiro volume.', 'https://media4.egwwritings.org/pdf/pt_TS3(3TT).pdf', 1190127, 'Ellen G. White Estate', 1713),
  ('mensagens-escolhidas-1', 'Mensagens Escolhidas 1', 'Ellen G. White', 'Testemunhos e mensagens', 'Artigos e cartas sobre a inspiração, Cristo e a salvação: primeiro volume.', 'https://media4.egwwritings.org/pdf/pt_ME1(1SM).pdf', 1259585, 'Ellen G. White Estate', 1714),
  ('mensagens-escolhidas-2', 'Mensagens Escolhidas 2', 'Ellen G. White', 'Testemunhos e mensagens', 'Artigos e cartas sobre a vida cristã e a igreja: segundo volume.', 'https://media4.egwwritings.org/pdf/pt_ME2(2SM).pdf', 1504197, 'Ellen G. White Estate', 1715),
  ('mensagens-escolhidas-3', 'Mensagens Escolhidas 3', 'Ellen G. White', 'Testemunhos e mensagens', 'Artigos e cartas sobre a igreja, a saúde e os últimos dias: terceiro volume.', 'https://media4.egwwritings.org/pdf/pt_ME3(3SM).pdf', 1380184, 'Ellen G. White Estate', 1716),
  ('o-grande-movimento-adventista', 'O Grande Movimento Adventista', 'J. N. Loughborough', 'Pioneiros adventistas', 'O começo da Igreja Adventista contado por quem lá esteve.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/O-Grande-Movimento-Adventista.pdf', 11259249, 'Centro White', 1801),
  ('as-aventuras-do-capitao-jose-bates', 'As Aventuras do Capitão José Bates', 'José Bates', 'Pioneiros adventistas', 'De marinheiro a pioneiro: a autobiografia.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/As-Aventuras-do-Capitao-Jose-Bates.pdf', 3598841, 'Centro White', 1802),
  ('minha-historia', 'Minha História', 'Tiago White', 'Pioneiros adventistas', 'A vida do autor no grande movimento do advento.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Minha-Historia.pdf', 3858799, 'Centro White', 1803),
  ('daniel-e-apocalipse', 'Daniel e Apocalipse', 'Uriah Smith', 'Pioneiros adventistas', 'Os dois livros proféticos comentados versículo a versículo.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Daniel-e-Apocalipse.pdf', 2295870, 'Centro White', 1804),
  ('historia-do-sabado', 'História do Sábado', 'J. N. Andrews', 'Pioneiros adventistas', 'O sábado na Bíblia e ao longo dos séculos.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Historia-do-Sabado.pdf', 4353262, 'Centro White', 1805),
  ('o-sabado-e-o-domingo-nos-primeiros-tres-seculos', 'O Sábado e o Domingo nos Primeiros Três Séculos', 'J. N. Andrews', 'Pioneiros adventistas', 'O que escreveram os primeiros autores cristãos sobre os dois dias.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/O-Sabado-e-o-Domingo-nos-Primeiros-Tres-Seculos.pdf', 1866649, 'Centro White', 1806),
  ('a-lei-dominical-nacional', 'A Lei Dominical Nacional', 'A. T. Jones', 'Pioneiros adventistas', 'A defesa da liberdade religiosa no Senado dos Estados Unidos.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Lei-Dominical-Nacional.pdf', 2453869, 'Centro White', 1807),
  ('a-mensagem-do-terceiro-anjo', 'A Mensagem do Terceiro Anjo', 'A. T. Jones', 'Pioneiros adventistas', 'Os sermões da assembleia geral de 1893.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/A-Mensagem-do-Terceiro-Anjo-1893-1.pdf', 3075847, 'Centro White', 1808),
  ('estudos-sobre-a-fe', 'Estudos sobre a Fé', 'A. T. Jones e E. J. Waggoner', 'Pioneiros adventistas', 'Artigos e sermões sobre a justificação pela fé.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Estudos-sobre-Fe.pdf', 3174160, 'Centro White', 1809),
  ('no-poder-do-espirito', 'No Poder do Espírito', 'W. W. Prescott', 'Pioneiros adventistas', 'Sermões sobre o Espírito Santo e a vida em Cristo.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/No-Poder-do-Espirito.pdf', 5495670, 'Centro White', 1810),
  ('estudos-em-educacao-crista', 'Estudos em Educação Cristã', 'E. A. Sutherland', 'Pioneiros adventistas', 'A escola cristã e a formação de missionários.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Estudos-em-Educacao-Crista.pdf', 2365117, 'Centro White', 1811),
  ('o-verdadeiro-clamor-da-meia-noite', 'O Verdadeiro Clamor da Meia-Noite', 'Samuel S. Snow', 'Pioneiros adventistas', 'O jornal de Agosto de 1844 que marcou o movimento do advento.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/O-Verdadeiro-Clamor-da-Meia-Noite.pdf', 4241847, 'Centro White', 1812),
  ('a-colportagem-adventista-no-brasil', 'A Colportagem Adventista no Brasil', 'Centro Nacional da Memória Adventista', 'História e estudo', 'Uma breve história da obra dos colportores.', 'https://cdn.centrowhite.org.br/home/uploads/2023/10/A-colportagem-Adventista-no-Brasil.pdf', 32099594, 'Centro White', 1901),
  ('a-educacao-adventista-no-brasil', 'A Educação Adventista no Brasil', 'Centro Nacional da Memória Adventista', 'História e estudo', 'O caminho das escolas adventistas.', 'https://cdn.centrowhite.org.br/home/uploads/2023/10/Educacao-Adventista-no-Brasil.pdf', 56893154, 'Centro White', 1902),
  ('filosofia-basica-da-educacao-adventista', 'Filosofia Básica da Educação Adventista', 'E. M. Cadwallader', 'História e estudo', 'Os princípios da educação nos escritos de Ellen G. White.', 'https://cdn.centrowhite.org.br/home/uploads/2022/11/Filosofia-Basica-da-Educacao-Adventista.pdf', 4079473, 'Centro White', 1903),
  ('john-boehm-educador-pioneiro', 'John Boehm, Educador Pioneiro', 'João Rabello', 'História e estudo', 'A vida de um dos fundadores da educação adventista no Brasil.', 'https://cdn.centrowhite.org.br/home/uploads/2023/10/John-Boehm-Educador-Pioneiro.pdf', 19859098, 'Centro White', 1904),
  ('justificacao-pela-fe', 'Justificação pela Fé', 'Ellen G. White, compilação de Bruno W. Steinweg', 'História e estudo', 'Textos da autora sobre a justificação.', 'https://cdn.centrowhite.org.br/home/uploads/2023/10/Justificacao-pela-fe.pdf', 7962089, 'Centro White', 1905),
  ('modestia-crista-um-ato-de-adoracao', 'Modéstia Cristã, um Ato de Adoração', 'Ellen G. White, compilação de Mizael Lüdtke', 'História e estudo', 'Textos da autora sobre a simplicidade no vestir.', 'https://cdn.centrowhite.org.br/home/uploads/2023/10/Modestia-Crista-Um-Ato-de-Adoracao.pdf', 3081492, 'Centro White', 1906),
  ('conselhos-inspirados-sobre-temas-diversos', 'Conselhos Inspirados sobre Temas Diversos', 'Ellen G. White, compilação do Centro White', 'História e estudo', 'Textos da autora arrumados por assunto.', 'https://cdn.centrowhite.org.br/home/uploads/2022/12/Conselhos-Inspirados-Sobre-Temas-Diversos.pdf', 1810166, 'Centro White', 1907),
  ('plano-de-estudo-da-biblia-e-do-espirito-de-profecia', 'Plano de Estudo da Bíblia e do Espírito de Profecia', 'Centro White', 'História e estudo', 'Ler a Bíblia num ano, com os livros da série O Grande Conflito.', 'https://cdn.centrowhite.org.br/home/uploads/2023/10/Plano-de-Estudo-Biblia-e-Espirito-de-Profecia-2023.pdf', 591368, 'Centro White', 1908),
  ('crises-na-igreja-apostolica-e-na-igreja-adventista', 'Crises na Igreja Apostólica e na Igreja Adventista', 'Luiz Nunes', 'História e estudo', 'Comparação de dois momentos difíceis e o que ensinam à missão.', 'https://cdn.centrowhite.org.br/home/uploads/2023/10/Crises-na-igreja-apostolica-e-na-igreja-adventista.pdf', 16597250, 'Centro White', 1909),
  ('series-de-estudos-biblicos-da-igreja-adventista-no-brasil', 'Séries de Estudos Bíblicos da Igreja Adventista no Brasil', 'Paulo Cilas da Silva', 'História e estudo', 'A história das séries de estudos bíblicos e o que contêm.', 'https://cdn.centrowhite.org.br/home/uploads/2023/10/Series-de-Estudos-Biblicos-da-Igreja.pdf', 26452022, 'Centro White', 1910),
  ('musica-sacra-cultura-e-adoracao', 'Música Sacra, Cultura e Adoração', 'Wolfgang H. M. Stefani', 'História e estudo', 'A ideia que se tem de Deus e a música que se usa para O adorar.', 'https://cdn.centrowhite.org.br/home/uploads/2023/10/Musica-Sacra-Cultura-e-Adoracao.pdf', 25853351, 'Centro White', 1911),
  ('o-que-deus-diz-sobre-a-musica', 'O Que Deus Diz sobre a Música', 'Eurydice V. Osterman', 'História e estudo', 'O papel da música na Bíblia, na igreja e em casa.', 'https://cdn.centrowhite.org.br/home/uploads/2023/10/O-que-Deus-diz-sobre-a-Musica.pdf', 36288986, 'Centro White', 1912),
  ('omega', 'Ômega', 'Lewis R. Walton', 'História e estudo', 'A crise da igreja no princípio do século XX e o que ela avisa.', 'https://cdn.centrowhite.org.br/home/uploads/2023/10/Omega-Lewis-R.-Walton.pdf', 38844172, 'Centro White', 1913)
) as v(slug, title, author, collection, description, external_url, file_size, source, sort_order)
on conflict (slug) where slug is not null do nothing;

-- A área de cada um: os de Ellen White têm a sua; os outros, pelo assunto.
update public.downloads set area = 'ellen-white' where area = '' and external_url <> '' and author = 'Ellen G. White';
update public.downloads d set area = v.area
from (values
  ('O Grande Movimento Adventista', 'historia'),
  ('As Aventuras do Capitão José Bates', 'biografias'),
  ('Minha História', 'biografias'),
  ('Daniel e Apocalipse', 'profecia'),
  ('História do Sábado', 'sabado'),
  ('O Sábado e o Domingo nos Primeiros Três Séculos', 'sabado'),
  ('A Lei Dominical Nacional', 'liberdade'),
  ('A Mensagem do Terceiro Anjo', 'profecia'),
  ('Estudos sobre a Fé', 'salvacao'),
  ('No Poder do Espírito', 'vida'),
  ('Estudos em Educação Cristã', 'educacao'),
  ('O Verdadeiro Clamor da Meia-Noite', 'profecia'),
  ('A Colportagem Adventista no Brasil', 'missao'),
  ('A Educação Adventista no Brasil', 'educacao'),
  ('Filosofia Básica da Educação Adventista', 'educacao'),
  ('John Boehm, Educador Pioneiro', 'biografias'),
  ('Justificação pela Fé', 'salvacao'),
  ('Modéstia Cristã, um Ato de Adoração', 'vida'),
  ('Conselhos Inspirados sobre Temas Diversos', 'vida'),
  ('Plano de Estudo da Bíblia e do Espírito de Profecia', 'biblia'),
  ('Crises na Igreja Apostólica e na Igreja Adventista', 'historia'),
  ('Séries de Estudos Bíblicos da Igreja Adventista no Brasil', 'missao'),
  ('Música Sacra, Cultura e Adoração', 'adoracao'),
  ('O Que Deus Diz sobre a Música', 'adoracao'),
  ('Ômega', 'historia')
) as v (title, area)
where d.title = v.title and d.area = '' and d.external_url <> '';
