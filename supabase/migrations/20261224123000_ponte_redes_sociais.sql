-- Ponte com o WhatsApp e o Facebook (docs/REDES-SOCIAIS.md).
--
-- O que entra pela Meta (webhook /webhooks/meta da Edge Function, com a assinatura conferida):
--   redes_conversas e redes_mensagens   quem escreve à livraria pelo WhatsApp ou pelo Messenger. O assistente responde, e
--                                       passa à equipa quando é preciso; a equipa responde no painel, em «Redes sociais».
--   redes_comentarios                   os comentários nas publicações da Página da livraria. Os que a equipa aprovar
--                                       aparecem na página do livro, no site.
--   redes_publicacoes                   que publicação é de que livro (as feitas no painel, e as que trazem a ligação do livro).
-- Nada disto funciona sem as credenciais da Meta, que o dono põe em Integrações.
--
-- Reverter: drop das quatro tabelas, das funções redes_* e livro_no_facebook; select cron.unschedule('redes-limpar').

create table public.redes_conversas (
  id uuid primary key default gen_random_uuid(),
  canal text not null check (canal in ('whatsapp', 'messenger')),
  -- o número (só algarismos, com indicativo) no WhatsApp; o identificador da pessoa nesta Página no Messenger
  contacto text not null check (contacto ~ '^[0-9]{5,30}$'),
  nome text not null default '' check (char_length(nome) <= 120),
  customer_id uuid references auth.users (id) on delete cascade,
  estado text not null default 'assistente' check (estado in ('assistente', 'equipa', 'fechada')),
  -- a última mensagem da pessoa: a Meta só deixa responder à vontade nas 24 horas seguintes
  ultima_cliente timestamptz not null default now(),
  ultima timestamptz not null default now(),
  por_ler integer not null default 0 check (por_ler >= 0),
  criado timestamptz not null default now(),
  unique (canal, contacto)
);
create index redes_conversas_ultima_idx on public.redes_conversas (ultima desc);
create index redes_conversas_customer_idx on public.redes_conversas (customer_id);

create table public.redes_mensagens (
  id bigint generated always as identity primary key,
  conversa_id uuid not null references public.redes_conversas (id) on delete cascade,
  externo_id text unique check (char_length(externo_id) <= 300),
  autor text not null check (autor in ('cliente', 'assistente', 'equipa')),
  sender_id uuid references public.profiles (id) on delete set null,
  texto text not null check (char_length(texto) between 1 and 4000),
  meta jsonb not null default '{}'::jsonb,
  estado text not null default 'enviada' check (estado in ('recebida', 'enviada', 'falhou')),
  detalhe text not null default '' check (char_length(detalhe) <= 300),
  criado timestamptz not null default now()
);
create index redes_mensagens_conversa_idx on public.redes_mensagens (conversa_id, id);
create index redes_mensagens_sender_idx on public.redes_mensagens (sender_id) where sender_id is not null;

create table public.redes_publicacoes (
  id text primary key check (id ~ '^[0-9_]{3,80}$'),
  book_id text references public.stock_books (id) on delete set null,
  endereco text not null default '' check (endereco = '' or endereco ~ '^https://'),
  texto text not null default '' check (char_length(texto) <= 2000),
  publicado_por uuid references public.profiles (id) on delete set null,
  criado timestamptz not null default now()
);
create index redes_publicacoes_book_idx on public.redes_publicacoes (book_id, criado desc) where book_id is not null;
create index redes_publicacoes_por_idx on public.redes_publicacoes (publicado_por) where publicado_por is not null;

create table public.redes_comentarios (
  id text primary key check (id ~ '^[0-9_]{3,120}$'),
  publicacao_id text not null references public.redes_publicacoes (id) on delete cascade,
  autor text not null default '' check (char_length(autor) <= 120),
  texto text not null check (char_length(texto) between 1 and 4000),
  -- novo: por ver; aprovado: aparece também no site; visto: fica só no Facebook; oculto: escondido no Facebook
  estado text not null default 'novo' check (estado in ('novo', 'visto', 'aprovado', 'oculto')),
  resposta text not null default '' check (char_length(resposta) <= 2000),
  respondido_em timestamptz,
  tratado_por uuid references public.profiles (id) on delete set null,
  criado timestamptz not null default now()
);
create index redes_comentarios_publicacao_idx on public.redes_comentarios (publicacao_id, criado desc);
create index redes_comentarios_estado_idx on public.redes_comentarios (estado, criado desc);
create index redes_comentarios_por_idx on public.redes_comentarios (tratado_por) where tratado_por is not null;

do $$
declare t text;
begin
  foreach t in array array['redes_conversas', 'redes_mensagens', 'redes_publicacoes', 'redes_comentarios'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
-- Conversas: quem trata de encomendas, como no Atendimento. Comentários: também quem trata da divulgação.
create policy "redes_conversas: a equipa lê" on public.redes_conversas for select to authenticated using ((select private.has_permission('manage_orders')));
create policy "redes_mensagens: a equipa lê" on public.redes_mensagens for select to authenticated using ((select private.has_permission('manage_orders')));
create policy "redes_publicacoes: a equipa lê" on public.redes_publicacoes for select to authenticated
  using ((select private.has_permission('manage_orders')) or (select private.has_permission('manage_marketing')));
create policy "redes_comentarios: a equipa lê" on public.redes_comentarios for select to authenticated
  using ((select private.has_permission('manage_orders')) or (select private.has_permission('manage_marketing')));

select private.check_list_add('public.staff_notifications', 'staff_notifications_kind_check', 'kind', array['redes_sociais']);

-- O sino da equipa: um aviso de cada vez. Enquanto a pessoa tiver um por ler sobre o mesmo, não se junta outro.
create or replace function private.redes_avisar_equipa(p_permissao text, p_titulo text, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.staff_notifications (staff_id, kind, title, body)
  select p.id, 'redes_sociais', left(p_titulo, 120), left(coalesce(nullif(btrim(p_texto), ''), p_titulo), 500)
  from public.profiles p
  where (p.role = 'admin' or (p.role = 'manager' and p.permissions -> p_permissao = 'true'::jsonb))
    and not exists (select 1 from public.staff_notifications s where s.staff_id = p.id and s.kind = 'redes_sociais' and s.title = left(p_titulo, 120)
                      and s.read_at is null and s.created_at > now() - interval '12 hours');
exception when others then raise warning 'redes: equipa por avisar (%)', sqlerrm;
end;
$$;
revoke all on function private.redes_avisar_equipa(text, text, text) from public, anon, authenticated;

-- Uma mensagem que chega. Devolve a conversa, ou null se a Meta estiver a repetir uma mensagem já guardada.
create or replace function public.redes_receber(p_canal text, p_contacto text, p_nome text, p_externo text, p_texto text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.redes_conversas;
  v_cliente uuid;
  v_tel text := right(regexp_replace(coalesce(p_contacto, ''), '\D', '', 'g'), 9);
begin
  if exists (select 1 from public.redes_mensagens m where m.externo_id = p_externo) then return null; end if;
  if p_canal = 'whatsapp' and char_length(v_tel) = 9 then
    -- a conta com este telefone, se for uma só
    select case when count(*) = 1 then (array_agg(p.id))[1] end into v_cliente
    from public.profiles p where right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 9) = v_tel;
  end if;
  insert into public.redes_conversas as x (canal, contacto, nome, customer_id, por_ler)
  values (p_canal, p_contacto, left(btrim(coalesce(p_nome, '')), 120), v_cliente, 1)
  on conflict (canal, contacto) do update set
    nome = coalesce(nullif(excluded.nome, ''), x.nome), customer_id = coalesce(x.customer_id, excluded.customer_id),
    ultima_cliente = now(), ultima = now(), por_ler = x.por_ler + 1,
    -- uma conversa fechada que recomeça volta ao assistente
    estado = case when x.estado = 'fechada' then 'assistente' else x.estado end
  returning * into c;
  insert into public.redes_mensagens (conversa_id, externo_id, autor, texto, estado) values (c.id, p_externo, 'cliente', left(p_texto, 4000), 'recebida');
  if c.estado = 'equipa' then
    perform private.redes_avisar_equipa('manage_orders', coalesce(nullif(c.nome, ''), 'Um cliente') || case when c.canal = 'whatsapp' then ' escreveu pelo WhatsApp' else ' escreveu pelo Messenger' end, p_texto);
  end if;
  return to_jsonb(c);
exception when unique_violation then
  return null; -- a mesma mensagem, ao mesmo tempo
end;
$$;
revoke all on function public.redes_receber(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.redes_receber(text, text, text, text, text) to service_role;

create or replace function public.redes_passar_a_equipa(p_conversa uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare c public.redes_conversas;
begin
  update public.redes_conversas x set estado = 'equipa' where x.id = p_conversa and x.estado <> 'equipa' returning * into c;
  if found then
    perform private.redes_avisar_equipa('manage_orders', coalesce(nullif(c.nome, ''), 'Um cliente') || ' espera pela equipa ' || case when c.canal = 'whatsapp' then 'no WhatsApp' else 'no Messenger' end, p_motivo);
  end if;
end;
$$;
revoke all on function public.redes_passar_a_equipa(uuid, text) from public, anon, authenticated;
grant execute on function public.redes_passar_a_equipa(uuid, text) to service_role;

-- «SAIR» no WhatsApp: desliga os avisos por ali em todas as contas com este telefone (um casal pode ter duas com o mesmo).
create or replace function public.redes_sair(p_contacto text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
  v_tel text := right(regexp_replace(coalesce(p_contacto, ''), '\D', '', 'g'), 9);
begin
  if char_length(v_tel) <> 9 then return 0; end if;
  insert into public.mensagens_preferencias (customer_id, whatsapp, actualizado)
  select p.id, false, now() from public.profiles p where right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 9) = v_tel
  on conflict (customer_id) do update set whatsapp = false, actualizado = now();
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.redes_sair(text) from public, anon, authenticated;
grant execute on function public.redes_sair(text) to service_role;

-- No painel: marcar como lida, ficar com a conversa, devolver ao assistente ou fechar.
create or replace function public.redes_conversa_marcar(p_conversa uuid, p_estado text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.casa_exige('manage_orders');
  if p_estado is not null and p_estado not in ('assistente', 'equipa', 'fechada') then raise exception 'Estado desconhecido.' using errcode = '22023'; end if;
  update public.redes_conversas x set por_ler = 0, estado = coalesce(p_estado, x.estado) where x.id = p_conversa;
end;
$$;
revoke all on function public.redes_conversa_marcar(uuid, text) from public, anon;
grant execute on function public.redes_conversa_marcar(uuid, text) to authenticated;

-- Um comentário na Página: novo, mudado ou apagado por quem o escreveu.
create or replace function public.redes_comentario_recebido(p_id text, p_publicacao text, p_autor text, p_texto text, p_verbo text, p_book_id text default null, p_endereco text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_livro text;
begin
  if p_verbo = 'remove' then
    delete from public.redes_comentarios c where c.id = p_id;
    return;
  end if;
  if btrim(coalesce(p_texto, '')) = '' then return; end if;
  insert into public.redes_publicacoes as x (id, book_id, endereco)
  values (p_publicacao, (select b.id from public.stock_books b where b.id = p_book_id), coalesce(p_endereco, ''))
  on conflict (id) do update set book_id = coalesce(x.book_id, excluded.book_id), endereco = coalesce(nullif(x.endereco, ''), excluded.endereco);
  insert into public.redes_comentarios as c (id, publicacao_id, autor, texto) values (p_id, p_publicacao, left(btrim(coalesce(p_autor, '')), 120), left(btrim(p_texto), 4000))
  -- mudou o texto: o que estava aprovado volta a ser visto pela equipa antes de aparecer no site
  on conflict (id) do update set texto = excluded.texto, estado = case when c.texto is distinct from excluded.texto and c.estado = 'aprovado' then 'novo' else c.estado end;
  if p_verbo = 'add' then
    select b.title into v_livro from public.redes_publicacoes x join public.stock_books b on b.id = x.book_id where x.id = p_publicacao;
    perform private.redes_avisar_equipa('manage_orders', 'Comentário novo no Facebook', coalesce('«' || v_livro || '»: ', '') || left(p_texto, 300));
  end if;
end;
$$;
revoke all on function public.redes_comentario_recebido(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.redes_comentario_recebido(text, text, text, text, text, text, text) to service_role;

-- O que a página do livro mostra: a publicação do livro no Facebook e os comentários que a equipa aprovou.
-- De quem comentou, só o primeiro nome.
create or replace function public.livro_no_facebook(p_book_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'endereco', (select x.endereco from public.redes_publicacoes x where x.book_id = p_book_id and x.endereco <> '' order by x.criado desc limit 1),
    'comentarios', coalesce((select jsonb_agg(jsonb_build_object('nome', c.nome, 'texto', c.texto, 'resposta', c.resposta, 'criado', c.criado) order by c.criado desc) from (
        select split_part(btrim(k.autor), ' ', 1) as nome, k.texto, k.resposta, k.criado
        from public.redes_comentarios k join public.redes_publicacoes x on x.id = k.publicacao_id
        where x.book_id = p_book_id and k.estado = 'aprovado' order by k.criado desc limit 20) c), '[]'::jsonb));
$$;
revoke all on function public.livro_no_facebook(text) from public;
grant execute on function public.livro_no_facebook(text) to anon, authenticated;

-- As conversas guardam-se um ano depois da última mensagem.
create or replace function private.redes_limpar()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare n integer;
begin
  delete from public.redes_conversas c where c.ultima < now() - interval '1 year';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function private.redes_limpar() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from cron.job where jobname = 'redes-limpar') then perform cron.unschedule('redes-limpar'); end if;
  perform cron.schedule('redes-limpar', '40 3 * * 0', 'select private.redes_limpar();');
exception when others then raise notice 'Não foi possível agendar a limpeza das conversas (%).', sqlerrm;
end $$;
