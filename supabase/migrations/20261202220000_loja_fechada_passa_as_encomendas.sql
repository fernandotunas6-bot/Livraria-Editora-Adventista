-- Uma loja escondida (que ainda não abriu) passa as encomendas da sua zona a outra (pedido do dono a 2/12: «permita
-- que todas as encomendas do Bié, do Cuando e do Cubango passem para o Huambo, por enquanto, que a loja ainda não está
-- criada»).
--
-- Até aqui, uma loja escondida também servia (20261114180000_lojas_donas_dos_dados): as entregas no Bié, no Cuando e no
-- Cubango eram da loja do Bié, que não abriu, não tem funcionários nem KanGest, e ninguém as via na sua loja.
--
-- 1. physical_stores.encomendas_para — para onde vão as encomendas de uma loja enquanto está escondida, escolhido no
--    painel (Lojas → a loja → «Enquanto estiver escondida»). Vazio: ficam com a própria loja, como até aqui (uma loja
--    escondida também serve; esconder uma loja por um minuto não lhe muda as vendas). Quando a loja passa a visível,
--    volta a receber as suas, sem mexer em nada.
-- 2. private.loja_que_atende(loja) — a própria loja se está visível; se não, a escolhida (se estiver visível); sem
--    escolha, ou com a escolhida também escondida, a própria.
-- 3. private.loja_da_encomenda passa a usar a loja que atende nas entregas ao domicílio. O levantamento fica como estava:
--    o cliente escolheu a loja, e uma loja escondida não aparece para levantar.
-- 4. As encomendas de entrega ainda abertas de uma loja escondida passam à escolhida — quando alguém escolhe para onde
--    (ou esconde uma loja que já tem a escolha). Esconder uma loja sem escolha (por engano, ou por um minuto para mudar
--    as fotografias) não mexe nas encomendas que ela já tem: só as novas vão para a visível mais perto. As fechadas
--    (entregues, canceladas, reembolsadas) ficam onde estão: são a história da loja. Com a página da encomenda
--    (20261202190000), cada passagem fica no registo dela.
-- 5. A loja do Bié passa as suas ao Huambo (a escolha do dono).
-- 6. public.provincias_de_lojas_fechadas() — para o carrinho dizer ao cliente a loja certa: as províncias que cada loja
--    visível recebe de uma escondida. Pública: só diz o que o carrinho já diz (lojas visíveis e províncias).
--
-- Os colportores ficam com a loja da sua província (colporteurs_loja não muda): quando a do Bié abrir, já são dela; até
-- lá, as entregas já não contam com uma loja escondida para levantar (20261108220000_entregas_loja_e_robustez).
--
-- Reverter: repor private.loja_da_encomenda como em 20261114180000_lojas_donas_dos_dados; drop do gatilho
-- physical_stores_passa_encomendas, das funções private.loja_que_atende, private.passar_encomendas_de_loja_fechada,
-- private.physical_stores_passa_encomendas e public.provincias_de_lojas_fechadas, e da coluna encomendas_para. As
-- encomendas que já passaram ficam na loja que as recebeu (o registo diz de onde vieram).

-- ---------------------------------------------------------------------------------------------
-- 1. Para onde vão as encomendas de uma loja escondida
-- ---------------------------------------------------------------------------------------------
alter table public.physical_stores add column if not exists encomendas_para text
  references public.physical_stores (id) on delete set null;
alter table public.physical_stores drop constraint if exists physical_stores_encomendas_para_check;
alter table public.physical_stores add constraint physical_stores_encomendas_para_check
  check (encomendas_para is null or encomendas_para <> id);
create index if not exists physical_stores_encomendas_para_idx on public.physical_stores (encomendas_para);
comment on column public.physical_stores.encomendas_para is
  'Enquanto a loja está escondida, as encomendas de entrega da sua zona vão para esta loja (se estiver visível). Vazio: '
  'ficam com a própria loja. Migração loja_fechada_passa_as_encomendas.';

-- ---------------------------------------------------------------------------------------------
-- 2. A loja que atende
-- ---------------------------------------------------------------------------------------------
create or replace function private.loja_que_atende(p_store text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when s.active then s.id
    else coalesce((select d.id from public.physical_stores d where d.id = s.encomendas_para and d.active), s.id)
  end
  from public.physical_stores s
  where s.id = p_store;
$$;
revoke all on function private.loja_que_atende(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. A loja de cada encomenda (como em 20261114180000_lojas_donas_dos_dados, com a loja que atende nas entregas)
-- ---------------------------------------------------------------------------------------------
create or replace function private.loja_da_encomenda(p_shipping_method text, p_pickup_store text, p_delivery_province text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce(p_shipping_method, '') = 'digital' then null
    when coalesce(p_shipping_method, '') = 'pickup'
      or (coalesce(p_shipping_method, '') = '' and nullif(btrim(coalesce(p_pickup_store, '')), '') is not null)
      then private.order_store_id('pickup', p_pickup_store)
    else private.loja_que_atende(private.loja_da_provincia_nome(p_delivery_province))
  end;
$$;
revoke all on function private.loja_da_encomenda(text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. As encomendas abertas de uma loja escondida passam à que atende
-- ---------------------------------------------------------------------------------------------
create or replace function private.passar_encomendas_de_loja_fechada(p_store text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_destino text := private.loja_que_atende(p_store);
  v_n integer;
begin
  if v_destino is null or v_destino = p_store then
    return 0;
  end if;
  -- o registo de cada encomenda (order_events, 20261202190000_pagina_da_encomenda) apanha «Loja: Bié → Huambo»
  update public.orders
     set store_id = v_destino
   where store_id = p_store
     and coalesce(shipping_method, '') not in ('pickup', 'digital')
     and coalesce(status, '') not in ('delivered', 'completed', 'cancelled', 'canceled', 'cancelada', 'refunded');
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function private.passar_encomendas_de_loja_fechada(text) from public, anon, authenticated;

create or replace function private.physical_stores_passa_encomendas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- só com uma escolha: esconder sem escolha não passa as encomendas que a loja já tem
  if not new.active and new.encomendas_para is not null
     and (old.active or new.encomendas_para is distinct from old.encomendas_para) then
    perform private.passar_encomendas_de_loja_fechada(new.id);
  end if;
  return null;
end;
$$;
revoke all on function private.physical_stores_passa_encomendas() from public, anon, authenticated;
drop trigger if exists physical_stores_passa_encomendas on public.physical_stores;
create trigger physical_stores_passa_encomendas
  after update of active, encomendas_para on public.physical_stores
  for each row execute function private.physical_stores_passa_encomendas();

-- ---------------------------------------------------------------------------------------------
-- 5. A loja do Bié passa as suas ao Huambo (o gatilho passa já as abertas)
-- ---------------------------------------------------------------------------------------------
update public.physical_stores b
   set encomendas_para = (select h.id from public.physical_stores h
                           where h.id <> b.id and (h.name ilike '%Huambo%' or private.plain_text(h.province) = 'huambo')
                           order by h.active desc, h.sort_order, h.created limit 1)
 where (b.name ilike '%Bié%' or private.plain_text(b.province) = 'bie')
   and b.encomendas_para is null
   and not b.active;


-- ---------------------------------------------------------------------------------------------
-- 6. Para o carrinho: as províncias que cada loja visível recebe de uma escondida
-- ---------------------------------------------------------------------------------------------
create or replace function public.provincias_de_lojas_fechadas()
returns table (store_id text, provincias text[], de_loja text)
language sql
stable
security definer
set search_path = ''
as $$
  select private.loja_que_atende(s.id),
         case when cardinality(s.service_provinces) > 0 then s.service_provinces
              when coalesce(s.province, '') <> '' then array[s.province]
              else '{}'::text[] end,
         s.name
  from public.physical_stores s
  where not s.active
    and s.encomendas_para is not null
    and exists (select 1 from public.physical_stores d where d.id = s.encomendas_para and d.active);
$$;
revoke all on function public.provincias_de_lojas_fechadas() from public;
grant execute on function public.provincias_de_lojas_fechadas() to anon, authenticated, service_role;
