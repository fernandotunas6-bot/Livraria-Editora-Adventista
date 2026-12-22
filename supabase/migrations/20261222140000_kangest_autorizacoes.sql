-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- O KanGest e o site como um só (pedido do dono a 22/12): quem descarrega o KanGest a partir do site da livraria não
-- começa do zero. Escolhe a organização, entra com a sua conta do site e o KanGest fica ligado, com a empresa, a loja e
-- os dados. Cada conta recebe sozinha a **autorização** desta versão, com o seu nome (docs/KANGEST-AUTORIZACAO.md).
--
-- A autorização é uma por pessoa: um número que não muda, o nome, o perfil, a versão e o estado. Emite-se ao abrir a
-- página /kangest do site, ao instalar o KanGest com a conta, ou para toda a equipa no painel. Revogá-la no painel fecha
-- o KanGest a essa conta: nem instala outro computador, nem entra nos que já estão ligados (`kangest_eu` deixa de dar o
-- perfil). A autorização não dá permissões a ninguém: o que cada um pode fazer continua a vir da conta do site.
--
-- Desfazer: repor `kangest_eu` (20261127172000), apagar as funções e a tabela de baixo.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. As autorizações
-- ---------------------------------------------------------------------------------------------------------------
create sequence if not exists private.kangest_autorizacao_numero;
revoke all on sequence private.kangest_autorizacao_numero from public, anon, authenticated;

create table if not exists public.kangest_autorizacoes (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique,
  profile_id uuid not null unique references public.profiles (id) on delete cascade,
  nome text not null check (length(btrim(nome)) between 1 and 120),
  -- livraria: a equipa, nos computadores da livraria; empresa: qualquer outra conta, na sua empresa ou escola (com o
  -- período de experiência de sempre)
  ambito text not null check (ambito in ('livraria', 'empresa')),
  perfil text check (perfil in ('ADMIN', 'GESTOR', 'CAIXA')),
  versao text not null default '' check (length(versao) <= 40),
  estado text not null default 'activa' check (estado in ('activa', 'revogada')),
  computadores integer not null default 0 check (computadores >= 0),
  emitida_em timestamptz not null default now(),
  renovada_em timestamptz not null default now(),
  revogada_em timestamptz,
  revogada_por uuid references public.profiles (id) on delete set null,
  revogada_motivo text not null default '' check (length(revogada_motivo) <= 300),
  -- o pedido de acesso à livraria de quem ainda não o tem (um botão da página /kangest)
  pedido_em timestamptz,
  pedido_nota text not null default '' check (length(pedido_nota) <= 300),
  check ((ambito = 'livraria') = (perfil is not null))
);
comment on table public.kangest_autorizacoes is
  'A autorização do KanGest de cada conta (docs/KANGEST-AUTORIZACAO.md): o número, o nome, o perfil, a versão e o estado. Só o servidor escreve; cada pessoa lê a sua e quem gere as configurações lê todas.';
create index if not exists kangest_autorizacoes_revogada_por_idx on public.kangest_autorizacoes (revogada_por);
create index if not exists kangest_autorizacoes_renovada_idx on public.kangest_autorizacoes (renovada_em desc);
alter table public.kangest_autorizacoes enable row level security;
revoke all on public.kangest_autorizacoes from public, anon, authenticated;
grant select on public.kangest_autorizacoes to authenticated;
drop policy if exists "kangest_autorizacoes: a sua ou quem gere" on public.kangest_autorizacoes;
create policy "kangest_autorizacoes: a sua ou quem gere" on public.kangest_autorizacoes for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.has_permission('manage_settings')));

-- Quem pode ligar um computador novo sem pedir a ninguém (Painel → KanGest → Autorizações).
alter table public.site_settings add column if not exists kangest_autorizar text not null default 'equipa';
alter table public.site_settings drop constraint if exists site_settings_kangest_autorizar_check;
alter table public.site_settings add constraint site_settings_kangest_autorizar_check
  check (kangest_autorizar in ('equipa', 'gestores', 'administradores'));
comment on column public.site_settings.kangest_autorizar is
  'Quem liga um KanGest novo só com a sua conta: equipa (administradores, gestores e caixas, nas lojas da ficha), gestores (administradores e gestores) ou administradores.';

select private.check_list_add('public.staff_notifications', 'staff_notifications_kind_check', 'kind', array['kangest_autorizacao']);

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Emitir (ou renovar) a autorização de uma conta
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.kangest_autorizar(p_profile uuid, p_perfil text, p_versao text, p_computador boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text;
  v_ambito text := case when p_perfil is null then 'empresa' else 'livraria' end;
  v_versao text := left(btrim(coalesce(p_versao, '')), 40);
  v_nova boolean := false;
  r public.kangest_autorizacoes;
begin
  select left(coalesce(nullif(btrim(p.name), ''), nullif(btrim(p.email), ''), 'Conta sem nome'), 120) into v_nome
    from public.profiles p where p.id = p_profile;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = '22023';
  end if;
  select * into r from public.kangest_autorizacoes a where a.profile_id = p_profile for update;
  if not found then
    insert into public.kangest_autorizacoes (numero, profile_id, nome, ambito, perfil, versao, computadores)
    values ('KG-' || to_char(now() at time zone 'Africa/Luanda', 'YYYY') || '-' || lpad(nextval('private.kangest_autorizacao_numero')::text, 5, '0'),
            p_profile, v_nome, v_ambito, p_perfil, v_versao, case when p_computador then 1 else 0 end)
    on conflict (profile_id) do nothing
    returning * into r;
    v_nova := found;
    if not found then
      select * into r from public.kangest_autorizacoes a where a.profile_id = p_profile;
    end if;
  elsif r.estado = 'activa' then
    update public.kangest_autorizacoes a
       set nome = v_nome, ambito = v_ambito, perfil = p_perfil,
           -- a página do site pode não saber a versão: fica a que havia
           versao = coalesce(nullif(v_versao, ''), a.versao),
           renovada_em = case when p_computador or a.versao is distinct from coalesce(nullif(v_versao, ''), a.versao)
                                or a.perfil is distinct from p_perfil then now() else a.renovada_em end,
           computadores = a.computadores + case when p_computador then 1 else 0 end,
           pedido_em = case when p_perfil is null then a.pedido_em end
     where a.id = r.id
    returning * into r;
  end if;
  return jsonb_build_object(
    'id', r.id, 'numero', r.numero, 'nome', r.nome, 'ambito', r.ambito, 'perfil', r.perfil, 'versao', r.versao, 'estado', r.estado,
    'emitida_em', r.emitida_em, 'renovada_em', r.renovada_em, 'computadores', r.computadores, 'pedido_em', r.pedido_em, 'nova', v_nova);
end;
$$;
comment on function public.kangest_autorizar(uuid, text, text, boolean) is
  'Emite ou renova a autorização do KanGest de uma conta (só o servidor). Uma autorização revogada fica como está.';
revoke all on function public.kangest_autorizar(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.kangest_autorizar(uuid, text, text, boolean) to service_role;

-- O pedido de acesso de quem não é da equipa (ou de uma caixa sem loja na ficha): avisa quem gere os utilizadores.
create or replace function public.kangest_pedir_acesso(p_profile uuid, p_nota text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.kangest_autorizacoes;
begin
  select * into r from public.kangest_autorizacoes a where a.profile_id = p_profile for update;
  if not found then
    raise exception 'Abra primeiro a página do KanGest com a sua conta.' using errcode = '22023';
  end if;
  if r.estado = 'revogada' then
    raise exception 'A autorização desta conta foi revogada: fale com a direcção da livraria.' using errcode = '22023';
  end if;
  -- um pedido por semana chega: os outros não voltam a avisar
  if r.pedido_em is not null and r.pedido_em > now() - interval '7 days' then
    return false;
  end if;
  update public.kangest_autorizacoes a set pedido_em = now(), pedido_nota = left(btrim(coalesce(p_nota, '')), 300) where a.id = r.id;
  insert into public.staff_notifications (staff_id, kind, title, body)
  select p.id, 'kangest_autorizacao', left('Pedido de acesso ao KanGest: ' || r.nome, 120),
         left(coalesce(nullif(btrim(coalesce(p_nota, '')), ''), 'Pediu para trabalhar no KanGest da livraria.')
              || ' Dê-lhe um cargo em Utilizadores, com «KanGest: caixa» ou «KanGest: gestor».', 500)
    from public.profiles p
   where p.role = 'admin' or (p.role = 'manager' and p.permissions -> 'manage_users' = 'true'::jsonb);
  return true;
end;
$$;
revoke all on function public.kangest_pedir_acesso(uuid, text) from public, anon, authenticated;
grant execute on function public.kangest_pedir_acesso(uuid, text) to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. No painel: revogar ou voltar a dar, e emitir para toda a equipa
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.kangest_autorizacao_estado(p_id uuid, p_activa boolean, p_motivo text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.kangest_autorizacoes;
begin
  if not private.has_permission('manage_settings') then
    raise exception 'Sem permissão para esta operação.' using errcode = '42501';
  end if;
  select * into r from public.kangest_autorizacoes a where a.id = p_id for update;
  if not found then
    raise exception 'Autorização desconhecida.' using errcode = '22023';
  end if;
  if not p_activa and r.profile_id = auth.uid() then
    raise exception 'Não pode revogar a sua própria autorização.' using errcode = '22023';
  end if;
  if not p_activa and r.perfil = 'ADMIN' and not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') then
    raise exception 'Só um administrador revoga a autorização de outro administrador.' using errcode = '42501';
  end if;
  update public.kangest_autorizacoes a
     set estado = case when p_activa then 'activa' else 'revogada' end,
         revogada_em = case when p_activa then null else now() end,
         revogada_por = case when p_activa then null else auth.uid() end,
         revogada_motivo = case when p_activa then '' else left(btrim(coalesce(p_motivo, '')), 300) end
   where a.id = p_id;
end;
$$;
revoke all on function public.kangest_autorizacao_estado(uuid, boolean, text) from public, anon;
grant execute on function public.kangest_autorizacao_estado(uuid, boolean, text) to authenticated;

-- Para toda a equipa de uma vez (quando sai uma versão nova): cada conta com acesso recebe a sua autorização e um aviso
-- no painel, com o nome. Quem já a tem nesta versão não é avisado outra vez.
create or replace function public.kangest_autorizar_equipa(p_versao text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_versao text := left(btrim(coalesce(p_versao, '')), 40);
  v_total integer := 0;
  v_perfil text;
  a jsonb;
  p record;
begin
  if not private.has_permission('manage_settings') then
    raise exception 'Sem permissão para esta operação.' using errcode = '42501';
  end if;
  if v_versao = '' then
    raise exception 'Falta a versão do KanGest.' using errcode = '22023';
  end if;
  for p in
    select pr.id, pr.role, pr.permissions, coalesce(nullif(btrim(pr.name), ''), 'colega') as nome, k.versao, k.estado
      from public.profiles pr
      left join public.kangest_autorizacoes k on k.profile_id = pr.id
     where pr.role in ('admin', 'manager')
  loop
    if p.estado = 'revogada' or p.versao = v_versao then
      continue;
    end if;
    -- o mesmo papel que `kangest_eu` dá
    v_perfil := case
      when p.role = 'admin' then 'ADMIN'
      when p.permissions -> 'kangest_gestor' = 'true'::jsonb then 'GESTOR'
      when p.permissions -> 'kangest_caixa' = 'true'::jsonb then 'CAIXA'
      else 'GESTOR'
    end;
    a := public.kangest_autorizar(p.id, v_perfil, v_versao, false);
    insert into public.staff_notifications (staff_id, kind, title, body)
    values (p.id, 'kangest_autorizacao', left('Olá, ' || split_part(p.nome, ' ', 1) || ': o seu KanGest ' || v_versao || ' está autorizado', 120),
            left('A autorização ' || (a ->> 'numero') || ' está em seu nome. Descarregue o KanGest na página «KanGest» do site e entre com a sua conta: a loja, os artigos e os clientes chegam sozinhos.', 500));
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;
revoke all on function public.kangest_autorizar_equipa(text) from public, anon;
grant execute on function public.kangest_autorizar_equipa(text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. O registo de segurança
-- ---------------------------------------------------------------------------------------------------------------
create or replace function private.audit_kangest_autorizacoes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.estado is distinct from old.estado then
    perform private.audit_write(
      'kangest_autorizacoes', new.id::text, 'update',
      left(case when new.estado = 'revogada' then 'Autorização do KanGest revogada: ' else 'Autorização do KanGest dada outra vez: ' end
        || new.nome || ' (' || new.numero || ')', 300),
      jsonb_build_object('estado', jsonb_build_object('antes', old.estado, 'depois', new.estado), 'motivo', new.revogada_motivo),
      new.estado = 'revogada');
  elsif new.computadores > old.computadores then
    perform private.audit_write(
      'kangest_autorizacoes', new.id::text, 'update',
      left('KanGest novo ligado com a conta de ' || new.nome || ' (' || new.numero || ')', 300),
      jsonb_build_object('computadores', jsonb_build_object('antes', old.computadores, 'depois', new.computadores), 'versao', new.versao),
      false);
  end if;
  return null;
end;
$$;
revoke execute on function private.audit_kangest_autorizacoes() from public, anon, authenticated;
drop trigger if exists kangest_autorizacoes_audit on public.kangest_autorizacoes;
create trigger kangest_autorizacoes_audit
  after update on public.kangest_autorizacoes
  for each row execute function private.audit_kangest_autorizacoes();

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Uma autorização revogada fecha o KanGest à conta
-- ---------------------------------------------------------------------------------------------------------------
create or replace function public.kangest_eu(p_posto uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_perfil text;
  v_lojas text[];
  v_loja_do_posto text;
  v_revogada boolean;
  r record;
begin
  if v_uid is null then
    raise exception 'Entre com a sua conta.' using errcode = '42501';
  end if;
  select p.id, p.role, coalesce(nullif(btrim(p.name), ''), u.email) as nome, u.email, nullif(btrim(coalesce(p.phone, '')), '') as telefone,
         sr.name as cargo
    into r
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.staff_roles sr on sr.id = p.staff_role_id
   where p.id = v_uid;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = '42501';
  end if;
  v_revogada := exists (select 1 from public.kangest_autorizacoes a where a.profile_id = v_uid and a.estado = 'revogada');
  -- o mesmo papel do site (pedido do dono a 27/11): o administrador é Administrador; o gestor é Gestor, a não ser que
  -- tenha só «KanGest: caixa» (a opção manual para o limitar à caixa). Com a autorização revogada, nenhum; e, passado o
  -- prazo dos dois passos sem os activar, também não (desde 27/11 o papel do administrador e do gestor saltava essa
  -- regra: a conta entrava no KanGest só com a senha, quando o painel já a recusava).
  v_perfil := case
    when v_revogada or not private.mfa_satisfied() then null
    when r.role = 'admin' then 'ADMIN'
    when private.has_permission('kangest_gestor') then 'GESTOR'
    when private.has_permission('kangest_caixa') then 'CAIXA'
    when r.role = 'manager' then 'GESTOR'
  end;
  v_lojas := private.my_store_ids();
  if p_posto is not null then
    select k.store_id into v_loja_do_posto from public.kangest_postos k where k.id = p_posto;
  end if;
  return jsonb_build_object(
    'id', r.id, 'nome', r.nome, 'email', r.email, 'telefone', r.telefone, 'cargo', r.cargo,
    'perfil', v_perfil,
    'revogada', v_revogada,
    'lojas', to_jsonb(v_lojas),
    'mfa', private.mfa_satisfied(),
    'posto_na_ficha', case
      when p_posto is null or v_loja_do_posto is null or coalesce(array_length(v_lojas, 1), 0) = 0 then null
      else v_loja_do_posto = any (v_lojas)
    end
  );
end;
$$;
comment on function public.kangest_eu(uuid) is
  'O KanGest Livraria, com a sessão da pessoa: o nome, o email, o telefone, o perfil (o mesmo papel do site: ADMIN, GESTOR, CAIXA com só «KanGest: caixa», ou null; null também com a autorização revogada), o cargo, as lojas, os dois passos e se o posto é da loja da ficha.';
revoke all on function public.kangest_eu(uuid) from public, anon;
grant execute on function public.kangest_eu(uuid) to authenticated;
