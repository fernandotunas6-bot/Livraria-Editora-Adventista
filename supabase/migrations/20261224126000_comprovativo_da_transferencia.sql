-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- O comprovativo da transferência (pedido do dono a 24/12: quem paga por transferência envia o comprovativo). Segue-se a
-- 20261107200000_pagamentos_registados, que tem os pagamentos e as regras deles.
--
-- 1. O balde privado «comprovativos»: até 5 MB, só fotografias (JPG, PNG, WebP) e PDF. Só a Edge Function lá escreve
--    (POST /order/payment-proof, depois de conferir a encomenda, o contacto e o ficheiro); só lê quem vê os pagamentos
--    (gerir encomendas ou confirmar pagamentos). Cada encomenda tem a sua pasta: <encomenda>/comprovativo-….
-- 2. order_payments.proof_*: o ficheiro, o nome que trazia, o tipo, o tamanho, o resumo SHA-256 (para reconhecer o mesmo
--    documento noutra encomenda) e quando chegou. Junta-se uma vez, com o pagamento por verificar.
-- 3. order_payment_report com `p_proof`: indica o pagamento com o comprovativo (a referência passa a opcional), junta-o ao
--    que o cliente já tinha indicado, ou substitui o anterior. order_payments_overview devolve-o à equipa.
--
-- 4. As instruções da transferência, no checkout, pedem o comprovativo.
--
-- O comprovativo não confirma o pagamento: quem confirma continua a ser a equipa, com o valor que entrou na conta.
-- A linha da encomenda não muda: as listas e os emails de sempre continuam a ler `payment_reference`.
--
-- Reverter: repor order_payments_guarda, order_payment_report (sem p_proof) e order_payments_overview de 20261107200000;
-- drop de private.payment_proof_elsewhere, das colunas proof_* e da política; os ficheiros ficam até se apagar o balde.

-- ---------------------------------------------------------------------------
-- 1. O balde
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovativos', 'comprovativos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "comprovativos: encomendas ou pagamentos lêem" on storage.objects;
create policy "comprovativos: encomendas ou pagamentos lêem" on storage.objects
  for select to authenticated using (bucket_id = 'comprovativos' and (select private.can_read_payments()));

-- ---------------------------------------------------------------------------
-- 2. As colunas
-- ---------------------------------------------------------------------------
alter table public.order_payments
  add column if not exists proof_path text not null default '',
  add column if not exists proof_name text not null default '',
  add column if not exists proof_type text not null default '',
  add column if not exists proof_size integer not null default 0,
  add column if not exists proof_key text not null default '',
  add column if not exists proof_at timestamptz;
alter table public.order_payments drop constraint if exists order_payments_comprovativo_check;
alter table public.order_payments add constraint order_payments_comprovativo_check check (
  (proof_path = '' and proof_name = '' and proof_type = '' and proof_size = 0 and proof_key = '' and proof_at is null)
  or (proof_path ~ '^[A-Za-z0-9_-]+/comprovativo-[a-z0-9-]+\.(jpg|png|webp|pdf)$' and split_part(proof_path, '/', 1) = order_id
      and length(proof_name) <= 120 and proof_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
      and proof_size between 1 and 5242880 and proof_key ~ '^[0-9a-f]{64}$' and proof_at is not null));
comment on column public.order_payments.proof_path is 'O comprovativo que o cliente enviou (balde privado «comprovativos», <encomenda>/…).';
comment on column public.order_payments.proof_key is 'SHA-256 do comprovativo: reconhece o mesmo documento noutra encomenda.';
create index if not exists order_payments_proof_idx on public.order_payments (proof_key)
  where proof_key <> '' and kind = 'payment' and status in ('reported', 'confirmed');

-- Outras encomendas com o mesmo ficheiro.
create or replace function private.payment_proof_elsewhere(p_order_id text, p_key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(distinct jsonb_build_object(
           'order_id', o.id, 'order_number', coalesce(nullif(o.order_number, ''), o.id), 'status', p.status)), '[]'::jsonb)
  from public.order_payments p
  join public.orders o on o.id = p.order_id
  where coalesce(p_key, '') <> '' and p.proof_key = p_key and p.order_id <> p_order_id
    and p.kind = 'payment' and p.status in ('reported', 'confirmed');
$$;
revoke all on function private.payment_proof_elsewhere(text, text) from public, anon, authenticated;

-- A guarda dos pagamentos (a de 20261107200000), com o comprovativo.
create or replace function private.order_payments_guarda()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Os pagamentos não se apagam: anule-os, com o motivo.' using errcode = '42501';
  end if;
  if coalesce(current_setting('app.payments_write', true), '') <> 'on' then
    raise exception 'Os pagamentos registam-se pelas funções order_payment_* (painel da loja).' using errcode = '42501';
  end if;
  new.reference := btrim(regexp_replace(coalesce(new.reference, ''), '\s+', ' ', 'g'));
  new.reference_key := private.payment_reference_key(new.reference);
  if tg_op = 'UPDATE' then
    if new.order_id <> old.order_id or new.kind <> old.kind or new.source <> old.source
       or new.created <> old.created or new.created_by is distinct from old.created_by
       or new.method_code <> old.method_code or new.reference <> old.reference
       or new.provider <> old.provider or new.transaction_id <> old.transaction_id then
      raise exception 'Um pagamento registado não muda de encomenda, tipo, método nem referência.' using errcode = '42501';
    end if;
    if new.status <> old.status and not (
      (old.status = 'reported' and new.status in ('confirmed', 'rejected'))
      or (old.status = 'confirmed' and new.status = 'voided')
    ) then
      raise exception 'Passagem de estado do pagamento inválida: % → %.', old.status, new.status using errcode = '42501';
    end if;
    -- O comprovativo junta-se uma vez, enquanto o pagamento está por verificar; depois já não muda.
    if (new.proof_path, new.proof_name, new.proof_type, new.proof_size, new.proof_key, new.proof_at)
         is distinct from (old.proof_path, old.proof_name, old.proof_type, old.proof_size, old.proof_key, old.proof_at)
       and (old.proof_path <> '' or old.status <> 'reported' or new.status <> 'reported') then
      raise exception 'O comprovativo de um pagamento registado não muda.' using errcode = '42501';
    end if;
    if old.status in ('confirmed', 'rejected', 'voided') and new.amount <> old.amount then
      raise exception 'O valor de um pagamento decidido não muda.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.order_payments_guarda() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Indicar o pagamento, com ou sem comprovativo
-- ---------------------------------------------------------------------------
-- A de 20261107200000 com mais um parâmetro: as duas ao mesmo tempo davam uma chamada ambígua.
drop function if exists public.order_payment_report(text, text, text, numeric, text, text);
create or replace function public.order_payment_report(
  p_order_id text, p_reference text, p_source text default 'customer',
  p_amount numeric default null, p_collected_by text default '', p_notes text default '',
  p_proof jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_ref text := left(btrim(regexp_replace(coalesce(p_reference, ''), '\s+', ' ', 'g')), 120);
  v_key text := private.payment_reference_key(p_reference);
  v_source text := case when p_source = 'staff' then 'staff' else 'customer' end;
  v_amount numeric(14,2);
  v_existing public.order_payments;
  v_proof boolean := coalesce(p_proof ->> 'path', '') <> '';
  v_hash text := coalesce(p_proof ->> 'key', '');
  v_id uuid;
  v_before text;
  v_replaced boolean := false;
  v_actor uuid := private.payments_actor();
begin
  perform private.assert_payments_writer();
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Encomenda não encontrada.'; end if;
  v_before := v_order.payment_status;
  if coalesce(v_order.status, '') = 'cancelled' or coalesce(v_order.delivery_status, '') = 'cancelled' then
    raise exception 'Esta encomenda foi cancelada.';
  end if;
  -- Com o comprovativo, a referência é opcional: está escrita no próprio documento.
  if v_source = 'customer' and not v_proof and length(v_key) < 4 then
    raise exception 'Indique a referência do pagamento (pelo menos 4 letras ou algarismos).';
  end if;
  v_amount := round(coalesce(p_amount, v_order.total - v_order.amount_paid), 2);
  if v_order.amount_paid >= v_order.total and v_order.total > 0 then
    raise exception 'O pagamento desta encomenda já foi confirmado.';
  end if;
  if v_amount is null or v_amount <= 0 then raise exception 'Valor inválido.'; end if;

  if v_key <> '' then
    select * into v_existing from public.order_payments
    where order_id = p_order_id and kind = 'payment' and reference_key = v_key and status in ('reported', 'confirmed')
    order by status = 'reported' desc limit 1;
  elsif v_proof then
    -- Sem referência escrita: o comprovativo é do pagamento que o cliente já tinha indicado.
    select * into v_existing from public.order_payments
    where order_id = p_order_id and kind = 'payment' and status = 'reported' and source = 'customer'
    order by created desc limit 1;
  end if;
  if v_existing.id is null and v_proof then
    -- O mesmo ficheiro de um pagamento já confirmado (encomenda paga em parte) não conta outra vez.
    select * into v_existing from public.order_payments
    where order_id = p_order_id and kind = 'payment' and proof_key = v_hash and status in ('reported', 'confirmed') limit 1;
  end if;
  if v_existing.id is not null then
    if not v_proof or v_existing.status = 'confirmed' or v_existing.proof_key = v_hash then
      return private.order_payment_result(p_order_id, v_existing.id, v_before,
        jsonb_build_object('repeated', true, 'replaced', false, 'proof_attached', false,
                           'duplicates', private.payment_reference_elsewhere(p_order_id, v_existing.reference_key),
                           'proof_duplicates', private.payment_proof_elsewhere(p_order_id, v_existing.proof_key)));
    end if;
    if v_existing.proof_path = '' then
      perform set_config('app.payments_write', 'on', true);
      update public.order_payments
      set proof_path = p_proof ->> 'path', proof_name = left(btrim(coalesce(p_proof ->> 'name', '')), 120),
          proof_type = coalesce(p_proof ->> 'type', ''), proof_size = coalesce((p_proof ->> 'size')::int, 0),
          proof_key = v_hash, proof_at = now()
      where id = v_existing.id;
      perform set_config('app.payments_write', '', true);
      perform private.audit_write('order_payments', v_existing.id::text, 'update',
        'Encomenda ' || coalesce(nullif(v_order.order_number, ''), v_order.id) || ': comprovativo enviado pelo cliente, '
          || private.kz(v_existing.amount) || case when v_existing.reference <> '' then ', referência ' || v_existing.reference else '' end,
        jsonb_build_object('proof', jsonb_build_object('de', '', 'para', p_proof ->> 'path')), false);
      return private.order_payment_result(p_order_id, v_existing.id, v_before,
        jsonb_build_object('repeated', false, 'replaced', false, 'proof_attached', true, 'reference', v_existing.reference,
                           'duplicates', private.payment_reference_elsewhere(p_order_id, v_existing.reference_key),
                           'proof_duplicates', private.payment_proof_elsewhere(p_order_id, v_hash)));
    end if;
    -- Outro ficheiro para o mesmo pagamento (uma fotografia melhor): substitui o anterior e fica com a referência dele.
    if v_ref = '' then
      v_ref := v_existing.reference;
      v_key := v_existing.reference_key;
    end if;
  end if;
  if v_source = 'customer' and (select count(*) from public.order_payments
                                where order_id = p_order_id and source = 'customer') >= 10 then
    raise exception 'Já indicou muitos pagamentos para esta encomenda. Fale connosco pelo WhatsApp.';
  end if;

  perform set_config('app.payments_write', 'on', true);
  if v_source = 'customer' then
    update public.order_payments
    set status = 'rejected', decided_at = now(), decision_reason = case when v_proof then 'Substituída pelo cliente por outro comprovativo.' else 'Substituída pelo cliente por outra referência.' end
    where order_id = p_order_id and kind = 'payment' and status = 'reported' and source = 'customer';
    v_replaced := found;
  end if;
  insert into public.order_payments (order_id, kind, status, amount, method_code, method_name, reference,
                                     collected_by, notes, source, created_by,
                                     proof_path, proof_name, proof_type, proof_size, proof_key, proof_at)
  values (p_order_id, 'payment', 'reported', v_amount, coalesce(v_order.payment_method_code, ''),
          left(coalesce(v_order.payment_method_name, ''), 120), v_ref, left(btrim(coalesce(p_collected_by, '')), 120),
          left(btrim(coalesce(p_notes, '')), 500), v_source, case when v_source = 'staff' then v_actor end,
          coalesce(p_proof ->> 'path', ''), left(btrim(coalesce(p_proof ->> 'name', '')), 120), coalesce(p_proof ->> 'type', ''),
          coalesce((p_proof ->> 'size')::int, 0), v_hash, case when v_proof then now() end)
  returning id into v_id;
  perform set_config('app.payments_write', '', true);
  perform private.order_payments_sync(p_order_id);

  perform private.audit_write('order_payments', v_id::text, 'insert',
    'Encomenda ' || coalesce(nullif(v_order.order_number, ''), v_order.id) || ': pagamento indicado'
      || case when v_source = 'staff' then ' por quem recebeu (' || coalesce(nullif(btrim(p_collected_by), ''), 'equipa') || ')' else ' pelo cliente' end
      || ', ' || private.kz(v_amount) || case when v_ref <> '' then ', referência ' || v_ref else '' end
      || case when v_proof then ', com o comprovativo' else '' end,
    jsonb_build_object('status', jsonb_build_object('de', null, 'para', 'reported'), 'amount', v_amount), false);

  return private.order_payment_result(p_order_id, v_id, v_before,
    jsonb_build_object('repeated', false, 'replaced', v_replaced, 'proof_attached', v_proof, 'reference', v_ref,
                       'duplicates', private.payment_reference_elsewhere(p_order_id, v_key),
                       'proof_duplicates', private.payment_proof_elsewhere(p_order_id, v_hash)));
end;
$$;
revoke all on function public.order_payment_report(text, text, text, numeric, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.order_payment_report(text, text, text, numeric, text, text, jsonb) to service_role;

-- As instruções de origem (20261106050000) pediam a referência; as que a loja escreveu ficam como estão.
update public.payment_methods
set instructions = 'Depois de confirmar a encomenda, transfira o total com o número da encomenda no descritivo e envie-nos o comprovativo (fotografia ou PDF) na página da encomenda.'
where code = 'transferencia'
  and instructions = 'Depois de confirmar a encomenda, transfira o total com o número da encomenda no descritivo e indique a referência da transferência na página da encomenda (Rastrear encomenda).';

-- O que a equipa vê (a de 20261107200000), com o comprovativo e as encomendas que trazem o mesmo ficheiro.
create or replace function public.order_payments_overview(p_order_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_read_payments() then
    raise exception 'Sem acesso aos pagamentos.' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'order', jsonb_build_object(
        'id', o.id, 'order_number', coalesce(nullif(o.order_number, ''), o.id), 'total', o.total,
        'amount_paid', o.amount_paid, 'amount_refunded', o.amount_refunded,
        'outstanding', greatest(o.total - o.amount_paid, 0),
        'overpaid', greatest(o.amount_paid - o.amount_refunded - o.total, 0),
        'refund_due', case when coalesce(o.status, '') = 'cancelled' or coalesce(o.delivery_status, '') = 'cancelled'
                           then greatest(o.amount_paid - o.amount_refunded, 0) else 0 end,
        'payment_status', o.payment_status, 'paid_at', o.paid_at, 'status', o.status,
        'delivery_status', o.delivery_status, 'payment_method_code', o.payment_method_code,
        'payment_method_name', o.payment_method_name, 'shipping_method', o.shipping_method),
      'payments', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', p.id, 'kind', p.kind, 'status', p.status, 'amount', p.amount, 'method_code', p.method_code,
          'method_name', p.method_name, 'reference', p.reference, 'account', p.account,
          'collected_by', p.collected_by, 'notes', p.notes, 'source', p.source, 'received_at', p.received_at,
          'provider', p.provider, 'transaction_id', p.transaction_id,
          'created', p.created, 'decided_at', p.decided_at, 'decision_reason', p.decision_reason,
          'created_by_name', (select coalesce(nullif(pr.name, ''), pr.email) from public.profiles pr where pr.id = p.created_by),
          'decided_by_name', (select coalesce(nullif(pr.name, ''), pr.email) from public.profiles pr where pr.id = p.decided_by),
          'proof_path', p.proof_path, 'proof_name', p.proof_name, 'proof_type', p.proof_type, 'proof_size', p.proof_size,
          'proof_at', p.proof_at,
          'proof_duplicates', case when p.kind = 'payment' and p.status in ('reported', 'confirmed')
                                   then private.payment_proof_elsewhere(p.order_id, p.proof_key) else '[]'::jsonb end,
          'duplicates', case when p.kind = 'payment' and p.status in ('reported', 'confirmed')
                             then private.payment_reference_elsewhere(p.order_id, p.reference_key) else '[]'::jsonb end
        ) order by p.created)
        from public.order_payments p where p.order_id = o.id), '[]'::jsonb)
    )
    from public.orders o where o.id = p_order_id
  );
end;
$$;
revoke all on function public.order_payments_overview(text) from public, anon;
grant execute on function public.order_payments_overview(text) to authenticated, service_role;
