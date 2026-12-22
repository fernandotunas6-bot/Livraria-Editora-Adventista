-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Leitura (pedido do dono a 22/12: «ferramentas de leitura dentro do app, com planos de leitura e agendamento automático com o
-- calendário, e comentários directos na comunidade para cada livro»).
--
-- 1. Comunidade: uma publicação pode falar de um livro da Biblioteca (`download_id`), como já podia falar de um produto. As
--    leituras (community_list, community_thread, community_reader_posts) devolvem o título e o endereço desse livro, e a lista
--    aceita `p_download_id`: é a conversa de cada livro.
-- 2. library_shelf: a estante de cada conta — guardados, onde ia, e os que acabou.
-- 3. library_notes: as passagens marcadas e as notas, com a página.
-- 4. reading_plans e reading_plan_days: um plano reparte o que falta pelos dias de leitura até à data escolhida; quem se
--    atrasa não perde o plano, porque a conta refaz-se todos os dias com o que falta.
-- 5. reading_calendars: o endereço secreto do calendário de cada conta (Google, Apple, Outlook), que a Edge Function serve.
-- 6. O lembrete à hora marcada (aviso na conta, tipo «leitura»; o push sai como os outros).
--
-- Tudo o que é de cada pessoa fica atrás do RLS dela. A equipa não lê estantes, notas nem planos de ninguém.
--
-- Reverter: desligar o cron «lembretes-de-leitura», apagar as cinco tabelas e a coluna community_posts.download_id, e repor as
-- três funções de 20261107060000_comunidade_premium.

-- ---------------------------------------------------------------------------
-- 1. A conversa de cada livro
-- ---------------------------------------------------------------------------
alter table public.community_posts
  add column if not exists download_id text references public.downloads (id) on delete set null;
create index if not exists community_posts_download_idx on public.community_posts (download_id, created desc);
comment on column public.community_posts.download_id is 'O livro da Biblioteca de que a publicação fala';

create or replace function private.community_posts_library()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.parent_id is not null then
    -- A resposta é da mesma conversa.
    select c.download_id into new.download_id from public.community_posts c where c.id = new.parent_id;
  elsif new.download_id is not null
     and (tg_op = 'INSERT' or new.download_id is distinct from old.download_id)
     and not exists (select 1 from public.downloads d where d.id = new.download_id and d.published) then
    raise exception 'Este livro já não está na Biblioteca.';
  end if;
  return new;
end;
$$;
revoke all on function private.community_posts_library() from public, anon, authenticated;
drop trigger if exists community_posts_library on public.community_posts;
create trigger community_posts_library
  before insert or update of download_id on public.community_posts
  for each row execute function private.community_posts_library();

drop function if exists public.community_list(text, text, text, text, text, timestamptz, int, int);
create function public.community_list(
  p_topic text default null,
  p_kind text default null,
  p_sort text default 'recentes',
  p_book_id text default null,
  p_query text default null,
  p_before timestamptz default null,
  p_offset int default 0,
  p_limit int default 20,
  p_download_id text default null
)
returns table (
  id text, parent_id text, book_id text, body text, quote text, quote_page text, links jsonb,
  likes_count int, replies_count int, created timestamptz, updated timestamptz, last_activity_at timestamptz,
  topic text, kind text, pinned boolean, is_official boolean,
  author_name text, author_key text, author_is_staff boolean, mine boolean,
  book_title text, book_author text, book_cover text,
  download_id text, library_slug text, library_title text, library_author text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sort text := case when p_sort in ('recentes', 'em_alta', 'sem_resposta') then p_sort else 'recentes' end;
  v_query text := nullif(btrim(left(coalesce(p_query, ''), 80)), '');
  v_pat text;
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset int := least(greatest(coalesce(p_offset, 0), 0), 1000);
  v_first boolean := p_before is null and coalesce(p_offset, 0) = 0;
begin
  if v_query is not null then
    v_pat := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  return query
  select c.id, c.parent_id, c.book_id, c.body, c.quote, c.quote_page, c.links,
         c.likes_count, c.replies_count, c.created, c.updated, coalesce(c.last_activity_at, c.created),
         c.topic, c.kind, c.pinned_at is not null, c.is_official,
         left(coalesce(nullif(btrim(p.name), ''), 'Leitor'), 100), p.reader_key,
         coalesce(p.role in ('admin', 'manager'), false),
         coalesce(c.user_id = (select auth.uid()), false),
         b.title, b.author, b.cover,
         l.id, l.slug, l.title, l.author
  from public.community_posts c
  left join public.profiles p on p.id = c.user_id
  left join public.stock_books b on b.id = c.book_id and coalesce(b.active, true)
  left join public.downloads l on l.id = c.download_id and l.published
  where not c.hidden
    and c.parent_id is null
    and (p_topic is null or c.topic = p_topic)
    and (p_kind is null or c.kind = p_kind)
    and (p_book_id is null or c.book_id = p_book_id)
    and (p_download_id is null or c.download_id = p_download_id)
    and (v_pat is null or c.body ilike v_pat or c.quote ilike v_pat or coalesce(b.title, '') ilike v_pat
         or coalesce(l.title, '') ilike v_pat)
    and (v_sort <> 'sem_resposta' or c.replies_count = 0)
    and (v_sort <> 'em_alta' or c.created > now() - interval '30 days')
    and (v_sort <> 'recentes' or p_before is null or c.created < p_before)
  order by
    case when v_sort = 'recentes' and v_first and c.pinned_at is not null then 0 else 1 end,
    case when v_sort = 'recentes' and v_first then c.pinned_at end desc nulls last,
    case when v_sort = 'em_alta'
      then (c.likes_count + 2 * c.replies_count + 1)::numeric
           / power((extract(epoch from (now() - c.created)) / 3600.0 + 2)::numeric, 1.5)
    end desc nulls last,
    c.created desc
  limit v_limit
  offset case when v_sort = 'recentes' then 0 else v_offset end;
end;
$$;

revoke all on function public.community_list(text, text, text, text, text, timestamptz, int, int, text) from public;
grant execute on function public.community_list(text, text, text, text, text, timestamptz, int, int, text) to anon, authenticated, service_role;

drop function if exists public.community_thread(text);
create function public.community_thread(p_id text)
returns table (
  id text, parent_id text, book_id text, body text, quote text, quote_page text, links jsonb,
  likes_count int, replies_count int, created timestamptz, updated timestamptz, last_activity_at timestamptz,
  topic text, kind text, pinned boolean, is_official boolean,
  author_name text, author_key text, author_is_staff boolean, mine boolean,
  book_title text, book_author text, book_cover text,
  download_id text, library_slug text, library_title text, library_author text
)
language sql
stable
security definer
set search_path = ''
as $$
  -- A publicação principal tem de estar visível: oculta, não se mostram as respostas.
  with root as (
    select r.id
    from public.community_posts x
    join public.community_posts r on r.id = coalesce(x.parent_id, x.id)
    where x.id = p_id and not r.hidden
  )
  select c.id, c.parent_id, c.book_id, c.body, c.quote, c.quote_page, c.links,
         c.likes_count, c.replies_count, c.created, c.updated, coalesce(c.last_activity_at, c.created),
         c.topic, c.kind, c.pinned_at is not null, c.is_official,
         left(coalesce(nullif(btrim(p.name), ''), 'Leitor'), 100), p.reader_key,
         coalesce(p.role in ('admin', 'manager'), false),
         coalesce(c.user_id = (select auth.uid()), false),
         b.title, b.author, b.cover,
         l.id, l.slug, l.title, l.author
  from public.community_posts c
  join root on c.id = root.id or c.parent_id = root.id
  left join public.profiles p on p.id = c.user_id
  left join public.stock_books b on b.id = c.book_id and coalesce(b.active, true)
  left join public.downloads l on l.id = c.download_id and l.published
  where not c.hidden
    and (c.parent_id is not null or c.id = root.id)
  order by (c.parent_id is not null), c.is_official desc, c.created asc
  limit 501;
$$;

revoke all on function public.community_thread(text) from public;
grant execute on function public.community_thread(text) to anon, authenticated, service_role;

drop function if exists public.community_reader_posts(text, timestamptz, int);
create function public.community_reader_posts(p_key text, p_before timestamptz default null, p_limit int default 20)
returns table (
  id text, parent_id text, book_id text, body text, quote text, quote_page text, links jsonb,
  likes_count int, replies_count int, created timestamptz, updated timestamptz, last_activity_at timestamptz,
  topic text, kind text, pinned boolean, is_official boolean,
  author_name text, author_key text, author_is_staff boolean, mine boolean,
  book_title text, book_author text, book_cover text,
  download_id text, library_slug text, library_title text, library_author text
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.parent_id, c.book_id, c.body, c.quote, c.quote_page, c.links,
         c.likes_count, c.replies_count, c.created, c.updated, coalesce(c.last_activity_at, c.created),
         c.topic, c.kind, c.pinned_at is not null, c.is_official,
         left(coalesce(nullif(btrim(p.name), ''), 'Leitor'), 100), p.reader_key,
         coalesce(p.role in ('admin', 'manager'), false),
         coalesce(c.user_id = (select auth.uid()), false),
         b.title, b.author, b.cover,
         l.id, l.slug, l.title, l.author
  from public.profiles p
  join public.community_posts c on c.user_id = p.id
  left join public.stock_books b on b.id = c.book_id and coalesce(b.active, true)
  left join public.downloads l on l.id = c.download_id and l.published
  where p.reader_key = p_key and not c.hidden and c.parent_id is null
    and (p_before is null or c.created < p_before)
  order by c.created desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

revoke all on function public.community_reader_posts(text, timestamptz, int) from public;
grant execute on function public.community_reader_posts(text, timestamptz, int) to anon, authenticated, service_role;

-- Quantas publicações visíveis tem cada um destes livros (para os cartões da Biblioteca).
create or replace function public.library_talk(p_ids text[])
returns table (download_id text, posts bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.download_id, count(*)
  from public.community_posts c
  where c.download_id = any(coalesce(p_ids[1:60], array[]::text[])) and not c.hidden
  group by c.download_id;
$$;
revoke all on function public.library_talk(text[]) from public;
grant execute on function public.library_talk(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. A estante de cada conta
-- ---------------------------------------------------------------------------
create table if not exists public.library_shelf (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  download_id text not null references public.downloads (id) on delete cascade,
  saved boolean not null default false,
  page int not null default 0,
  total int not null default 0,
  finished_at timestamptz,
  created timestamptz not null default now(),
  updated timestamptz not null default now(),
  primary key (user_id, download_id),
  constraint library_shelf_pages check (page between 0 and 20000 and total between 0 and 20000)
);
create index if not exists library_shelf_download_idx on public.library_shelf (download_id);
create index if not exists library_shelf_recent_idx on public.library_shelf (user_id, updated desc);
alter table public.library_shelf enable row level security;
revoke all on public.library_shelf from anon;
grant select, insert, update, delete on public.library_shelf to authenticated;
drop policy if exists "estante: a própria" on public.library_shelf;
create policy "estante: a própria" on public.library_shelf for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 3. As passagens marcadas e as notas
-- ---------------------------------------------------------------------------
create table if not exists public.library_notes (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  download_id text not null references public.downloads (id) on delete cascade,
  page int not null default 0,
  quote text not null default '',
  note text not null default '',
  created timestamptz not null default now(),
  constraint library_notes_len check (char_length(quote) <= 1000 and char_length(note) <= 2000 and page between 0 and 20000),
  constraint library_notes_something check (btrim(quote) <> '' or btrim(note) <> '' or page > 0)
);
create index if not exists library_notes_book_idx on public.library_notes (user_id, download_id, page);
create index if not exists library_notes_download_idx on public.library_notes (download_id);
alter table public.library_notes enable row level security;
revoke all on public.library_notes from anon;
grant select, insert, update, delete on public.library_notes to authenticated;
drop policy if exists "notas: as próprias" on public.library_notes;
create policy "notas: as próprias" on public.library_notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function private.library_notes_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.library_notes n where n.user_id = new.user_id) >= 2000 then
    raise exception 'Chegou às 2000 notas. Apague algumas para guardar mais.';
  end if;
  return new;
end;
$$;
revoke all on function private.library_notes_limit() from public, anon, authenticated;
drop trigger if exists library_notes_limit on public.library_notes;
create trigger library_notes_limit before insert on public.library_notes
  for each row execute function private.library_notes_limit();

-- ---------------------------------------------------------------------------
-- 4. Os planos de leitura
-- ---------------------------------------------------------------------------
-- unit «paginas»: total é o número de páginas e progress a última lida. unit «minutos»: total é quantos minutos por dia, e
-- progress não se usa (para livros sem páginas conhecidas e para a lição). weekdays: 0 é domingo.
create table if not exists public.reading_plans (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  download_id text references public.downloads (id) on delete set null,
  kind text not null default 'livro',
  title text not null,
  unit text not null default 'paginas',
  total int not null,
  progress int not null default 0,
  weekdays smallint[] not null default array[0,1,2,3,4,5,6]::smallint[],
  start_date date not null default ((now() at time zone 'Africa/Luanda')::date),
  end_date date not null,
  remind_at time,
  status text not null default 'activo',
  last_reminded date,
  created timestamptz not null default now(),
  updated timestamptz not null default now(),
  constraint reading_plans_kind check (kind in ('livro', 'licao', 'proprio')),
  constraint reading_plans_unit check (unit in ('paginas', 'minutos')),
  constraint reading_plans_status check (status in ('activo', 'pausado', 'concluido')),
  constraint reading_plans_title check (char_length(btrim(title)) between 1 and 200),
  constraint reading_plans_total check (total between 1 and 20000 and progress between 0 and 20000),
  constraint reading_plans_dates check (end_date >= start_date and end_date <= start_date + 1100),
  constraint reading_plans_weekdays check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[0,1,2,3,4,5,6]::smallint[])
);
create index if not exists reading_plans_user_idx on public.reading_plans (user_id, status, created desc);
create index if not exists reading_plans_download_idx on public.reading_plans (download_id);
create index if not exists reading_plans_remind_idx on public.reading_plans (remind_at) where status = 'activo' and remind_at is not null;

create table if not exists public.reading_plan_days (
  plan_id text not null references public.reading_plans (id) on delete cascade,
  day date not null,
  amount int not null default 0,
  created timestamptz not null default now(),
  primary key (plan_id, day),
  constraint reading_plan_days_amount check (amount between 0 and 20000)
);

alter table public.reading_plans enable row level security;
alter table public.reading_plan_days enable row level security;
revoke all on public.reading_plans, public.reading_plan_days from anon;
grant select, insert, update, delete on public.reading_plans to authenticated;
revoke insert, update, delete on public.reading_plan_days from authenticated;
grant select on public.reading_plan_days to authenticated;
drop policy if exists "planos: os próprios" on public.reading_plans;
create policy "planos: os próprios" on public.reading_plans for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "dias do plano: os próprios" on public.reading_plan_days;
create policy "dias do plano: os próprios" on public.reading_plan_days for select to authenticated
  using (exists (select 1 from public.reading_plans p where p.id = plan_id and p.user_id = (select auth.uid())));

create or replace function private.reading_plans_before_save()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.title := btrim(regexp_replace(coalesce(new.title, ''), '\s+', ' ', 'g'));
  new.updated := now();
  new.weekdays := array(select distinct w from unnest(new.weekdays) w order by w);
  if tg_op = 'INSERT' then
    new.created := now();
    new.last_reminded := null;
    if (select count(*) from public.reading_plans p where p.user_id = new.user_id and p.status <> 'concluido') >= 20 then
      raise exception 'Já tem 20 planos. Conclua ou apague um para criar outro.';
    end if;
  else
    new.user_id := old.user_id;
    new.created := old.created;
    if pg_trigger_depth() <= 1 and current_setting('app.reading_reminder', true) is distinct from 'on' then
      new.last_reminded := old.last_reminded;
    end if;
  end if;
  if new.unit = 'paginas' then
    new.progress := least(new.progress, new.total);
    if new.progress >= new.total and new.status = 'activo' then new.status := 'concluido'; end if;
  end if;
  return new;
end;
$$;
revoke all on function private.reading_plans_before_save() from public, anon, authenticated;
drop trigger if exists reading_plans_before_save on public.reading_plans;
create trigger reading_plans_before_save before insert or update on public.reading_plans
  for each row execute function private.reading_plans_before_save();

-- A parte de um dia: o que falta, a dividir pelos dias de leitura que faltam (contando o próprio dia). Devolve a primeira e a
-- última página; nulo quando o dia não é de leitura. A mesma conta está em lib/planoDeLeitura.js e em readingPlan.ts.
create or replace function private.reading_plan_part(p public.reading_plans, p_day date)
returns int4range
language plpgsql
stable
set search_path = ''
as $$
declare
  v_dias int;
  v_falta int := p.total - p.progress;
begin
  if p.unit <> 'paginas' or v_falta <= 0 or p_day < p.start_date
     or not (extract(dow from p_day)::smallint = any(p.weekdays)) then
    return null;
  end if;
  select count(*) into v_dias
  from generate_series(p_day, greatest(p.end_date, p_day), interval '1 day') d
  where extract(dow from d)::smallint = any(p.weekdays);
  return int4range(p.progress + 1, p.progress + ceil(v_falta::numeric / greatest(v_dias, 1))::int, '[]');
end;
$$;
revoke all on function private.reading_plan_part(public.reading_plans, date) from public, anon, authenticated;

-- «Li a parte de hoje»: marca o dia e avança. `p_page` diz até onde leu; sem ela, vale a parte do dia. Devolve o plano.
create or replace function public.reading_plan_done(p_plan text, p_page int default null, p_undo boolean default false)
returns public.reading_plans
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.reading_plans;
  v_hoje date := (now() at time zone 'Africa/Luanda')::date;
  v_parte int4range;
  v_novo int;
  v_antes int;
begin
  select * into v from public.reading_plans where id = p_plan and user_id = auth.uid() for update;
  if not found then raise exception 'Este plano já não existe.'; end if;
  select amount into v_antes from public.reading_plan_days where plan_id = v.id and day = v_hoje;
  if p_undo then
    if v_antes is null then return v; end if;
    delete from public.reading_plan_days where plan_id = v.id and day = v_hoje;
    update public.reading_plans set
      progress = case when unit = 'paginas' then greatest(progress - v_antes, 0) else progress end,
      status = case when status = 'concluido' then 'activo' else status end
    where id = v.id returning * into v;
    return v;
  end if;
  if v.unit = 'minutos' then
    insert into public.reading_plan_days (plan_id, day, amount) values (v.id, v_hoje, v.total) on conflict (plan_id, day) do nothing;
    if v_hoje >= v.end_date then
      update public.reading_plans set status = 'concluido' where id = v.id returning * into v;
    end if;
    return v;
  end if;
  v_parte := private.reading_plan_part(v, v_hoje);
  v_novo := least(coalesce(p_page, upper(v_parte) - 1, v.progress), v.total);
  if v_novo > v.progress then
    insert into public.reading_plan_days (plan_id, day, amount) values (v.id, v_hoje, v_novo - v.progress)
    on conflict (plan_id, day) do update set amount = public.reading_plan_days.amount + excluded.amount;
    update public.reading_plans set progress = v_novo where id = v.id returning * into v;
  end if;
  return v;
end;
$$;
revoke all on function public.reading_plan_done(text, int, boolean) from public, anon;
grant execute on function public.reading_plan_done(text, int, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. O calendário
-- ---------------------------------------------------------------------------
-- O endereço do calendário tem um código que só a conta conhece. Quem o tiver lê os planos (títulos e datas) e mais nada;
-- «Mudar o endereço» deixa o antigo sem efeito.
create table if not exists public.reading_calendars (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  token text not null unique,
  created timestamptz not null default now()
);
alter table public.reading_calendars enable row level security;
revoke all on public.reading_calendars from anon, authenticated;

create or replace function public.reading_calendar_token(p_renew boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.'; end if;
  if not p_renew then
    select token into v_token from public.reading_calendars where user_id = auth.uid();
    if v_token is not null then return v_token; end if;
  end if;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.reading_calendars (user_id, token) values (auth.uid(), v_token)
  on conflict (user_id) do update set token = excluded.token, created = now();
  return v_token;
end;
$$;
revoke all on function public.reading_calendar_token(boolean) from public, anon;
grant execute on function public.reading_calendar_token(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. O lembrete
-- ---------------------------------------------------------------------------
select private.check_list_add('public.customer_notifications', 'customer_notifications_kind_check', 'kind', array['leitura']);

-- Acorda a função que envia os avisos para o telemóvel, com o endereço e o token da fila de emails. Sem eles, o aviso fica
-- na conta e sai com o próximo envio.
create or replace function private.wake_dispatch()
returns void
language plpgsql
security definer
set search_path = net, extensions
as $$
declare
  v_url text;
  v_token text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'email_queue_url' limit 1;
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'email_queue_token' limit 1;
  if v_url is null or v_token is null then return; end if;
  perform http_post(
    url := regexp_replace(v_url, '(/functions/v1/app).*$', '\1') || '/cron/staff-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-queue-token', v_token),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function private.wake_dispatch() from public, anon, authenticated;

create or replace function private.reading_reminders(p_now timestamptz default now())
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_local timestamp := p_now at time zone 'Africa/Luanda';
  v_hoje date := v_local::date;
  v public.reading_plans;
  v_parte int4range;
  v_n int := 0;
begin
  perform set_config('app.reading_reminder', 'on', true);
  for v in
    select p.* from public.reading_plans p
    where p.status = 'activo' and p.remind_at is not null and p.remind_at <= v_local::time
      and p.start_date <= v_hoje and (p.last_reminded is null or p.last_reminded < v_hoje)
      and extract(dow from v_hoje)::smallint = any(p.weekdays)
      and (p.unit = 'paginas' or p.end_date >= v_hoje)
      and not exists (select 1 from public.reading_plan_days d where d.plan_id = p.id and d.day = v_hoje)
    order by p.remind_at
    limit 2000
    for update skip locked
  loop
    v_parte := private.reading_plan_part(v, v_hoje);
    insert into public.customer_notifications (customer_id, kind, title, body, href)
    values (v.user_id, 'leitura', 'Hora de ler',
      case
        when v.kind = 'licao' then 'A lição de hoje está à sua espera.'
        when v_parte is null then format('%s: %s minutos hoje.', v.title, v.total)
        when lower(v_parte) = upper(v_parte) - 1 then format('%s: página %s.', v.title, lower(v_parte))
        else format('%s: páginas %s a %s.', v.title, lower(v_parte), upper(v_parte) - 1)
      end,
      '/leitura');
    update public.reading_plans set last_reminded = v_hoje where id = v.id;
    v_n := v_n + 1;
  end loop;
  perform set_config('app.reading_reminder', 'off', true);
  if v_n > 0 then perform private.wake_dispatch(); end if;
  return v_n;
end;
$$;
revoke all on function private.reading_reminders(timestamptz) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'lembretes-de-leitura') then
    perform cron.unschedule('lembretes-de-leitura');
  end if;
  perform cron.schedule('lembretes-de-leitura', '*/10 * * * *', 'select private.reading_reminders();');
end
$$;
