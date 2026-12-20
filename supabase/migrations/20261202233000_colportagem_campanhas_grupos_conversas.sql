-- Colportagem: campanhas, grupos e conversas, na aplicação do colportor (pedido do dono a 2/12: «gerir campanhas,
-- criação de grupos, isto só no app, conversas e tudo mais de forma bem organizada; refinar o app para não ser só loja
-- mas uma ferramenta de gestão do colportor»).
--
-- Decisões do dono (2/12): a missão e a livraria criam as campanhas e os grupos e escolhem o líder; o líder junta ou
-- retira os membros do seu grupo. Conversas: a de cada grupo, a do colportor com a equipa (a livraria e a sua missão),
-- e entre dois colportores.
--
-- 1. public.colportagem_campanhas — uma campanha (por exemplo, a de férias dos estudantes): o período, a missão (ou
--    toda a livraria) e as metas (horas, livros, vendas).
-- 2. public.colportagem_grupos e colportagem_grupo_membros — os grupos (de uma campanha ou não), com o líder.
-- 3. public.colportagem_conversas, colportagem_mensagens e colportagem_lidas — as conversas, só pelas funções:
--    * grupo: os membros, e quem gere a colportagem ou a missão do grupo;
--    * equipa: o colportor, a livraria (quem gere a colportagem) e a equipa da missão dele;
--    * directa: só os dois colportores (nem a livraria as lê).
--    Cada mensagem manda o sinal «colportagem» (sem dados) ao canal de cada participante (conta:<id>, e painel para a
--    equipa), e um aviso no sino (e no telemóvel) a quem tem a conversa por ler — um por conversa, até a ler.
--    No máximo 20 mensagens por minuto por pessoa.
--
-- Reverter: drop das funções public.colportagem_campanha_*, colportagem_grupo_*, colportagem_conversa*,
-- colportagem_mensagens_ler, colportagem_enviar, colportagem_colegas, colportagem_campanhas_lista e das private.* novas;
-- drop das tabelas colportagem_lidas, colportagem_mensagens, colportagem_conversas, colportagem_grupo_membros,
-- colportagem_grupos e colportagem_campanhas; tirar 'colporteur_message' da regra dos avisos da equipa.

select private.check_list_add('public.staff_notifications', 'staff_notifications_kind_check', 'kind', array['colporteur_message']);

-- ---------------------------------------------------------------------------------------------------------------
-- 0. Quem é quem
-- ---------------------------------------------------------------------------------------------------------------
-- O colportor activo da conta com sessão.
create or replace function private.meu_colportor()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id from public.colporteurs c where c.profile_id = (select auth.uid()) and c.status = 'activo' limit 1;
$$;
revoke all on function private.meu_colportor() from public, anon;
grant execute on function private.meu_colportor() to authenticated, service_role;

-- Gere a colportagem desta missão: quem gere a colportagem (todas), ou a equipa da missão (só a sua).
create or replace function private.can_gerir_colportagem_da_missao(p_field uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_manage_colporteurs()
      or (p_field is not null and p_field = any (private.missoes_do_utilizador()));
$$;
revoke all on function private.can_gerir_colportagem_da_missao(uuid) from public, anon;
grant execute on function private.can_gerir_colportagem_da_missao(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Campanhas
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.colportagem_campanhas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(btrim(nome)) between 2 and 120),
  descricao text not null default '' check (char_length(descricao) <= 2000),
  field_id uuid references public.church_fields (id) on delete set null,
  inicio date not null,
  fim date not null,
  meta_horas integer check (meta_horas is null or meta_horas between 0 and 1000000),
  meta_livros integer check (meta_livros is null or meta_livros between 0 and 1000000),
  meta_vendas numeric(14,2) check (meta_vendas is null or meta_vendas between 0 and 1000000000),
  activa boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created timestamptz not null default now(),
  updated timestamptz not null default now(),
  check (fim >= inicio and fim <= inicio + 366)
);
create index if not exists colportagem_campanhas_field_idx on public.colportagem_campanhas (field_id);
create index if not exists colportagem_campanhas_created_by_idx on public.colportagem_campanhas (created_by);
alter table public.colportagem_campanhas enable row level security;
revoke all on public.colportagem_campanhas from anon, authenticated;
grant select on public.colportagem_campanhas to authenticated;
-- lêem: quem gere a colportagem, a equipa da missão, e os colportores (as da sua missão e as de toda a livraria)
drop policy if exists "colportagem_campanhas: equipa, missão e colportores lêem" on public.colportagem_campanhas;
create policy "colportagem_campanhas: equipa, missão e colportores lêem" on public.colportagem_campanhas for select to authenticated
  using ((select private.can_manage_colporteurs())
         or field_id = any (private.missoes_do_utilizador())
         or ((select private.meu_colportor()) is not null
             and (field_id is null or field_id = private.missao_do_colportor((select private.meu_colportor())))));

create or replace function public.colportagem_campanha_gravar(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_field uuid := nullif(p ->> 'field_id', '')::uuid;
  v_antes uuid;
begin
  if v_id is not null then
    select field_id into v_antes from public.colportagem_campanhas where id = v_id;
    if not found then raise exception 'Campanha desconhecida.' using errcode = '22023'; end if;
    if not private.can_gerir_colportagem_da_missao(v_antes) then
      raise exception 'Só a livraria ou a missão da campanha a muda.' using errcode = '42501';
    end if;
  end if;
  if not private.can_gerir_colportagem_da_missao(v_field) then
    raise exception 'Só a livraria cria campanhas para todas as missões; a missão cria as suas.' using errcode = '42501';
  end if;
  if v_id is null then
    insert into public.colportagem_campanhas (nome, descricao, field_id, inicio, fim, meta_horas, meta_livros, meta_vendas, activa, created_by)
    values (btrim(p ->> 'nome'), left(coalesce(p ->> 'descricao', ''), 2000), v_field, (p ->> 'inicio')::date, (p ->> 'fim')::date,
            nullif(p ->> 'meta_horas', '')::integer, nullif(p ->> 'meta_livros', '')::integer, nullif(p ->> 'meta_vendas', '')::numeric,
            coalesce((p ->> 'activa')::boolean, true), auth.uid())
    returning id into v_id;
  else
    update public.colportagem_campanhas
       set nome = btrim(p ->> 'nome'), descricao = left(coalesce(p ->> 'descricao', ''), 2000), field_id = v_field,
           inicio = (p ->> 'inicio')::date, fim = (p ->> 'fim')::date,
           meta_horas = nullif(p ->> 'meta_horas', '')::integer, meta_livros = nullif(p ->> 'meta_livros', '')::integer,
           meta_vendas = nullif(p ->> 'meta_vendas', '')::numeric, activa = coalesce((p ->> 'activa')::boolean, true), updated = now()
     where id = v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.colportagem_campanha_gravar(jsonb) from public, anon;
grant execute on function public.colportagem_campanha_gravar(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Grupos
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.colportagem_grupos (
  id uuid primary key default gen_random_uuid(),
  campanha_id uuid references public.colportagem_campanhas (id) on delete set null,
  nome text not null check (char_length(btrim(nome)) between 2 and 80),
  field_id uuid references public.church_fields (id) on delete set null,
  lider_id uuid references public.colporteurs (id) on delete set null,
  activo boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created timestamptz not null default now()
);
create index if not exists colportagem_grupos_campanha_idx on public.colportagem_grupos (campanha_id);
create index if not exists colportagem_grupos_field_idx on public.colportagem_grupos (field_id);
create index if not exists colportagem_grupos_lider_idx on public.colportagem_grupos (lider_id);
create index if not exists colportagem_grupos_created_by_idx on public.colportagem_grupos (created_by);

create table if not exists public.colportagem_grupo_membros (
  grupo_id uuid not null references public.colportagem_grupos (id) on delete cascade,
  colporteur_id uuid not null references public.colporteurs (id) on delete cascade,
  entrou_em timestamptz not null default now(),
  adicionado_por uuid references public.profiles (id) on delete set null,
  primary key (grupo_id, colporteur_id)
);
create index if not exists colportagem_grupo_membros_colportor_idx on public.colportagem_grupo_membros (colporteur_id);
create index if not exists colportagem_grupo_membros_por_idx on public.colportagem_grupo_membros (adicionado_por);

-- Vê o grupo: quem gere a colportagem ou a missão do grupo, e os membros.
create or replace function private.can_ver_grupo(p_grupo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.colportagem_grupos g where g.id = p_grupo and private.can_gerir_colportagem_da_missao(g.field_id))
      or exists (select 1 from public.colportagem_grupo_membros m where m.grupo_id = p_grupo and m.colporteur_id = private.meu_colportor());
$$;
revoke all on function private.can_ver_grupo(uuid) from public, anon;
grant execute on function private.can_ver_grupo(uuid) to authenticated, service_role;

alter table public.colportagem_grupos enable row level security;
alter table public.colportagem_grupo_membros enable row level security;
revoke all on public.colportagem_grupos, public.colportagem_grupo_membros from anon, authenticated;
grant select on public.colportagem_grupos, public.colportagem_grupo_membros to authenticated;
drop policy if exists "colportagem_grupos: quem gere e os membros lêem" on public.colportagem_grupos;
create policy "colportagem_grupos: quem gere e os membros lêem" on public.colportagem_grupos for select to authenticated
  using ((select private.can_ver_grupo(id)));
drop policy if exists "colportagem_grupo_membros: quem vê o grupo lê" on public.colportagem_grupo_membros;
create policy "colportagem_grupo_membros: quem vê o grupo lê" on public.colportagem_grupo_membros for select to authenticated
  using ((select private.can_ver_grupo(grupo_id)));

-- Criar ou mudar um grupo (a livraria, ou a missão para os seus). O líder entra como membro.
create or replace function public.colportagem_grupo_gravar(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_campanha uuid := nullif(p ->> 'campanha_id', '')::uuid;
  v_field uuid := nullif(p ->> 'field_id', '')::uuid;
  v_lider uuid := nullif(p ->> 'lider_id', '')::uuid;
  v_antes uuid;
begin
  -- o grupo de uma campanha é da missão da campanha
  if v_campanha is not null then
    select field_id into v_field from public.colportagem_campanhas where id = v_campanha;
    if not found then raise exception 'Campanha desconhecida.' using errcode = '22023'; end if;
  end if;
  if v_id is not null then
    select field_id into v_antes from public.colportagem_grupos where id = v_id;
    if not found then raise exception 'Grupo desconhecido.' using errcode = '22023'; end if;
    if not private.can_gerir_colportagem_da_missao(v_antes) then
      raise exception 'Só a livraria ou a missão do grupo o muda.' using errcode = '42501';
    end if;
  end if;
  if not private.can_gerir_colportagem_da_missao(v_field) then
    raise exception 'Só a livraria cria grupos de todas as missões; a missão cria os seus.' using errcode = '42501';
  end if;
  if v_lider is not null and not exists (select 1 from public.colporteurs c where c.id = v_lider and c.status = 'activo') then
    raise exception 'O líder tem de ser um colportor activo.' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.colportagem_grupos (campanha_id, nome, field_id, lider_id, activo, created_by)
    values (v_campanha, btrim(p ->> 'nome'), v_field, v_lider, coalesce((p ->> 'activo')::boolean, true), auth.uid())
    returning id into v_id;
    insert into public.colportagem_conversas (tipo, grupo_id) values ('grupo', v_id);
  else
    update public.colportagem_grupos
       set campanha_id = v_campanha, nome = btrim(p ->> 'nome'), field_id = v_field, lider_id = v_lider,
           activo = coalesce((p ->> 'activo')::boolean, true)
     where id = v_id;
  end if;
  if v_lider is not null then
    insert into public.colportagem_grupo_membros (grupo_id, colporteur_id, adicionado_por) values (v_id, v_lider, auth.uid())
    on conflict do nothing;
  end if;
  return v_id;
end;
$$;
revoke all on function public.colportagem_grupo_gravar(jsonb) from public, anon;
grant execute on function public.colportagem_grupo_gravar(jsonb) to authenticated;

-- Juntar ou retirar um membro: a livraria, a missão do grupo, ou o líder (que não se retira a si mesmo). O líder só junta
-- colportores activos da missão do grupo.
create or replace function public.colportagem_grupo_membro(p_grupo uuid, p_colporteur uuid, p_juntar boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_g public.colportagem_grupos;
  v_gere boolean;
  v_lider boolean;
begin
  select * into v_g from public.colportagem_grupos where id = p_grupo;
  if v_g.id is null then raise exception 'Grupo desconhecido.' using errcode = '22023'; end if;
  v_gere := private.can_gerir_colportagem_da_missao(v_g.field_id);
  v_lider := v_g.lider_id is not null and v_g.lider_id = private.meu_colportor();
  if not (v_gere or v_lider) then
    raise exception 'Só o líder do grupo, a missão ou a livraria mudam os membros.' using errcode = '42501';
  end if;
  if p_juntar then
    if not exists (select 1 from public.colporteurs c where c.id = p_colporteur and c.status = 'activo') then
      raise exception 'Só se juntam colportores activos.' using errcode = '22023';
    end if;
    if not v_gere and v_g.field_id is not null and private.missao_do_colportor(p_colporteur) is distinct from v_g.field_id then
      raise exception 'Esse colportor é de outra missão: peça à livraria para o juntar.' using errcode = '42501';
    end if;
    insert into public.colportagem_grupo_membros (grupo_id, colporteur_id, adicionado_por) values (p_grupo, p_colporteur, auth.uid())
    on conflict do nothing;
  else
    if p_colporteur = v_g.lider_id and not v_gere then
      raise exception 'O líder não sai do grupo: peça à livraria ou à missão para mudar o líder.' using errcode = '42501';
    end if;
    delete from public.colportagem_grupo_membros where grupo_id = p_grupo and colporteur_id = p_colporteur;
  end if;
end;
$$;
revoke all on function public.colportagem_grupo_membro(uuid, uuid, boolean) from public, anon;
grant execute on function public.colportagem_grupo_membro(uuid, uuid, boolean) to authenticated;

-- Os colegas a quem o colportor pode juntar ao grupo ou escrever: os activos da sua missão e dos seus grupos.
create or replace function public.colportagem_colegas()
returns table (id uuid, code text, full_name text, photo text, igreja text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := private.meu_colportor();
  v_missao uuid;
begin
  if v_eu is null and not private.can_manage_colporteurs() and cardinality(private.missoes_do_utilizador()) = 0 then
    raise exception 'Só para colportores e para a equipa da colportagem.' using errcode = '42501';
  end if;
  v_missao := case when v_eu is not null then private.missao_do_colportor(v_eu) end;
  return query
    select c.id, c.code, c.full_name, coalesce(c.photo, ''), coalesce(ch.name, nullif(c.church_other, ''), '')
      from public.colporteurs c
      left join public.churches ch on ch.id = c.church_id
     where c.status = 'activo' and c.id is distinct from v_eu
       and (private.can_manage_colporteurs()
            or (v_eu is null and private.missao_do_colportor(c.id) = any (private.missoes_do_utilizador()))
            or (v_missao is not null and private.missao_do_colportor(c.id) = v_missao)
            or exists (select 1 from public.colportagem_grupo_membros a join public.colportagem_grupo_membros b on b.grupo_id = a.grupo_id
                        where a.colporteur_id = v_eu and b.colporteur_id = c.id))
     order by c.full_name;
end;
$$;
revoke all on function public.colportagem_colegas() from public, anon;
grant execute on function public.colportagem_colegas() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Conversas
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.colportagem_conversas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('grupo', 'equipa', 'directa')),
  grupo_id uuid unique references public.colportagem_grupos (id) on delete cascade,
  colporteur_id uuid references public.colporteurs (id) on delete cascade,
  colportor_a uuid references public.colporteurs (id) on delete cascade,
  colportor_b uuid references public.colporteurs (id) on delete cascade,
  ultima_em timestamptz,
  created timestamptz not null default now(),
  check ((tipo = 'grupo' and grupo_id is not null and colporteur_id is null and colportor_a is null)
      or (tipo = 'equipa' and colporteur_id is not null and grupo_id is null and colportor_a is null)
      or (tipo = 'directa' and colportor_a is not null and colportor_b is not null and colportor_a < colportor_b
          and grupo_id is null and colporteur_id is null))
);
create unique index if not exists colportagem_conversas_equipa_uma on public.colportagem_conversas (colporteur_id) where tipo = 'equipa';
create unique index if not exists colportagem_conversas_directa_uma on public.colportagem_conversas (colportor_a, colportor_b) where tipo = 'directa';
create index if not exists colportagem_conversas_b_idx on public.colportagem_conversas (colportor_b);

create table if not exists public.colportagem_mensagens (
  id bigint generated always as identity primary key,
  conversa_id uuid not null references public.colportagem_conversas (id) on delete cascade,
  autor uuid references public.profiles (id) on delete set null,
  autor_nome text not null check (char_length(autor_nome) between 1 and 120),
  autor_lado text not null check (autor_lado in ('colportor', 'livraria', 'missao')),
  corpo text not null check (char_length(btrim(corpo)) between 1 and 2000),
  created timestamptz not null default now()
);
create index if not exists colportagem_mensagens_conversa_idx on public.colportagem_mensagens (conversa_id, id desc);
create index if not exists colportagem_mensagens_autor_idx on public.colportagem_mensagens (autor, created desc);

create table if not exists public.colportagem_lidas (
  conversa_id uuid not null references public.colportagem_conversas (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  ate bigint not null default 0,
  primary key (conversa_id, profile_id)
);
create index if not exists colportagem_lidas_profile_idx on public.colportagem_lidas (profile_id);

-- Só pelas funções.
alter table public.colportagem_conversas enable row level security;
alter table public.colportagem_mensagens enable row level security;
alter table public.colportagem_lidas enable row level security;
revoke all on public.colportagem_conversas, public.colportagem_mensagens, public.colportagem_lidas from anon, authenticated;

-- Quem participa numa conversa (e com que lado escreve), ou null.
create or replace function private.can_conversar(p_conversa uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c public.colportagem_conversas;
  v_eu uuid := private.meu_colportor();
begin
  select * into c from public.colportagem_conversas where id = p_conversa;
  if c.id is null then return null; end if;
  if c.tipo = 'directa' then
    return case when v_eu in (c.colportor_a, c.colportor_b) then 'colportor' end;
  end if;
  if c.tipo = 'grupo' then
    if exists (select 1 from public.colportagem_grupo_membros m where m.grupo_id = c.grupo_id and m.colporteur_id = v_eu) then return 'colportor'; end if;
    if private.can_manage_colporteurs() then return 'livraria'; end if;
    if exists (select 1 from public.colportagem_grupos g where g.id = c.grupo_id and g.field_id = any (private.missoes_do_utilizador())) then return 'missao'; end if;
    return null;
  end if;
  -- equipa
  if c.colporteur_id = v_eu then return 'colportor'; end if;
  if private.can_manage_colporteurs() then return 'livraria'; end if;
  if private.can_missao_ver_colportor(c.colporteur_id) then return 'missao'; end if;
  return null;
end;
$$;
revoke all on function private.can_conversar(uuid) from public, anon;
grant execute on function private.can_conversar(uuid) to authenticated, service_role;

-- Os participantes de uma conversa (as contas), para os sinais e os avisos.
create or replace function private.participantes_da_conversa(p_conversa uuid)
returns table (profile_id uuid, lado text)
language sql
stable
security definer
set search_path = ''
as $$
  with c as (select * from public.colportagem_conversas where id = p_conversa),
  colportores as (
    select k.profile_id from c join public.colportagem_grupo_membros m on c.tipo = 'grupo' and m.grupo_id = c.grupo_id
      join public.colporteurs k on k.id = m.colporteur_id
    union select k.profile_id from c join public.colporteurs k on c.tipo = 'equipa' and k.id = c.colporteur_id
    union select k.profile_id from c join public.colporteurs k on c.tipo = 'directa' and k.id in (c.colportor_a, c.colportor_b)
  ),
  missao as (
    select e.profile_id from c
      join public.colportagem_missao_equipa e
        on (c.tipo = 'equipa' and e.field_id = private.missao_do_colportor(c.colporteur_id))
        or (c.tipo = 'grupo' and e.field_id = (select g.field_id from public.colportagem_grupos g where g.id = c.grupo_id))
  )
  select profile_id, 'colportor' from colportores where profile_id is not null
  union
  select profile_id, 'missao' from missao;
$$;
revoke all on function private.participantes_da_conversa(uuid) from public, anon, authenticated;

-- A conversa do colportor com a equipa (a sua; ou, para a equipa, a de um colportor). Cria-a se não existir.
create or replace function public.colportagem_conversa_equipa(p_colporteur uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid := coalesce(p_colporteur, private.meu_colportor());
  v_id uuid;
begin
  if v_colp is null then raise exception 'Só um colportor activo conversa com a equipa.' using errcode = '42501'; end if;
  if not (v_colp = private.meu_colportor() or private.can_manage_colporteurs() or private.can_missao_ver_colportor(v_colp)) then
    raise exception 'Sem acesso à conversa deste colportor.' using errcode = '42501';
  end if;
  select id into v_id from public.colportagem_conversas where tipo = 'equipa' and colporteur_id = v_colp;
  if v_id is null then
    insert into public.colportagem_conversas (tipo, colporteur_id) values ('equipa', v_colp)
    on conflict do nothing returning id into v_id;
    if v_id is null then select id into v_id from public.colportagem_conversas where tipo = 'equipa' and colporteur_id = v_colp; end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.colportagem_conversa_equipa(uuid) from public, anon;
grant execute on function public.colportagem_conversa_equipa(uuid) to authenticated;

-- A conversa directa com outro colportor activo (da mesma missão ou de um grupo em comum). Cria-a se não existir.
create or replace function public.colportagem_conversa_directa(p_outro uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := private.meu_colportor();
  v_a uuid;
  v_b uuid;
  v_id uuid;
begin
  if auth.uid() is null or v_eu is null then raise exception 'Só um colportor activo conversa com os colegas.' using errcode = '42501'; end if;
  if p_outro is null or p_outro = v_eu then raise exception 'Escolha um colega.' using errcode = '22023'; end if;
  if not exists (select 1 from public.colportagem_colegas() g where g.id = p_outro) then
    raise exception 'Só com colegas activos da sua missão ou dos seus grupos.' using errcode = '42501';
  end if;
  v_a := least(v_eu, p_outro);
  v_b := greatest(v_eu, p_outro);
  select id into v_id from public.colportagem_conversas where tipo = 'directa' and colportor_a = v_a and colportor_b = v_b;
  if v_id is null then
    insert into public.colportagem_conversas (tipo, colportor_a, colportor_b) values ('directa', v_a, v_b)
    on conflict do nothing returning id into v_id;
    if v_id is null then select id into v_id from public.colportagem_conversas where tipo = 'directa' and colportor_a = v_a and colportor_b = v_b; end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.colportagem_conversa_directa(uuid) from public, anon;
grant execute on function public.colportagem_conversa_directa(uuid) to authenticated;

-- As conversas de quem tem sessão: o título, a última mensagem e quantas estão por ler.
create or replace function public.colportagem_conversas_minhas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := private.meu_colportor();
  v_livraria boolean := private.can_manage_colporteurs();
  v_missoes uuid[] := private.missoes_do_utilizador();
begin
  if v_eu is null and not v_livraria and cardinality(v_missoes) = 0 then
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
        'ultima', (select jsonb_build_object('autor', m.autor_nome, 'corpo', left(m.corpo, 140), 'lado', m.autor_lado)
                     from public.colportagem_mensagens m where m.conversa_id = c.id order by m.id desc limit 1),
        'nao_lidas', (select count(*) from public.colportagem_mensagens m
                       where m.conversa_id = c.id and m.autor is distinct from auth.uid()
                         and m.id > coalesce((select l.ate from public.colportagem_lidas l where l.conversa_id = c.id and l.profile_id = auth.uid()), 0))
      ) as x
      from public.colportagem_conversas c
      where (c.tipo = 'directa' and v_eu in (c.colportor_a, c.colportor_b))
         or (c.tipo = 'equipa' and (c.colporteur_id = v_eu or v_livraria or private.missao_do_colportor(c.colporteur_id) = any (v_missoes)))
         or (c.tipo = 'grupo' and (exists (select 1 from public.colportagem_grupo_membros m where m.grupo_id = c.grupo_id and m.colporteur_id = v_eu)
                                   or v_livraria
                                   or exists (select 1 from public.colportagem_grupos g where g.id = c.grupo_id and g.field_id = any (v_missoes))))
    ) t
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.colportagem_conversas_minhas() from public, anon;
grant execute on function public.colportagem_conversas_minhas() to authenticated;

-- As mensagens de uma conversa (as últimas `p_limite`, ou as anteriores a `p_antes`), e marca-as como lidas.
create or replace function public.colportagem_mensagens_ler(p_conversa uuid, p_antes bigint default null, p_limite integer default 60)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lado text := private.can_conversar(p_conversa);
  v_max bigint;
  v_out jsonb;
begin
  if v_lado is null then raise exception 'Sem acesso a esta conversa.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'autor_nome', m.autor_nome, 'autor_lado', m.autor_lado,
                                               'minha', m.autor = auth.uid(), 'corpo', m.corpo, 'created', m.created) order by m.id), '[]'::jsonb),
         max(m.id)
    into v_out, v_max
    from (select * from public.colportagem_mensagens x
           where x.conversa_id = p_conversa and (p_antes is null or x.id < p_antes)
           order by x.id desc limit least(greatest(coalesce(p_limite, 60), 1), 200)) m;
  if p_antes is null and v_max is not null then
    insert into public.colportagem_lidas (conversa_id, profile_id, ate) values (p_conversa, auth.uid(), v_max)
    on conflict (conversa_id, profile_id) do update set ate = greatest(public.colportagem_lidas.ate, excluded.ate);
    -- os avisos desta conversa ficam lidos
    update public.customer_notifications set read_at = now()
     where customer_id = auth.uid() and read_at is null and href = '/colportor?tab=conversas&conversa=' || p_conversa::text;
  end if;
  return v_out;
end;
$$;
revoke all on function public.colportagem_mensagens_ler(uuid, bigint, integer) from public, anon;
grant execute on function public.colportagem_mensagens_ler(uuid, bigint, integer) to authenticated;

-- Enviar: o nome que aparece é o do colportor, ou «Livraria» / o nome da missão para a equipa.
create or replace function public.colportagem_enviar(p_conversa uuid, p_corpo text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lado text := private.can_conversar(p_conversa);
  v_corpo text := btrim(coalesce(p_corpo, ''));
  v_nome text;
  v_id bigint;
  v_c public.colportagem_conversas;
  v_titulo text;
  p record;
begin
  if v_lado is null then raise exception 'Sem acesso a esta conversa.' using errcode = '42501'; end if;
  if char_length(v_corpo) = 0 then raise exception 'Escreva a mensagem.' using errcode = '22023'; end if;
  if char_length(v_corpo) > 2000 then raise exception 'A mensagem passa dos 2000 caracteres.' using errcode = '22023'; end if;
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
  insert into public.colportagem_mensagens (conversa_id, autor, autor_nome, autor_lado, corpo)
  values (p_conversa, auth.uid(), left(coalesce(v_nome, 'Colportor'), 120), v_lado, v_corpo)
  returning id into v_id;
  update public.colportagem_conversas set ultima_em = now() where id = p_conversa;
  insert into public.colportagem_lidas (conversa_id, profile_id, ate) values (p_conversa, auth.uid(), v_id)
  on conflict (conversa_id, profile_id) do update set ate = greatest(public.colportagem_lidas.ate, excluded.ate);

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
      values (p.profile_id, 'colportagem', left(v_titulo, 120), left(v_corpo, 500), '/colportor?tab=conversas&conversa=' || p_conversa::text);
    end if;
  end loop;
  -- a equipa da livraria: o sinal do painel; um aviso no sino quando um colportor escreve à equipa
  perform private.realtime_signal('painel', 'colportagem', jsonb_build_object('conversa', p_conversa), true);
  if v_c.tipo = 'equipa' and v_lado = 'colportor' then
    insert into public.staff_notifications (staff_id, kind, title, body)
    select pr.id, 'colporteur_message', left(v_titulo, 120), left(v_corpo, 500)
      from public.profiles pr
     where (pr.role = 'admin' or (pr.role = 'manager' and coalesce((pr.permissions -> 'manage_colporteurs') = 'true'::jsonb, false))
            or pr.id in (select x.profile_id from private.participantes_da_conversa(p_conversa) x where x.lado = 'missao'))
       and not exists (select 1 from public.staff_notifications s
                        where s.staff_id = pr.id and s.kind = 'colporteur_message' and s.read_at is null and s.title = left(v_titulo, 120));
  end if;
  return v_id;
end;
$$;
revoke all on function public.colportagem_enviar(uuid, text) from public, anon;
grant execute on function public.colportagem_enviar(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. As campanhas e os grupos com os números (para a aplicação e para o painel)
-- ---------------------------------------------------------------------------------------------------------------
-- Os números de cada grupo no período da campanha (ou dos últimos 30 dias, sem campanha): as horas contadas na
-- aplicação e os relatórios validados (horas, visitas, estudos e vendas) dos membros.
create or replace function public.colportagem_campanhas_lista()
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
  return jsonb_build_object(
    'campanhas', coalesce((
      select jsonb_agg(to_jsonb(k) order by k.inicio desc)
        from public.colportagem_campanhas k
       where private.can_gerir_colportagem_da_missao(k.field_id)
          or (v_eu is not null and (k.field_id is null or k.field_id = private.missao_do_colportor(v_eu)))), '[]'::jsonb),
    'grupos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'nome', g.nome, 'campanha_id', g.campanha_id, 'field_id', g.field_id, 'lider_id', g.lider_id, 'activo', g.activo,
        'sou_lider', g.lider_id is not null and g.lider_id = v_eu,
        'sou_membro', exists (select 1 from public.colportagem_grupo_membros m where m.grupo_id = g.id and m.colporteur_id = v_eu),
        'conversa_id', (select c.id from public.colportagem_conversas c where c.grupo_id = g.id),
        'membros', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'code', k.code, 'full_name', k.full_name, 'photo', coalesce(k.photo, ''),
                                                                 'lider', k.id = g.lider_id,
                                                                 'minutos', coalesce(sess.minutos, 0), 'horas_relatorio', coalesce(rel.horas, 0),
                                                                 'visitas', coalesce(rel.visitas, 0), 'visitas_contadas', coalesce(sess.visitas, 0),
                                                                 'estudos', coalesce(rel.estudos, 0), 'vendas', coalesce(rel.vendas, 0))
                                               order by k.full_name), '[]'::jsonb)
                      from public.colportagem_grupo_membros m
                      join public.colporteurs k on k.id = m.colporteur_id
                      left join lateral (
                        select sum(s.minutes) as minutos, sum(s.visits) as visitas from public.colporteur_work_sessions s
                         where s.colporteur_id = k.id
                           and s.started_at >= coalesce((select (ca.inicio::timestamp at time zone 'Africa/Luanda') from public.colportagem_campanhas ca where ca.id = g.campanha_id), now() - interval '30 days')
                           and s.started_at < coalesce((select ((ca.fim + 1)::timestamp at time zone 'Africa/Luanda') from public.colportagem_campanhas ca where ca.id = g.campanha_id), now() + interval '1 day')
                      ) sess on true
                      left join lateral (
                        select sum(r.hours) as horas, sum(r.visits) as visitas, sum(r.bible_studies) as estudos, sum(r.sales_value) as vendas
                          from public.colporteur_reports r
                         where r.colporteur_id = k.id and r.status = 'validado'
                           and r.week_start + 6 >= coalesce((select ca.inicio from public.colportagem_campanhas ca where ca.id = g.campanha_id), current_date - 30)
                           and r.week_start <= coalesce((select ca.fim from public.colportagem_campanhas ca where ca.id = g.campanha_id), current_date)
                      ) rel on true
                     where m.grupo_id = g.id)
      ) order by g.nome)
        from public.colportagem_grupos g
       where private.can_ver_grupo(g.id)), '[]'::jsonb));
end;
$$;
revoke all on function public.colportagem_campanhas_lista() from public, anon;
grant execute on function public.colportagem_campanhas_lista() to authenticated;
