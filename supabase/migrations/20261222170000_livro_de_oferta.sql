-- Livro de oferta: um livro da Biblioteca enviado por email aos clientes, para ler no site e descarregar.
--
-- O painel (Contactos → Livro de oferta) escolhe o livro, vê o email e manda um teste; só depois é que alguém carrega em
-- enviar. A lista faz-se nesse momento, um email por pessoa, sem quem pediu para não receber; e sai aos poucos, até ao
-- limite por dia, para não gastar o dos emails das encomendas. O livro de uma oferta enviada fica aberto para
-- descarregar a toda a gente: um presente não se pede em troca de uma compra.
--
-- Tudo passa pela Edge Function (rotas /ofertas): as tabelas e as funções são só da service_role.

create table if not exists public.book_gifts (
  id uuid primary key default gen_random_uuid(),
  download_id text references public.downloads (id) on delete set null,
  subject text not null check (char_length(subject) between 3 and 150),
  message text not null check (char_length(message) between 10 and 3000),
  -- clientes: quem já comprou; todos: também as contas de cliente e a newsletter confirmada
  audience text not null default 'clientes' check (audience in ('clientes', 'todos')),
  per_day int not null default 250 check (per_day between 1 and 20000),
  status text not null default 'rascunho' check (status in ('rascunho', 'a_enviar', 'parada', 'enviada')),
  created_by uuid references public.profiles (id) on delete set null,
  created timestamptz not null default now(),
  updated timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
comment on table public.book_gifts is 'Livros da Biblioteca oferecidos por email aos clientes (painel → Contactos → Livro de oferta)';

create table if not exists public.book_gift_sends (
  gift_id uuid not null references public.book_gifts (id) on delete cascade,
  contact_id text not null references public.contacts (id) on delete cascade,
  email text not null,
  -- fila: o fornecedor falhou agora e a fila de emails repete
  status text not null default 'espera' check (status in ('espera', 'a_enviar', 'fila', 'enviado', 'falhou', 'saltado')),
  claimed_at timestamptz,
  sent_at timestamptz,
  primary key (gift_id, contact_id),
  unique (gift_id, email)
);
create index if not exists book_gift_sends_contact_idx on public.book_gift_sends (contact_id);
create index if not exists book_gift_sends_por_enviar_idx on public.book_gift_sends (gift_id, status) where status in ('espera', 'a_enviar', 'fila');
create index if not exists book_gift_sends_sent_idx on public.book_gift_sends (sent_at) where sent_at is not null;
create index if not exists book_gifts_download_idx on public.book_gifts (download_id);
create index if not exists book_gifts_created_by_idx on public.book_gifts (created_by);

alter table public.book_gifts enable row level security;
alter table public.book_gift_sends enable row level security;
revoke all on public.book_gifts, public.book_gift_sends from public, anon, authenticated;
grant select, insert, update, delete on public.book_gifts, public.book_gift_sends to service_role;

-- Quem recebe: um email por pessoa, dos contactos que não pediram para não ser contactados nem têm a conta suspensa.
create or replace function private.book_gift_contacts(p_audience text)
returns table (contact_id text, email text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (lower(trim(c.email))) c.id, lower(trim(c.email))
  from public.contacts c
  where trim(c.email) ~* '^[^@\s<>"]+@[^@\s<>"]+\.[a-z]{2,}$'
    and c.marketing_opt_out_at is null
    and not coalesce(c.tags, '[]'::jsonb) ? 'nao-contactar'
    and c.unsubscribe_token is not null
    and (c.is_buyer or p_audience = 'todos' and coalesce(c.source, '') in ('order', 'newsletter', 'conta'))
    -- um pedido de saída vale para o endereço, não só para a ficha onde foi feito
    and not exists (select 1 from public.contacts x where lower(trim(x.email)) = lower(trim(c.email))
      and (x.marketing_opt_out_at is not null or coalesce(x.tags, '[]'::jsonb) ? 'nao-contactar'))
    and not exists (select 1 from auth.users u where lower(u.email) = lower(trim(c.email)) and u.banned_until > now())
  order by lower(trim(c.email)), c.is_buyer desc, c.created;
$$;
revoke all on function private.book_gift_contacts(text) from public, anon, authenticated;

-- Põe em Contactos quem comprou, tem conta de cliente ou confirmou a newsletter e ainda lá não está. É o que lhes dá o
-- código para deixar de receber.
create or replace function private.book_gift_fill_contacts(p_audience text, p_by uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.contacts (name, email, phone, source, is_buyer, tags, owner)
  select distinct on (x.email) coalesce(nullif(trim(x.name), ''), 'Cliente'), x.email, coalesce(x.phone, ''), x.source, x.buyer, x.tags, p_by
  from (
    select o.customer_name as name, lower(trim(o.customer_email)) as email, o.phone, 'order' as source, true as buyer, '["comprador"]'::jsonb as tags, 1 as ordem, o.created
    from public.orders o where o.payment_status = 'paid'
    union all
    select p.name, lower(trim(p.email)), null, 'conta', false, '["conta"]'::jsonb, 2, p.created
    from public.profiles p where p_audience = 'todos' and p.role = 'member'
    union all
    select split_part(n.email, '@', 1), lower(trim(n.email)), null, 'newsletter', false, '["newsletter"]'::jsonb, 3, n.created
    from public.newsletter n where p_audience = 'todos' and n.confirmed_at is not null
  ) x
  where x.email ~* '^[^@\s<>"]+@[^@\s<>"]+\.[a-z]{2,}$'
    and not exists (select 1 from public.contacts c where lower(trim(c.email)) = x.email)
  order by x.email, x.ordem, x.created desc;
  -- quem já lá estava e comprou passa a contar como cliente
  update public.contacts c set is_buyer = true
  where not c.is_buyer and exists (select 1 from public.orders o where o.payment_status = 'paid' and lower(trim(o.customer_email)) = lower(trim(c.email)));
end;
$$;
revoke all on function private.book_gift_fill_contacts(text, uuid) from public, anon, authenticated;

-- Quantas pessoas receberiam (sem mexer em nada): os contactos de agora e quem ainda não está em Contactos.
create or replace function public.book_gift_audience()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with fora as (
    select lower(trim(o.customer_email)) as email, true as buyer from public.orders o where o.payment_status = 'paid'
    union all select lower(trim(p.email)), false from public.profiles p where p.role = 'member'
    union all select lower(trim(n.email)), false from public.newsletter n where n.confirmed_at is not null
  ), novos as (
    select f.email, bool_or(f.buyer) as buyer from fora f
    where f.email ~* '^[^@\s<>"]+@[^@\s<>"]+\.[a-z]{2,}$'
      and not exists (select 1 from public.contacts c where lower(trim(c.email)) = f.email)
      and not exists (select 1 from auth.users u where lower(u.email) = f.email and u.banned_until > now())
    group by f.email
  )
  select jsonb_build_object(
    'clientes', (select count(*) from private.book_gift_contacts('clientes')) + (select count(*) from novos where buyer),
    'todos', (select count(*) from private.book_gift_contacts('todos')) + (select count(*) from novos),
    'nao_contactar', (select count(*) from public.contacts c where c.email <> '' and (c.marketing_opt_out_at is not null or coalesce(c.tags, '[]'::jsonb) ? 'nao-contactar'))
  );
$$;
revoke all on function public.book_gift_audience() from public, anon, authenticated;
grant execute on function public.book_gift_audience() to service_role;

-- A fila de emails acabou de entregar (ou desistiu de) alguns: a oferta fica a sabê-lo.
create or replace function private.book_gift_sync()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.book_gift_sends s
  set status = case q.status when 'sent' then 'enviado' else 'falhou' end, sent_at = coalesce(s.sent_at, now())
  from public.email_queue q
  where s.status = 'fila' and q.dedupe_key = 'oferta:' || s.gift_id || ':' || s.contact_id and q.status in ('sent', 'failed');
  update public.book_gifts g set status = 'enviada', finished_at = now(), updated = now()
  where g.status = 'a_enviar'
    and not exists (select 1 from public.book_gift_sends s where s.gift_id = g.id and s.status in ('espera', 'a_enviar', 'fila'));
$$;
revoke all on function private.book_gift_sync() from public, anon, authenticated;

create or replace function public.book_gift_list()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.book_gift_sync();
  return coalesce((
    select jsonb_agg(to_jsonb(g) - 'created_by' || jsonb_build_object(
      'livro', case when d.id is null then null else jsonb_build_object('id', d.id, 'slug', d.slug, 'title', d.title, 'author', d.author) end,
      'total', n.total, 'enviados', n.enviados, 'falhados', n.falhados, 'saltados', n.saltados, 'por_enviar', n.por_enviar)
      order by g.created desc)
    from public.book_gifts g
    left join public.downloads d on d.id = g.download_id
    cross join lateral (
      select count(*) as total, count(*) filter (where s.status = 'enviado') as enviados, count(*) filter (where s.status = 'falhou') as falhados,
             count(*) filter (where s.status = 'saltado') as saltados, count(*) filter (where s.status in ('espera', 'a_enviar', 'fila')) as por_enviar
      from public.book_gift_sends s where s.gift_id = g.id
    ) n), '[]'::jsonb);
end;
$$;
revoke all on function public.book_gift_list() from public, anon, authenticated;
grant execute on function public.book_gift_list() to service_role;

-- Enviar: faz a lista e abre a torneira. Repetir não duplica ninguém; continuar uma oferta parada segue de onde ficou.
create or replace function public.book_gift_start(p_gift uuid, p_by uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.book_gifts;
  v_total int;
begin
  select * into v from public.book_gifts where id = p_gift for update;
  if not found then raise exception 'Esta oferta já não existe.'; end if;
  if v.status = 'enviada' then raise exception 'Esta oferta já foi enviada.'; end if;
  if not exists (select 1 from public.downloads d where d.id = v.download_id and d.published and d.access = 'free') then
    raise exception 'Escolha um livro gratuito e publicado da Biblioteca.';
  end if;
  if v.status <> 'a_enviar' then
    perform private.book_gift_fill_contacts(v.audience, p_by);
    insert into public.book_gift_sends (gift_id, contact_id, email)
      select v.id, c.contact_id, c.email from private.book_gift_contacts(v.audience) c
      on conflict do nothing;
  end if;
  select count(*) into v_total from public.book_gift_sends s where s.gift_id = v.id and s.status in ('espera', 'a_enviar', 'fila');
  if v_total = 0 then raise exception 'Não há ninguém a quem enviar.'; end if;
  update public.book_gifts set status = 'a_enviar', started_at = coalesce(started_at, now()), updated = now() where id = v.id;
  return jsonb_build_object('por_enviar', v_total);
end;
$$;
revoke all on function public.book_gift_start(uuid, uuid) from public, anon, authenticated;
grant execute on function public.book_gift_start(uuid, uuid) to service_role;

-- O próximo lote, sem dois processos levarem a mesma pessoa. Quem saiu entretanto é saltado aqui, à saída da porta.
create or replace function public.book_gift_claim(p_limit int default 20)
returns table (gift_id uuid, contact_id text, email text, name text, unsubscribe_token text, subject text, message text,
  book_title text, book_author text, book_slug text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.book_gifts;
  v_hoje int;
begin
  perform private.book_gift_sync();
  select * into v from public.book_gifts g where g.status = 'a_enviar' order by g.started_at limit 1;
  if not found then return; end if;

  update public.book_gift_sends s set status = 'saltado'
  from public.contacts c
  where s.gift_id = v.id and s.status = 'espera' and c.id = s.contact_id
    and exists (select 1 from public.contacts x where lower(trim(x.email)) = s.email
      and (x.marketing_opt_out_at is not null or coalesce(x.tags, '[]'::jsonb) ? 'nao-contactar'));

  select count(*) into v_hoje from public.book_gift_sends s where s.sent_at > now() - interval '24 hours';
  return query
  with lote as (
    select s.gift_id, s.contact_id from public.book_gift_sends s
    where s.gift_id = v.id
      and (s.status = 'espera' or s.status = 'a_enviar' and s.claimed_at < now() - interval '15 minutes')
    order by s.contact_id
    limit greatest(0, least(p_limit, v.per_day - v_hoje))
    for update skip locked
  ), marcados as (
    update public.book_gift_sends s set status = 'a_enviar', claimed_at = now()
    from lote l where s.gift_id = l.gift_id and s.contact_id = l.contact_id
    returning s.gift_id, s.contact_id, s.email
  )
  select m.gift_id, m.contact_id, m.email, c.name, c.unsubscribe_token, v.subject, v.message, d.title, d.author, coalesce(d.slug, d.id)
  from marcados m join public.contacts c on c.id = m.contact_id join public.downloads d on d.id = v.download_id;
end;
$$;
revoke all on function public.book_gift_claim(int) from public, anon, authenticated;
grant execute on function public.book_gift_claim(int) to service_role;

-- ── O livro oferecido descarrega-se sem mais nada ──────────────────────────────────

create or replace function private.library_is_gift(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.book_gifts g where g.download_id = p_id and g.status <> 'rascunho');
$$;
revoke all on function private.library_is_gift(text) from public, anon, authenticated;

do $$
declare
  v_def text;
  v_novo text;
begin
  -- a regra de start_download (20261222130000), com mais uma porta: o livro de uma oferta
  v_def := pg_get_functiondef('public.start_download(text, text)'::regprocedure);
  if position('private.library_is_gift' in v_def) = 0 then
    v_novo := replace(v_def, 'and not private.library_can_save() then', 'and not private.library_can_save() and not private.library_is_gift(p_id) then');
    if v_novo = v_def then raise exception 'start_download mudou: a oferta não ficou ligada à descarga.'; end if;
    execute v_novo;
  end if;
end
$$;

-- Diz também que livros são oferta, para o botão «Descarregar» não perguntar nada.
create or replace function public.library_gifts()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct g.download_id), '{}') from public.book_gifts g where g.status <> 'rascunho' and g.download_id is not null;
$$;
revoke all on function public.library_gifts() from public;
grant execute on function public.library_gifts() to anon, authenticated;

-- ── O agendador ─────────────────────────────────────────────────────────────

create or replace function private.run_book_gifts(p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path = net, extensions
as $$
declare
  v_url text;
  v_token text;
begin
  if not exists (select 1 from public.book_gifts g where g.status = 'a_enviar') then return; end if;
  -- de dia, para o telefone de ninguém tocar a meio da noite
  if extract(hour from p_now at time zone 'Africa/Luanda') not between 8 and 19 then return; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'email_queue_url' limit 1;
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'email_queue_token' limit 1;
  if v_url is null or v_token is null then
    raise notice 'Livro de oferta: faltam os segredos do agendador no Vault.';
    return;
  end if;
  perform http_post(url := regexp_replace(v_url, '(/functions/v1/app).*$', '\1') || '/cron/ofertas',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-queue-token', v_token),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
end;
$$;
revoke execute on function private.run_book_gifts(timestamptz) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'livro-de-oferta') then
    perform cron.unschedule('livro-de-oferta');
  end if;
  perform cron.schedule('livro-de-oferta', '4-59/10 * * * *', 'select private.run_book_gifts();');
exception when others then
  raise notice 'Não foi possível agendar o livro de oferta (%): envia-se pelo painel.', sqlerrm;
end
$$;

-- O primeiro, pronto a ver e a testar. Só sai quando alguém carregar em enviar.
insert into public.book_gifts (download_id, subject, message, audience)
select d.id, 'Um livro para si, e mais de 5 mil para ler grátis',
  E'Queremos oferecer-lhe um livro: «Caminho a Cristo», de Ellen G. White. São páginas simples sobre quem é Jesus e como andar com Ele todos os dias.\n\nAbre logo no site, no telemóvel ou no computador. Também o pode descarregar em PDF, para ler sem internet ou partilhar com a família.\n\nE há mais: a Biblioteca da livraria tem mais de 5 mil livros grátis em PDF, de Ellen G. White, dos pioneiros adventistas e de outros autores, organizados por temas.',
  'todos'
from public.downloads d
where d.slug = 'caminho-a-cristo' and not exists (select 1 from public.book_gifts);
