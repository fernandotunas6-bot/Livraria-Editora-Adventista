-- Cliente da casa, 2.ª parte: a ronda diária das mensagens e as funções do painel (docs/CLIENTE-DA-CASA.md).
--
-- casa_diario corre todos os dias às 9h20 de Luanda. Cada momento tem a sua janela de dias: ligar um momento, ou publicar
-- isto, nunca manda mensagens de coisas antigas a toda a gente. Um erro num momento não trava os outros.
--
-- Reverter: select cron.unschedule('casa-mensagens'); drop das funções desta migração e do gatilho casa_regras_audit.

create or replace function private.casa_diario(p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje date := (p_now at time zone 'Africa/Luanda')::date;
  v_m public.mensagens_momentos;
  r record;
  v_b public.stock_books;
  v_id text;
  v_var smallint;
  v_proxima date;
  v_regra jsonb;
  v_ate timestamptz;
  v_conta jsonb := '{}'::jsonb;
  v_n int;
begin
  -- compra contínua ----------------------------------------------------------
  begin
    v_n := 0;
    for r in select * from public.compras_continuas c where c.proxima <= v_hoje order by c.proxima limit 2000 for update skip locked loop
      v_id := private.edicao_actual(r.book_id);
      select * into v_b from public.stock_books b where b.id = v_id;
      v_var := case when jsonb_typeof(v_b.versions) = 'array' and r.variante >= 0 and r.variante < jsonb_array_length(v_b.versions) then r.variante else -1 end;
      v_proxima := r.proxima;
      while v_proxima <= v_hoje loop v_proxima := (v_proxima + make_interval(months => r.meses))::date; end loop;
      if v_id <> r.book_id and exists (select 1 from public.compras_continuas x where x.customer_id = r.customer_id and x.book_id = v_id and x.variante = v_var) then
        delete from public.compras_continuas x where x.id = r.id; -- já segue a edição nova
        continue;
      end if;
      if not coalesce(v_b.active, false) then
        if private.casa_avisar(r.customer_id, 'continua', r.id || ':' || r.proxima, jsonb_build_object('livro', v_b.title,
             '_titulo', '«{livro}» já não está à venda', '_texto', 'Olá, {nome}. Parámos o lembrete deste livro. Diga-nos o que procura e ajudamos a encontrar.'), '/profile?tab=casa', p_now) then v_n := v_n + 1; end if;
        delete from public.compras_continuas x where x.id = r.id;
        continue;
      end if;
      update public.compras_continuas x set book_id = v_id, variante = v_var, ultima = v_hoje, proxima = v_proxima where x.id = r.id;
      if coalesce(v_b.stock, 0) > 0 then
        if private.casa_avisar(r.customer_id, 'continua', r.id || ':' || r.proxima, jsonb_build_object('livro', v_b.title),
             '/repor?livros=' || v_id || ':' || r.quantidade || case when v_var >= 0 then ':' || v_var else '' end, p_now) then v_n := v_n + 1; end if;
      else
        insert into public.avisos_de_reposicao (book_id, customer_id) values (v_id, r.customer_id) on conflict (book_id, customer_id) where avisado_em is null do nothing;
        if private.casa_avisar(r.customer_id, 'continua', r.id || ':' || r.proxima, jsonb_build_object('livro', v_b.title,
             '_titulo', '«{livro}» está esgotado', '_texto', 'Olá, {nome}. Era hoje que o íamos lembrar deste livro. Assim que voltar, avisamos.'), '/product/' || v_id, p_now) then v_n := v_n + 1; end if;
      end if;
    end loop;
    v_conta := v_conta || jsonb_build_object('continua', v_n);
  exception when others then raise warning 'casa_diario, continua: %', sqlerrm;
  end;

  -- a lista de desejos em promoção --------------------------------------------
  begin
    v_n := 0;
    for r in
      select x.customer_id, array_agg(x.title order by x.preco) as titulos, array_agg(x.id order by x.preco) as ids, array_agg(x.preco order by x.preco) as precos
      from (
        select w.user_id as customer_id, b.id, b.title, public.effective_price(b)::numeric as preco
        from public.wishlists w join public.stock_books b on b.id = w.book_id
        where b.active and coalesce(b.stock, 0) > 0 and public.effective_price(b)::numeric < b.price::numeric
      ) x
      where not exists (select 1 from public.casa_enviadas e where e.momento = 'desejos' and e.chave = x.customer_id || ':' || x.id || ':' || x.preco)
      group by x.customer_id
    loop
      if private.casa_avisar(r.customer_id, 'desejos', r.customer_id || ':' || r.ids[1] || ':' || r.precos[1],
           jsonb_build_object('livro', r.titulos[1], 'valor', private.kz(r.precos[1])) || case when cardinality(r.ids) > 1 then jsonb_build_object(
             '_titulo', 'Da sua lista, ' || cardinality(r.ids) || ' livros em promoção',
             '_texto', 'Olá, {nome}. Estão em promoção livros que guardou: ' || array_to_string(r.titulos[1:3], ', ')
               || case when cardinality(r.ids) > 3 then ' e mais ' || (cardinality(r.ids) - 3) else '' end || '.') else '{}'::jsonb end,
           case when cardinality(r.ids) > 1 then '/profile?tab=wishlist' else '/product/' || r.ids[1] end, p_now) then
        v_n := v_n + 1;
        insert into public.casa_enviadas (momento, chave, customer_id, criado)
        select 'desejos', r.customer_id || ':' || r.ids[g] || ':' || r.precos[g], r.customer_id, p_now from generate_subscripts(r.ids, 1) g on conflict do nothing;
      end if;
    end loop;
    v_conta := v_conta || jsonb_build_object('desejos', v_n);
  exception when others then raise warning 'casa_diario, desejos: %', sqlerrm;
  end;

  -- livros novos de quem se segue ----------------------------------------------
  begin
    v_n := 0;
    for r in
      select s.customer_id, min(s.valor) as quem, array_agg(distinct b.title) as titulos, min(b.id) as id
      from public.stock_books b join public.seguidos s
        on (s.tipo = 'autor' and position(lower(s.valor) in lower(coalesce(b.author, ''))) > 0) or (s.tipo = 'genero' and lower(btrim(coalesce(b.genre, ''))) = lower(s.valor))
      where b.active and not exists (select 1 from public.casa_livros_vistos v where v.book_id = b.id)
      group by s.customer_id
    loop
      if private.casa_avisar(r.customer_id, 'seguidos', r.customer_id || ':' || v_hoje, jsonb_build_object('livro', r.titulos[1], 'autor', r.quem)
           || case when cardinality(r.titulos) > 1 then jsonb_build_object('_titulo', 'Chegaram ' || cardinality(r.titulos) || ' livros do que segue',
             '_texto', 'Olá, {nome}. Acabam de chegar: ' || array_to_string(r.titulos[1:3], ', ')
               || case when cardinality(r.titulos) > 3 then ' e mais ' || (cardinality(r.titulos) - 3) else '' end || '.') else '{}'::jsonb end,
           case when cardinality(r.titulos) > 1 then '/shop?sort=newest' else '/product/' || r.id end, p_now) then v_n := v_n + 1; end if;
    end loop;
    insert into public.casa_livros_vistos (book_id, visto) select b.id, p_now from public.stock_books b where b.active on conflict do nothing;
    v_conta := v_conta || jsonb_build_object('seguidos', v_n);
  exception when others then raise warning 'casa_diario, seguidos: %', sqlerrm;
  end;

  -- vales quase a acabar ---------------------------------------------------------
  begin
    v_n := 0;
    select * into v_m from public.mensagens_momentos m where m.id = 'vale-caduca';
    for r in select * from public.vales v where v.estado = 'activo' and v.valido_ate > p_now and v.valido_ate <= p_now + make_interval(days => greatest(v_m.espera, 1))
               and v.criado < p_now - interval '3 days' loop
      if private.casa_avisar(r.customer_id, 'vale-caduca', r.id || ':' || r.valido_ate::date, jsonb_build_object('valor', private.kz(r.valor), 'data', private.casa_dia(r.valido_ate)),
           '/profile?tab=casa', p_now) then v_n := v_n + 1; end if;
    end loop;
    v_conta := v_conta || jsonb_build_object('vale-caduca', v_n);
  exception when others then raise warning 'casa_diario, vale-caduca: %', sqlerrm;
  end;

  -- um ano (ou mais) connosco ------------------------------------------------------
  begin
    v_n := 0;
    for r in
      select o.customer_id, extract(year from age(v_hoje, min((o.created at time zone 'Africa/Luanda')::date)))::int as anos
      from public.orders o where o.customer_id is not null and o.payment_status = 'paid' and coalesce(o.status, '') <> 'cancelled'
      group by o.customer_id
      having to_char(min((o.created at time zone 'Africa/Luanda')::date), 'MM-DD') = to_char(v_hoje, 'MM-DD') and min((o.created at time zone 'Africa/Luanda')::date) < v_hoje
    loop
      if private.casa_avisar(r.customer_id, 'aniversario', r.customer_id || ':' || extract(year from v_hoje)::int,
           jsonb_build_object('anos', case when r.anos = 1 then 'um ano' else r.anos || ' anos' end), '/shop', p_now) then v_n := v_n + 1; end if;
    end loop;
    v_conta := v_conta || jsonb_build_object('aniversario', v_n);
  exception when others then raise warning 'casa_diario, aniversario: %', sqlerrm;
  end;

  -- depois da entrega: a opinião --------------------------------------------------------
  begin
    v_n := 0;
    select * into v_m from public.mensagens_momentos m where m.id = 'entregue';
    for r in
      select o.id, o.customer_id, l.book_id, l.title
      from public.orders o
      cross join lateral (
        select it ->> 'book_id' as book_id, it ->> 'title' as title
        from jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) with ordinality as t(it, n)
        where coalesce(it ->> 'product_type', 'livro') in ('livro', 'biblia', 'revista')
          and exists (select 1 from public.stock_books b where b.id = it ->> 'book_id' and b.active)
          and not exists (select 1 from public.book_reviews br where br.user_id = o.customer_id and br.book_id = it ->> 'book_id')
        order by n limit 1
      ) l
      where o.customer_id is not null and o.delivery_status = 'delivered' and coalesce(o.status, '') <> 'cancelled'
        and o.delivery_confirmed_at <= p_now - make_interval(days => v_m.espera) and o.delivery_confirmed_at > p_now - make_interval(days => v_m.espera + 14)
      order by o.delivery_confirmed_at
    loop
      if private.casa_avisar(r.customer_id, 'entregue', r.id, jsonb_build_object('livro', r.title), '/product/' || r.book_id || '?tab=avaliacoes', p_now) then v_n := v_n + 1; end if;
    end loop;
    v_conta := v_conta || jsonb_build_object('entregue', v_n);
  exception when others then raise warning 'casa_diario, entregue: %', sqlerrm;
  end;

  -- o carrinho que ficou a meio -------------------------------------------------------------
  begin
    v_n := 0;
    select * into v_m from public.mensagens_momentos m where m.id = 'carrinho';
    for r in
      select c.customer_id, c.actualizado, l.title, c.itens
      from public.carrinhos c
      cross join lateral (
        select b.title from jsonb_array_elements(c.itens) with ordinality as t(it, n) join public.stock_books b on b.id = it ->> 'livro'
        where b.active and coalesce(b.stock, 0) > 0 order by n limit 1
      ) l
      where c.actualizado <= p_now - make_interval(days => greatest(v_m.espera, 1)) and c.actualizado > p_now - make_interval(days => greatest(v_m.espera, 1) + 7)
    loop
      if private.casa_avisar(r.customer_id, 'carrinho', r.customer_id || ':' || r.actualizado::date, jsonb_build_object('livro', r.title), '/repor?carrinho=guardado', p_now) then v_n := v_n + 1; end if;
    end loop;
    delete from public.carrinhos c where c.actualizado < p_now - interval '60 days';
    v_conta := v_conta || jsonb_build_object('carrinho', v_n);
  exception when others then raise warning 'casa_diario, carrinho: %', sqlerrm;
  end;

  -- quem não compra há algum tempo --------------------------------------------------------------
  begin
    v_n := 0;
    select * into v_m from public.mensagens_momentos m where m.id = 'regresso';
    v_regra := private.casa_regra('regresso');
    for r in
      select distinct on (o.customer_id) o.customer_id, o.id, o.created
      from public.orders o where o.customer_id is not null and coalesce(o.status, '') <> 'cancelled'
      order by o.customer_id, o.created desc
    loop
      if r.created > p_now - make_interval(days => greatest(v_m.espera, 30)) or r.created <= p_now - make_interval(days => greatest(v_m.espera, 30) + 14) then continue; end if;
      v_ate := p_now + make_interval(days => (v_regra ->> 'dias')::int);
      if private.casa_avisar(r.customer_id, 'regresso', r.customer_id || ':' || r.id, jsonb_build_object('oferta',
           case when (v_regra ->> 'ligado')::boolean then 'Deixámos-lhe um vale de ' || private.kz((v_regra ->> 'valor')::numeric) || ', até ' || private.casa_dia(v_ate) || '.' else '' end),
           case when (v_regra ->> 'ligado')::boolean then '/profile?tab=casa' else '/shop?sort=newest' end, p_now) then
        v_n := v_n + 1;
        if (v_regra ->> 'ligado')::boolean then
          perform private.vale_criar(r.customer_id, (v_regra ->> 'valor')::numeric, (v_regra ->> 'minimo')::numeric, (v_regra ->> 'dias')::int, 'regresso',
            'Para voltar à leitura.', 'regresso:' || r.customer_id || ':' || r.id, null, null, false, p_now);
        end if;
      end if;
    end loop;
    v_conta := v_conta || jsonb_build_object('regresso', v_n);
  exception when others then raise warning 'casa_diario, regresso: %', sqlerrm;
  end;

  delete from public.casa_enviadas e where e.criado < p_now - interval '3 years';
  if exists (select 1 from public.customer_notifications n where n.kind = 'casa' and n.dispatched_at is null) then
    begin perform private.wake_dispatch(); exception when others then raise warning 'casa_diario, envio: %', sqlerrm; end;
  end if;
  return v_conta;
end;
$$;
revoke all on function private.casa_diario(timestamptz) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'casa-mensagens') then perform cron.unschedule('casa-mensagens'); end if;
  perform cron.schedule('casa-mensagens', '20 8 * * *', 'select private.casa_diario();');
exception when others then
  raise notice 'Não foi possível agendar as mensagens da casa (%).', sqlerrm;
end
$$;

-- ── O painel ────────────────────────────────────────────────────────────────

create or replace function private.casa_exige(p_a text, p_b text default null)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (coalesce(private.has_permission(p_a), false) or (p_b is not null and coalesce(private.has_permission(p_b), false))) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.casa_exige(text, text) from public, anon, authenticated;

create or replace function public.casa_painel()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.casa_exige('manage_marketing');
  return jsonb_build_object(
    'regras', private.casa_regras_limpas(coalesce((select c.regras from public.casa_regras c where c.id), '{}'::jsonb)),
    'momentos', (select jsonb_agg(jsonb_build_object('id', m.id, 'tipo', m.tipo, 'ligado', m.ligado, 'email', m.email, 'sms', m.sms, 'whatsapp', m.whatsapp, 'espera', m.espera,
        'titulo', m.titulo, 'texto', m.texto, 'enviadas', (select count(*) from public.casa_enviadas e where e.momento = m.id and e.criado > now() - interval '30 days')) order by m.ordem)
      from public.mensagens_momentos m),
    'vales', (select jsonb_build_object(
        'activos', count(*) filter (where v.estado = 'activo' and v.valido_ate > now()), 'activos_valor', coalesce(sum(v.valor) filter (where v.estado = 'activo' and v.valido_ate > now()), 0),
        'usados', count(*) filter (where v.estado = 'usado' and v.usado_em > now() - interval '30 days'), 'usados_valor', coalesce(sum(v.usado_valor) filter (where v.estado = 'usado' and v.usado_em > now() - interval '30 days'), 0))
      from public.vales v),
    'continuas', coalesce((select jsonb_agg(x order by x.pessoas desc, x.titulo) from (
        select c.book_id as livro, b.title as titulo, count(*) as pessoas, sum(c.quantidade) as unidades, min(c.proxima) as proxima, b.active as activo, b.stock,
               s.seguinte_id as seguinte, sb.title as seguinte_titulo
        from public.compras_continuas c join public.stock_books b on b.id = c.book_id
        left join public.edicoes_seguintes s on s.book_id = c.book_id left join public.stock_books sb on sb.id = s.seguinte_id
        group by c.book_id, b.title, b.active, b.stock, s.seguinte_id, sb.title order by count(*) desc limit 100) x), '[]'::jsonb),
    'seguidos', coalesce((select jsonb_agg(x) from (select s.tipo, s.valor, count(*) as pessoas from public.seguidos s group by s.tipo, s.valor order by count(*) desc, s.valor limit 20) x), '[]'::jsonb),
    'procurados', (select count(*) from public.livros_procurados l where l.estado = 'procura'),
    'amigos', (select jsonb_build_object('vieram', count(*), 'compraram', count(a.premiado_em)) from public.casa_amigos a)
  );
end;
$$;
revoke all on function public.casa_painel() from public, anon;
grant execute on function public.casa_painel() to authenticated;

create or replace function public.casa_regras_gravar(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v jsonb;
begin
  perform private.casa_exige('manage_marketing');
  v := private.casa_regras_limpas(coalesce((select c.regras from public.casa_regras c where c.id), '{}'::jsonb) || coalesce(p, '{}'::jsonb));
  update public.casa_regras c set regras = v, actualizado = now(), actualizado_por = auth.uid() where c.id;
  return v;
end;
$$;
revoke all on function public.casa_regras_gravar(jsonb) from public, anon;
grant execute on function public.casa_regras_gravar(jsonb) to authenticated;

-- As regras mexem em dinheiro: quem as mudou, e de quê para quê, fica no registo de segurança.
create or replace function private.audit_casa_regras()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.regras is distinct from old.regras then
    perform private.audit_write('casa_regras', 'casa', 'update', 'Regras dos vales alteradas', private.audit_diff(to_jsonb(old), to_jsonb(new), array['regras'], '{}', '{}'), true);
  end if;
  return null;
end;
$$;
revoke all on function private.audit_casa_regras() from public, anon, authenticated;
drop trigger if exists casa_regras_audit on public.casa_regras;
create trigger casa_regras_audit after update on public.casa_regras for each row execute function private.audit_casa_regras();

create or replace function public.casa_momento_gravar(p_id text, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.casa_exige('manage_marketing');
  if char_length(btrim(coalesce(p ->> 'titulo', 'x'))) not between 1 and 120 or char_length(btrim(coalesce(p ->> 'texto', 'x'))) not between 1 and 400 then
    raise exception 'O título vai até 120 letras e o texto até 400.' using errcode = '22023';
  end if;
  update public.mensagens_momentos m set
    ligado = coalesce((p ->> 'ligado')::boolean, m.ligado), email = coalesce((p ->> 'email')::boolean, m.email),
    sms = coalesce((p ->> 'sms')::boolean, m.sms), whatsapp = coalesce((p ->> 'whatsapp')::boolean, m.whatsapp),
    espera = private.casa_numero(p -> 'espera', 0, 365, m.espera)::smallint,
    titulo = coalesce(nullif(btrim(p ->> 'titulo'), ''), m.titulo), texto = coalesce(nullif(btrim(p ->> 'texto'), ''), m.texto),
    actualizado = now(), actualizado_por = auth.uid()
  where m.id = p_id;
  if not found then raise exception 'Mensagem desconhecida.' using errcode = '22023'; end if;
end;
$$;
revoke all on function public.casa_momento_gravar(text, jsonb) from public, anon;
grant execute on function public.casa_momento_gravar(text, jsonb) to authenticated;

-- Oferecer um vale: pelo email, telefone ou código do cliente.
create or replace function public.vale_oferecer(p_cliente text, p_valor numeric, p_minimo numeric, p_dias int, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q text := btrim(coalesce(p_cliente, ''));
  v_tel text := right(regexp_replace(coalesce(p_cliente, ''), '\D', '', 'g'), 9);
  v_ids uuid[];
  v_nome text;
  v_id uuid;
begin
  perform private.casa_exige('manage_marketing');
  if coalesce(p_valor, 0) not between 1 and 1000000 then raise exception 'Escreva o valor do vale, até 1 000 000 Kz.' using errcode = '22023'; end if;
  if coalesce(p_dias, 0) not between 1 and 365 then raise exception 'A validade vai de 1 a 365 dias.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Diga ao cliente porque recebe o vale.' using errcode = '22023'; end if;
  select array_agg(p.id), min(p.name) into v_ids, v_nome from public.profiles p
   where (v_q like '%@%' and lower(p.email) = lower(v_q)) or (v_q !~ '@' and upper(coalesce(p.customer_code, '')) = upper(v_q) and v_q <> '')
      or (v_q !~ '@' and char_length(v_tel) = 9 and right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 9) = v_tel);
  if v_ids is null then raise exception 'Não encontrámos essa conta. Use o email, o telefone ou o código do cliente.' using errcode = '22023'; end if;
  if cardinality(v_ids) > 1 then raise exception 'Há mais de uma conta com esse telefone: use o email.' using errcode = '22023'; end if;
  v_id := private.vale_criar(v_ids[1], p_valor, p_minimo, p_dias, 'oferta', btrim(p_motivo), null, null, auth.uid());
  perform private.audit_write('vales', v_id::text, 'insert', 'Vale oferecido: ' || private.kz(floor(p_valor)), jsonb_build_object('motivo', left(btrim(p_motivo), 200)), true);
  return jsonb_build_object('id', v_id, 'nome', coalesce(nullif(btrim(v_nome), ''), 'o cliente'));
end;
$$;
revoke all on function public.vale_oferecer(text, numeric, numeric, int, text) from public, anon;
grant execute on function public.vale_oferecer(text, numeric, numeric, int, text) to authenticated;

create or replace function public.vale_anular(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.casa_exige('manage_marketing');
  update public.vales v set estado = 'anulado' where v.id = p_id and v.estado = 'activo';
  if not found then return false; end if;
  perform private.audit_write('vales', p_id::text, 'update', 'Vale anulado', '{}'::jsonb, true);
  return true;
end;
$$;
revoke all on function public.vale_anular(uuid) from public, anon;
grant execute on function public.vale_anular(uuid) to authenticated;

create or replace function public.vales_da_casa(p_estado text default 'activo')
returns table (id uuid, nome text, email text, valor numeric, minimo numeric, origem text, motivo text, estado text, criado timestamptz, valido_ate timestamptz, usado_em timestamptz, usado_valor numeric, encomenda text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.casa_exige('manage_marketing');
  return query
  select v.id, p.name, p.email, v.valor, v.minimo, v.origem, v.motivo, case when v.estado = 'activo' and v.valido_ate <= now() then 'expirado' else v.estado end,
         v.criado, v.valido_ate, v.usado_em, v.usado_valor, o.order_number
  from public.vales v left join public.profiles p on p.id = v.customer_id left join public.orders o on o.id = v.order_id
  where p_estado = 'todos' or (p_estado = 'activo' and v.estado = 'activo' and v.valido_ate > now()) or (p_estado = 'usado' and v.estado = 'usado')
  order by v.criado desc limit 200;
end;
$$;
revoke all on function public.vales_da_casa(text) from public, anon;
grant execute on function public.vales_da_casa(text) to authenticated;

create or replace function public.edicao_seguinte_definir(p_book_id text, p_seguinte_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.casa_exige('manage_catalog', 'manage_marketing');
  if coalesce(p_seguinte_id, '') = '' then
    delete from public.edicoes_seguintes e where e.book_id = p_book_id;
    return;
  end if;
  if not exists (select 1 from public.stock_books b where b.id = p_book_id) or not exists (select 1 from public.stock_books b where b.id = p_seguinte_id) then
    raise exception 'Produto desconhecido.' using errcode = '22023';
  end if;
  -- uma volta (a edição nova apontar para a antiga) nunca acabaria
  if private.edicao_actual(p_seguinte_id) = p_book_id or p_seguinte_id = p_book_id then
    raise exception 'Essa edição já aponta para este produto.' using errcode = '22023';
  end if;
  insert into public.edicoes_seguintes (book_id, seguinte_id, criado_por) values (p_book_id, p_seguinte_id, auth.uid())
  on conflict (book_id) do update set seguinte_id = excluded.seguinte_id, criado = now(), criado_por = excluded.criado_por;
end;
$$;
revoke all on function public.edicao_seguinte_definir(text, text) from public, anon;
grant execute on function public.edicao_seguinte_definir(text, text) to authenticated;

create or replace function public.livros_procurados_lista(p_estado text default 'procura')
returns table (id uuid, titulo text, autor text, nota text, estado text, livro text, livro_titulo text, resposta text, criado timestamptz, nome text, email text, telefone text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.casa_exige('manage_orders', 'manage_marketing');
  return query
  select l.id, l.titulo, l.autor, l.nota, l.estado, l.book_id, b.title, l.resposta, l.criado, p.name, p.email, p.phone
  from public.livros_procurados l left join public.profiles p on p.id = l.customer_id left join public.stock_books b on b.id = l.book_id
  where p_estado = 'todos' or l.estado = p_estado
  order by (l.estado = 'procura') desc, case when l.estado = 'procura' then l.criado end, l.criado desc limit 200;
end;
$$;
revoke all on function public.livros_procurados_lista(text) from public, anon;
grant execute on function public.livros_procurados_lista(text) to authenticated;

create or replace function public.livro_procurado_responder(p_id uuid, p_estado text, p_book_id text default null, p_resposta text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.livros_procurados;
  v_livro text := nullif(btrim(coalesce(p_book_id, '')), '');
  v_resposta text := left(btrim(coalesce(p_resposta, '')), 400);
begin
  perform private.casa_exige('manage_orders', 'manage_marketing');
  if p_estado not in ('encontrado', 'sem') then raise exception 'Diga se o encontrámos.' using errcode = '22023'; end if;
  if v_livro is not null and not exists (select 1 from public.stock_books b where b.id = v_livro) then raise exception 'Produto desconhecido.' using errcode = '22023'; end if;
  select * into l from public.livros_procurados x where x.id = p_id for update;
  if not found then raise exception 'Pedido desconhecido.' using errcode = '22023'; end if;
  if v_resposta = '' then
    v_resposta := case p_estado when 'encontrado' then 'Encontrámos «' || l.titulo || '». Já o pode encomendar.'
      else 'Procurámos «' || l.titulo || '» e ainda não o conseguimos. Obrigado por nos dizer: ajuda-nos a escolher o que trazer.' end;
  end if;
  update public.livros_procurados x set estado = p_estado, book_id = v_livro, resposta = v_resposta, respondido_em = now(), respondido_por = auth.uid() where x.id = p_id;
  perform private.casa_avisar(l.customer_id, 'procurado', p_id || ':' || p_estado || ':' || extract(epoch from now())::bigint, jsonb_build_object('resposta', v_resposta, 'livro', l.titulo),
    case when v_livro is not null then '/product/' || v_livro else '/profile?tab=casa' end);
end;
$$;
revoke all on function public.livro_procurado_responder(uuid, text, text, text) from public, anon;
grant execute on function public.livro_procurado_responder(uuid, text, text, text) to authenticated;

-- Um pedido novo aparece no sino da equipa que trata de encomendas.
select private.check_list_add('public.staff_notifications', 'staff_notifications_kind_check', 'kind', array['livro_procurado']);
create or replace function private.livro_procurado_novo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into public.staff_notifications (staff_id, kind, title, body)
    select p.id, 'livro_procurado', left('Um cliente procura «' || new.titulo || '»', 120),
           left(coalesce(nullif('Autor: ' || nullif(new.autor, '') || '. ', ''), '') || coalesce(nullif(new.nota, '') || ' ', '') || 'Responda em Clientes, Cliente da casa.', 500)
    from public.profiles p where p.role = 'admin' or (p.role = 'manager' and p.permissions -> 'manage_orders' = 'true'::jsonb);
  exception when others then raise warning 'livro procurado: equipa por avisar (%)', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function private.livro_procurado_novo() from public, anon, authenticated;
drop trigger if exists livros_procurados_novo on public.livros_procurados;
create trigger livros_procurados_novo after insert on public.livros_procurados for each row execute function private.livro_procurado_novo();
