-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Melhorias das conversas (pedido do dono a 22/12: «Procurar onde melhorar» e «Corrija»). Segue-se a
-- 20261222200000_conversas_da_comunidade e a 20261222210000_imagens_nas_conversas.
--
-- 1. A fotografia de cada pessoa: até aqui, qualquer conta conseguia listar a pasta perfil/ e ver todas, também as de quem
--    nunca falou com ninguém. Passa a ver-se só a que está em uso, e só por quem já a encontra nas conversas: a de quem
--    participa na comunidade, a de quem conversa connosco em privado, e a de quem está nas nossas conversas da colportagem.
--    O mesmo para a imagem da sala: só a que está em uso.
-- 2. O aviso de uma resposta da livraria abre a conversa com a livraria no módulo de chat, e não o painel antigo (também os
--    avisos que já lá estão).
-- 3. Na sala dos leitores, quem recebe uma resposta à sua mensagem é avisado: um aviso até lá voltar.
-- 4. A procura encontra «capítulo» quando se escreve «capitulo».
--
-- Reverter: repor private.pode_ler_conversas_ficheiro de 20261222210000; community_chat_send, community_chat_delete e
-- community_chat_search de 20261222200000; colportagem_procurar de 20261219120000; private.notify_support_message de
-- 20261107020000; private.run_support_auto_close de 20261107050000; drop de private.can_ver_fotografia_de e private.sem_acentos.

-- ---------------------------------------------------------------------------
-- 1. Quem vê a fotografia de uma pessoa
-- ---------------------------------------------------------------------------
-- Quem tem sessão já encontra esta pessoa nas conversas? As mesmas regras das listas que mostram a fotografia:
-- community_chats_mine, community_chat_read, community_chat_people, colportagem_conversas_minhas e colportagem_mensagens_ler.
create or replace function private.can_ver_fotografia_de(p_dono uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.community_present(p_dono)
      or exists (select 1 from public.community_chats c
                 where c.kind = 'privada' and c.reader_a = least((select auth.uid()), p_dono) and c.reader_b = greatest((select auth.uid()), p_dono))
      or exists (select 1 from public.colporteurs k
                 join public.colportagem_conversas c on k.id in (c.colporteur_id, c.colportor_a, c.colportor_b)
                 where k.profile_id = p_dono and c.id in (select private.conversas_visiveis()))
      or exists (select 1 from public.colportagem_mensagens m
                 where m.autor = p_dono and m.conversa_id in (select private.conversas_visiveis()));
$$;
revoke all on function private.can_ver_fotografia_de(uuid) from public, anon, authenticated;

-- A de 20261222210000, com as pastas perfil/ e sala/ fechadas ao que se mostra.
create or replace function private.pode_ler_conversas_ficheiro(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  f text[] := storage.foldername(p_name);
begin
  if v_me is null then return false; end if;
  case f[1]
    when 'perfil' then
      -- A minha pasta inteira; a de outra pessoa, só a fotografia em uso e só a quem ela já aparece.
      return f[2] = private.minha_chave_de_leitor() or private.has_permission('manage_catalog') or exists (
        select 1 from public.profiles p
        where p.reader_key = f[2] and p.community_photo = p_name and private.can_ver_fotografia_de(p.id));
    when 'sala' then
      return private.has_permission('manage_catalog') or exists (select 1 from public.community_chats c where c.kind = 'sala' and c.photo = p_name);
    when 'grupos' then
      return exists (select 1 from public.colportagem_conversas c
                     where c.grupo_id = private.uuid_ou_nada(f[2]) and private.can_conversar(c.id) is not null);
    when 'livraria' then
      return exists (select 1 from public.support_threads t
                     where t.id = private.uuid_ou_nada(f[2]) and (t.customer_id = v_me or private.has_permission('manage_orders')));
    when 'comunidade' then
      return f[3] = private.minha_chave_de_leitor() or exists (
        select 1 from public.community_chat_messages m
        join public.community_chats c on c.id = m.chat_id
        where m.anexo ->> 'caminho' = p_name
          and ((not m.hidden and m.deleted_at is null and (c.kind = 'sala' or v_me in (c.reader_a, c.reader_b)))
               or ((m.reports_count > 0 or m.hidden) and private.has_permission('manage_catalog'))));
    else return false;
  end case;
end;
$$;
revoke all on function private.pode_ler_conversas_ficheiro(text) from public, anon;
grant execute on function private.pode_ler_conversas_ficheiro(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. O aviso da livraria abre a conversa
-- ---------------------------------------------------------------------------
-- A de 20261107020000, com o destino do aviso.
create or replace function private.notify_support_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_thread public.support_threads;
  v_label text;
begin
  select * into v_thread from public.support_threads where id = new.thread_id for update;
  if not found then return new; end if;

  if new.author_kind = 'note' then
    update public.support_threads set updated_at = new.created_at where id = new.thread_id;
    return new;
  end if;

  if new.author_kind in ('assistant', 'system') then
    update public.support_threads
    set last_message_at = new.created_at, last_sender_id = null, updated_at = new.created_at
    where id = new.thread_id;
    return new;
  end if;

  v_label := case when v_thread.ticket_number is not null then '#' || v_thread.ticket_number || ' · ' else '' end
    || v_thread.subject;

  if new.author_kind = 'customer' then
    update public.support_threads
    set last_message_at = new.created_at,
        last_sender_id = new.sender_id,
        updated_at = new.created_at,
        status = case when status in ('bot', 'closed') then status else 'open' end
    where id = new.thread_id;

    if v_thread.status in ('open', 'pending') then
      perform private.notify_staff(
        'support', private.thread_store_id(v_thread.order_id), 'support', 'Nova mensagem de cliente', v_label,
        v_thread.order_id, v_thread.id,
        case when v_thread.priority in ('high', 'urgent') then 'high' else 'normal' end,
        false, v_thread.assigned_to
      );
    end if;
    return new;
  end if;

  update public.support_threads
  set last_message_at = new.created_at,
      last_sender_id = new.sender_id,
      updated_at = new.created_at,
      status = case when status in ('bot', 'open') then 'pending' else status end,
      ticket_number = coalesce(ticket_number, nextval('public.support_ticket_number_seq')),
      escalated_at = coalesce(escalated_at, new.created_at),
      first_response_at = coalesce(first_response_at, new.created_at),
      assigned_to = coalesce(assigned_to, new.sender_id)
  where id = new.thread_id
  returning * into v_thread;

  if v_thread.customer_id is not null then
    insert into public.customer_notifications (customer_id, kind, title, body, href, thread_id, order_id)
    values (
      v_thread.customer_id, 'support', 'Resposta da equipa',
      left('#' || v_thread.ticket_number || ' · ' || v_thread.subject, 500),
      '/comunidade/mensagens/livraria-' || v_thread.id::text, v_thread.id, v_thread.order_id
    );
  end if;
  return new;
end;
$$;
revoke execute on function private.notify_support_message() from public, anon, authenticated;

-- A de 20261107050000, com o destino dos avisos.
create or replace function private.run_support_auto_close()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer;
  v_thread record;
  v_warned integer := 0;
  v_closed integer := 0;
  v_close_on text;
begin
  select auto_close_days into v_days from public.staff_ops_settings where id = 1;
  if coalesce(v_days, 0) = 0 then return jsonb_build_object('off', true); end if;

  -- 1. Aviso.
  for v_thread in
    select t.id, t.ticket_number, t.subject, t.customer_id, t.order_id
    from public.support_threads t
    where t.status = 'pending' and t.ticket_number is not null and t.auto_close_warned_at is null
      and t.last_message_at < now() - make_interval(days => greatest(v_days - 2, 1))
    limit 200
  loop
    v_close_on := to_char((now() + interval '2 days') at time zone 'Africa/Luanda', 'DD/MM');
    insert into public.support_messages (thread_id, sender_id, author_kind, body)
    values (v_thread.id, null, 'system',
      'Ainda precisa de ajuda com este pedido? Se não recebermos resposta, fechamos o pedido #'
        || v_thread.ticket_number || ' a ' || v_close_on || '. Pode responder aqui a qualquer momento.');
    update public.support_threads set auto_close_warned_at = now() where id = v_thread.id;
    if v_thread.customer_id is not null then
      insert into public.customer_notifications (customer_id, kind, title, body, href, thread_id, order_id)
      values (v_thread.customer_id, 'support', 'O seu pedido vai ser fechado',
        left('#' || v_thread.ticket_number || ' · ' || v_thread.subject || ' — sem resposta, fecha a ' || v_close_on || '.', 500),
        '/comunidade/mensagens/livraria-' || v_thread.id::text, v_thread.id, v_thread.order_id);
    end if;
    v_warned := v_warned + 1;
  end loop;

  -- 2. Fecho, 2 dias depois do aviso.
  for v_thread in
    select t.id, t.ticket_number, t.subject, t.customer_id, t.order_id
    from public.support_threads t
    where t.status = 'pending' and t.auto_close_warned_at < now() - interval '2 days'
    limit 200
  loop
    update public.support_threads
    set status = 'closed', closed_at = now(), updated_at = now()
    where id = v_thread.id;
    insert into public.support_messages (thread_id, sender_id, author_kind, body)
    values (v_thread.id, null, 'system',
      'Fechámos este pedido por não termos tido resposta. Se ainda precisar de ajuda, escreva-nos no chat: começa uma conversa nova.');
    if v_thread.customer_id is not null then
      insert into public.customer_notifications (customer_id, kind, title, body, href, thread_id, order_id)
      values (v_thread.customer_id, 'support', 'Pedido fechado',
        left('#' || v_thread.ticket_number || ' · ' || v_thread.subject || '. Diga-nos como correu o atendimento.', 500),
        '/comunidade/mensagens/livraria-' || v_thread.id::text, v_thread.id, v_thread.order_id);
    end if;
    v_closed := v_closed + 1;
  end loop;

  return jsonb_build_object('warned', v_warned, 'closed', v_closed);
end;
$$;
revoke all on function private.run_support_auto_close() from public, anon, authenticated;

-- Os que já lá estão.
update public.customer_notifications set href = '/comunidade/mensagens/livraria-' || thread_id::text
where kind = 'support' and thread_id is not null and href = '/?atendimento=1';

-- ---------------------------------------------------------------------------
-- 3. A resposta na sala avisa quem a recebe
-- ---------------------------------------------------------------------------
-- A de 20261222200000, com o aviso da resposta na sala.
create or replace function public.community_chat_send(p_chat text, p_body text, p_reply_to bigint default null, p_anexo jsonb default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  c public.community_chats;
  v_other uuid;
  v_body text := btrim(regexp_replace(regexp_replace(coalesce(p_body, ''), E'\r\n?', E'\n', 'g'), E'\n{3,}', E'\n\n', 'g'), E' \t\n');
  v_barrier text;
  v_url text;
  v_problem text;
  v_links int := 0;
  v_anexo jsonb;
  v_id bigint;
begin
  if v_me is null then raise exception 'Entre na sua conta para conversar.' using errcode = '42501'; end if;
  -- Numa privada, duas mensagens ao mesmo tempo contam uma de cada vez (as três primeiras).
  select * into c from public.community_chats where id = p_chat and kind = 'privada' for update;
  if c.id is null then select * into c from public.community_chats where id = p_chat; end if;
  v_barrier := private.community_chat_barrier(p_chat);
  if v_barrier <> '' then
    raise exception '%', case v_barrier
      when 'bloqueou' then 'Bloqueou esta pessoa. Desbloqueie-a para lhe escrever.'
      when 'desligadas' then 'Tem as mensagens privadas desligadas. Ligue-as em Perfil → Notificações para escrever.'
      when 'indisponivel' then 'Esta pessoa não está a receber mensagens.'
      when 'espera' then 'Espere pela resposta desta pessoa para continuar a escrever.'
      else 'Esta conversa já não está disponível.' end using errcode = '42501';
  end if;
  if p_anexo is not null then
    if not private.community_chat_images(c.id) then
      raise exception '%', case c.kind when 'sala' then 'Na sala, as imagens são dos Leitores da comunidade. Pode escrever à mesma.'
        else 'Pode mandar imagens depois de esta pessoa responder.' end using errcode = '42501';
    end if;
    v_anexo := private.imagem_da_conversa(p_anexo, 'comunidade/' || c.id || '/' || private.minha_chave_de_leitor());
    if not private.check_rate_limit('comunidade-imagens', v_me::text, 30, interval '1 hour') then
      raise exception 'Muitas imagens seguidas: espere um pouco.';
    end if;
  end if;
  if v_body = '' and v_anexo is null then raise exception 'Escreva a mensagem.' using errcode = '22023'; end if;
  if char_length(v_body) > 2000 then raise exception 'A mensagem passa dos 2000 caracteres.' using errcode = '22023'; end if;
  if p_reply_to is not null and not exists (
    select 1 from public.community_chat_messages m
    where m.id = p_reply_to and m.chat_id = c.id and not m.hidden and m.deleted_at is null
  ) then
    raise exception 'A mensagem a que responde já não existe.' using errcode = '22023';
  end if;
  for v_url in select distinct u from private.community_text_urls(v_body) u loop
    v_links := v_links + 1;
    v_problem := private.community_link_problem(v_url);
    if v_problem is not null then raise exception '%', v_problem using errcode = '22023'; end if;
  end loop;
  if v_links > 5 then raise exception 'No máximo 5 links por mensagem.' using errcode = '22023'; end if;
  if not private.check_rate_limit('comunidade-mensagens', v_me::text, 20, interval '1 minute') then
    raise exception 'Muitas mensagens seguidas: espere um minuto.';
  end if;

  insert into public.community_chat_messages (chat_id, user_id, body, anexo, reply_to) values (c.id, v_me, v_body, v_anexo, p_reply_to)
  returning id into v_id;
  insert into public.community_chat_reads (chat_id, user_id, read_to) values (c.id, v_me, v_id)
  on conflict (chat_id, user_id) do update set read_to = greatest(public.community_chat_reads.read_to, excluded.read_to);
  -- Os sites novos passam pelo filtro de sites perigosos, como nas publicações.
  if v_links > 0 then
    insert into private.community_host_checks (host)
    select distinct private.url_host(u) from private.community_text_urls(v_body) u where private.url_host(u) is not null
    on conflict (host) do update
      set verdict = 'pending', request_id = null, sent_at = null, attempts = 0, detail = ''
      where private.community_host_checks.verdict in ('ok', 'error')
        and private.community_host_checks.checked_at < now() - interval '30 days';
  end if;

  if c.kind = 'privada' then
    v_other := case when c.reader_a = v_me then c.reader_b else c.reader_a end;
    update public.community_chats set
      started_by = coalesce(started_by, v_me),
      opening = case when answered_at is null and coalesce(started_by, v_me) = v_me then opening + 1 else opening end,
      answered_at = case when answered_at is null and started_by <> v_me then now() else answered_at end
    where id = c.id;
    -- Um aviso por conversa até a ler, só com o nome de quem escreveu: o texto fica na conversa.
    if (select p.community_notify from public.profiles p where p.id = v_other) and not exists (
      select 1 from public.customer_notifications n
      where n.customer_id = v_other and n.read_at is null and n.kind = 'community' and n.href = '/comunidade/mensagens/' || c.id
    ) then
      insert into public.customer_notifications (customer_id, kind, title, body, href)
      values (v_other, 'community', left('Mensagem de ' || private.community_actor_name(v_me), 120),
              'Tem uma mensagem privada na comunidade.', '/comunidade/mensagens/' || c.id);
    end if;
  elsif p_reply_to is not null then
    -- Na sala, avisa-se quem recebeu a resposta: um aviso até lá voltar. Não a quem bloqueou quem escreveu.
    select m.user_id into v_other from public.community_chat_messages m where m.id = p_reply_to;
    if v_other <> v_me and (select p.community_notify from public.profiles p where p.id = v_other)
       and not private.community_has_blocked(v_other, v_me) and not exists (
      select 1 from public.customer_notifications n
      where n.customer_id = v_other and n.read_at is null and n.kind = 'community' and n.href = '/comunidade/mensagens/' || c.id
    ) then
      insert into public.customer_notifications (customer_id, kind, title, body, href)
      values (v_other, 'community', left('Resposta de ' || private.community_actor_name(v_me), 120),
              'Respondeu à sua mensagem na sala dos leitores.', '/comunidade/mensagens/' || c.id);
    end if;
  end if;
  perform private.community_chat_signal(c);
  return v_id;
end;
$$;
revoke all on function public.community_chat_send(text, text, bigint, jsonb) from public, anon;
grant execute on function public.community_chat_send(text, text, bigint, jsonb) to authenticated;

-- A de 20261222200000: o aviso de uma resposta que já não há sai também.
create or replace function public.community_chat_delete(p_message bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  m public.community_chat_messages;
  c public.community_chats;
  v_other uuid;
begin
  select * into m from public.community_chat_messages where id = p_message and user_id = v_me and deleted_at is null;
  if m.id is null then raise exception 'Esta mensagem já não existe.' using errcode = '22023'; end if;
  select * into c from public.community_chats where id = m.chat_id;
  if m.reports_count > 0 then
    update public.community_chat_messages set deleted_at = now() where id = m.id;
  else
    delete from public.community_chat_messages where id = m.id;
  end if;
  if c.kind = 'privada' then
    v_other := case when c.reader_a = v_me then c.reader_b else c.reader_a end;
    -- O aviso de uma mensagem que já não há sai também.
    delete from public.customer_notifications n
    where n.customer_id = v_other and n.read_at is null and n.kind = 'community' and n.href = '/comunidade/mensagens/' || c.id
      and not exists (
        select 1 from public.community_chat_messages x
        where x.chat_id = c.id and x.user_id = v_me and not x.hidden and x.deleted_at is null
          and x.id > coalesce((select r.read_to from public.community_chat_reads r where r.chat_id = c.id and r.user_id = v_other), 0));
  elsif m.reply_to is not null then
    -- Na sala: o aviso da resposta sai, se não houver outra por ler.
    select q.user_id into v_other from public.community_chat_messages q where q.id = m.reply_to;
    delete from public.customer_notifications n
    where n.customer_id = v_other and n.read_at is null and n.kind = 'community' and n.href = '/comunidade/mensagens/' || c.id
      and not exists (
        select 1 from public.community_chat_messages x join public.community_chat_messages q on q.id = x.reply_to
        where x.chat_id = c.id and q.user_id = v_other and x.user_id <> v_other and not x.hidden and x.deleted_at is null
          and x.id > coalesce((select r.read_to from public.community_chat_reads r where r.chat_id = c.id and r.user_id = v_other), 0));
  end if;
  perform private.community_chat_signal(c);
end;
$$;
revoke all on function public.community_chat_delete(bigint) from public, anon;
grant execute on function public.community_chat_delete(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Procurar sem acentos
-- ---------------------------------------------------------------------------
-- Só tira os acentos e as maiúsculas: os outros sinais ficam, e as posições também.
create or replace function private.sem_acentos(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(lower(coalesce(p_text, '')),
    'áàâãäåéèêëíìîïóòôõöúùûüçñýÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ', 'aaaaaaeeeeiiiiooooouuuucnyaaaaaaeeeeiiiiooooouuuucny');
$$;
revoke all on function private.sem_acentos(text) from public, anon, authenticated;

-- A de 20261222200000.
create or replace function public.community_chat_search(p_texto text, p_chat text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_text text := left(btrim(coalesce(p_texto, '')), 100);
  v_pattern text;
begin
  if v_me is null then raise exception 'Entre na sua conta para conversar.' using errcode = '42501'; end if;
  if char_length(v_text) < 2 then raise exception 'Escreva pelo menos 2 letras.' using errcode = '22023'; end if;
  v_pattern := '%' || replace(replace(replace(private.sem_acentos(v_text), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((
    select jsonb_agg(jsonb_build_object('conversa_id', x.chat_id, 'id', x.id, 'autor_nome', private.community_reader_name(x.name), 'autor_lado', x.side,
                                        'minha', x.user_id = v_me, 'corpo', left(x.body, 300), 'created', x.created, 'anexo', x.anexo is not null) order by x.id desc)
    from (
      select m.id, m.chat_id, m.user_id, m.body, m.anexo, m.created, p.name, case when p.role in ('admin', 'manager') then 'livraria' else 'leitor' end as side
      from public.community_chat_messages m
      join public.community_chats c on c.id = m.chat_id and (c.kind = 'sala' or v_me in (c.reader_a, c.reader_b))
      join public.profiles p on p.id = m.user_id
      where (p_chat is null or m.chat_id = p_chat) and not m.hidden and m.deleted_at is null
        and (private.sem_acentos(m.body) like v_pattern or private.sem_acentos(p.name) like v_pattern)
        and (c.kind = 'privada' or not private.community_has_blocked(v_me, m.user_id))
      order by m.id desc limit 40
    ) x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.community_chat_search(text, text) from public, anon;
grant execute on function public.community_chat_search(text, text) to authenticated;

-- A de 20261219120000.
create or replace function public.colportagem_procurar(p_texto text, p_conversa uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_texto text := btrim(coalesce(p_texto, ''));
  v_padrao text;
begin
  if private.meu_colportor() is null and not private.can_manage_colporteurs() and cardinality(private.missoes_do_utilizador()) = 0 then
    raise exception 'Só para colportores e para a equipa da colportagem.' using errcode = '42501';
  end if;
  if char_length(v_texto) < 2 then raise exception 'Escreva pelo menos 2 letras.' using errcode = '22023'; end if;
  if char_length(v_texto) > 100 then v_texto := left(v_texto, 100); end if;
  v_padrao := '%' || replace(replace(replace(private.sem_acentos(v_texto), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((
    select jsonb_agg(jsonb_build_object('conversa_id', m.conversa_id, 'id', m.id, 'autor_nome', m.autor_nome, 'autor_lado', m.autor_lado,
                                        'minha', m.autor = auth.uid(), 'corpo', left(m.corpo, 300), 'created', m.created,
                                        'anexo', m.anexo is not null) order by m.id desc)
      from (select * from public.colportagem_mensagens x
             where x.conversa_id in (select private.conversas_visiveis())
               and (p_conversa is null or x.conversa_id = p_conversa)
               and (private.sem_acentos(x.corpo) like v_padrao or private.sem_acentos(x.autor_nome) like v_padrao)
             order by x.id desc limit 40) m
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.colportagem_procurar(text, uuid) from public, anon;
grant execute on function public.colportagem_procurar(text, uuid) to authenticated;
