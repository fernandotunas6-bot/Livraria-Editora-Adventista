-- Cliente da casa: serviços para quem compra sempre, e as mensagens que os acompanham (docs/CLIENTE-DA-CASA.md).
--
-- O pedido do dono (24/12/2026): mais serviços para o cliente se sentir em casa, regras de retenção, compras contínuas e
-- mensagens que fluem. O que já existia (níveis de leitor, avise-me quando chegar, lista de desejos, livro de oferta)
-- continua como estava. O que é novo:
--   1. Vales: um desconto em Kz, da conta de cada cliente, usado numa compra. Saem por regra (de N em N compras, trazer um
--      amigo, voltar a comprar) ou oferecidos pela equipa. As regras nascem DESLIGADAS e sem valores: quem as liga é o dono,
--      no painel. Os níveis de leitor continuam sem mexer nos preços, como ficou decidido.
--   2. Compra contínua: «quero este livro de 3 em 3 meses». No dia, vai um aviso com o carrinho pronto. Nunca se cobra nem
--      se encomenda sozinho.
--   3. Seguir um autor ou um género; livros da lista de desejos que entram em promoção.
--   4. «Procuramos por si»: o cliente diz o livro que não encontrou, e a equipa responde.
--   5. O carrinho guardado na conta, para o encontrar noutro aparelho.
--   6. Os momentos: cada mensagem com interruptor, texto, espera e canais. Uma vez por dia (casa_diario), cada uma vira um
--      aviso na conta (customer_notifications, tipo 'casa'); a Edge Function manda-o por push, email, SMS ou WhatsApp.
--      As de relação («já começou a ler?», «um ano connosco») respeitam a escolha do cliente e no máximo uma por semana;
--      SMS e WhatsApp só para quem os escolheu.
--
-- O desconto do vale entra no preço de cada livro da encomenda (como uma promoção): o total, o recibo, os relatórios e o
-- documento do KanGest saem certos sem nenhuma linha negativa. O arredondamento é ao kwanza, a favor do cliente, e está
-- igual em app/web/src/lib/vales.js (o que o carrinho mostra).
--
-- Reverter: repor public.place_order de 20261120102000; drop dos gatilhos orders_casa e das tabelas e funções desta migração;
--   alter table public.orders drop column vale_id, drop column vale_valor; drop column momento em customer_notifications.

select private.check_list_add('public.customer_notifications', 'customer_notifications_kind_check', 'kind', array['casa']);
alter table public.customer_notifications add column if not exists momento text;
comment on column public.customer_notifications.momento is
  'Nos avisos do tipo casa: o momento que o criou (mensagens_momentos.id), que diz por que canais sai.';
create index if not exists customer_notifications_casa_por_enviar_idx
  on public.customer_notifications (created_at) where dispatched_at is null and kind = 'casa';

alter table public.notification_logs drop constraint if exists notification_logs_context_check;
alter table public.notification_logs add constraint notification_logs_context_check
  check (context = any (array[
    'order', 'order_status', 'payment', 'receipt', 'account', 'welcome', 'test', 'contact', 'campaign',
    'staff_alert', 'staff_summary', 'staff_report', 'support_reply', 'support_notice', 'thanks', 'colportagem', 'otp',
    'reposicao', 'casa'
  ]));

-- ── 1. As regras dos vales ──────────────────────────────────────────────────

create table if not exists public.casa_regras (
  id boolean primary key default true check (id),
  regras jsonb not null default '{}'::jsonb,
  actualizado timestamptz not null default now(),
  actualizado_por uuid references public.profiles (id) on delete set null
);
comment on table public.casa_regras is
  'As regras dos vales (uma linha): compras (de N em N compras pagas), amigo (trazer um amigo) e regresso (voltar a comprar). '
  'Cada uma com ligado, valor, minimo e dias. Nascem desligadas; gravam-se por casa_regras_gravar.';
create index if not exists casa_regras_quem_idx on public.casa_regras (actualizado_por);
insert into public.casa_regras (id) values (true) on conflict (id) do nothing;
alter table public.casa_regras enable row level security;
revoke all on public.casa_regras from public, anon, authenticated;
grant all on public.casa_regras to service_role;

-- Um número dentro dos limites, ou o valor por omissão.
create or replace function private.casa_numero(p jsonb, p_min numeric, p_max numeric, p_omissao numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when (p #>> '{}') ~ '^\s*\d{1,9}(\.\d+)?\s*$' then least(greatest(floor((p #>> '{}')::numeric), p_min), p_max) else p_omissao end;
$$;
revoke all on function private.casa_numero(jsonb, numeric, numeric, numeric) from public, anon, authenticated;

-- As regras com todos os campos, venha o que vier guardado.
create or replace function private.casa_regras_limpas(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_object_agg(r.id, jsonb_build_object(
    'ligado', coalesce(p -> r.id ->> 'ligado', '') = 'true' and private.casa_numero(p -> r.id -> 'valor', 0, 1000000, 0) > 0,
    'valor', private.casa_numero(p -> r.id -> 'valor', 0, 1000000, 0),
    'minimo', private.casa_numero(p -> r.id -> 'minimo', 0, 10000000, 0),
    'dias', private.casa_numero(p -> r.id -> 'dias', 7, 365, 60)
  ) || case r.id
    when 'compras' then jsonb_build_object('cada', private.casa_numero(p -> r.id -> 'cada', 2, 100, 5))
    when 'amigo' then jsonb_build_object('valor_amigo', private.casa_numero(p -> r.id -> 'valor_amigo', 0, 1000000, 0))
    else '{}'::jsonb end)
  from (values ('compras'), ('amigo'), ('regresso')) as r(id);
$$;
revoke all on function private.casa_regras_limpas(jsonb) from public, anon, authenticated;

create or replace function private.casa_regra(p_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.casa_regras_limpas(coalesce((select c.regras from public.casa_regras c where c.id), '{}'::jsonb)) -> p_id;
$$;
revoke all on function private.casa_regra(text) from public, anon, authenticated;

-- ── 2. Os vales ─────────────────────────────────────────────────────────────

create table if not exists public.vales (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users (id) on delete cascade,
  valor numeric(14,2) not null check (valor between 1 and 1000000),
  minimo numeric(14,2) not null default 0 check (minimo >= 0),
  origem text not null check (origem in ('compras', 'amigo', 'amigo-novo', 'regresso', 'oferta')),
  motivo text not null default '' check (char_length(motivo) <= 200),
  chave text unique check (char_length(chave) <= 200),
  estado text not null default 'activo' check (estado in ('activo', 'usado', 'anulado')),
  criado timestamptz not null default now(),
  valido_ate timestamptz not null,
  origem_order_id text references public.orders (id) on delete set null,
  order_id text references public.orders (id) on delete set null,
  usado_em timestamptz,
  usado_valor numeric(14,2),
  criado_por uuid references public.profiles (id) on delete set null
);
comment on table public.vales is
  'Os vales da livraria: um desconto em Kz, da conta de um cliente, para uma compra. Usam-se no place_order e voltam a ficar '
  'activos se a encomenda for cancelada. Cada cliente lê os seus; só as funções escrevem.';
create index if not exists vales_cliente_idx on public.vales (customer_id, estado, valido_ate);
create index if not exists vales_order_idx on public.vales (order_id);
create index if not exists vales_origem_order_idx on public.vales (origem_order_id);
create index if not exists vales_criado_por_idx on public.vales (criado_por);
alter table public.vales enable row level security;
revoke all on public.vales from public, anon, authenticated;
grant select on public.vales to authenticated;
grant all on public.vales to service_role;
drop policy if exists "vales: o próprio lê" on public.vales;
create policy "vales: o próprio lê" on public.vales for select to authenticated
  using (customer_id = (select auth.uid()) or (select private.has_permission('manage_marketing')));

alter table public.orders add column if not exists vale_id uuid references public.vales (id) on delete set null;
alter table public.orders add column if not exists vale_valor numeric(14,2) check (vale_valor is null or vale_valor >= 0);
create index if not exists orders_vale_idx on public.orders (vale_id) where vale_id is not null;
comment on column public.orders.vale_valor is 'O desconto do vale, em Kz, já metido no preço de cada livro (items[].vale é o de cada unidade).';

-- O vale repartido pelos livros: cada linha perde uma parte proporcional, em kwanzas inteiros por unidade, e nenhuma
-- unidade fica abaixo de 1 Kz. O que sobra do arredondamento vai para uma linha onde caiba certo; se nenhuma der certo,
-- arredonda-se a favor do cliente. A mesma conta está em app/web/src/lib/vales.js.
create or replace function private.vale_nos_itens(p_items jsonb, p_valor numeric)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_n int := coalesce(jsonb_array_length(p_items), 0);
  v_preco numeric[] := '{}';
  v_qtd int[] := '{}';
  v_tecto int[] := '{}';
  v_un int[] := '{}';
  v_total numeric := 0;
  v_max bigint := 0;
  v_resto bigint;
  v_mais int;
  i int;
  v_escolhida int;
  v_saida jsonb := '[]'::jsonb;
begin
  for i in 1..v_n loop
    v_preco[i] := (p_items -> (i - 1) ->> 'price')::numeric;
    v_qtd[i] := (p_items -> (i - 1) ->> 'quantity')::int;
    v_tecto[i] := greatest(floor(v_preco[i])::int - 1, 0);
    v_total := v_total + v_preco[i] * v_qtd[i];
    v_max := v_max + v_tecto[i]::bigint * v_qtd[i];
  end loop;
  v_resto := least(floor(greatest(coalesce(p_valor, 0), 0))::bigint, v_max);
  if v_resto <= 0 or v_total <= 0 then return p_items; end if;
  declare v_x bigint := v_resto; begin
    for i in 1..v_n loop
      v_un[i] := least(floor(v_x * v_preco[i] / v_total)::int, v_tecto[i]);
      v_resto := v_resto - v_un[i]::bigint * v_qtd[i];
    end loop;
  end;
  while v_resto > 0 loop
    v_escolhida := null;
    for i in 1..v_n loop
      if v_un[i] >= v_tecto[i] then continue; end if;
      if v_escolhida is null
         or ((v_resto % v_qtd[i] = 0)::int, -v_qtd[i], v_preco[i]) > ((v_resto % v_qtd[v_escolhida] = 0)::int, -v_qtd[v_escolhida], v_preco[v_escolhida]) then
        v_escolhida := i;
      end if;
    end loop;
    exit when v_escolhida is null;
    v_mais := least(ceil(v_resto::numeric / v_qtd[v_escolhida])::int, v_tecto[v_escolhida] - v_un[v_escolhida]);
    v_un[v_escolhida] := v_un[v_escolhida] + v_mais;
    v_resto := v_resto - v_mais::bigint * v_qtd[v_escolhida];
  end loop;
  for i in 1..v_n loop
    v_saida := v_saida || jsonb_build_array(case when v_un[i] > 0
      then (p_items -> (i - 1)) || jsonb_build_object('price', v_preco[i] - v_un[i], 'vale', v_un[i])
      else p_items -> (i - 1) end);
  end loop;
  return v_saida;
end;
$$;
revoke all on function private.vale_nos_itens(jsonb, numeric) from public, anon, authenticated;

-- ── 3. As mensagens: momentos e preferências ────────────────────────────────

create table if not exists public.mensagens_momentos (
  id text primary key check (id ~ '^[a-z-]{3,24}$'),
  -- 'pedido': o cliente pediu-a (compra contínua, autor seguido, vale). 'relacao': é a livraria que a manda.
  tipo text not null check (tipo in ('pedido', 'relacao')),
  ordem smallint not null default 0,
  ligado boolean not null default true,
  email boolean not null default true,
  sms boolean not null default false,
  whatsapp boolean not null default false,
  espera smallint not null default 0 check (espera between 0 and 365),
  titulo text not null check (char_length(btrim(titulo)) between 1 and 120),
  texto text not null check (char_length(btrim(texto)) between 1 and 400),
  actualizado timestamptz not null default now(),
  actualizado_por uuid references public.profiles (id) on delete set null
);
comment on table public.mensagens_momentos is
  'As mensagens automáticas aos clientes, com interruptor, texto (com {nome}, {livro}, {valor}, {data}, {autor}, {anos}), espera em dias e canais. '
  'O aviso na conta e o push saem sempre que o momento está ligado.';
create index if not exists mensagens_momentos_quem_idx on public.mensagens_momentos (actualizado_por);
alter table public.mensagens_momentos enable row level security;
revoke all on public.mensagens_momentos from public, anon, authenticated;
grant all on public.mensagens_momentos to service_role;

insert into public.mensagens_momentos (id, tipo, ordem, espera, titulo, texto) values
  ('continua', 'pedido', 1, 0, 'Está na hora de repor: {livro}', 'Olá, {nome}. Pediu-nos para lhe lembrar «{livro}». O carrinho já está pronto: confirme e nós tratamos do resto.'),
  ('desejos', 'pedido', 2, 0, 'Da sua lista, em promoção: {livro}', 'Olá, {nome}. «{livro}», que guardou na lista de desejos, está agora a {valor}.'),
  ('seguidos', 'pedido', 3, 0, 'Chegou: {livro}', 'Olá, {nome}. Segue {autor}, e «{livro}» acaba de chegar à livraria.'),
  ('procurado', 'pedido', 4, 0, 'Sobre o livro que procurava', 'Olá, {nome}. {resposta}'),
  ('vale', 'pedido', 5, 0, 'Tem um vale de {valor}', 'Olá, {nome}. {motivo} Está na sua conta: use-o numa compra até {data}.'),
  ('vale-caduca', 'pedido', 6, 7, 'O seu vale de {valor} acaba a {data}', 'Olá, {nome}. Ainda vai a tempo de o usar: na próxima compra, escolha «Usar o vale» no carrinho.'),
  ('carrinho', 'relacao', 7, 1, 'O seu carrinho está guardado', 'Olá, {nome}. «{livro}» continua no seu carrinho, em qualquer aparelho onde entrar. O preço e o stock confirmam-se ao comprar.'),
  ('entregue', 'relacao', 8, 7, 'Já começou a ler «{livro}»?', 'Olá, {nome}. Quando puder, diga a outros leitores o que achou: a sua opinião ajuda quem está a escolher.'),
  ('regresso', 'relacao', 9, 90, 'Há livros novos à sua espera', 'Olá, {nome}. Já passou algum tempo desde a sua última compra. Veja o que chegou entretanto. {oferta}'),
  ('aniversario', 'relacao', 10, 0, 'Obrigado por ler connosco', 'Olá, {nome}. Faz hoje {anos} que fez a primeira compra na livraria. Obrigado pela confiança e boas leituras.')
on conflict (id) do nothing;

create table if not exists public.mensagens_preferencias (
  customer_id uuid primary key references auth.users (id) on delete cascade,
  relacao boolean not null default true,
  email boolean not null default true,
  sms boolean not null default false,
  whatsapp boolean not null default false,
  actualizado timestamptz not null default now()
);
comment on table public.mensagens_preferencias is
  'O que cada cliente quer receber da livraria. Sem linha: avisos na conta, push e email. SMS e WhatsApp só com o sim da pessoa.';
alter table public.mensagens_preferencias enable row level security;
revoke all on public.mensagens_preferencias from public, anon, authenticated;
grant select on public.mensagens_preferencias to authenticated;
grant all on public.mensagens_preferencias to service_role;
drop policy if exists "mensagens_preferencias: o próprio lê" on public.mensagens_preferencias;
create policy "mensagens_preferencias: o próprio lê" on public.mensagens_preferencias for select to authenticated
  using (customer_id = (select auth.uid()));

-- O que já saiu, para nada se repetir (uma linha por momento e assunto).
create table if not exists public.casa_enviadas (
  momento text not null,
  chave text not null check (char_length(chave) <= 200),
  customer_id uuid not null references auth.users (id) on delete cascade,
  tipo text not null default 'pedido',
  criado timestamptz not null default now(),
  primary key (momento, chave)
);
create index if not exists casa_enviadas_cliente_idx on public.casa_enviadas (customer_id, tipo, criado desc);
alter table public.casa_enviadas enable row level security;
revoke all on public.casa_enviadas from public, anon, authenticated;
grant all on public.casa_enviadas to service_role;
comment on table public.casa_enviadas is 'Que mensagem já saiu a quem e sobre quê: nenhuma se repete, e as de relação são no máximo uma por semana.';

/* Cria o aviso de um momento na conta do cliente. Devolve false quando não sai: momento desligado, já enviado, ou de relação
   a quem não as quer ou já recebeu uma nos últimos 7 dias. */
create or replace function private.casa_avisar(p_customer uuid, p_momento text, p_chave text, p_vars jsonb, p_href text, p_now timestamptz default now())
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.mensagens_momentos;
  v_nome text;
  v_titulo text;
  v_texto text;
  v_k text;
  v_v text;
  v_linhas int;
begin
  select * into v_m from public.mensagens_momentos m where m.id = p_momento;
  if not found or not v_m.ligado or p_customer is null then return false; end if;
  if v_m.tipo = 'relacao' then
    if exists (select 1 from public.mensagens_preferencias p where p.customer_id = p_customer and not p.relacao) then return false; end if;
    if exists (select 1 from public.casa_enviadas e where e.customer_id = p_customer and e.tipo = 'relacao' and e.criado > p_now - interval '7 days') then return false; end if;
  end if;
  insert into public.casa_enviadas (momento, chave, customer_id, tipo, criado) values (p_momento, left(p_chave, 200), p_customer, v_m.tipo, p_now)
  on conflict (momento, chave) do nothing;
  get diagnostics v_linhas = row_count;
  if v_linhas = 0 then return false; end if;

  select split_part(btrim(coalesce(pr.name, '')), ' ', 1) into v_nome from public.profiles pr where pr.id = p_customer;
  -- `_titulo` e `_texto`: outra frase para um caso que o texto do momento não serve (esgotado, vários livros)
  v_titulo := coalesce(p_vars ->> '_titulo', v_m.titulo);
  v_texto := coalesce(p_vars ->> '_texto', v_m.texto);
  for v_k, v_v in select e.key, e.value from jsonb_each_text(coalesce(p_vars, '{}'::jsonb)) e loop
    -- um título comprido não pode empurrar o resto da frase para fora
    v_titulo := replace(v_titulo, '{' || v_k || '}', left(coalesce(v_v, ''), 80));
    v_texto := replace(v_texto, '{' || v_k || '}', left(coalesce(v_v, ''), 300));
  end loop;
  -- sem nome na ficha: «Olá, {nome}.» fica «Olá.»
  v_titulo := regexp_replace(replace(replace(v_titulo, ', {nome}', case when coalesce(v_nome, '') = '' then '' else ', ' || v_nome end), '{nome}', coalesce(v_nome, '')), '\{[a-z]+\}', '', 'g');
  v_texto := regexp_replace(replace(replace(v_texto, ', {nome}', case when coalesce(v_nome, '') = '' then '' else ', ' || v_nome end), '{nome}', coalesce(v_nome, '')), '\{[a-z]+\}', '', 'g');
  insert into public.customer_notifications (customer_id, kind, momento, title, body, href, created_at)
  values (p_customer, 'casa', p_momento, left(btrim(regexp_replace(v_titulo, '\s+', ' ', 'g')), 120), left(btrim(regexp_replace(v_texto, '\s+', ' ', 'g')), 500),
          coalesce(nullif(p_href, ''), '/profile?tab=casa'), p_now);
  return true;
end;
$$;
revoke all on function private.casa_avisar(uuid, text, text, jsonb, text, timestamptz) from public, anon, authenticated;

-- «24 de Dezembro»
create or replace function private.casa_dia(p timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select extract(day from p at time zone 'Africa/Luanda')::int || ' de ' ||
    (array['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'])[extract(month from p at time zone 'Africa/Luanda')::int];
$$;
revoke all on function private.casa_dia(timestamptz) from public, anon, authenticated;

-- Cria um vale, uma só vez por chave, e avisa. Devolve o id, ou null se já existia.
create or replace function private.vale_criar(p_customer uuid, p_valor numeric, p_minimo numeric, p_dias int, p_origem text, p_motivo text,
  p_chave text, p_origem_order text default null, p_por uuid default null, p_avisar boolean default true, p_now timestamptz default now())
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if coalesce(p_valor, 0) < 1 or p_customer is null then return null; end if;
  insert into public.vales (customer_id, valor, minimo, origem, motivo, chave, criado, valido_ate, origem_order_id, criado_por)
  values (p_customer, floor(p_valor), greatest(floor(coalesce(p_minimo, 0)), 0), p_origem, left(coalesce(p_motivo, ''), 200), p_chave, p_now,
          p_now + make_interval(days => greatest(coalesce(p_dias, 60), 1)), p_origem_order, p_por)
  on conflict (chave) do nothing returning id into v_id;
  if v_id is not null and p_avisar then
    perform private.casa_avisar(p_customer, 'vale', 'vale:' || v_id, jsonb_build_object('valor', private.kz(floor(p_valor)), 'motivo', p_motivo,
      'data', private.casa_dia(p_now + make_interval(days => greatest(coalesce(p_dias, 60), 1)))), '/profile?tab=casa', p_now);
  end if;
  return v_id;
end;
$$;
revoke all on function private.vale_criar(uuid, numeric, numeric, int, text, text, text, text, uuid, boolean, timestamptz) from public, anon, authenticated;

-- ── 4. Trazer um amigo ──────────────────────────────────────────────────────

create table if not exists public.casa_convites (
  customer_id uuid primary key references auth.users (id) on delete cascade,
  codigo text not null unique check (codigo ~ '^[A-HJ-NP-Z2-9]{6}$'),
  criado timestamptz not null default now()
);
comment on table public.casa_convites is 'O código com que cada cliente convida os amigos (/?amigo=CODIGO). Não diz de quem é.';
alter table public.casa_convites enable row level security;
revoke all on public.casa_convites from public, anon, authenticated;
grant all on public.casa_convites to service_role;

create table if not exists public.casa_amigos (
  amigo_id uuid primary key references auth.users (id) on delete cascade,
  convidou_id uuid not null references auth.users (id) on delete cascade,
  criado timestamptz not null default now(),
  premiado_em timestamptz,
  check (amigo_id <> convidou_id)
);
comment on table public.casa_amigos is 'Quem entrou pelo convite de quem. O vale de quem convidou sai com a primeira compra paga do amigo.';
create index if not exists casa_amigos_convidou_idx on public.casa_amigos (convidou_id, criado);
alter table public.casa_amigos enable row level security;
revoke all on public.casa_amigos from public, anon, authenticated;
grant all on public.casa_amigos to service_role;

create or replace function public.casa_convite()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_codigo text;
  v_letras constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if v_uid is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  if not (private.casa_regra('amigo') ->> 'ligado')::boolean then return null; end if;
  select c.codigo into v_codigo from public.casa_convites c where c.customer_id = v_uid;
  while v_codigo is null loop
    select string_agg(substr(v_letras, 1 + (get_byte(decode(md5(gen_random_uuid()::text || g), 'hex'), 0) % 32), 1), '') into v_codigo from generate_series(1, 6) g;
    insert into public.casa_convites (customer_id, codigo) values (v_uid, v_codigo) on conflict do nothing;
    select c.codigo into v_codigo from public.casa_convites c where c.customer_id = v_uid;
  end loop;
  return v_codigo;
end;
$$;
revoke all on function public.casa_convite() from public, anon;
grant execute on function public.casa_convite() to authenticated;

-- Entrar pelo convite de um amigo: só contas novas (30 dias), sem compras, e uma vez. Devolve o valor do vale, ou 0.
create or replace function public.casa_convite_usar(p_codigo text)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_regra jsonb := private.casa_regra('amigo');
  v_de uuid;
  v_linhas int;
begin
  if v_uid is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  if not (v_regra ->> 'ligado')::boolean then return 0; end if;
  select c.customer_id into v_de from public.casa_convites c where c.codigo = upper(btrim(coalesce(p_codigo, '')));
  if v_de is null or v_de = v_uid then return 0; end if;
  if not exists (select 1 from auth.users u where u.id = v_uid and u.created_at > now() - interval '30 days')
     or exists (select 1 from public.orders o where o.customer_id = v_uid and coalesce(o.status, '') <> 'cancelled') then return 0; end if;
  insert into public.casa_amigos (amigo_id, convidou_id) values (v_uid, v_de) on conflict do nothing;
  get diagnostics v_linhas = row_count;
  if v_linhas = 0 then return 0; end if;
  if private.vale_criar(v_uid, (v_regra ->> 'valor_amigo')::numeric, (v_regra ->> 'minimo')::numeric, (v_regra ->> 'dias')::int, 'amigo-novo',
       'Entrou pelo convite de um amigo: bem-vindo à livraria.', 'amigo-novo:' || v_uid) is null then return 0; end if;
  return (v_regra ->> 'valor_amigo')::numeric;
end;
$$;
revoke all on function public.casa_convite_usar(text) from public, anon;
grant execute on function public.casa_convite_usar(text) to authenticated;

-- ── 5. O que muda numa encomenda ────────────────────────────────────────────

create table if not exists public.carrinhos (
  customer_id uuid primary key references auth.users (id) on delete cascade,
  itens jsonb not null default '[]'::jsonb check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) <= 60),
  actualizado timestamptz not null default now()
);
comment on table public.carrinhos is
  'O carrinho de quem tem conta, para o encontrar noutro aparelho: [{livro, variante, qtd}]. Só o próprio o lê; some-se com a compra e ao fim de 60 dias.';
alter table public.carrinhos enable row level security;
revoke all on public.carrinhos from public, anon, authenticated;
grant select on public.carrinhos to authenticated;
grant all on public.carrinhos to service_role;
drop policy if exists "carrinhos: o próprio lê" on public.carrinhos;
create policy "carrinhos: o próprio lê" on public.carrinhos for select to authenticated using (customer_id = (select auth.uid()));

create or replace function public.carrinho_guardar(p_itens jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_itens jsonb;
begin
  if v_uid is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_itens, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_itens) > 60 then
    raise exception 'Carrinho inválido.' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('livro', b.id, 'variante', x.variante, 'qtd', x.qtd)) order by x.ordem), '[]'::jsonb) into v_itens
  from (
    select t.ordem, t.it ->> 'livro' as livro,
           case when (t.it ->> 'variante') ~ '^\d{1,2}$' then (t.it ->> 'variante')::int end as variante,
           case when (t.it ->> 'qtd') ~ '^\d{1,2}$' then greatest((t.it ->> 'qtd')::int, 1) else 1 end as qtd
    from jsonb_array_elements(p_itens) with ordinality as t(it, ordem)
  ) x join public.stock_books b on b.id = x.livro and b.active;
  if v_itens = '[]'::jsonb then
    delete from public.carrinhos c where c.customer_id = v_uid;
  else
    insert into public.carrinhos (customer_id, itens) values (v_uid, v_itens)
    on conflict (customer_id) do update set itens = excluded.itens, actualizado = now() where carrinhos.itens is distinct from excluded.itens;
  end if;
end;
$$;
revoke all on function public.carrinho_guardar(jsonb) from public, anon;
grant execute on function public.carrinho_guardar(jsonb) to authenticated;

-- Encomenda nova: o carrinho guardado some-se. Paga: contam-se as compras para as regras. Cancelada: o vale volta.
-- Um erro aqui nunca impede a encomenda nem o pagamento.
create or replace function private.orders_casa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cancelada boolean := coalesce(new.status, '') = 'cancelled' or coalesce(new.delivery_status, '') = 'cancelled';
  v_regra jsonb;
  v_n int;
  v_de uuid;
begin
  if new.customer_id is null then return null; end if;
  begin
    if tg_op = 'INSERT' then
      delete from public.carrinhos c where c.customer_id = new.customer_id;
    end if;
    if tg_op = 'UPDATE' and v_cancelada and not (coalesce(old.status, '') = 'cancelled' or coalesce(old.delivery_status, '') = 'cancelled') then
      -- o vale usado volta à conta, com pelo menos 15 dias para o usar
      update public.vales v set estado = 'activo', order_id = null, usado_em = null, usado_valor = null, valido_ate = greatest(v.valido_ate, now() + interval '15 days')
       where v.order_id = new.id and v.estado = 'usado';
      -- e o vale que esta compra deu, se ainda não foi usado, deixa de valer
      update public.vales v set estado = 'anulado' where v.origem_order_id = new.id and v.estado = 'activo';
    end if;
    if new.payment_status = 'paid' and not v_cancelada and (tg_op = 'INSERT' or old.payment_status is distinct from 'paid') then
      v_regra := private.casa_regra('compras');
      if (v_regra ->> 'ligado')::boolean then
        select count(*) into v_n from public.orders o where o.customer_id = new.customer_id and o.payment_status = 'paid'
           and coalesce(o.status, '') <> 'cancelled' and coalesce(o.delivery_status, '') <> 'cancelled';
        if v_n > 0 and v_n % (v_regra ->> 'cada')::int = 0 then
          perform private.vale_criar(new.customer_id, (v_regra ->> 'valor')::numeric, (v_regra ->> 'minimo')::numeric, (v_regra ->> 'dias')::int, 'compras',
            format('São já %s compras connosco: obrigado.', v_n), 'compras:' || new.customer_id || ':' || v_n, new.id);
        end if;
      end if;
      v_regra := private.casa_regra('amigo');
      if (v_regra ->> 'ligado')::boolean then
        update public.casa_amigos a set premiado_em = now() where a.amigo_id = new.customer_id and a.premiado_em is null
          -- quem convida meia cidade não é um amigo: até 10 vales por mês
          and (select count(*) from public.casa_amigos z where z.convidou_id = a.convidou_id and z.premiado_em > now() - interval '30 days') < 10
        returning a.convidou_id into v_de;
        if v_de is not null then
          perform private.vale_criar(v_de, (v_regra ->> 'valor')::numeric, (v_regra ->> 'minimo')::numeric, (v_regra ->> 'dias')::int, 'amigo',
            'Um amigo que convidou fez a primeira compra.', 'amigo:' || new.customer_id, new.id);
        end if;
      end if;
    end if;
  exception when others then
    raise warning 'Cliente da casa: a encomenda % seguiu sem as regras (%).', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function private.orders_casa() from public, anon, authenticated;
drop trigger if exists orders_casa on public.orders;
create trigger orders_casa after insert or update of payment_status, status, delivery_status on public.orders
  for each row execute function private.orders_casa();

-- ── 6. Compra contínua, seguir, procurar ────────────────────────────────────

create table if not exists public.compras_continuas (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users (id) on delete cascade,
  book_id text not null references public.stock_books (id) on delete cascade,
  variante smallint not null default -1 check (variante between -1 and 50),
  quantidade smallint not null default 1 check (quantidade between 1 and 99),
  meses smallint not null check (meses in (1, 2, 3, 6, 12)),
  proxima date not null,
  ultima date,
  criada timestamptz not null default now(),
  unique (customer_id, book_id, variante)
);
comment on table public.compras_continuas is
  'Compra contínua: o cliente quer este livro de N em N meses. No dia vai um aviso com o carrinho pronto; nada se encomenda nem se cobra sozinho.';
create index if not exists compras_continuas_proxima_idx on public.compras_continuas (proxima);
create index if not exists compras_continuas_livro_idx on public.compras_continuas (book_id);
alter table public.compras_continuas enable row level security;
revoke all on public.compras_continuas from public, anon, authenticated;
grant select on public.compras_continuas to authenticated;
grant all on public.compras_continuas to service_role;
drop policy if exists "compras_continuas: o próprio lê" on public.compras_continuas;
create policy "compras_continuas: o próprio lê" on public.compras_continuas for select to authenticated using (customer_id = (select auth.uid()));

-- A edição que substitui outra (a lição do trimestre seguinte, a meditação do ano novo): a compra contínua segue para ela.
create table if not exists public.edicoes_seguintes (
  book_id text primary key references public.stock_books (id) on delete cascade,
  seguinte_id text not null references public.stock_books (id) on delete cascade,
  criado timestamptz not null default now(),
  criado_por uuid references public.profiles (id) on delete set null,
  check (book_id <> seguinte_id)
);
create index if not exists edicoes_seguintes_seguinte_idx on public.edicoes_seguintes (seguinte_id);
create index if not exists edicoes_seguintes_quem_idx on public.edicoes_seguintes (criado_por);
alter table public.edicoes_seguintes enable row level security;
revoke all on public.edicoes_seguintes from public, anon, authenticated;
grant all on public.edicoes_seguintes to service_role;
comment on table public.edicoes_seguintes is 'Que produto continua outro (lição, meditação, revista): a compra contínua passa sozinha para a edição nova.';

create or replace function private.edicao_actual(p_book text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with recursive c(id, n) as (
    select p_book, 0
    union all
    select e.seguinte_id, c.n + 1 from c join public.edicoes_seguintes e on e.book_id = c.id where c.n < 20
  )
  select c.id from c order by c.n desc limit 1;
$$;
revoke all on function private.edicao_actual(text) from public, anon, authenticated;

create or replace function public.compra_continua_gravar(p_book_id text, p_variante int, p_quantidade int, p_meses int, p_proxima date default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_hoje date := (now() at time zone 'Africa/Luanda')::date;
  v_b public.stock_books;
  v_id uuid;
  v_proxima date;
begin
  if v_uid is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  select * into v_b from public.stock_books b where b.id = p_book_id and b.active;
  if not found then raise exception 'Produto desconhecido.' using errcode = '22023'; end if;
  if private.item_digital(v_b, p_variante) then raise exception 'Uma edição digital compra-se uma vez só.' using errcode = '22023'; end if;
  if coalesce(p_meses, 0) not in (1, 2, 3, 6, 12) then raise exception 'Escolha de quanto em quanto tempo.' using errcode = '22023'; end if;
  v_proxima := coalesce(p_proxima, (v_hoje + make_interval(months => p_meses))::date);
  if v_proxima <= v_hoje or v_proxima > v_hoje + 400 then raise exception 'Escolha uma data a partir de amanhã, no próximo ano.' using errcode = '22023'; end if;
  if (select count(*) from public.compras_continuas c where c.customer_id = v_uid) >= 40
     and not exists (select 1 from public.compras_continuas c where c.customer_id = v_uid and c.book_id = p_book_id and c.variante = coalesce(p_variante, -1)) then
    raise exception 'Já tem 40 compras contínuas. Pare alguma para juntar outra.' using errcode = '22023';
  end if;
  insert into public.compras_continuas (customer_id, book_id, variante, quantidade, meses, proxima)
  values (v_uid, p_book_id, coalesce(p_variante, -1), least(greatest(coalesce(p_quantidade, 1), 1), 99), p_meses, v_proxima)
  on conflict (customer_id, book_id, variante) do update set quantidade = excluded.quantidade, meses = excluded.meses, proxima = excluded.proxima
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.compra_continua_gravar(text, int, int, int, date) from public, anon;
grant execute on function public.compra_continua_gravar(text, int, int, int, date) to authenticated;

create or replace function public.compra_continua_parar(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  delete from public.compras_continuas c where c.id = p_id and c.customer_id = auth.uid();
  return found;
end;
$$;
revoke all on function public.compra_continua_parar(uuid) from public, anon;
grant execute on function public.compra_continua_parar(uuid) to authenticated;

create table if not exists public.seguidos (
  customer_id uuid not null references auth.users (id) on delete cascade,
  tipo text not null check (tipo in ('autor', 'genero')),
  valor text not null check (char_length(btrim(valor)) between 2 and 160),
  criado timestamptz not null default now(),
  primary key (customer_id, tipo, valor)
);
create index if not exists seguidos_valor_idx on public.seguidos (tipo, lower(valor));
comment on table public.seguidos is 'Os autores e géneros que cada cliente segue: quando chega um livro novo deles, recebe um aviso.';
alter table public.seguidos enable row level security;
revoke all on public.seguidos from public, anon, authenticated;
grant select on public.seguidos to authenticated;
grant all on public.seguidos to service_role;
drop policy if exists "seguidos: o próprio lê" on public.seguidos;
create policy "seguidos: o próprio lê" on public.seguidos for select to authenticated using (customer_id = (select auth.uid()));

create or replace function public.seguir(p_tipo text, p_valor text, p_ligar boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_valor text := left(btrim(coalesce(p_valor, '')), 160);
begin
  if v_uid is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  if p_tipo not in ('autor', 'genero') then raise exception 'Não se pode seguir isso.' using errcode = '22023'; end if;
  if not coalesce(p_ligar, false) then
    delete from public.seguidos s where s.customer_id = v_uid and s.tipo = p_tipo and lower(s.valor) = lower(v_valor);
    return false;
  end if;
  -- só o que existe no catálogo, com a escrita de lá
  select case p_tipo when 'autor' then b.author else b.genre end into v_valor from public.stock_books b
   where b.active and lower(btrim(case p_tipo when 'autor' then b.author else b.genre end)) = lower(v_valor) limit 1;
  if coalesce(btrim(v_valor), '') = '' then raise exception 'Não encontrámos esse nome no catálogo.' using errcode = '22023'; end if;
  if (select count(*) from public.seguidos s where s.customer_id = v_uid) >= 100 then raise exception 'Já segue 100. Deixe algum para seguir outro.' using errcode = '22023'; end if;
  insert into public.seguidos (customer_id, tipo, valor) values (v_uid, p_tipo, btrim(v_valor)) on conflict do nothing;
  return true;
end;
$$;
revoke all on function public.seguir(text, text, boolean) from public, anon;
grant execute on function public.seguir(text, text, boolean) to authenticated;

-- Os livros que já estavam à venda: os que faltarem aqui são novidade.
create table if not exists public.casa_livros_vistos (
  book_id text primary key references public.stock_books (id) on delete cascade,
  visto timestamptz not null default now()
);
alter table public.casa_livros_vistos enable row level security;
revoke all on public.casa_livros_vistos from public, anon, authenticated;
grant all on public.casa_livros_vistos to service_role;
comment on table public.casa_livros_vistos is 'Os produtos que já estiveram à venda, para o aviso «chegou» só falar dos novos.';
insert into public.casa_livros_vistos (book_id) select b.id from public.stock_books b where b.active on conflict do nothing;

create table if not exists public.livros_procurados (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users (id) on delete cascade,
  titulo text not null check (char_length(btrim(titulo)) between 2 and 160),
  autor text not null default '' check (char_length(autor) <= 120),
  nota text not null default '' check (char_length(nota) <= 500),
  estado text not null default 'procura' check (estado in ('procura', 'encontrado', 'sem')),
  book_id text references public.stock_books (id) on delete set null,
  resposta text not null default '' check (char_length(resposta) <= 400),
  criado timestamptz not null default now(),
  respondido_em timestamptz,
  respondido_por uuid references public.profiles (id) on delete set null
);
comment on table public.livros_procurados is '«Procuramos por si»: o livro que o cliente não encontrou na loja, e a resposta da equipa.';
create index if not exists livros_procurados_cliente_idx on public.livros_procurados (customer_id, criado desc);
create index if not exists livros_procurados_estado_idx on public.livros_procurados (estado, criado);
create index if not exists livros_procurados_livro_idx on public.livros_procurados (book_id);
create index if not exists livros_procurados_quem_idx on public.livros_procurados (respondido_por);
alter table public.livros_procurados enable row level security;
revoke all on public.livros_procurados from public, anon, authenticated;
grant select on public.livros_procurados to authenticated;
grant all on public.livros_procurados to service_role;
drop policy if exists "livros_procurados: o próprio lê" on public.livros_procurados;
create policy "livros_procurados: o próprio lê" on public.livros_procurados for select to authenticated using (customer_id = (select auth.uid()));

create or replace function public.livro_procurar(p_titulo text, p_autor text default '', p_nota text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'Entre na sua conta para a equipa lhe poder responder.' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_titulo, ''))) < 2 then raise exception 'Escreva o título do livro.' using errcode = '22023'; end if;
  if (select count(*) from public.livros_procurados l where l.customer_id = v_uid and l.estado = 'procura') >= 10 then
    raise exception 'Já tem 10 livros à procura. Assim que respondermos, pode pedir mais.' using errcode = '22023';
  end if;
  insert into public.livros_procurados (customer_id, titulo, autor, nota)
  values (v_uid, left(btrim(p_titulo), 160), left(btrim(coalesce(p_autor, '')), 120), left(btrim(coalesce(p_nota, '')), 500)) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.livro_procurar(text, text, text) from public, anon;
grant execute on function public.livro_procurar(text, text, text) to authenticated;

create or replace function public.livro_procurado_retirar(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  delete from public.livros_procurados l where l.id = p_id and l.customer_id = auth.uid();
  return found;
end;
$$;
revoke all on function public.livro_procurado_retirar(uuid) from public, anon;
grant execute on function public.livro_procurado_retirar(uuid) to authenticated;

-- ── 7. A conta do cliente ───────────────────────────────────────────────────

-- As regras que estão ligadas, para a página dos serviços. Desligada, nem aparece.
create or replace function public.casa_regras_ligadas()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(r.key, r.value - 'ligado'), '{}'::jsonb)
  from jsonb_each(private.casa_regras_limpas(coalesce((select c.regras from public.casa_regras c where c.id), '{}'::jsonb))) r
  where (r.value ->> 'ligado')::boolean and r.key <> 'regresso';
$$;
revoke all on function public.casa_regras_ligadas() from public;
grant execute on function public.casa_regras_ligadas() to anon, authenticated;

create or replace function public.casa_minha()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_regras jsonb := public.casa_regras_ligadas();
begin
  if v_uid is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'regras', v_regras,
    'vales', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'valor', v.valor, 'minimo', v.minimo, 'motivo', v.motivo, 'valido_ate', v.valido_ate) order by v.valido_ate)
      from public.vales v where v.customer_id = v_uid and v.estado = 'activo' and v.valido_ate > now()), '[]'::jsonb),
    'compras', (select count(*) from public.orders o where o.customer_id = v_uid and o.payment_status = 'paid'
      and coalesce(o.status, '') <> 'cancelled' and coalesce(o.delivery_status, '') <> 'cancelled'),
    'amigos', case when v_regras ? 'amigo' then (select jsonb_build_object('vieram', count(*), 'compraram', count(a.premiado_em)) from public.casa_amigos a where a.convidou_id = v_uid) end,
    'continuas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'livro', c.book_id, 'titulo', b.title, 'variante', nullif(c.variante, -1), 'quantidade', c.quantidade,
        'meses', c.meses, 'proxima', c.proxima, 'activo', b.active, 'stock', b.stock) order by c.proxima)
      from public.compras_continuas c join public.stock_books b on b.id = c.book_id where c.customer_id = v_uid), '[]'::jsonb),
    'seguidos', coalesce((select jsonb_agg(jsonb_build_object('tipo', s.tipo, 'valor', s.valor) order by s.tipo, s.valor) from public.seguidos s where s.customer_id = v_uid), '[]'::jsonb),
    'procurados', coalesce((select jsonb_agg(to_jsonb(x) order by x.criado desc) from (
        select l.id, l.titulo, l.autor, l.estado, l.book_id as livro, l.resposta, l.criado from public.livros_procurados l where l.customer_id = v_uid order by l.criado desc limit 30) x), '[]'::jsonb),
    'preferencias', coalesce((select jsonb_build_object('relacao', p.relacao, 'email', p.email, 'sms', p.sms, 'whatsapp', p.whatsapp) from public.mensagens_preferencias p where p.customer_id = v_uid),
      '{"relacao":true,"email":true,"sms":false,"whatsapp":false}'::jsonb)
  );
end;
$$;
revoke all on function public.casa_minha() from public, anon;
grant execute on function public.casa_minha() to authenticated;

create or replace function public.casa_preferencias_gravar(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.' using errcode = '42501'; end if;
  insert into public.mensagens_preferencias as m (customer_id, relacao, email, sms, whatsapp)
  values (auth.uid(), coalesce(p ->> 'relacao', 'true') = 'true', coalesce(p ->> 'email', 'true') = 'true', coalesce(p ->> 'sms', '') = 'true', coalesce(p ->> 'whatsapp', '') = 'true')
  on conflict (customer_id) do update set relacao = excluded.relacao, email = excluded.email, sms = excluded.sms, whatsapp = excluded.whatsapp, actualizado = now();
end;
$$;
revoke all on function public.casa_preferencias_gravar(jsonb) from public, anon;
grant execute on function public.casa_preferencias_gravar(jsonb) to authenticated;
