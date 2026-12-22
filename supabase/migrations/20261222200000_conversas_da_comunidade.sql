-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Conversar na comunidade (pedido do dono a 22/12: ao tocar em «Escrever», escolher entre conversar e escrever uma
-- publicação; conversar com todos os leitores, numa sala aberta, ou com um leitor, em privado; «manter o mesmo módulo de
-- chat do Android e ligar com este»).
--
-- O ecrã é o das conversas da colportagem (components/colportagem/ConversasColportagem.jsx), o que a app já tinha: por isso
-- community_chats_mine, community_chat_read e community_chat_search devolvem os mesmos campos de
-- colportagem_conversas_minhas, colportagem_mensagens_ler e colportagem_procurar (20261219120000), e as conversas das duas
-- partes aparecem na mesma lista. Os ids daqui são «sala» e «leitor-…»; os da colportagem são uuid: não se confundem.
--
-- 1. community_chats: as conversas. Uma linha fixa é a sala dos leitores (id «sala»); as outras são privadas, uma por par
--    de leitores. community_chat_messages, community_chat_reads (até onde cada um leu) e community_chat_reports.
--    As quatro tabelas não se lêem nem se escrevem pela API: só pelas funções community_chat_*.
-- 2. A sala: lê e escreve quem tem conta, como nas respostas. Vale o mesmo que nas publicações: os links passam pelas
--    regras da comunidade, à terceira denúncia a mensagem fica oculta até a equipa decidir, e quem se bloqueou não se vê.
-- 3. As privadas são só dos dois. Para ninguém ser incomodado:
--    * começar uma conversa é dos Leitores, dos colportores activos e da equipa; responder é de todos;
--    * só se escreve a quem já aparece na comunidade (publicou, respondeu ou falou na sala): os outros nomes não se mostram;
--    * quem começa envia até 3 mensagens e espera pela resposta;
--    * quem bloqueou, ou desligou as mensagens (profiles.community_messages), não as recebe, e quem escreve não sabe qual foi;
--    * a equipa não lê conversas privadas: vê só a mensagem que um dos dois denunciar.
-- 4. Cada mensagem privada manda um sinal (sem dados) à outra conta e um aviso no sino, um por conversa até a ler. O aviso
--    diz quem escreveu e nunca o quê. O push sai com os outros avisos da comunidade.
-- 5. Imagens (pedido do dono a 22/12: «permitir colocar foto nos ícones das conversas, e imagens»): cada pessoa pode pôr a sua
--    fotografia nas conversas (profiles.community_photo; a da conta e a da Google nunca se mostram), a equipa a da sala, e
--    todos mandam imagens, menos dois casos: uma conta nova na sala, e numa privada antes de a outra pessoa responder.
--    Os ficheiros estão no balde privado «conversas» (20261222210000_imagens_nas_conversas).
-- 6. Apagar: o autor apaga a sua mensagem para todos. Se já foi denunciada, sai da vista de todos mas a equipa ainda a vê
--    até decidir. Apagar a conta apaga as mensagens dela e as conversas privadas em que estava.
--
-- Reverter: drop das funções public.community_chat*, private.community_chat_* e private.community_has_blocked,
-- private.community_present, private.community_reader_name, private.imagem_da_conversa, private.minha_chave_de_leitor, public.community_room_photo,
-- public.community_photo_remove; drop das tabelas community_chat_reports, community_chat_reads, community_chat_messages e
-- community_chats; drop das colunas profiles.community_messages e profiles.community_photo; repor private.community_hide_blocked_domain de
-- 20261106220000_comunidade_links_seguros.

-- ---------------------------------------------------------------------------
-- 1. As tabelas
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists community_messages boolean not null default true;
comment on column public.profiles.community_messages is
  'Aceita mensagens privadas de outros leitores da comunidade. Desligado, ninguém lhe escreve em privado, e a própria pessoa também não.';

-- Só um ficheiro da própria pessoa: a pasta é a da sua chave pública de leitor, para o endereço não dizer qual é a conta.
alter table public.profiles add column if not exists community_photo text not null default '';
alter table public.profiles drop constraint if exists profiles_community_photo_check;
alter table public.profiles add constraint profiles_community_photo_check
  check (community_photo = '' or (community_photo ~ '^perfil/[^/]+/foto-[a-z0-9-]+\.jpg$' and split_part(community_photo, '/', 2) = reader_key));
comment on column public.profiles.community_photo is
  'A fotografia que a pessoa pôs nas conversas (balde «conversas», perfil/<reader_key>/…). Vazia por omissão; não é a da conta.';

create table if not exists public.community_chats (
  id text primary key default 'leitor-' || public.gen_record_id(),
  kind text not null,
  reader_a uuid references public.profiles (id) on delete cascade,
  reader_b uuid references public.profiles (id) on delete cascade,
  -- Quem escreveu primeiro, quantas mensagens enviou até ter resposta, e quando a teve.
  started_by uuid,
  opening int not null default 0,
  answered_at timestamptz,
  -- A imagem da sala, posta pela equipa. Nas privadas vê-se a de cada pessoa.
  photo text not null default '',
  created timestamptz not null default now(),
  constraint community_chats_photo check (photo = '' or (kind = 'sala' and photo ~ '^sala/foto-[a-z0-9-]+\.jpg$')),
  constraint community_chats_kind check (kind in ('sala', 'privada')),
  constraint community_chats_readers check (
    (kind = 'sala' and reader_a is null and reader_b is null)
    or (kind = 'privada' and reader_a is not null and reader_b is not null and reader_a < reader_b)
  ),
  constraint community_chats_started_by check (started_by is null or started_by in (reader_a, reader_b))
);
create unique index if not exists community_chats_pair_key on public.community_chats (reader_a, reader_b);
create index if not exists community_chats_reader_b_idx on public.community_chats (reader_b);
create unique index if not exists community_chats_one_room on public.community_chats (kind) where kind = 'sala';
comment on table public.community_chats is
  'As conversas da comunidade: a sala dos leitores (id «sala») e as privadas, uma por par de leitores. Só pelas funções community_chat_*.';
insert into public.community_chats (id, kind) values ('sala', 'sala') on conflict do nothing;

create table if not exists public.community_chat_messages (
  id bigint generated always as identity primary key,
  chat_id text not null references public.community_chats (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null,
  -- Uma imagem: {caminho, largura, altura}; o caminho é comunidade/<conversa>/<chave de leitor de quem enviou>/<ficheiro>.
  anexo jsonb,
  reply_to bigint references public.community_chat_messages (id) on delete set null,
  reports_count int not null default 0,
  hidden boolean not null default false,
  moderation_note text not null default '',
  -- Só nas que foram denunciadas e que o autor apagou depois: ninguém as vê, menos a equipa, até decidir.
  deleted_at timestamptz,
  created timestamptz not null default now(),
  constraint community_chat_messages_body check (char_length(body) <= 2000 and (char_length(btrim(body)) >= 1 or anexo is not null)),
  constraint community_chat_messages_anexo check (anexo is null or (jsonb_typeof(anexo) = 'object' and coalesce(anexo ->> 'caminho', '') like 'comunidade/%')),
  constraint community_chat_messages_note check (char_length(moderation_note) <= 200)
);
create index if not exists community_chat_messages_chat_idx on public.community_chat_messages (chat_id, id desc);
create index if not exists community_chat_messages_user_idx on public.community_chat_messages (user_id, created desc);
create index if not exists community_chat_messages_reply_idx on public.community_chat_messages (reply_to) where reply_to is not null;
create index if not exists community_chat_messages_anexo_idx on public.community_chat_messages ((anexo ->> 'caminho')) where anexo is not null;
create index if not exists community_chat_messages_queue_idx on public.community_chat_messages (id desc) where reports_count > 0 or hidden;

create table if not exists public.community_chat_reads (
  chat_id text not null references public.community_chats (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_to bigint not null default 0,
  primary key (chat_id, user_id)
);
create index if not exists community_chat_reads_user_idx on public.community_chat_reads (user_id);

create table if not exists public.community_chat_reports (
  message_id bigint not null references public.community_chat_messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null default '',
  created timestamptz not null default now(),
  primary key (message_id, user_id),
  constraint community_chat_reports_reason check (char_length(reason) <= 300)
);
create index if not exists community_chat_reports_user_idx on public.community_chat_reports (user_id);

-- Só pelas funções.
alter table public.community_chats enable row level security;
alter table public.community_chat_messages enable row level security;
alter table public.community_chat_reads enable row level security;
alter table public.community_chat_reports enable row level security;
revoke all on public.community_chats, public.community_chat_messages, public.community_chat_reads, public.community_chat_reports
  from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Quem fala com quem
-- ---------------------------------------------------------------------------
-- `p_who` bloqueou `p_whom` na comunidade?
create or replace function private.community_has_blocked(p_who uuid, p_whom uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.community_blocks b
    join public.profiles p on p.reader_key = b.blocked_key
    where b.user_id = p_who and p.id = p_whom
  );
$$;
revoke all on function private.community_has_blocked(uuid, uuid) from public, anon, authenticated;

-- O nome de um leitor como aparece na comunidade (o das publicações).
create or replace function private.community_reader_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(coalesce(nullif(btrim(p_name), ''), 'Leitor'), 100);
$$;
revoke all on function private.community_reader_name(text) from public, anon, authenticated;

-- A chave pública de quem tem sessão: é o nome das suas pastas no balde das imagens, para um endereço nunca dizer qual é a conta.
create or replace function private.minha_chave_de_leitor()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.reader_key from public.profiles p where p.id = (select auth.uid());
$$;
revoke all on function private.minha_chave_de_leitor() from public, anon, authenticated;

-- Já aparece na comunidade: publicou, respondeu ou falou na sala. Só o nome destes é que já é público.
create or replace function private.community_present(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.community_posts c where c.user_id = p_user and not c.hidden)
      or exists (select 1 from public.community_chat_messages m
                 where m.user_id = p_user and m.chat_id = 'sala' and not m.hidden and m.deleted_at is null);
$$;
revoke all on function private.community_present(uuid) from public, anon, authenticated;

-- O que impede quem tem sessão de escrever nesta conversa: '' (nada), 'sem-acesso', 'bloqueou' (bloqueou a outra pessoa),
-- 'desligadas' (tem as suas mensagens desligadas), 'indisponivel' (a outra pessoa não as recebe) ou 'espera' (já enviou as
-- três primeiras e ainda não teve resposta).
create or replace function private.community_chat_barrier(p_chat text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c public.community_chats;
  v_me uuid := auth.uid();
  v_other uuid;
begin
  select * into c from public.community_chats where id = p_chat;
  if v_me is null or c.id is null then return 'sem-acesso'; end if;
  if c.kind = 'sala' then return ''; end if;
  v_other := case v_me when c.reader_a then c.reader_b when c.reader_b then c.reader_a end;
  if v_other is null then return 'sem-acesso'; end if;
  if private.community_has_blocked(v_me, v_other) then return 'bloqueou'; end if;
  if not (select p.community_messages from public.profiles p where p.id = v_me) then return 'desligadas'; end if;
  if private.community_has_blocked(v_other, v_me)
     or not (select p.community_messages from public.profiles p where p.id = v_other) then
    return 'indisponivel';
  end if;
  if c.answered_at is null and c.started_by = v_me and c.opening >= 3 and not private.is_staff() then return 'espera'; end if;
  return '';
end;
$$;
revoke all on function private.community_chat_barrier(text) from public, anon, authenticated;

-- Quem tem sessão pode mandar imagens nesta conversa? Na sala, os Leitores, os colportores activos e a equipa; numa privada,
-- depois de a outra pessoa ter respondido (ninguém recebe uma imagem de quem não conhece). A equipa pode sempre.
create or replace function private.community_chat_images(p_chat text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.community_chat_barrier(p_chat) = '' and exists (
    select 1 from public.community_chats c
    where c.id = p_chat and (
      private.is_staff()
      or (c.kind = 'privada' and c.answered_at is not null)
      or (c.kind = 'sala' and (private.meu_colportor() is not null
                               or (select p.reader_level from public.profiles p where p.id = (select auth.uid())) <> 'novo'))
    ));
$$;
revoke all on function private.community_chat_images(text) from public, anon, authenticated;

-- O sinal de uma conversa: à outra conta e aos outros aparelhos de quem escreve; na sala, no canal público, sem dados.
create or replace function private.community_chat_signal(p_chat public.community_chats, p_payload jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_chat.kind = 'sala' then
    perform private.realtime_signal('comunidade', 'sala', '{}'::jsonb, false);
    return;
  end if;
  perform private.realtime_signal('conta:' || p_chat.reader_a::text, 'conversas', jsonb_build_object('chat', p_chat.id) || p_payload);
  perform private.realtime_signal('conta:' || p_chat.reader_b::text, 'conversas', jsonb_build_object('chat', p_chat.id) || p_payload);
end;
$$;
revoke all on function private.community_chat_signal(public.community_chats, jsonb) from public, anon, authenticated;

-- Uma conversa apagada (a conta de um dos dois saiu) leva os avisos que apontavam para ela.
create or replace function private.community_chat_drop_notices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.customer_notifications n where n.kind = 'community' and n.href = '/comunidade/mensagens/' || old.id;
  return null;
end;
$$;
revoke all on function private.community_chat_drop_notices() from public, anon, authenticated;
drop trigger if exists community_chats_drop_notices on public.community_chats;
create trigger community_chats_drop_notices
  after delete on public.community_chats
  for each row execute function private.community_chat_drop_notices();

-- ---------------------------------------------------------------------------
-- 3. Ler
-- ---------------------------------------------------------------------------
-- As conversas de quem tem sessão, com os campos de colportagem_conversas_minhas: a sala, e as privadas que já têm
-- mensagens. `p_open`: a conversa que está aberta vem também, mesmo ainda vazia (acabou de se escolher o leitor). A mais:
-- `chave` (a chave pública do outro leitor), `equipa` (é da livraria), `barreira` (o que impede de escrever), `foto` (a do
-- ícone), `pode_foto` (quem lê pode mudá-la) e `imagens` (pode mandar imagens). `nao_lidas` conta até 100; na sala, só depois
-- de a pessoa lá ter entrado uma vez.
create or replace function public.community_chats_mine(p_open text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_blocked uuid[];
begin
  if v_me is null then raise exception 'Entre na sua conta para conversar.' using errcode = '42501'; end if;
  v_blocked := array(select p.id from public.community_blocks b join public.profiles p on p.reader_key = b.blocked_key where b.user_id = v_me);
  return coalesce((
    select jsonb_agg(x.item order by x.room desc, x.at desc)
    from (
      select c.kind = 'sala' as room, coalesce(l.created, c.created) as at,
        jsonb_build_object(
          'id', c.id, 'tipo', case c.kind when 'sala' then 'sala' else 'leitor' end,
          'titulo', case when c.kind = 'sala' then 'Sala dos leitores' else private.community_reader_name(p.name) end,
          'chave', p.reader_key,
          'equipa', coalesce(p.role in ('admin', 'manager'), false),
          'barreira', case when c.kind = 'sala' then '' else private.community_chat_barrier(c.id) end,
          'foto', case when c.kind = 'sala' then c.photo else p.community_photo end,
          'pode_foto', c.kind = 'sala' and private.has_permission('manage_catalog'),
          'imagens', private.community_chat_images(c.id),
          'created', c.created, 'ultima_em', l.created,
          'ultima', case when l.id is not null then jsonb_build_object(
            'autor', private.community_reader_name(lp.name), 'lado', case when lp.role in ('admin', 'manager') then 'livraria' else 'leitor' end,
            'minha', l.user_id = v_me, 'anexo', l.anexo is not null,
            'corpo', case when btrim(l.body) = '' then 'Fotografia' else left(l.body, 140) end) end,
          'nao_lidas', case
            when (c.kind = 'sala' and r.read_to is null) or p.id = any (v_blocked) then 0
            else (select count(*) from (
              select 1 from public.community_chat_messages m
              where m.chat_id = c.id and m.id > coalesce(r.read_to, 0) and m.user_id <> v_me
                and not m.hidden and m.deleted_at is null and m.user_id <> all (v_blocked)
              limit 100) u) end
        ) as item
      from public.community_chats c
      left join public.profiles p on c.kind = 'privada' and p.id = case when c.reader_a = v_me then c.reader_b else c.reader_a end
      left join public.community_chat_reads r on r.chat_id = c.id and r.user_id = v_me
      left join lateral (
        select m.id, m.user_id, m.body, m.anexo, m.created from public.community_chat_messages m
        where m.chat_id = c.id and not m.hidden and m.deleted_at is null
          and (c.kind = 'privada' or m.user_id <> all (v_blocked))
        order by m.id desc limit 1
      ) l on true
      left join public.profiles lp on lp.id = l.user_id
      where c.kind = 'sala' or (v_me in (c.reader_a, c.reader_b) and (l.id is not null or c.id = p_open))
    ) x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.community_chats_mine(text) from public, anon;
grant execute on function public.community_chats_mine(text) to authenticated;

-- Quantas mensagens privadas tem por ler (o número no botão «Mensagens»).
create or replace function public.community_chat_unread()
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.community_chats c
  join public.community_chat_messages m on m.chat_id = c.id
  left join public.community_chat_reads r on r.chat_id = c.id and r.user_id = (select auth.uid())
  where c.kind = 'privada' and (select auth.uid()) in (c.reader_a, c.reader_b)
    and m.user_id <> (select auth.uid()) and m.id > coalesce(r.read_to, 0)
    and not m.hidden and m.deleted_at is null
    and not private.community_has_blocked((select auth.uid()), m.user_id);
$$;
revoke all on function public.community_chat_unread() from public, anon;
grant execute on function public.community_chat_unread() to authenticated;

-- As mensagens de uma conversa (as últimas, ou as anteriores a `p_before`), da mais antiga para a mais recente, com os campos
-- de colportagem_mensagens_ler; `autor_chave` é a chave pública de quem escreveu. Abrir marca-a como lida. `vistas` diz se a
-- outra pessoa já leu a minha (só nas privadas) e `nova` se chegou depois da última vez que a abri.
create or replace function public.community_chat_read(p_chat text, p_before bigint default null, p_limit int default 60)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  c public.community_chats;
  v_other uuid;
  v_blocked uuid[] := '{}';
  v_read bigint;
  v_other_read bigint := 0;
  v_rows jsonb;
  v_max bigint;
  v_news boolean;
begin
  if v_me is null then raise exception 'Entre na sua conta para conversar.' using errcode = '42501'; end if;
  select * into c from public.community_chats where id = p_chat;
  if c.id is null or (c.kind = 'privada' and v_me not in (c.reader_a, c.reader_b)) then
    raise exception 'Esta conversa já não está disponível.' using errcode = '42501';
  end if;
  select r.read_to into v_read from public.community_chat_reads r where r.chat_id = c.id and r.user_id = v_me;
  if c.kind = 'sala' then
    v_blocked := array(select p.id from public.community_blocks b join public.profiles p on p.reader_key = b.blocked_key where b.user_id = v_me);
  else
    v_other := case when c.reader_a = v_me then c.reader_b else c.reader_a end;
    v_other_read := coalesce((select r.read_to from public.community_chat_reads r where r.chat_id = c.id and r.user_id = v_other), 0);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'minha', s.user_id = v_me, 'corpo', s.body, 'created', s.created, 'anexo', s.anexo,
           'autor_nome', private.community_reader_name(p.name), 'autor_chave', p.reader_key, 'autor_foto', p.community_photo,
           'autor_lado', case when p.role in ('admin', 'manager') then 'livraria' else 'leitor' end,
           'responde', (select jsonb_build_object('id', q.id, 'autor_nome', private.community_reader_name(qp.name), 'corpo', left(q.body, 140), 'anexo', q.anexo is not null)
                        from public.community_chat_messages q join public.profiles qp on qp.id = q.user_id
                        where q.id = s.reply_to and not q.hidden and q.deleted_at is null and q.user_id <> all (v_blocked)),
           'vistas', case when c.kind = 'privada' and s.user_id = v_me then case when v_other_read >= s.id then 1 else 0 end end,
           'nova', s.user_id <> v_me and s.id > coalesce(v_read, case when c.kind = 'sala' then s.id else 0 end)
         ) order by s.id), '[]'::jsonb),
         max(s.id), coalesce(bool_or(s.user_id <> v_me and s.id > coalesce(v_read, 0)), false)
    into v_rows, v_max, v_news
  from (
    select m.* from public.community_chat_messages m
    where m.chat_id = c.id and not m.hidden and m.deleted_at is null and m.user_id <> all (v_blocked)
      and (p_before is null or m.id < p_before)
    order by m.id desc limit least(greatest(coalesce(p_limit, 60), 1), 200)
  ) s
  join public.profiles p on p.id = s.user_id;

  if p_before is null then
    update public.customer_notifications n set read_at = now()
    where n.customer_id = v_me and n.read_at is null and n.kind = 'community' and n.href = '/comunidade/mensagens/' || c.id;
    if coalesce(v_max, 0) > coalesce(v_read, -1) then
      insert into public.community_chat_reads (chat_id, user_id, read_to) values (c.id, v_me, coalesce(v_max, 0))
      on conflict (chat_id, user_id) do update set read_to = greatest(public.community_chat_reads.read_to, excluded.read_to);
    end if;
    -- «Vista»: quem escreveu o que acabei de ler fica a saber.
    if c.kind = 'privada' and v_news then perform private.community_chat_signal(c, '{"visto": true}'::jsonb); end if;
  end if;
  return v_rows;
end;
$$;
revoke all on function public.community_chat_read(text, bigint, int) from public, anon;
grant execute on function public.community_chat_read(text, bigint, int) to authenticated;

-- Procurar na sala e nas minhas conversas privadas (ou só numa): as últimas 40 mensagens com o texto, com os campos de
-- colportagem_procurar.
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
  v_pattern := '%' || replace(replace(replace(v_text, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((
    select jsonb_agg(jsonb_build_object('conversa_id', x.chat_id, 'id', x.id, 'autor_nome', private.community_reader_name(x.name), 'autor_lado', x.side,
                                        'minha', x.user_id = v_me, 'corpo', left(x.body, 300), 'created', x.created, 'anexo', x.anexo is not null) order by x.id desc)
    from (
      select m.id, m.chat_id, m.user_id, m.body, m.anexo, m.created, p.name, case when p.role in ('admin', 'manager') then 'livraria' else 'leitor' end as side
      from public.community_chat_messages m
      join public.community_chats c on c.id = m.chat_id and (c.kind = 'sala' or v_me in (c.reader_a, c.reader_b))
      join public.profiles p on p.id = m.user_id
      where (p_chat is null or m.chat_id = p_chat) and not m.hidden and m.deleted_at is null
        and (m.body ilike v_pattern or p.name ilike v_pattern)
        and (c.kind = 'privada' or not private.community_has_blocked(v_me, m.user_id))
      order by m.id desc limit 40
    ) x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.community_chat_search(text, text) from public, anon;
grant execute on function public.community_chat_search(text, text) to authenticated;

-- Os leitores a quem se pode escrever: os que já aparecem na comunidade, aceitam mensagens e não se bloquearam. Sem
-- pesquisa, os que participaram há menos tempo.
create or replace function public.community_chat_people(p_query text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_query text := private.texto_de_busca(left(coalesce(p_query, ''), 80));
begin
  if v_me is null then raise exception 'Entre na sua conta para conversar.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('key', x.reader_key, 'name', x.name, 'staff', x.staff, 'level', x.level, 'photo', x.photo) order by x.at desc, x.name)
    from (
      select p.reader_key, private.community_reader_name(p.name) as name,
             p.role in ('admin', 'manager') as staff, nullif(p.reader_level, 'novo') as level, p.community_photo as photo, a.at
      from (
        select s.user_id, max(s.created) as at from (
          select c.user_id, c.created from public.community_posts c where not c.hidden
          union all
          select m.user_id, m.created from public.community_chat_messages m where m.chat_id = 'sala' and not m.hidden and m.deleted_at is null
        ) s group by s.user_id
      ) a
      join public.profiles p on p.id = a.user_id
      where p.id <> v_me and p.community_messages
        and (v_query = '' or private.texto_de_busca(p.name) like '%' || v_query || '%')
        and not private.community_has_blocked(v_me, p.id) and not private.community_has_blocked(p.id, v_me)
      order by a.at desc
      limit 30
    ) x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.community_chat_people(text) from public, anon;
grant execute on function public.community_chat_people(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Escrever
-- ---------------------------------------------------------------------------
-- A imagem que acompanha uma mensagem, já carregada no balde «conversas» na pasta `p_pasta` (a conversa e quem envia): fica só
-- o que se mostra. Recusa um caminho de outra pessoa, de outra conversa, ou que não existe.
create or replace function private.imagem_da_conversa(p_anexo jsonb, p_pasta text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caminho text := p_anexo ->> 'caminho';
begin
  if v_caminho is null or char_length(v_caminho) > 300 or not starts_with(v_caminho, p_pasta || '/')
     or substr(v_caminho, char_length(p_pasta) + 2) !~ '^foto-[a-z0-9-]+\.jpg$'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'conversas' and o.name = v_caminho) then
    raise exception 'Esta imagem não chegou bem. Escolha-a outra vez.' using errcode = '22023';
  end if;
  return jsonb_build_object('caminho', v_caminho,
    'largura', case when p_anexo ->> 'largura' ~ '^[0-9]{1,5}$' then (p_anexo ->> 'largura')::int end,
    'altura', case when p_anexo ->> 'altura' ~ '^[0-9]{1,5}$' then (p_anexo ->> 'altura')::int end);
end;
$$;
revoke all on function private.imagem_da_conversa(jsonb, text) from public, anon, authenticated;

-- A conversa privada com o leitor desta chave pública. Cria-a se ainda não existir.
create or replace function public.community_chat_open(p_key text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_other uuid;
  v_id text;
begin
  if v_me is null then raise exception 'Entre na sua conta para conversar.' using errcode = '42501'; end if;
  select p.id into v_other from public.profiles p where p.reader_key = btrim(coalesce(p_key, ''));
  if v_other is null then raise exception 'Este leitor já não está na comunidade.' using errcode = '22023'; end if;
  if v_other = v_me then raise exception 'Esta é a sua própria conta.' using errcode = '22023'; end if;
  select c.id into v_id from public.community_chats c
  where c.reader_a = least(v_me, v_other) and c.reader_b = greatest(v_me, v_other);
  if v_id is not null then return v_id; end if;

  if not private.is_staff() and private.meu_colportor() is null
     and (select p.reader_level from public.profiles p where p.id = v_me) = 'novo' then
    raise exception 'Começar uma conversa privada é para os Leitores da comunidade: entra ao comprar o primeiro livro, ou ao fim de algum tempo a participar. Até lá, pode falar na sala e responder a quem lhe escrever.'
      using errcode = '42501';
  end if;
  if private.community_has_blocked(v_me, v_other) then
    raise exception 'Bloqueou esta pessoa. Para lhe escrever, desbloqueie-a em Perfil → Segurança e privacidade.' using errcode = '42501';
  end if;
  if not (select p.community_messages from public.profiles p where p.id = v_me) then
    raise exception 'Tem as mensagens privadas desligadas. Ligue-as em Perfil → Notificações para escrever.' using errcode = '42501';
  end if;
  if not private.community_present(v_other) or private.community_has_blocked(v_other, v_me)
     or not (select p.community_messages from public.profiles p where p.id = v_other) then
    raise exception 'Esta pessoa não está a receber mensagens.' using errcode = '42501';
  end if;
  if not private.check_rate_limit('comunidade-conversas', v_me::text, 15, interval '1 day') then
    raise exception 'Já começou muitas conversas hoje. Continue amanhã.';
  end if;
  insert into public.community_chats (kind, reader_a, reader_b) values ('privada', least(v_me, v_other), greatest(v_me, v_other))
  on conflict do nothing returning id into v_id;
  if v_id is null then
    select c.id into v_id from public.community_chats c
    where c.reader_a = least(v_me, v_other) and c.reader_b = greatest(v_me, v_other);
  end if;
  return v_id;
end;
$$;
revoke all on function public.community_chat_open(text) from public, anon;
grant execute on function public.community_chat_open(text) to authenticated;

-- Envia uma mensagem, com a resposta a outra (`p_reply_to`) e uma imagem já carregada (`p_anexo`: {caminho, largura, altura})
-- se for o caso. Devolve o número dela.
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
  end if;
  perform private.community_chat_signal(c);
  return v_id;
end;
$$;
revoke all on function public.community_chat_send(text, text, bigint, jsonb) from public, anon;
grant execute on function public.community_chat_send(text, text, bigint, jsonb) to authenticated;

-- Apagar a minha mensagem, para todos.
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
  end if;
  perform private.community_chat_signal(c);
end;
$$;
revoke all on function public.community_chat_delete(bigint) from public, anon;
grant execute on function public.community_chat_delete(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Denunciar e moderar
-- ---------------------------------------------------------------------------
-- Uma denúncia por pessoa. Na sala, à terceira a mensagem fica oculta até a equipa decidir; numa privada, a denúncia mostra
-- essa mensagem (e só essa) à equipa.
create or replace function public.community_chat_report(p_message bigint, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  m public.community_chat_messages;
  c public.community_chats;
  v_n int;
begin
  if v_me is null then raise exception 'Entre na sua conta para denunciar.' using errcode = '42501'; end if;
  select * into m from public.community_chat_messages where id = p_message and not hidden and deleted_at is null;
  select * into c from public.community_chats where id = m.chat_id;
  if m.id is null or (c.kind = 'privada' and v_me not in (c.reader_a, c.reader_b)) then
    raise exception 'Esta mensagem já não existe.' using errcode = '22023';
  end if;
  if m.user_id = v_me then raise exception 'Esta mensagem é sua: pode apagá-la.' using errcode = '22023'; end if;
  insert into public.community_chat_reports (message_id, user_id, reason) values (m.id, v_me, left(btrim(coalesce(p_reason, '')), 300))
  on conflict do nothing;
  select count(*) into v_n from public.community_chat_reports where message_id = m.id;
  update public.community_chat_messages set reports_count = v_n, hidden = hidden or (c.kind = 'sala' and v_n >= 3) where id = m.id;
  if c.kind = 'sala' and v_n >= 3 then perform private.community_chat_signal(c); end if;
end;
$$;
revoke all on function public.community_chat_report(bigint, text) from public, anon;
grant execute on function public.community_chat_report(bigint, text) to authenticated;

-- As mensagens denunciadas, e as ocultas da sala, para quem gere a comunidade. De uma conversa privada vem só a mensagem
-- denunciada, com quem a escreveu e a quem.
create or replace function public.community_chat_queue()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('manage_catalog') then
    raise exception 'Só para quem gere a comunidade.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(x.item order by x.reports desc, x.id desc)
    from (
      select m.id, m.reports_count as reports, jsonb_build_object(
        'id', m.id, 'kind', c.kind, 'body', m.body, 'anexo', m.anexo, 'created', m.created,
        'name', private.community_actor_name(m.user_id), 'key', p.reader_key, 'photo', p.community_photo,
        'to', case when c.kind = 'privada' then
                private.community_actor_name(case when c.reader_a = m.user_id then c.reader_b else c.reader_a end) end,
        'reports', m.reports_count, 'hidden', m.hidden, 'deleted', m.deleted_at is not null, 'note', m.moderation_note,
        'reasons', coalesce((select jsonb_agg(distinct r.reason) from public.community_chat_reports r where r.message_id = m.id and r.reason <> ''), '[]'::jsonb)
      ) as item
      from public.community_chat_messages m
      join public.community_chats c on c.id = m.chat_id
      join public.profiles p on p.id = m.user_id
      where m.reports_count > 0 or (m.hidden and c.kind = 'sala')
      order by m.reports_count desc, m.id desc
      limit 200
    ) x
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.community_chat_queue() from public, anon;
grant execute on function public.community_chat_queue() to authenticated;

-- A decisão da equipa: 'mostrar' (e limpar as denúncias), 'ocultar' ou 'apagar'. Numa privada, só sobre o que foi denunciado.
create or replace function public.community_chat_moderate(p_message bigint, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.community_chat_messages;
  c public.community_chats;
begin
  if not private.has_permission('manage_catalog') then
    raise exception 'Só para quem gere a comunidade.' using errcode = '42501';
  end if;
  select * into m from public.community_chat_messages where id = p_message;
  select * into c from public.community_chats where id = m.chat_id;
  if m.id is null or (c.kind = 'privada' and m.reports_count = 0) then
    raise exception 'Esta mensagem já não existe.' using errcode = '22023';
  end if;
  if p_action = 'mostrar' then
    if m.deleted_at is not null then
      raise exception 'O autor já apagou esta mensagem: não volta a aparecer.' using errcode = '22023';
    end if;
    delete from public.community_chat_reports where message_id = m.id;
    update public.community_chat_messages set hidden = false, reports_count = 0, moderation_note = '' where id = m.id;
  elsif p_action = 'ocultar' then
    update public.community_chat_messages set hidden = true, moderation_note = 'Ocultada pela equipa' where id = m.id;
  elsif p_action = 'apagar' then
    delete from public.community_chat_messages where id = m.id;
  else
    raise exception 'Acção desconhecida.' using errcode = '22023';
  end if;
  perform private.community_chat_signal(c);
end;
$$;
revoke all on function public.community_chat_moderate(bigint, text) from public, anon;
grant execute on function public.community_chat_moderate(bigint, text) to authenticated;

-- A imagem da sala (`p_path` vazio retira-a), por quem gere a comunidade.
create or replace function public.community_room_photo(p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.community_chats;
begin
  if not private.has_permission('manage_catalog') then
    raise exception 'Só para quem gere a comunidade.' using errcode = '42501';
  end if;
  update public.community_chats set photo = coalesce(p_path, '') where id = 'sala' returning * into c;
  perform private.community_chat_signal(c);
end;
$$;
revoke all on function public.community_room_photo(text) from public, anon;
grant execute on function public.community_room_photo(text) to authenticated;

-- Retirar a fotografia de uma pessoa (não respeita as regras), por quem gere a comunidade. A pessoa pode pôr outra.
create or replace function public.community_photo_remove(p_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_permission('manage_catalog') then
    raise exception 'Só para quem gere a comunidade.' using errcode = '42501';
  end if;
  update public.profiles set community_photo = '' where reader_key = btrim(coalesce(p_key, '')) and community_photo <> '';
end;
$$;
revoke all on function public.community_photo_remove(text) from public, anon;
grant execute on function public.community_photo_remove(text) to authenticated;

-- Um site bloqueado oculta também as mensagens que o têm (as publicações, como em 20261106220000).
create or replace function private.community_hide_blocked_domain()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.community_posts p
  set hidden = true,
      moderation_note = left('Link bloqueado (' || new.category || '): ' || new.domain, 200)
  where not p.hidden
    and exists (
      select 1 from private.community_post_urls(p.links, p.body, p.quote) u
      where private.url_host(u) = new.domain or private.url_host(u) like ('%.' || new.domain)
    );
  update public.community_chat_messages m
  set hidden = true,
      moderation_note = left('Link bloqueado (' || new.category || '): ' || new.domain, 200)
  where not m.hidden and m.body ~* 'https?://'
    and exists (
      select 1 from private.community_text_urls(m.body) u
      where private.url_host(u) = new.domain or private.url_host(u) like ('%.' || new.domain)
    );
  return null;
end;
$$;
revoke all on function private.community_hide_blocked_domain() from public, anon, authenticated;
