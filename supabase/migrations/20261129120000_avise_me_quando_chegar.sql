-- «Avise-me quando chegar» (docs/STOCK-POR-LOJA.md, fase 3).
--
-- Com o stock por loja (#208 a #211), um livro que nenhuma loja tem aparece «Esgotado» na loja online, e a pessoa ia
-- embora sem deixar rasto. Agora, quem tem conta pede o aviso na página do produto; quando o livro volta a estar à
-- venda (o stock passa de 0 a mais de 0, ou o produto volta a ficar à vista com stock), cada pedido vira um aviso no
-- sino da conta (customer_notifications, tipo 'reposicao'), e a Edge Function manda-o por email e push
-- (dispatchRestockNotifications, de 2 em 2 minutos, com o /cron/staff-dispatch). Cada pedido avisa uma vez só.
--
-- Só com conta: um pedido sem conta deixava qualquer pessoa inscrever o email de outra.
-- A equipa vê quantas pessoas esperam por cada produto (avisos_de_reposicao_resumo), para decidir o que repor.
--
-- Reverter: drop trigger stock_books_avisos_de_reposicao on public.stock_books; drop table public.avisos_de_reposicao;
--   drop das funções aviso_de_reposicao_pedir, aviso_de_reposicao_cancelar, avisos_de_reposicao_resumo e
--   private.avisos_de_reposicao_chegou.

select private.check_list_add('public.customer_notifications', 'customer_notifications_kind_check', 'kind', array['reposicao']);
-- A regra dos contextos escreve-se por extenso (o teste notificationContexts.test.ts lê-a assim): a de
-- 20261108240000_sms_twilio, que é a da produção a 29/11, com 'reposicao'.
alter table public.notification_logs drop constraint if exists notification_logs_context_check;
alter table public.notification_logs add constraint notification_logs_context_check
  check (context = any (array[
    'order', 'order_status', 'payment', 'receipt', 'account', 'welcome', 'test', 'contact', 'campaign',
    'staff_alert', 'staff_summary', 'staff_report', 'support_reply', 'support_notice', 'thanks', 'colportagem', 'otp',
    'reposicao'
  ]));

create table if not exists public.avisos_de_reposicao (
  id bigint generated always as identity primary key,
  book_id text not null references public.stock_books (id) on delete cascade,
  customer_id uuid not null references auth.users (id) on delete cascade,
  criado timestamptz not null default now(),
  avisado_em timestamptz
);
-- um pedido à espera por pessoa e produto (depois de avisado, pode pedir outra vez)
create unique index if not exists avisos_de_reposicao_pendente_idx
  on public.avisos_de_reposicao (book_id, customer_id) where avisado_em is null;
create index if not exists avisos_de_reposicao_book_idx on public.avisos_de_reposicao (book_id);
create index if not exists avisos_de_reposicao_cliente_idx on public.avisos_de_reposicao (customer_id);
comment on table public.avisos_de_reposicao is
  '«Avise-me quando chegar»: quem pediu o aviso de um produto esgotado (migração 20261129120000). Escreve-se pelas '
  'funções aviso_de_reposicao_pedir e aviso_de_reposicao_cancelar; cada pessoa lê só os seus.';

alter table public.avisos_de_reposicao enable row level security;
revoke all on public.avisos_de_reposicao from public, anon, authenticated;
grant select on public.avisos_de_reposicao to authenticated;
grant all on public.avisos_de_reposicao to service_role;
drop policy if exists "avisos_de_reposicao: o próprio lê" on public.avisos_de_reposicao;
create policy "avisos_de_reposicao: o próprio lê" on public.avisos_de_reposicao for select to authenticated
  using (customer_id = (select auth.uid()));

-- Pedir o aviso: 'pedido' (ou já estava), 'disponivel' se o produto já está à venda. No máximo 50 à espera por pessoa.
create or replace function public.aviso_de_reposicao_pedir(p_book_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ativo boolean;
  v_stock integer;
begin
  if v_uid is null then
    raise exception 'Entre na sua conta para ser avisado.' using errcode = '42501';
  end if;
  select b.active, b.stock into v_ativo, v_stock from public.stock_books b where b.id = p_book_id;
  if not found or not coalesce(v_ativo, false) then
    raise exception 'Produto desconhecido.' using errcode = '22023';
  end if;
  if coalesce(v_stock, 0) > 0 then
    return 'disponivel';
  end if;
  if not exists (select 1 from public.avisos_de_reposicao a where a.book_id = p_book_id and a.customer_id = v_uid and a.avisado_em is null)
     and (select count(*) from public.avisos_de_reposicao a where a.customer_id = v_uid and a.avisado_em is null) >= 50 then
    raise exception 'Já tem 50 avisos à espera. Cancele algum para pedir outro.' using errcode = '22023';
  end if;
  insert into public.avisos_de_reposicao (book_id, customer_id) values (p_book_id, v_uid)
  on conflict (book_id, customer_id) where avisado_em is null do nothing;
  return 'pedido';
end;
$$;
revoke all on function public.aviso_de_reposicao_pedir(text) from public, anon;
grant execute on function public.aviso_de_reposicao_pedir(text) to authenticated;

-- Cancelar o aviso à espera de um produto. Devolve quantos se cancelaram (0 ou 1).
create or replace function public.aviso_de_reposicao_cancelar(p_book_id text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta.' using errcode = '42501';
  end if;
  delete from public.avisos_de_reposicao a where a.book_id = p_book_id and a.customer_id = auth.uid() and a.avisado_em is null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.aviso_de_reposicao_cancelar(text) from public, anon;
grant execute on function public.aviso_de_reposicao_cancelar(text) to authenticated;

-- O livro chegou: cada pedido à espera vira um aviso no sino da conta, uma vez só. Um erro aqui nunca impede a mudança
-- do stock (fica num aviso do Postgres).
create or replace function private.avisos_de_reposicao_chegou()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    with avisados as (
      update public.avisos_de_reposicao a set avisado_em = now()
       where a.book_id = new.id and a.avisado_em is null
      returning a.customer_id
    )
    insert into public.customer_notifications (customer_id, kind, title, body, href)
    select av.customer_id, 'reposicao',
           left('Chegou: ' || coalesce(nullif(btrim(new.title), ''), 'o livro que pediu'), 120),
           left('«' || coalesce(nullif(btrim(new.title), ''), 'O livro') || '» já está à venda na loja online. Pediu para ser avisado: '
                || 'pode encomendá-lo agora, enquanto há.', 500),
           '/product/' || new.id
      from avisados av;
  exception when others then
    raise warning 'Avisos de reposição: % ficou por avisar (%).', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function private.avisos_de_reposicao_chegou() from public, anon, authenticated;
drop trigger if exists stock_books_avisos_de_reposicao on public.stock_books;
create trigger stock_books_avisos_de_reposicao
  after update of stock, active on public.stock_books
  for each row
  when (coalesce(new.stock, 0) > 0 and new.active and (coalesce(old.stock, 0) <= 0 or not old.active))
  execute function private.avisos_de_reposicao_chegou();

-- Para a equipa: quantas pessoas esperam por cada produto, e desde quando.
create or replace function public.avisos_de_reposicao_resumo()
returns table (book_id text, titulo text, pessoas bigint, desde timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.has_permission('manage_catalog') or private.has_permission('manage_store_stock')) then
    raise exception 'Sem permissão para ver os avisos de reposição.' using errcode = '42501';
  end if;
  return query
    select a.book_id, b.title, count(*), min(a.criado)
      from public.avisos_de_reposicao a
      join public.stock_books b on b.id = a.book_id
     where a.avisado_em is null
     group by a.book_id, b.title
     order by count(*) desc, min(a.criado);
end;
$$;
revoke all on function public.avisos_de_reposicao_resumo() from public, anon;
grant execute on function public.avisos_de_reposicao_resumo() to authenticated;
