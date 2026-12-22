-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Fotografias no ícone das conversas, imagem dos grupos, e imagens nas mensagens da comunidade e da livraria (pedido do dono
-- a 22/12: «permitir colocar foto nos ícones das conversas e imagens e imagens de grupos»). Segue-se à
-- 20261222200000_conversas_da_comunidade, que tem as colunas e as regras da comunidade.
--
-- 1. O balde privado «conversas»: até 8 MB, só imagens. Cada pasta tem as suas regras:
--    * comunidade/<conversa>/<chave de leitor>/…   uma imagem de uma mensagem: carrega quem pode mandar imagens nessa conversa; lê quem
--      vê a mensagem (uma oculta, apagada ou por enviar só a vê quem a carregou; a equipa vê as denunciadas);
--    * perfil/<chave de leitor>/…        a fotografia de cada um: carrega o próprio; lê quem tem conta;
--    * sala/…                            a da sala dos leitores: carrega quem gere a comunidade; lê quem tem conta;
--    * grupos/<grupo>/…                  a de um grupo da colportagem: carregam o líder, a missão e a livraria; lê quem está na conversa;
--    * livraria/<pedido>/<conta>/…       uma imagem num pedido à livraria: o cliente e quem atende.
-- 2. colportagem_grupos.foto, e quem a muda (colportagem_grupo_foto).
-- 3. colportagem_conversas_minhas e colportagem_mensagens_ler (as de 20261219120000) com `foto`, `pode_foto` e `autor_foto`:
--    a que a pessoa pôs nas conversas ou, sem ela, a tipo passe do colportor, que os colegas já viam nos grupos.
-- 4. support_messages.anexo: a imagem numa mensagem do atendimento.
--
-- Reverter: drop das políticas «conversas: …» e do balde; drop das funções colportagem_grupo_foto, conversas_ficheiros_da_conta e
-- private.pode_*_conversas_ficheiro, foto_do_colportor, foto_da_conta, can_mudar_foto_do_grupo; repor
-- colportagem_conversas_minhas e colportagem_mensagens_ler de 20261219120000 e private.support_message_author de
-- 20261107010000; drop das colunas colportagem_grupos.foto e support_messages.anexo.

-- ---------------------------------------------------------------------------
-- 1. Os grupos
-- ---------------------------------------------------------------------------
alter table public.colportagem_grupos add column if not exists foto text not null default '';
alter table public.colportagem_grupos drop constraint if exists colportagem_grupos_foto_check;
alter table public.colportagem_grupos add constraint colportagem_grupos_foto_check
  check (foto = '' or (foto ~ '^grupos/[^/]+/foto-[a-z0-9-]+\.jpg$' and split_part(foto, '/', 2) = id::text));
comment on column public.colportagem_grupos.foto is 'A imagem do grupo nas conversas (balde «conversas», grupos/<id>/…).';

-- Quem muda a imagem de um grupo: os mesmos que mudam os membros (o líder, a missão e a livraria).
create or replace function private.can_mudar_foto_do_grupo(p_grupo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.colportagem_grupos g
    where g.id = p_grupo and (private.can_gerir_colportagem_da_missao(g.field_id)
                              or (g.lider_id is not null and g.lider_id = private.meu_colportor())));
$$;
revoke all on function private.can_mudar_foto_do_grupo(uuid) from public, anon, authenticated;

create or replace function public.colportagem_grupo_foto(p_grupo uuid, p_caminho text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conversa uuid;
  v_conta uuid;
begin
  if not private.can_mudar_foto_do_grupo(p_grupo) then
    raise exception 'Só o líder do grupo, a missão ou a livraria mudam a imagem.' using errcode = '42501';
  end if;
  update public.colportagem_grupos set foto = coalesce(p_caminho, '') where id = p_grupo;
  -- Os outros vêem-na sem recarregar.
  select c.id into v_conversa from public.colportagem_conversas c where c.grupo_id = p_grupo;
  for v_conta in select distinct p.profile_id from private.participantes_da_conversa(v_conversa) p loop
    perform private.realtime_signal('conta:' || v_conta::text, 'colportagem', jsonb_build_object('conversa', v_conversa), true);
  end loop;
  perform private.realtime_signal('painel', 'colportagem', jsonb_build_object('conversa', v_conversa), true);
end;
$$;
revoke all on function public.colportagem_grupo_foto(uuid, text) from public, anon;
grant execute on function public.colportagem_grupo_foto(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. A fotografia de cada pessoa nas conversas da colportagem
-- ---------------------------------------------------------------------------
create or replace function private.foto_da_conta(p_conta uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif((select p.community_photo from public.profiles p where p.id = p_conta), ''),
                  (select nullif(k.photo, '') from public.colporteurs k where k.profile_id = p_conta order by k.status = 'activo' desc limit 1), '');
$$;
revoke all on function private.foto_da_conta(uuid) from public, anon, authenticated;

create or replace function private.foto_do_colportor(p_colporteur uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(p.community_photo, ''), k.photo, '')
  from public.colporteurs k left join public.profiles p on p.id = k.profile_id where k.id = p_colporteur;
$$;
revoke all on function private.foto_do_colportor(uuid) from public, anon, authenticated;

create or replace function public.colportagem_conversas_minhas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := private.meu_colportor();
begin
  if v_eu is null and not private.can_manage_colporteurs() and cardinality(private.missoes_do_utilizador()) = 0 then
    raise exception 'Só para colportores e para a equipa da colportagem.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(x order by coalesce(x ->> 'ultima_em', x ->> 'created') desc)
    from (
      select jsonb_build_object(
        'id', c.id, 'tipo', c.tipo, 'created', c.created, 'ultima_em', c.ultima_em,
        'grupo_id', c.grupo_id, 'colporteur_id', c.colporteur_id,
        'titulo', case c.tipo
          when 'grupo' then (select g.nome from public.colportagem_grupos g where g.id = c.grupo_id)
          when 'equipa' then case when c.colporteur_id = v_eu then 'Livraria e missão'
                                  else (select k.full_name || coalesce(' · ' || k.code, '') from public.colporteurs k where k.id = c.colporteur_id) end
          else (select k.full_name from public.colporteurs k where k.id = case when c.colportor_a = v_eu then c.colportor_b else c.colportor_a end)
        end,
        'foto', case c.tipo
          when 'grupo' then (select g.foto from public.colportagem_grupos g where g.id = c.grupo_id)
          when 'equipa' then case when c.colporteur_id is distinct from v_eu then private.foto_do_colportor(c.colporteur_id) end
          else private.foto_do_colportor(case when c.colportor_a = v_eu then c.colportor_b else c.colportor_a end)
        end,
        'pode_foto', c.tipo = 'grupo' and private.can_mudar_foto_do_grupo(c.grupo_id),
        'ultima', (select jsonb_build_object('autor', m.autor_nome, 'lado', m.autor_lado, 'minha', m.autor = auth.uid(),
                                             'anexo', m.anexo is not null,
                                             'corpo', case when btrim(m.corpo) = '' and m.anexo is not null then 'Fotografia' else left(m.corpo, 140) end)
                     from public.colportagem_mensagens m where m.conversa_id = c.id order by m.id desc limit 1),
        'nao_lidas', (select count(*) from public.colportagem_mensagens m
                       where m.conversa_id = c.id and m.autor is distinct from auth.uid()
                         and m.id > coalesce((select l.ate from public.colportagem_lidas l where l.conversa_id = c.id and l.profile_id = auth.uid()), 0))
      ) as x
      from public.colportagem_conversas c
      where c.id in (select private.conversas_visiveis())
    ) t
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.colportagem_conversas_minhas() from public, anon;
grant execute on function public.colportagem_conversas_minhas() to authenticated;

create or replace function public.colportagem_mensagens_ler(p_conversa uuid, p_antes bigint default null, p_limite integer default 60)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lado text := private.can_conversar(p_conversa);
  v_lido bigint := coalesce((select l.ate from public.colportagem_lidas l where l.conversa_id = p_conversa and l.profile_id = auth.uid()), 0);
  v_max bigint;
  v_out jsonb;
  a record;
begin
  if v_lado is null then raise exception 'Sem acesso a esta conversa.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'autor_nome', m.autor_nome, 'autor_lado', m.autor_lado, 'minha', m.autor = auth.uid(),
           'corpo', m.corpo, 'created', m.created, 'anexo', m.anexo, 'autor_foto', private.foto_da_conta(m.autor),
           'responde', (select jsonb_build_object('id', r.id, 'autor_nome', r.autor_nome, 'corpo', left(r.corpo, 140), 'anexo', r.anexo is not null)
                          from public.colportagem_mensagens r where r.id = m.responde_a and r.conversa_id = p_conversa),
           'vistas', case when m.autor = auth.uid() then
                       (select count(*) from public.colportagem_lidas l
                         where l.conversa_id = p_conversa and l.profile_id is distinct from auth.uid() and l.ate >= m.id) end,
           'nova', m.autor is distinct from auth.uid() and m.id > v_lido
         ) order by m.id), '[]'::jsonb),
         max(m.id)
    into v_out, v_max
    from (select * from public.colportagem_mensagens x
           where x.conversa_id = p_conversa and (p_antes is null or x.id < p_antes)
           order by x.id desc limit least(greatest(coalesce(p_limite, 60), 1), 200)) m;
  if p_antes is null then
    -- os avisos desta conversa ficam lidos
    update public.customer_notifications set read_at = now()
     where customer_id = auth.uid() and read_at is null and href = '/colportor?tab=conversas&conversa=' || p_conversa::text;
  end if;
  if p_antes is null and v_max is not null and v_max > v_lido then
    insert into public.colportagem_lidas (conversa_id, profile_id, ate) values (p_conversa, auth.uid(), v_max)
    on conflict (conversa_id, profile_id) do update set ate = greatest(public.colportagem_lidas.ate, excluded.ate);
    -- «visto»: quem escreveu o que acabei de ler fica a saber (os colportores na sua conta; a equipa no painel)
    for a in select distinct m.autor, m.autor_lado from public.colportagem_mensagens m
              where m.conversa_id = p_conversa and m.id > v_lido and m.id <= v_max and m.autor is not null and m.autor <> auth.uid() loop
      if a.autor_lado = 'colportor' then
        perform private.realtime_signal('conta:' || a.autor::text, 'colportagem', jsonb_build_object('conversa', p_conversa, 'visto', true), true);
      end if;
    end loop;
    if exists (select 1 from public.colportagem_mensagens m
                where m.conversa_id = p_conversa and m.id > v_lido and m.id <= v_max and m.autor_lado <> 'colportor' and m.autor <> auth.uid()) then
      perform private.realtime_signal('painel', 'colportagem', jsonb_build_object('conversa', p_conversa, 'visto', true), true);
    end if;
  end if;
  return v_out;
end;
$$;
revoke all on function public.colportagem_mensagens_ler(uuid, bigint, integer) from public, anon;
grant execute on function public.colportagem_mensagens_ler(uuid, bigint, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Imagens nos pedidos à livraria
-- ---------------------------------------------------------------------------
alter table public.support_messages add column if not exists anexo jsonb;
alter table public.support_messages drop constraint if exists support_messages_anexo_check;
alter table public.support_messages add constraint support_messages_anexo_check
  check (anexo is null or (jsonb_typeof(anexo) = 'object' and coalesce(anexo ->> 'caminho', '') like 'livraria/%'));
comment on column public.support_messages.anexo is
  'Uma imagem: {caminho, largura, altura}, no balde «conversas», livraria/<pedido>/<conta>/…. O texto de uma mensagem só com a imagem é «Fotografia».';
grant insert (anexo) on public.support_messages to authenticated;

-- A de 20261107010000, com a imagem.
create or replace function private.support_message_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer uuid;
  v_staff boolean;
begin
  if auth.uid() is null then
    if new.author_kind is null then
      raise exception 'Indique o autor da mensagem.';
    end if;
    return new;
  end if;

  select t.customer_id into v_customer from public.support_threads t where t.id = new.thread_id;
  v_staff := private.has_permission('manage_orders');
  new.sender_id := auth.uid();
  new.meta := '{}'::jsonb;
  new.feedback := null;
  -- A imagem tem de estar na pasta deste pedido e de quem envia.
  if new.anexo is not null then
    new.anexo := private.imagem_da_conversa(new.anexo, 'livraria/' || new.thread_id::text || '/' || auth.uid()::text);
  end if;

  if new.author_kind = 'note' then
    if not v_staff then
      raise exception 'Só a equipa escreve notas internas.' using errcode = '42501';
    end if;
  elsif v_customer is not null and v_customer = auth.uid() then
    new.author_kind := 'customer';
  elsif v_staff then
    new.author_kind := 'staff';
  else
    raise exception 'Sem permissão para esta conversa.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.support_message_author() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. O balde e quem lê e escreve em cada pasta
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('conversas', 'conversas', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- O uuid de uma pasta, ou null se não o for (uma pasta inventada não dá erro: não dá acesso).
create or replace function private.uuid_ou_nada(p text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case when p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid end;
$$;
revoke all on function private.uuid_ou_nada(text) from public, anon, authenticated;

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
    when 'perfil', 'sala' then return true;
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

create or replace function private.pode_escrever_conversas_ficheiro(p_name text)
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
    when 'perfil' then return cardinality(f) = 2 and f[2] = private.minha_chave_de_leitor();
    when 'sala' then return cardinality(f) = 1 and private.has_permission('manage_catalog');
    when 'grupos' then return cardinality(f) = 2 and private.can_mudar_foto_do_grupo(private.uuid_ou_nada(f[2]));
    when 'livraria' then
      return cardinality(f) = 3 and f[3] = v_me::text and exists (
        select 1 from public.support_threads t
        where t.id = private.uuid_ou_nada(f[2]) and t.status <> 'closed' and (t.customer_id = v_me or private.has_permission('manage_orders')));
    when 'comunidade' then return cardinality(f) = 3 and f[3] = private.minha_chave_de_leitor() and private.community_chat_images(f[2]);
    else return false;
  end case;
end;
$$;
revoke all on function private.pode_escrever_conversas_ficheiro(text) from public, anon;
grant execute on function private.pode_escrever_conversas_ficheiro(text) to authenticated, service_role;

-- Apagar: o que é meu (também numa conversa onde já não posso escrever), a imagem que mudei, ou quem gere a comunidade.
create or replace function private.pode_apagar_conversas_ficheiro(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  f text[] := storage.foldername(p_name);
begin
  if auth.uid() is null then return false; end if;
  return (f[1] = 'livraria' and f[3] = auth.uid()::text)
      or (f[1] = 'comunidade' and f[3] = private.minha_chave_de_leitor())
      or (f[1] in ('comunidade', 'perfil') and private.has_permission('manage_catalog'))
      or (f[1] in ('perfil', 'sala', 'grupos') and private.pode_escrever_conversas_ficheiro(p_name));
end;
$$;
revoke all on function private.pode_apagar_conversas_ficheiro(text) from public, anon;
grant execute on function private.pode_apagar_conversas_ficheiro(text) to authenticated, service_role;

drop policy if exists "conversas: lê quem vê a conversa" on storage.objects;
create policy "conversas: lê quem vê a conversa" on storage.objects for select to authenticated
  using (bucket_id = 'conversas' and (select private.pode_ler_conversas_ficheiro(name)));
drop policy if exists "conversas: envia quem lá escreve" on storage.objects;
create policy "conversas: envia quem lá escreve" on storage.objects for insert to authenticated
  with check (bucket_id = 'conversas' and (select private.pode_escrever_conversas_ficheiro(name)));
drop policy if exists "conversas: apaga o próprio ou a equipa" on storage.objects;
create policy "conversas: apaga o próprio ou a equipa" on storage.objects for delete to authenticated
  using (bucket_id = 'conversas' and (select private.pode_apagar_conversas_ficheiro(name)));

-- Os ficheiros de uma conta neste balde, para a Edge Function os apagar com ela.
create or replace function public.conversas_ficheiros_da_conta(p_conta uuid)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select o.name from storage.objects o
  cross join (select p.reader_key as chave from public.profiles p where p.id = p_conta) eu
  where o.bucket_id = 'conversas'
    and ((split_part(o.name, '/', 1) = 'perfil' and split_part(o.name, '/', 2) = eu.chave)
         or (split_part(o.name, '/', 1) = 'comunidade' and split_part(o.name, '/', 3) = eu.chave)
         or (split_part(o.name, '/', 1) = 'livraria' and split_part(o.name, '/', 3) = p_conta::text));
$$;
revoke all on function public.conversas_ficheiros_da_conta(uuid) from public, anon, authenticated;
grant execute on function public.conversas_ficheiros_da_conta(uuid) to service_role;
