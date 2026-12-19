-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- As conversas da colportagem (20261202233000) ficam completas:
--   1. responder a uma mensagem (a citação vai com ela);
--   2. enviar fotografias (o talão do depósito, a folha do relatório, um livro estragado), da câmara ou da galeria do
--      telemóvel: o ficheiro vai reduzido para o balde privado «colportagem», na pasta conversas/<conversa>/<conta>/;
--   3. «visto»: as minhas mensagens dizem quantos do outro lado já as leram (✓✓), e as que chegaram desde a última vez
--      vêm marcadas como novas (a linha «Mensagens novas»);
--   4. procurar nas minhas conversas.
--
-- Reverter: drop function public.colportagem_procurar(text, uuid); drop function private.conversas_visiveis();
--   drop function public.colportagem_enviar(uuid, text, bigint, jsonb) e repor as funções de 20261202233000;
--   alter table public.colportagem_mensagens drop column responde_a, drop column anexo (depois de apagar as mensagens
--   só com fotografia) e repor o check do corpo; repor as funções do Storage de 20261202230000.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. As colunas: a resposta e a fotografia
-- ---------------------------------------------------------------------------------------------------------------
alter table public.colportagem_mensagens
  add column if not exists responde_a bigint references public.colportagem_mensagens (id) on delete set null,
  add column if not exists anexo jsonb;
comment on column public.colportagem_mensagens.responde_a is 'A mensagem (da mesma conversa) a que esta responde.';
-- Apagar uma mensagem procura as respostas a ela (on delete set null): o índice evita ler a tabela toda.
create index if not exists colportagem_mensagens_responde_a_idx on public.colportagem_mensagens (responde_a) where responde_a is not null;
comment on column public.colportagem_mensagens.anexo is
  'Uma fotografia: {caminho, largura, altura}. O caminho é conversas/<conversa>/<conta de quem enviou>/<ficheiro> no balde «colportagem».';

-- Uma mensagem só com a fotografia não precisa de texto.
alter table public.colportagem_mensagens drop constraint if exists colportagem_mensagens_corpo_check;
alter table public.colportagem_mensagens add constraint colportagem_mensagens_corpo_check
  check (char_length(corpo) <= 2000 and (char_length(btrim(corpo)) >= 1 or anexo is not null));
alter table public.colportagem_mensagens drop constraint if exists colportagem_mensagens_anexo_check;
alter table public.colportagem_mensagens add constraint colportagem_mensagens_anexo_check
  check (anexo is null or (jsonb_typeof(anexo) = 'object' and coalesce(anexo ->> 'caminho', '') like 'conversas/%'));

-- ---------------------------------------------------------------------------------------------------------------
-- 2. As conversas de quem tem sessão (as mesmas regras de colportagem_conversas_minhas)
-- ---------------------------------------------------------------------------------------------------------------
create or replace function private.conversas_visiveis()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with eu as (select private.meu_colportor() as colp, private.can_manage_colporteurs() as livraria,
                     private.missoes_do_utilizador() as missoes)
  select c.id
    from public.colportagem_conversas c, eu
   where (c.tipo = 'directa' and eu.colp in (c.colportor_a, c.colportor_b))
      or (c.tipo = 'equipa' and (c.colporteur_id = eu.colp or eu.livraria or private.missao_do_colportor(c.colporteur_id) = any (eu.missoes)))
      or (c.tipo = 'grupo' and (exists (select 1 from public.colportagem_grupo_membros m where m.grupo_id = c.grupo_id and m.colporteur_id = eu.colp)
                                or eu.livraria
                                or exists (select 1 from public.colportagem_grupos g where g.id = c.grupo_id and g.field_id = any (eu.missoes))));
$$;
revoke all on function private.conversas_visiveis() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. As fotografias no Storage: conversas/<conversa>/<conta>/<ficheiro>
-- ---------------------------------------------------------------------------------------------------------------
-- O lado de quem tem sessão numa conversa dada pelo nome da pasta (null se não é uma conversa sua).
create or replace function private.conversa_da_pasta(p_name text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case when (storage.foldername(p_name))[1] = 'conversas'
               and (storage.foldername(p_name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then ((storage.foldername(p_name))[2])::uuid end;
$$;
revoke all on function private.conversa_da_pasta(text) from public, anon;
grant execute on function private.conversa_da_pasta(text) to authenticated, service_role;

-- As de 20261202230000, com a pasta das conversas: envia quem está na conversa, para a sua pasta; apaga quem enviou
-- (ou quem gere a colportagem); lê quem está na conversa.
create or replace function private.pode_escrever_colportagem_ficheiro(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select ((storage.foldername(p_name))[1] = 'relatorios'
          and (private.can_manage_colporteurs()
               or exists (select 1 from public.colporteurs c
                           where c.id::text = (storage.foldername(p_name))[2] and c.profile_id = (select auth.uid()) and c.status = 'activo')))
      or ((storage.foldername(p_name))[1] = 'conversas'
          and private.conversa_da_pasta(p_name) is not null
          and ((storage.foldername(p_name))[3] = (select auth.uid())::text or private.can_manage_colporteurs())
          and private.can_conversar(private.conversa_da_pasta(p_name)) is not null);
$$;
revoke all on function private.pode_escrever_colportagem_ficheiro(text) from public, anon;
grant execute on function private.pode_escrever_colportagem_ficheiro(text) to authenticated, service_role;

create or replace function private.pode_ler_colportagem_ficheiro(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select ((storage.foldername(p_name))[1] = 'relatorios'
          and (private.can_manage_colporteurs()
               or exists (select 1 from public.colporteurs c
                           where c.id::text = (storage.foldername(p_name))[2] and c.profile_id = (select auth.uid()))
               or exists (select 1 from public.colporteurs c
                           where c.id::text = (storage.foldername(p_name))[2] and private.can_missao_ver_colportor(c.id))))
      or ((storage.foldername(p_name))[1] = 'conversas'
          and private.conversa_da_pasta(p_name) is not null
          and private.can_conversar(private.conversa_da_pasta(p_name)) is not null);
$$;
revoke all on function private.pode_ler_colportagem_ficheiro(text) from public, anon;
grant execute on function private.pode_ler_colportagem_ficheiro(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. A lista das conversas: a última mensagem diz se é uma fotografia e se é minha
-- ---------------------------------------------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Ler: a citação, a fotografia, «visto» e «nova»
-- ---------------------------------------------------------------------------------------------------------------
-- Cada mensagem traz ainda:
--   responde  {id, autor_nome, corpo (o começo), anexo} da mensagem citada;
--   anexo     {caminho, largura, altura} da fotografia;
--   vistas    nas minhas: quantas pessoas do outro lado já a leram (0 = ✓, 1 ou mais = ✓✓);
--   nova      nas dos outros: chegou depois da última vez que abri a conversa (a linha «Mensagens novas»).
-- Quem lê mensagens novas avisa quem as escreveu (o sinal, sem dados), para o ✓✓ aparecer na hora.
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
           'corpo', m.corpo, 'created', m.created, 'anexo', m.anexo,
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

-- ---------------------------------------------------------------------------------------------------------------
-- 6. Enviar: com a resposta e a fotografia
-- ---------------------------------------------------------------------------------------------------------------
drop function if exists public.colportagem_enviar(uuid, text);
create or replace function public.colportagem_enviar(p_conversa uuid, p_corpo text default '', p_responde_a bigint default null, p_anexo jsonb default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lado text := private.can_conversar(p_conversa);
  v_corpo text := btrim(coalesce(p_corpo, ''));
  v_anexo jsonb;
  v_caminho text;
  v_nome text;
  v_id bigint;
  v_c public.colportagem_conversas;
  v_titulo text;
  v_resumo text;
  p record;
begin
  if v_lado is null then raise exception 'Sem acesso a esta conversa.' using errcode = '42501'; end if;
  -- a fotografia: na pasta desta conversa e de quem envia, e já carregada
  if p_anexo is not null and jsonb_typeof(p_anexo) = 'object' then
    v_caminho := p_anexo ->> 'caminho';
    if v_caminho is null or v_caminho !~ ('^conversas/' || p_conversa::text || '/' || auth.uid()::text || '/[A-Za-z0-9._-]{1,120}$') then
      raise exception 'A fotografia não é desta conversa.' using errcode = '22023';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'colportagem' and o.name = v_caminho) then
      raise exception 'A fotografia não chegou. Tente enviar outra vez.' using errcode = '22023';
    end if;
    v_anexo := jsonb_build_object('caminho', v_caminho,
      'largura', case when (p_anexo ->> 'largura') ~ '^[0-9]{1,5}$' then (p_anexo ->> 'largura')::int end,
      'altura', case when (p_anexo ->> 'altura') ~ '^[0-9]{1,5}$' then (p_anexo ->> 'altura')::int end);
  end if;
  if char_length(v_corpo) = 0 and v_anexo is null then raise exception 'Escreva a mensagem.' using errcode = '22023'; end if;
  if char_length(v_corpo) > 2000 then raise exception 'A mensagem passa dos 2000 caracteres.' using errcode = '22023'; end if;
  if p_responde_a is not null and not exists (select 1 from public.colportagem_mensagens r where r.id = p_responde_a and r.conversa_id = p_conversa) then
    raise exception 'A mensagem a que responde não é desta conversa.' using errcode = '22023';
  end if;
  if (select count(*) from public.colportagem_mensagens m where m.autor = auth.uid() and m.created > now() - interval '1 minute') >= 20 then
    raise exception 'Muitas mensagens seguidas: espere um minuto.' using errcode = 'P0001';
  end if;
  select * into v_c from public.colportagem_conversas where id = p_conversa;
  v_nome := case v_lado
    when 'colportor' then (select k.full_name from public.colporteurs k where k.id = private.meu_colportor())
    when 'livraria' then 'Livraria · ' || coalesce((select nullif(pr.name, '') from public.profiles pr where pr.id = auth.uid()), 'equipa')
    else coalesce((select f.name from public.church_fields f where f.id = (private.missoes_do_utilizador())[1]), 'Missão')
         || ' · ' || coalesce((select nullif(pr.name, '') from public.profiles pr where pr.id = auth.uid()), 'equipa')
  end;
  insert into public.colportagem_mensagens (conversa_id, autor, autor_nome, autor_lado, corpo, responde_a, anexo)
  values (p_conversa, auth.uid(), left(coalesce(v_nome, 'Colportor'), 120), v_lado, v_corpo, p_responde_a, v_anexo)
  returning id into v_id;
  update public.colportagem_conversas set ultima_em = now() where id = p_conversa;
  insert into public.colportagem_lidas (conversa_id, profile_id, ate) values (p_conversa, auth.uid(), v_id)
  on conflict (conversa_id, profile_id) do update set ate = greatest(public.colportagem_lidas.ate, excluded.ate);

  v_resumo := case when v_corpo = '' then 'Enviou uma fotografia.' when v_anexo is not null then 'Fotografia: ' || v_corpo else v_corpo end;
  v_titulo := case v_c.tipo
    when 'grupo' then 'Grupo ' || coalesce((select g.nome from public.colportagem_grupos g where g.id = v_c.grupo_id), '')
    when 'equipa' then case when v_lado = 'colportor' then 'Mensagem de ' || v_nome else 'Mensagem da equipa' end
    else 'Mensagem de ' || v_nome
  end;
  -- o sinal (sem dados) e um aviso a quem tem a conversa por ler (um por conversa, até a ler)
  for p in select * from private.participantes_da_conversa(p_conversa) where profile_id is distinct from auth.uid() loop
    perform private.realtime_signal('conta:' || p.profile_id::text, 'colportagem', jsonb_build_object('conversa', p_conversa), true);
    if p.lado = 'colportor' and not exists (
      select 1 from public.customer_notifications n
       where n.customer_id = p.profile_id and n.read_at is null and n.href = '/colportor?tab=conversas&conversa=' || p_conversa::text) then
      insert into public.customer_notifications (customer_id, kind, title, body, href)
      values (p.profile_id, 'colportagem', left(v_titulo, 120), left(v_resumo, 500), '/colportor?tab=conversas&conversa=' || p_conversa::text);
    end if;
  end loop;
  -- a equipa da livraria: o sinal do painel; um aviso no sino quando um colportor escreve à equipa
  perform private.realtime_signal('painel', 'colportagem', jsonb_build_object('conversa', p_conversa), true);
  if v_c.tipo = 'equipa' and v_lado = 'colportor' then
    insert into public.staff_notifications (staff_id, kind, title, body)
    select pr.id, 'colporteur_message', left(v_titulo, 120), left(v_resumo, 500)
      from public.profiles pr
     where (pr.role = 'admin' or (pr.role = 'manager' and coalesce((pr.permissions -> 'manage_colporteurs') = 'true'::jsonb, false))
            or pr.id in (select x.profile_id from private.participantes_da_conversa(p_conversa) x where x.lado = 'missao'))
       and not exists (select 1 from public.staff_notifications s
                        where s.staff_id = pr.id and s.kind = 'colporteur_message' and s.read_at is null and s.title = left(v_titulo, 120));
  end if;
  return v_id;
end;
$$;
revoke all on function public.colportagem_enviar(uuid, text, bigint, jsonb) from public, anon;
grant execute on function public.colportagem_enviar(uuid, text, bigint, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 7. Procurar nas minhas conversas (ou só numa): as últimas 40 mensagens com o texto
-- ---------------------------------------------------------------------------------------------------------------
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
  v_padrao := '%' || replace(replace(replace(v_texto, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((
    select jsonb_agg(jsonb_build_object('conversa_id', m.conversa_id, 'id', m.id, 'autor_nome', m.autor_nome, 'autor_lado', m.autor_lado,
                                        'minha', m.autor = auth.uid(), 'corpo', left(m.corpo, 300), 'created', m.created,
                                        'anexo', m.anexo is not null) order by m.id desc)
      from (select * from public.colportagem_mensagens x
             where x.conversa_id in (select private.conversas_visiveis())
               and (p_conversa is null or x.conversa_id = p_conversa)
               and (x.corpo ilike v_padrao or x.autor_nome ilike v_padrao)
             order by x.id desc limit 40) m
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.colportagem_procurar(text, uuid) from public, anon;
grant execute on function public.colportagem_procurar(text, uuid) to authenticated;
