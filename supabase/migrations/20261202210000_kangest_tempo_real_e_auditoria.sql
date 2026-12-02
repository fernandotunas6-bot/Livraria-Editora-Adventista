-- O KanGest em tempo real e a auditoria da sincronização (pedido do dono a 2/12: «todos os KanGest devem sincronizar,
-- enviar e buscar dados em tempo real; por isso deve haver maior segurança interna e auditorias sérias»).
--
-- 1. O sinal «novidades» (sem dados, 20261125120000) ia aos postos só quando mudava uma encomenda da loja; o catálogo
--    chegava pela sondagem de 2 em 2 minutos. Passa a ir a todos os postos activos também quando muda o que eles
--    recebem dos produtos (preço, promoção, stock do site, título, capa, à venda ou não…) e do registo da Igreja. Um
--    gatilho por instrução: 300 preços de uma vez dão um sinal por posto. E só quando muda mesmo uma dessas colunas: o
--    contador de visitas (views_count) muda a cada visita ao site e não acorda ninguém (nem gasta a quota da Edge
--    Function, que cada volta de cada posto conta).
-- 2. public.kangest_sinc_registos: cada volta de cada posto (quando, quantos documentos e tarefas, a versão, o IP) e
--    cada pedido recusado (assinatura inválida, posto revogado, pedido repetido), só acrescenta, 180 dias. Com o que já
--    havia (a assinatura Ed25519 de cada pedido, a hora ±5 min, o nonce de uso único, os documentos que não se alteram,
--    com a cadeia AGT, e o registo de segurança das sessões e dos postos) responde a «que posto mandou o quê, e
--    quando», e a «quem tentou entrar por um posto».

-- ---------------------------------------------------------------------------
-- 1. O sinal a todos os postos
-- ---------------------------------------------------------------------------
create or replace function private.kangest_sinal_a_todos()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
begin
  for p in
    select k.topico from public.kangest_postos k
     where k.estado = 'activo' and k.topico is not null
  loop
    perform private.realtime_signal('kangest:' || p.topico, 'novidades', '{}'::jsonb, false);
  end loop;
end;
$$;
revoke all on function private.kangest_sinal_a_todos() from public, anon, authenticated;

-- produtos novos ou apagados, e o registo da Igreja: sempre
create or replace function private.kangest_sinal_por_instrucao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.kangest_sinal_a_todos();
  return null;
end;
$$;
revoke all on function private.kangest_sinal_por_instrucao() from public, anon, authenticated;

-- produtos alterados: só se mudou o que os KanGest recebem (as tabelas de transição dizem o antes e o depois)
create or replace function private.kangest_sinal_dos_produtos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from depois d join antes a on a.id = d.id
     where (a.title, a.author, a.price, a.sale_price, a.sale_starts_at, a.sale_ends_at, a.active, a.stock, a.cover, a.cover_image,
            a.book_code, a.isbn, a.genre, a.versions, a.product_type, a.digital, a.kigest_ref, a.kangest_promocao)
       is distinct from
           (d.title, d.author, d.price, d.sale_price, d.sale_starts_at, d.sale_ends_at, d.active, d.stock, d.cover, d.cover_image,
            d.book_code, d.isbn, d.genre, d.versions, d.product_type, d.digital, d.kigest_ref, d.kangest_promocao)
  ) then
    return null;
  end if;
  perform private.kangest_sinal_a_todos();
  return null;
end;
$$;
revoke all on function private.kangest_sinal_dos_produtos() from public, anon, authenticated;

drop trigger if exists stock_books_kangest_sinal on public.stock_books;
create trigger stock_books_kangest_sinal
  after update on public.stock_books
  referencing old table as antes new table as depois
  for each statement execute function private.kangest_sinal_dos_produtos();
drop trigger if exists stock_books_kangest_sinal_novos on public.stock_books;
create trigger stock_books_kangest_sinal_novos
  after insert or delete on public.stock_books
  for each statement execute function private.kangest_sinal_por_instrucao();
drop trigger if exists churches_kangest_sinal on public.churches;
create trigger churches_kangest_sinal
  after insert or update or delete on public.churches
  for each statement execute function private.kangest_sinal_por_instrucao();

-- ---------------------------------------------------------------------------
-- 2. O registo de cada volta e de cada pedido recusado
-- ---------------------------------------------------------------------------
create table if not exists public.kangest_sinc_registos (
  id bigint generated always as identity primary key,
  posto_id uuid not null references public.kangest_postos (id) on delete cascade,
  at timestamptz not null default now(),
  resultado text not null default 'ok' check (resultado in ('ok', 'recusado')),
  documentos integer not null default 0 check (documentos >= 0),
  tarefas integer not null default 0 check (tarefas >= 0),
  versao text check (versao is null or char_length(versao) <= 40),
  ip text check (ip is null or char_length(ip) <= 64),
  detalhe text check (detalhe is null or char_length(detalhe) <= 300)
);
create index if not exists kangest_sinc_registos_posto_idx on public.kangest_sinc_registos (posto_id, at desc);
alter table public.kangest_sinc_registos enable row level security;
revoke all on public.kangest_sinc_registos from anon, authenticated;

-- só acrescenta: ninguém corrige o que ficou (a limpeza dos 180 dias e o apagar de um posto passam)
create or replace function private.kangest_sinc_registos_so_acrescenta()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and (pg_trigger_depth() > 1 or old.at < now() - interval '180 days') then
    return old;
  end if;
  raise exception 'O registo da sincronização não se altera nem se apaga.' using errcode = '42501';
end;
$$;
revoke execute on function private.kangest_sinc_registos_so_acrescenta() from public, anon, authenticated;
drop trigger if exists kangest_sinc_registos_so_acrescenta on public.kangest_sinc_registos;
create trigger kangest_sinc_registos_so_acrescenta
  before update or delete on public.kangest_sinc_registos
  for each row execute function private.kangest_sinc_registos_so_acrescenta();

-- A Edge Function regista (só ela: service_role). De vez em quando, apaga o que passou dos 180 dias.
create or replace function public.kangest_registar_sinc(
  p_posto uuid, p_resultado text, p_documentos integer default 0, p_tarefas integer default 0,
  p_versao text default null, p_ip text default null, p_detalhe text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.kangest_postos k where k.id = p_posto) then
    return;
  end if;
  insert into public.kangest_sinc_registos (posto_id, resultado, documentos, tarefas, versao, ip, detalhe)
  values (p_posto, case when p_resultado = 'recusado' then 'recusado' else 'ok' end,
          greatest(coalesce(p_documentos, 0), 0), greatest(coalesce(p_tarefas, 0), 0),
          left(nullif(btrim(p_versao), ''), 40), left(nullif(btrim(p_ip), ''), 64), left(nullif(btrim(p_detalhe), ''), 300));
  if random() < 0.01 then
    delete from public.kangest_sinc_registos where at < now() - interval '180 days';
  end if;
end;
$$;
revoke all on function public.kangest_registar_sinc(uuid, text, integer, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.kangest_registar_sinc(uuid, text, integer, integer, text, text, text) to service_role;

-- O painel lê o registo de um posto (quem gere os postos do KanGest)
create or replace function public.kangest_sinc_historico(p_posto uuid, p_limite integer default 100)
returns table (at timestamptz, resultado text, documentos integer, tarefas integer, versao text, ip text, detalhe text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.has_permission('manage_settings') or private.has_permission('kangest_gestor')) then
    raise exception 'Sem permissão para ver a sincronização dos postos.' using errcode = '42501';
  end if;
  return query
    select r.at, r.resultado, r.documentos, r.tarefas, r.versao, r.ip, r.detalhe
      from public.kangest_sinc_registos r
     where r.posto_id = p_posto
     order by r.at desc
     limit least(greatest(coalesce(p_limite, 100), 1), 500);
end;
$$;
revoke all on function public.kangest_sinc_historico(uuid, integer) from public, anon;
grant execute on function public.kangest_sinc_historico(uuid, integer) to authenticated;
