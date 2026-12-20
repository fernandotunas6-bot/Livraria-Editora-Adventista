-- O espaço de cada igreja (pedido do dono a 1/12: «melhorar os links de criar conta de colportores para que cada igreja
-- possa criar e ter um espaço de cada igreja; por exemplo, ao criar uma conta, dar acesso ou permissões para cuidar de
-- uma igreja»).
--
-- Cuidar de uma igreja não é ser da equipa (o pastor ou o ancião têm uma conta normal): é ter uma linha activa em
-- `church_caretakers`, como ser colportor é ter uma linha activa em `colporteurs`. Quem cuida de uma igreja:
-- - vê o espaço dela (/igreja): o link de candidatura para partilhar, as candidaturas, os colportores com as horas, as
--   vendas e as entregas do ano, e os contactos da igreja;
-- - confirma (ou não) cada candidatura da igreja, com uma nota: é o passo «a equipa confirma a recomendação» que antes
--   se fazia por telefone. Aprovar continua com a equipa (o código CPT-, a conta corrente);
-- - actualiza os contactos da igreja (telefone, email, responsável, membros e localização).
--
-- Como se chega lá: a equipa (Registo da Igreja ou Colportagem) gera, na ficha da igreja, um **link de acesso** com
-- validade de 7 dias e de uso único. Quem o abre entra ou cria conta e aceita: fica a cuidar da igreja. O token só se
-- guarda como resumo (SHA-256). Dar, aceitar e retirar o acesso fica no registo de segurança.
--
-- Reverter: drop das funções novas, das tabelas church_caretakers e church_invites, das colunas church_confirmed* e
-- church_note de colporteurs, e repor public.church_colporteurs de 20261114200000.

-- 1. Quem cuida de cada igreja -----------------------------------------------------------------------------------------
create table if not exists public.church_caretakers (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'responsavel' check (role in ('responsavel', 'pastor', 'anciao', 'secretario')),
  active boolean not null default true,
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (church_id, profile_id)
);
create index if not exists church_caretakers_profile_idx on public.church_caretakers (profile_id);
create index if not exists church_caretakers_granted_by_idx on public.church_caretakers (granted_by);
comment on table public.church_caretakers is
  'Quem cuida de cada igreja (pastor, ancião, secretário): vê o espaço da igreja e confirma as candidaturas. Não é da equipa.';
alter table public.church_caretakers enable row level security;
revoke all on public.church_caretakers from public, anon;
grant select on public.church_caretakers to authenticated;
drop policy if exists "church_caretakers: o próprio e a equipa" on public.church_caretakers;
create policy "church_caretakers: o próprio e a equipa" on public.church_caretakers for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.can_read_church_registry()));

-- 2. Os links de acesso (convites) -------------------------------------------------------------------------------------
create table if not exists public.church_invites (
  id uuid primary key default gen_random_uuid(),
  church_id uuid not null references public.churches(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  role text not null default 'responsavel' check (role in ('responsavel', 'pastor', 'anciao', 'secretario')),
  note text not null default '' check (length(note) <= 200),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references public.profiles(id) on delete set null,
  revoked_at timestamptz
);
create index if not exists church_invites_church_idx on public.church_invites (church_id);
create index if not exists church_invites_created_by_idx on public.church_invites (created_by);
create index if not exists church_invites_used_by_idx on public.church_invites (used_by);
comment on table public.church_invites is
  'Links de acesso para cuidar de uma igreja: uso único, 7 dias; o token só como SHA-256. Só pelas funções.';
alter table public.church_invites enable row level security;
revoke all on public.church_invites from public, anon, authenticated;

-- 3. A confirmação da igreja em cada candidatura -----------------------------------------------------------------------
alter table public.colporteurs
  add column if not exists church_confirmed text not null default '' check (church_confirmed in ('', 'sim', 'nao')),
  add column if not exists church_confirmed_at timestamptz,
  add column if not exists church_confirmed_by uuid references public.profiles(id) on delete set null,
  add column if not exists church_note text not null default '' check (length(church_note) <= 500);
create index if not exists colporteurs_church_confirmed_by_idx on public.colporteurs (church_confirmed_by);
comment on column public.colporteurs.church_confirmed is
  'A igreja confirma a candidatura (sim), não a confirma (nao) ou ainda não respondeu (vazio). Quem aprova é a equipa.';

-- 4. As regras --------------------------------------------------------------------------------------------------------
create or replace function private.cuida_da_igreja(p_church uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.church_caretakers t join public.churches c on c.id = t.church_id
     where t.church_id = p_church and t.profile_id = (select auth.uid()) and t.active and c.active);
$$;
revoke all on function private.cuida_da_igreja(uuid) from public, anon;
grant execute on function private.cuida_da_igreja(uuid) to authenticated, service_role;

-- quem dá e tira o acesso: a equipa do Registo da Igreja ou da Colportagem
create or replace function private.can_give_church_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_permission('manage_church_registry') or private.can_manage_colporteurs();
$$;
revoke all on function private.can_give_church_access() from public, anon;
grant execute on function private.can_give_church_access() to authenticated, service_role;

-- A ficha da igreja (20261114200000): igual, e também para quem cuida dela.
create or replace function public.church_colporteurs(p_church_id uuid default null, p_year integer default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ano integer := coalesce(p_year, extract(year from now() at time zone 'Africa/Luanda')::int);
  v_ini date := make_date(v_ano, 1, 1);
  v_fim date := make_date(v_ano + 1, 1, 1);
begin
  -- a equipa vê todas; quem cuida de uma igreja vê a ficha dela (o espaço da igreja, 20261201140000)
  if not (private.can_manage_colporteurs() or private.can_read_church_registry()
          or (p_church_id is not null and private.cuida_da_igreja(p_church_id))) then
    raise exception 'Sem permissão para ver as igrejas e os colportores.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'church_id', ch.id, 'cn', ch.cn, 'name', ch.name, 'kind', ch.kind, 'active', ch.active,
      'district', d.name, 'district_id', d.id,
      'field', coalesce(nullif(f.short_name, ''), f.name), 'field_id', f.id,
      'active_count', s.activos, 'candidates', s.candidaturas, 'suspended', s.suspensos,
      'by_category', s.categorias,
      'hours', s.horas, 'sales', s.vendas, 'deliveries', s.entregas,
      'rating_avg', s.media, 'rating_count', s.avaliacoes,
      'colporteurs', case when p_church_id is null then null else (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', c.id, 'code', c.code, 'full_name', c.full_name, 'category', c.category, 'status', c.status,
          'phone', c.phone, 'start_date', c.start_date,
          'store', (select s.name from public.physical_stores s where s.id = c.store_id),
          'rating_avg', (select round(avg(r.rating)::numeric, 2) from public.colporteur_reviews r where r.colporteur_id = c.id and not r.hidden),
          'rating_count', (select count(*) from public.colporteur_reviews r where r.colporteur_id = c.id and not r.hidden))
          order by (c.status = 'activo') desc, c.full_name), '[]'::jsonb)
        from public.colporteurs c where c.church_id = ch.id and c.status <> 'recusado') end
    ) order by f.name nulls last, d.name nulls last, ch.name)
    from public.churches ch
    left join public.church_districts d on d.id = ch.district_id
    left join public.church_fields f on f.id = ch.field_id
    cross join lateral (
      select
        count(*) filter (where c.status = 'activo')::int as activos,
        count(*) filter (where c.status in ('candidatura', 'em_analise'))::int as candidaturas,
        count(*) filter (where c.status = 'suspenso')::int as suspensos,
        coalesce((select jsonb_object_agg(x.category, x.n) from (
          select c2.category, count(*)::int n from public.colporteurs c2
          where c2.church_id = ch.id and c2.status = 'activo' group by c2.category) x), '{}'::jsonb) as categorias,
        coalesce((select sum(rp.hours) from public.colporteur_reports rp join public.colporteurs c3 on c3.id = rp.colporteur_id
          where c3.church_id = ch.id and rp.status = 'validado' and rp.week_start >= v_ini and rp.week_start < v_fim), 0) as horas,
        coalesce((select sum(rp.sales_value) from public.colporteur_reports rp join public.colporteurs c3 on c3.id = rp.colporteur_id
          where c3.church_id = ch.id and rp.status = 'validado' and rp.week_start >= v_ini and rp.week_start < v_fim), 0) as vendas,
        (select count(*)::int from public.colporteur_deliveries dl join public.colporteurs c4 on c4.id = dl.colporteur_id
          where c4.church_id = ch.id and dl.status = 'delivered' and dl.delivered_at >= v_ini and dl.delivered_at < v_fim) as entregas,
        (select round(avg(r.rating)::numeric, 2) from public.colporteur_reviews r join public.colporteurs c5 on c5.id = r.colporteur_id
          where c5.church_id = ch.id and not r.hidden) as media,
        (select count(*)::int from public.colporteur_reviews r join public.colporteurs c5 on c5.id = r.colporteur_id
          where c5.church_id = ch.id and not r.hidden) as avaliacoes
      from public.colporteurs c where c.church_id = ch.id
    ) s
    where (p_church_id is null and ch.active) or ch.id = p_church_id), '[]'::jsonb);
end;
$$;

-- 5. A equipa: quem cuida, os links, gerar, anular e retirar -----------------------------------------------------------
create or replace function public.church_access_list(p_church uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_give_church_access() then
    raise exception 'Sem permissão para gerir o acesso às igrejas.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'caretakers', coalesce((select jsonb_agg(jsonb_build_object(
        'id', t.id, 'role', t.role, 'active', t.active, 'granted_at', t.granted_at, 'revoked_at', t.revoked_at,
        'name', coalesce(nullif(p.name, ''), p.email), 'email', p.email)
        order by t.active desc, t.granted_at desc)
      from public.church_caretakers t join public.profiles p on p.id = t.profile_id where t.church_id = p_church), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'role', i.role, 'note', i.note, 'created_at', i.created_at, 'expires_at', i.expires_at,
        'used_at', i.used_at, 'revoked_at', i.revoked_at,
        'state', case when i.revoked_at is not null then 'anulado' when i.used_at is not null then 'usado'
                      when i.expires_at < now() then 'expirado' else 'por_usar' end)
        order by i.created_at desc)
      from public.church_invites i where i.church_id = p_church and i.created_at > now() - interval '90 days'), '[]'::jsonb));
end;
$$;
revoke all on function public.church_access_list(uuid) from public, anon;
grant execute on function public.church_access_list(uuid) to authenticated;

-- Um link novo: o token devolve-se uma vez (só fica o resumo). 7 dias, uso único.
create or replace function public.church_invite_create(p_church uuid, p_role text default 'responsavel', p_note text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_id uuid;
  v_nome text;
  v_ate timestamptz := now() + interval '7 days';
begin
  if not private.can_give_church_access() then
    raise exception 'Sem permissão para gerir o acesso às igrejas.' using errcode = '42501';
  end if;
  select name into v_nome from public.churches where id = p_church and active;
  if v_nome is null then
    raise exception 'Igreja não encontrada (ou desactivada).' using errcode = 'P0002';
  end if;
  insert into public.church_invites (church_id, token_hash, role, note, created_by, expires_at)
  values (p_church, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), coalesce(nullif(p_role, ''), 'responsavel'),
          left(btrim(coalesce(p_note, '')), 200), (select auth.uid()), v_ate)
  returning id into v_id;
  perform private.audit_write('church_invites', v_id::text, 'insert',
    'Link de acesso para cuidar da igreja ' || v_nome, jsonb_build_object('role', p_role, 'note', p_note), false);
  return jsonb_build_object('id', v_id, 'token', v_token, 'expires_at', v_ate);
end;
$$;
revoke all on function public.church_invite_create(uuid, text, text) from public, anon;
grant execute on function public.church_invite_create(uuid, text, text) to authenticated;

create or replace function public.church_invite_revoke(p_invite uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can_give_church_access() then
    raise exception 'Sem permissão para gerir o acesso às igrejas.' using errcode = '42501';
  end if;
  update public.church_invites set revoked_at = now() where id = p_invite and used_at is null and revoked_at is null;
end;
$$;
revoke all on function public.church_invite_revoke(uuid) from public, anon;
grant execute on function public.church_invite_revoke(uuid) to authenticated;

-- Retirar o acesso: a equipa, ou o próprio (deixar de cuidar).
create or replace function public.church_caretaker_revoke(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.church_caretakers;
begin
  select * into t from public.church_caretakers where id = p_id;
  if not found then return; end if;
  if not (private.can_give_church_access() or t.profile_id = (select auth.uid())) then
    raise exception 'Sem permissão para retirar este acesso.' using errcode = '42501';
  end if;
  update public.church_caretakers set active = false, revoked_at = now() where id = p_id and active;
  perform private.audit_write('church_caretakers', p_id::text, 'update', 'Acesso à igreja retirado',
    jsonb_build_object('church_id', t.church_id, 'profile_id', t.profile_id), false);
end;
$$;
revoke all on function public.church_caretaker_revoke(uuid) from public, anon;
grant execute on function public.church_caretaker_revoke(uuid) to authenticated;

-- 6. O link de acesso: ver para que igreja é (sem conta) e aceitar (com conta) ------------------------------------------
create or replace function public.church_invite_peek(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object(
      'church', c.name, 'cn', c.cn, 'district', d.name, 'role', i.role,
      'valid', i.used_at is null and i.revoked_at is null and i.expires_at > now() and c.active,
      'reason', case when i.revoked_at is not null then 'Este link foi anulado.'
                     when i.used_at is not null then 'Este link já foi usado.'
                     when i.expires_at <= now() then 'Este link já expirou: peça outro à Livraria.'
                     when not c.active then 'Esta igreja já não está activa no registo.' else '' end)
    from public.church_invites i
    join public.churches c on c.id = i.church_id
    left join public.church_districts d on d.id = c.district_id
    where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')),
    jsonb_build_object('valid', false, 'reason', 'Este link não é válido.'));
$$;
revoke all on function public.church_invite_peek(text) from public;
grant execute on function public.church_invite_peek(text) to anon, authenticated;

create or replace function public.church_invite_accept(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.church_invites;
  v_eu uuid := (select auth.uid());
  v_id uuid;
begin
  if v_eu is null then
    raise exception 'Entre na sua conta (ou crie uma) para aceitar.' using errcode = '42501';
  end if;
  select * into i from public.church_invites
   where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') for update;
  if not found then
    raise exception 'Este link não é válido.' using errcode = 'P0002';
  end if;
  if i.revoked_at is not null or i.used_at is not null or i.expires_at <= now()
     or not exists (select 1 from public.churches c where c.id = i.church_id and c.active) then
    raise exception 'Este link já não serve: peça outro à Livraria.' using errcode = '22023';
  end if;
  insert into public.church_caretakers (church_id, profile_id, role, granted_by)
  values (i.church_id, v_eu, i.role, i.created_by)
  on conflict (church_id, profile_id) do update
    set active = true, revoked_at = null, role = excluded.role, granted_by = excluded.granted_by, granted_at = now()
  returning id into v_id;
  update public.church_invites set used_at = now(), used_by = v_eu where id = i.id;
  perform private.audit_write('church_caretakers', v_id::text, 'insert', 'Aceitou cuidar de uma igreja (link de acesso)',
    jsonb_build_object('church_id', i.church_id, 'role', i.role), false);
  return jsonb_build_object('church_id', i.church_id,
    'name', (select name from public.churches where id = i.church_id));
end;
$$;
revoke all on function public.church_invite_accept(text) from public, anon;
grant execute on function public.church_invite_accept(text) to authenticated;

-- 7. O espaço da igreja ----------------------------------------------------------------------------------------------
create or replace function public.my_churches()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'church_id', c.id, 'cn', c.cn, 'name', c.name, 'kind', c.kind, 'role', t.role,
      'district', d.name, 'field', coalesce(nullif(f.short_name, ''), f.name))
      order by c.name), '[]'::jsonb)
    from public.church_caretakers t
    join public.churches c on c.id = t.church_id and c.active
    left join public.church_districts d on d.id = c.district_id
    left join public.church_fields f on f.id = c.field_id
   where t.profile_id = (select auth.uid()) and t.active;
$$;
revoke all on function public.my_churches() from public, anon;
grant execute on function public.my_churches() to authenticated;

create or replace function public.church_space(p_church uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (private.cuida_da_igreja(p_church) or private.can_read_church_registry()) then
    raise exception 'Não cuida desta igreja.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'church', (select jsonb_build_object(
        'id', c.id, 'cn', c.cn, 'name', c.name, 'kind', c.kind, 'address', c.address, 'phone', c.phone, 'email', c.email,
        'responsible_name', c.responsible_name, 'members_count', c.members_count, 'latitude', c.latitude,
        'longitude', c.longitude, 'district', d.name, 'field', coalesce(nullif(f.short_name, ''), f.name),
        'province', c.province_id, 'municipality', c.municipality_id)
      from public.churches c
      left join public.church_districts d on d.id = c.district_id
      left join public.church_fields f on f.id = c.field_id
      where c.id = p_church),
    'candidates', coalesce((select jsonb_agg(jsonb_build_object(
        'id', k.id, 'full_name', k.full_name, 'phone', k.phone, 'email', k.email, 'status', k.status,
        'requested_category', k.requested_category, 'weekly_hours', k.weekly_hours, 'is_student', k.is_student,
        'school', k.school, 'motivation', k.motivation, 'created', k.created,
        'pastor', coalesce((select nullif(btrim(concat_ws(' ', p.title, p.name)), '') from public.pastors p where p.id = k.recommended_by_pastor_id), nullif(k.recommended_by_name, '')),
        'recommendation_ok', k.recommendation_ok,
        'church_confirmed', k.church_confirmed, 'church_note', k.church_note, 'church_confirmed_at', k.church_confirmed_at)
        order by k.created desc)
      from public.colporteurs k where k.church_id = p_church and k.status in ('candidatura', 'em_analise')), '[]'::jsonb),
    'summary', (select x from jsonb_array_elements(public.church_colporteurs(p_church, null)) x limit 1));
end;
$$;
revoke all on function public.church_space(uuid) from public, anon;
grant execute on function public.church_space(uuid) to authenticated;

-- A igreja confirma (ou não) uma candidatura sua, com uma nota. Só enquanto está por decidir.
create or replace function public.church_confirm_candidate(p_colporteur uuid, p_answer text, p_note text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.colporteurs;
begin
  select * into k from public.colporteurs where id = p_colporteur for update;
  if not found or k.church_id is null or not private.cuida_da_igreja(k.church_id) then
    raise exception 'Esta candidatura não é da sua igreja.' using errcode = '42501';
  end if;
  if k.status not in ('candidatura', 'em_analise') then
    raise exception 'Esta candidatura já foi decidida pela Livraria.' using errcode = '22023';
  end if;
  if coalesce(p_answer, '') not in ('sim', 'nao', '') then
    raise exception 'Responda sim ou não.' using errcode = '22023';
  end if;
  update public.colporteurs
     set church_confirmed = coalesce(p_answer, ''), church_note = left(btrim(coalesce(p_note, '')), 500),
         church_confirmed_at = case when coalesce(p_answer, '') = '' then null else now() end,
         church_confirmed_by = case when coalesce(p_answer, '') = '' then null else (select auth.uid()) end
   where id = p_colporteur;
  return jsonb_build_object('id', p_colporteur, 'church_confirmed', coalesce(p_answer, ''));
end;
$$;
revoke all on function public.church_confirm_candidate(uuid, text, text) from public, anon;
grant execute on function public.church_confirm_candidate(uuid, text, text) to authenticated;

-- Os contactos da igreja: quem cuida dela actualiza-os (as regras de cada campo são as da tabela).
create or replace function public.church_update_contacts(
  p_church uuid, p_phone text, p_email text, p_responsible_name text, p_members_count integer,
  p_latitude double precision default null, p_longitude double precision default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tel text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
begin
  if not (private.cuida_da_igreja(p_church) or private.has_permission('manage_church_registry')) then
    raise exception 'Não cuida desta igreja.' using errcode = '42501';
  end if;
  -- «+244 923 …» guarda-se como 923…
  if length(v_tel) = 12 and v_tel like '244%' then v_tel := substr(v_tel, 4); end if;
  update public.churches
     set phone = v_tel,
         email = lower(btrim(coalesce(p_email, ''))),
         responsible_name = left(btrim(coalesce(p_responsible_name, '')), 120),
         members_count = p_members_count,
         latitude = p_latitude, longitude = p_longitude, updated = now()
   where id = p_church;
  return public.church_space(p_church) -> 'church';
end;
$$;
revoke all on function public.church_update_contacts(uuid, text, text, text, integer, double precision, double precision) from public, anon;
grant execute on function public.church_update_contacts(uuid, text, text, text, integer, double precision, double precision) to authenticated;
