-- Colportagem: as missões confirmam os relatórios, o colportor conta as horas de trabalho e fotografa o relatório em
-- papel (pedido do dono a 2/12: «refinar as permissões para as missões controlarem os relatórios dos colportores…,
-- configurar o colportor e a aplicação para os relatórios serem escaneados, inseridos, ou, ao começar o trabalho,
-- contar as horas e registar»).
--
-- Decisões do dono (2/12): a missão confirma ou devolve; a livraria valida (as vendas, o stock em mão e a comissão
-- continuam com ela). A fotografia fica com o relatório da semana.
--
-- 1. Permissão nova colportagem_missao («Colportagem da missão»). As três listas de chaves mudam juntas
--    (private.permission_keys aqui; app/web/src/lib/permissions.js; supabase/functions/app/permissions.ts).
-- 2. public.colportagem_missao_equipa — quem responde por cada missão (director de publicações, secretário,
--    auxiliar). Com a permissão, a pessoa vê só os colportores das missões a que pertence. Define-a quem gere a
--    colportagem.
-- 3. A missão de cada colportor: a da igreja; senão, a do distrito da igreja; senão, a que tem mais distritos na
--    província do colportor (private.missao_do_colportor).
-- 4. Leitura: a equipa da missão lê os seus colportores, os relatórios e as sessões de trabalho deles, e o registo da
--    Igreja (só leitura, como quem gere a colportagem).
-- 5. Confirmação da missão: colporteur_reports.missao_confirmado_em/por/nota; public.colportagem_missao_confirmar e
--    public.colportagem_missao_devolver. Um relatório que volta a ser enviado perde a confirmação. Por omissão
--    (colporteur_settings.missao_confirma_antes = true), a livraria só valida depois da missão confirmar — quando a
--    missão do colportor tem equipa; sem equipa, valida como antes. A equipa desliga-o nas Definições.
-- 6. Avisos: um relatório enviado avisa também a equipa da missão do colportor (o sino do painel).
-- 7. public.colporteur_work_sessions — as sessões de trabalho que o colportor conta na aplicação («Começar o
--    trabalho»): início, fim, minutos trabalhados (sem as pausas), e o que foi contando (visitas, orações, literatura
--    oferecida, estudos bíblicos, interessados). Gravam-se pela função public.colporteur_work_save, com um id do
--    telemóvel (client_id) para a fila sem Internet não duplicar. O relatório da semana soma-as.
-- 8. As fotografias do relatório em papel: colporteur_reports.fotos (até 6 caminhos no balde privado «colportagem»,
--    pasta relatorios/<id do colportor>/). Escreve o próprio colportor ou a equipa; lêem o próprio, a equipa da
--    colportagem e a da missão.
--
-- Reverter: drop das funções public.colportagem_missao_*, public.colporteur_work_*, public.colporteur_report_fotos,
-- private.missao_do_colportor, private.missoes_do_utilizador, private.can_missao_ver_colportor,
-- private.colporteur_reports_missao*, private.pode_ler_colportagem_ficheiro; das tabelas colporteur_work_sessions e
-- colportagem_missao_equipa; das colunas missao_* e fotos de colporteur_reports e missao_confirma_antes de
-- colporteur_settings; das políticas novas; do balde «colportagem»; e repor private.permission_keys,
-- private.can_read_church_registry como estavam.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. A permissão
-- ---------------------------------------------------------------------------------------------------------------
create or replace function private.permission_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['manage_catalog','manage_orders','manage_settings','manage_users','manage_payments',
               'confirm_payments','view_reports','manage_marketing','manage_church_registry','manage_colporteurs',
               'manage_production','manage_staff','manage_finance','edit_reports','manage_store_stock',
               'view_store_dashboard','kangest_caixa','kangest_gestor','colportagem_missao'];
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. A equipa de cada missão
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.colportagem_missao_equipa (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.church_fields (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  papel text not null default 'director' check (papel in ('director', 'secretario', 'auxiliar')),
  created timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  unique (field_id, profile_id)
);
create index if not exists colportagem_missao_equipa_profile_idx on public.colportagem_missao_equipa (profile_id);
create index if not exists colportagem_missao_equipa_created_by_idx on public.colportagem_missao_equipa (created_by);
alter table public.colportagem_missao_equipa enable row level security;
revoke all on public.colportagem_missao_equipa from anon, authenticated;
grant select on public.colportagem_missao_equipa to authenticated;
drop policy if exists "colportagem_missao_equipa: equipa ou o próprio lê" on public.colportagem_missao_equipa;
create policy "colportagem_missao_equipa: equipa ou o próprio lê" on public.colportagem_missao_equipa for select to authenticated
  using ((select private.can_manage_colporteurs()) or profile_id = (select auth.uid()));

-- As missões da pessoa com sessão (com a permissão; um administrador não tem missão: vê tudo pela colportagem).
create or replace function private.missoes_do_utilizador()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.has_permission('colportagem_missao')
              then coalesce((select array_agg(e.field_id) from public.colportagem_missao_equipa e where e.profile_id = (select auth.uid())), '{}'::uuid[])
              else '{}'::uuid[] end;
$$;
revoke all on function private.missoes_do_utilizador() from public, anon;
grant execute on function private.missoes_do_utilizador() to authenticated, service_role;

-- Definir e retirar (quem gere a colportagem). A pessoa tem de ter uma conta da equipa (admin ou gestor).
create or replace function public.colportagem_missao_definir(p_field uuid, p_profile uuid, p_papel text default 'director')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.assert_colporteurs();
  if not exists (select 1 from public.church_fields f where f.id = p_field) then
    raise exception 'Missão desconhecida.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_profile and p.role in ('admin', 'manager')) then
    raise exception 'Só uma conta da equipa (gestor) pode responder por uma missão. Dê-lhe primeiro «Colportagem da missão» em Utilizadores.' using errcode = '22023';
  end if;
  insert into public.colportagem_missao_equipa (field_id, profile_id, papel, created_by)
  values (p_field, p_profile, case when p_papel in ('director', 'secretario', 'auxiliar') then p_papel else 'director' end, auth.uid())
  on conflict (field_id, profile_id) do update set papel = excluded.papel
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.colportagem_missao_definir(uuid, uuid, text) from public, anon;
grant execute on function public.colportagem_missao_definir(uuid, uuid, text) to authenticated;

create or replace function public.colportagem_missao_retirar(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_colporteurs();
  delete from public.colportagem_missao_equipa where id = p_id;
end;
$$;
revoke all on function public.colportagem_missao_retirar(uuid) from public, anon;
grant execute on function public.colportagem_missao_retirar(uuid) to authenticated;

-- Para o painel (Colportagem → Missões): a equipa de cada missão, com o nome e o email, e as contas que podem entrar
-- (gestores com «Colportagem da missão»). Só quem gere a colportagem.
create or replace function public.colportagem_missoes_painel()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_colporteurs();
  return jsonb_build_object(
    'equipa', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'field_id', e.field_id, 'profile_id', e.profile_id, 'papel', e.papel,
                                          'nome', coalesce(nullif(p.name, ''), p.email), 'email', p.email,
                                          'com_permissao', p.role = 'admin' or coalesce((p.permissions -> 'colportagem_missao') = 'true'::jsonb, false))
                       order by e.created)
        from public.colportagem_missao_equipa e join public.profiles p on p.id = e.profile_id), '[]'::jsonb),
    'candidatos', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nome', coalesce(nullif(p.name, ''), p.email), 'email', p.email) order by coalesce(nullif(p.name, ''), p.email))
        from public.profiles p
       where p.role = 'manager' and coalesce((p.permissions -> 'colportagem_missao') = 'true'::jsonb, false)), '[]'::jsonb));
end;
$$;
revoke all on function public.colportagem_missoes_painel() from public, anon;
grant execute on function public.colportagem_missoes_painel() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. A missão de cada colportor
-- ---------------------------------------------------------------------------------------------------------------
create or replace function private.missao_do_colportor(p_colporteur uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    ch.field_id,
    d.field_id,
    (select d2.field_id from public.church_districts d2
      where d2.province_id = c.province_id and d2.field_id is not null
      group by d2.field_id order by count(*) desc, d2.field_id limit 1))
  from public.colporteurs c
  left join public.churches ch on ch.id = c.church_id
  left join public.church_districts d on d.id = ch.district_id
  where c.id = p_colporteur;
$$;
revoke all on function private.missao_do_colportor(uuid) from public, anon;
grant execute on function private.missao_do_colportor(uuid) to authenticated, service_role;

create or replace function private.can_missao_ver_colportor(p_colporteur uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select cardinality(private.missoes_do_utilizador()) > 0
     and private.missao_do_colportor(p_colporteur) = any (private.missoes_do_utilizador());
$$;
revoke all on function private.can_missao_ver_colportor(uuid) from public, anon;
grant execute on function private.can_missao_ver_colportor(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. A leitura da equipa da missão
-- ---------------------------------------------------------------------------------------------------------------
drop policy if exists "colporteurs: a missão lê os seus" on public.colporteurs;
create policy "colporteurs: a missão lê os seus" on public.colporteurs for select to authenticated
  using ((select private.can_missao_ver_colportor(id)));
drop policy if exists "colporteur_reports: a missão lê os seus" on public.colporteur_reports;
create policy "colporteur_reports: a missão lê os seus" on public.colporteur_reports for select to authenticated
  using ((select private.can_missao_ver_colportor(colporteur_id)));

-- O registo da Igreja (campos, distritos, igrejas, pastores): também a equipa da missão, só para ler.
create or replace function private.can_read_church_registry()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_permission('manage_church_registry') or private.has_permission('manage_colporteurs')
      or private.has_permission('colportagem_missao');
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. A confirmação da missão
-- ---------------------------------------------------------------------------------------------------------------
alter table public.colporteur_reports
  add column if not exists missao_confirmado_em timestamptz,
  add column if not exists missao_confirmado_por uuid references public.profiles (id) on delete set null,
  add column if not exists missao_nota text not null default '' check (char_length(missao_nota) <= 500),
  add column if not exists fotos text[] not null default '{}'::text[];
create index if not exists colporteur_reports_missao_por_idx on public.colporteur_reports (missao_confirmado_por);
alter table public.colporteur_reports drop constraint if exists colporteur_reports_fotos_check;
alter table public.colporteur_reports add constraint colporteur_reports_fotos_check
  check (cardinality(fotos) <= 6 and array_position(fotos, null) is null);

alter table public.colporteur_settings
  add column if not exists missao_confirma_antes boolean not null default true;
comment on column public.colporteur_settings.missao_confirma_antes is
  'A livraria só valida um relatório depois de a missão do colportor o confirmar (quando a missão tem equipa).';

create or replace function public.colportagem_missao_confirmar(p_id uuid, p_nota text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.colporteur_reports;
begin
  select * into v_r from public.colporteur_reports where id = p_id for update;
  if v_r.id is null then raise exception 'Relatório não encontrado.' using errcode = '22023'; end if;
  if not private.can_missao_ver_colportor(v_r.colporteur_id) then
    raise exception 'Só a equipa da missão do colportor confirma o relatório.' using errcode = '42501';
  end if;
  if v_r.status not in ('enviado', 'validado') then
    raise exception 'Só se confirma um relatório enviado.' using errcode = '22023';
  end if;
  update public.colporteur_reports
     set missao_confirmado_em = now(), missao_confirmado_por = auth.uid(), missao_nota = left(btrim(coalesce(p_nota, '')), 500),
         updated = now()
   where id = p_id;
end;
$$;
revoke all on function public.colportagem_missao_confirmar(uuid, text) from public, anon;
grant execute on function public.colportagem_missao_confirmar(uuid, text) to authenticated;

create or replace function public.colportagem_missao_devolver(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.colporteur_reports;
begin
  select * into v_r from public.colporteur_reports where id = p_id for update;
  if v_r.id is null then raise exception 'Relatório não encontrado.' using errcode = '22023'; end if;
  if not private.can_missao_ver_colportor(v_r.colporteur_id) then
    raise exception 'Só a equipa da missão do colportor devolve o relatório.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Diga ao colportor o que corrigir.' using errcode = '22023'; end if;
  if v_r.status <> 'enviado' then raise exception 'Só se devolve um relatório enviado e por validar.' using errcode = '22023'; end if;
  update public.colporteur_reports
     set status = 'devolvido', return_reason = left('Missão: ' || btrim(p_motivo), 500),
         missao_confirmado_em = null, missao_confirmado_por = null, missao_nota = '', updated = now()
   where id = p_id;
end;
$$;
revoke all on function public.colportagem_missao_devolver(uuid, text) from public, anon;
grant execute on function public.colportagem_missao_devolver(uuid, text) to authenticated;

-- Enviado de novo: perde a confirmação. Validar: com a regra ligada e a missão com equipa, só confirmado.
create or replace function private.colporteur_reports_missao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_missao uuid;
begin
  if new.status = 'enviado' and old.status is distinct from 'enviado' then
    new.missao_confirmado_em := null;
    new.missao_confirmado_por := null;
    new.missao_nota := '';
  end if;
  if new.status = 'validado' and old.status is distinct from 'validado' and new.missao_confirmado_em is null
     and coalesce((select s.missao_confirma_antes from public.colporteur_settings s where s.id = 1), true) then
    v_missao := private.missao_do_colportor(new.colporteur_id);
    if v_missao is not null and exists (select 1 from public.colportagem_missao_equipa e where e.field_id = v_missao) then
      raise exception 'A missão (%) ainda não confirmou este relatório. Peça-lhe que o confirme, ou desligue a regra em Colportagem → Definições.',
        (select f.name from public.church_fields f where f.id = v_missao) using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.colporteur_reports_missao() from public, anon, authenticated;
drop trigger if exists colporteur_reports_missao on public.colporteur_reports;
create trigger colporteur_reports_missao before update of status on public.colporteur_reports
  for each row execute function private.colporteur_reports_missao();

-- ---------------------------------------------------------------------------------------------------------------
-- 6. O aviso à equipa da missão
-- ---------------------------------------------------------------------------------------------------------------
create or replace function private.colporteur_reports_aviso_missao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_missao uuid;
begin
  if new.status <> 'enviado' or (tg_op = 'UPDATE' and old.status = 'enviado') then return null; end if;
  v_missao := private.missao_do_colportor(new.colporteur_id);
  if v_missao is null then return null; end if;
  insert into public.staff_notifications (staff_id, kind, title, body)
  select e.profile_id, 'colporteur_report', 'Relatório de colportor por confirmar',
         left(coalesce((select c.full_name || coalesce(' (' || c.code || ')', '') from public.colporteurs c where c.id = new.colporteur_id), 'Colportor')
              || ' — semana de ' || to_char(new.week_start, 'DD/MM/YYYY'), 500)
  from public.colportagem_missao_equipa e
  join public.profiles p on p.id = e.profile_id
  where e.field_id = v_missao
    and p.role in ('admin', 'manager')
    -- quem já recebe o aviso da livraria (gere a colportagem) não o recebe duas vezes
    and p.role <> 'admin'
    and coalesce((p.permissions -> 'manage_colporteurs') = 'true'::jsonb, false) = false;
  return null;
end;
$$;
revoke all on function private.colporteur_reports_aviso_missao() from public, anon, authenticated;
drop trigger if exists colporteur_reports_aviso_missao on public.colporteur_reports;
create trigger colporteur_reports_aviso_missao after insert or update of status on public.colporteur_reports
  for each row execute function private.colporteur_reports_aviso_missao();

-- ---------------------------------------------------------------------------------------------------------------
-- 7. As sessões de trabalho
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists public.colporteur_work_sessions (
  id uuid primary key default gen_random_uuid(),
  colporteur_id uuid not null references public.colporteurs (id) on delete cascade,
  client_id text not null check (client_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  minutes integer not null check (minutes between 0 and 1440),
  visits integer not null default 0 check (visits between 0 and 1000),
  prayers integer not null default 0 check (prayers between 0 and 1000),
  free_literature integer not null default 0 check (free_literature between 0 and 5000),
  bible_studies integer not null default 0 check (bible_studies between 0 and 1000),
  interests integer not null default 0 check (interests between 0 and 1000),
  place text not null default '' check (char_length(place) <= 120),
  notes text not null default '' check (char_length(notes) <= 500),
  source text not null default 'cronometro' check (source in ('cronometro', 'manual')),
  created timestamptz not null default now(),
  updated timestamptz not null default now(),
  unique (colporteur_id, client_id),
  check (ended_at >= started_at)
);
create index if not exists colporteur_work_sessions_semana_idx on public.colporteur_work_sessions (colporteur_id, started_at desc);
alter table public.colporteur_work_sessions enable row level security;
revoke all on public.colporteur_work_sessions from anon, authenticated;
grant select on public.colporteur_work_sessions to authenticated;
drop policy if exists "colporteur_work_sessions: o próprio, a colportagem e a missão lêem" on public.colporteur_work_sessions;
create policy "colporteur_work_sessions: o próprio, a colportagem e a missão lêem" on public.colporteur_work_sessions
  for select to authenticated
  using ((select private.can_manage_colporteurs())
         or exists (select 1 from public.colporteurs c where c.id = colporteur_id and c.profile_id = (select auth.uid()))
         or (select private.can_missao_ver_colportor(colporteur_id)));

-- Grava (ou corrige) uma sessão do próprio colportor activo. O mesmo client_id actualiza a mesma sessão: a fila do
-- telemóvel pode mandá-la duas vezes sem a duplicar. Uma sessão de uma semana já validada não muda.
create or replace function public.colporteur_work_save(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid;
  v_inicio timestamptz;
  v_fim timestamptz;
  v_min integer;
  v_id uuid;
  v_n text;
begin
  select c.id into v_colp from public.colporteurs c where c.profile_id = auth.uid() and c.status = 'activo';
  if v_colp is null then raise exception 'Só um colportor activo regista o seu trabalho.' using errcode = '42501'; end if;
  begin
    v_inicio := (p ->> 'started_at')::timestamptz;
    v_fim := coalesce((p ->> 'ended_at')::timestamptz, now());
  exception when others then
    raise exception 'Hora de início ou de fim inválida.' using errcode = '22023';
  end;
  if v_inicio is null then raise exception 'Falta a hora de início.' using errcode = '22023'; end if;
  if v_fim < v_inicio then raise exception 'O fim é antes do início.' using errcode = '22023'; end if;
  if v_inicio > now() + interval '10 minutes' then raise exception 'Essa sessão ainda não começou.' using errcode = '22023'; end if;
  if v_inicio < now() - interval '400 days' then raise exception 'Sessão demasiado antiga.' using errcode = '22023'; end if;
  if v_fim - v_inicio > interval '24 hours' then raise exception 'Uma sessão não passa de 24 horas.' using errcode = '22023'; end if;
  -- os minutos trabalhados (sem as pausas) nunca passam do tempo entre o início e o fim
  v_min := least(greatest(coalesce((p ->> 'minutes')::numeric, extract(epoch from (v_fim - v_inicio)) / 60)::integer, 0),
                 ceil(extract(epoch from (v_fim - v_inicio)) / 60)::integer);
  if exists (select 1 from public.colporteur_reports r
              where r.colporteur_id = v_colp and r.status = 'validado'
                and r.week_start = date_trunc('week', v_inicio at time zone 'Africa/Luanda')::date) then
    raise exception 'O relatório dessa semana já foi validado.' using errcode = '22023';
  end if;
  foreach v_n in array array['visits', 'prayers', 'free_literature', 'bible_studies', 'interests'] loop
    if coalesce((p ->> v_n)::numeric, 0) < 0 then raise exception 'Os números não podem ser negativos.' using errcode = '22023'; end if;
  end loop;
  insert into public.colporteur_work_sessions as s (colporteur_id, client_id, started_at, ended_at, minutes, visits, prayers, free_literature,
    bible_studies, interests, place, notes, source)
  values (v_colp, p ->> 'client_id', v_inicio, v_fim, v_min,
    coalesce((p ->> 'visits')::int, 0), coalesce((p ->> 'prayers')::int, 0), coalesce((p ->> 'free_literature')::int, 0),
    coalesce((p ->> 'bible_studies')::int, 0), coalesce((p ->> 'interests')::int, 0),
    left(btrim(coalesce(p ->> 'place', '')), 120), left(btrim(coalesce(p ->> 'notes', '')), 500),
    case when p ->> 'source' = 'manual' then 'manual' else 'cronometro' end)
  on conflict (colporteur_id, client_id) do update set
    started_at = excluded.started_at, ended_at = excluded.ended_at, minutes = excluded.minutes, visits = excluded.visits,
    prayers = excluded.prayers, free_literature = excluded.free_literature, bible_studies = excluded.bible_studies,
    interests = excluded.interests, place = excluded.place, notes = excluded.notes, source = excluded.source, updated = now()
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.colporteur_work_save(jsonb) from public, anon;
grant execute on function public.colporteur_work_save(jsonb) to authenticated;

create or replace function public.colporteur_work_delete(p_client_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_colp uuid;
  v_inicio timestamptz;
begin
  select c.id into v_colp from public.colporteurs c where c.profile_id = auth.uid() and c.status = 'activo';
  if v_colp is null then raise exception 'Só um colportor activo apaga o seu trabalho.' using errcode = '42501'; end if;
  select s.started_at into v_inicio from public.colporteur_work_sessions s where s.colporteur_id = v_colp and s.client_id = p_client_id;
  if v_inicio is null then return; end if;
  if exists (select 1 from public.colporteur_reports r
              where r.colporteur_id = v_colp and r.status = 'validado'
                and r.week_start = date_trunc('week', v_inicio at time zone 'Africa/Luanda')::date) then
    raise exception 'O relatório dessa semana já foi validado.' using errcode = '22023';
  end if;
  delete from public.colporteur_work_sessions where colporteur_id = v_colp and client_id = p_client_id;
end;
$$;
revoke all on function public.colporteur_work_delete(text) from public, anon;
grant execute on function public.colporteur_work_delete(text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 8. As fotografias do relatório em papel
-- ---------------------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('colportagem', 'colportagem', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- relatorios/<id do colportor>/<ficheiro>: escreve o próprio ou quem gere a colportagem; lê também a missão
create or replace function private.pode_escrever_colportagem_ficheiro(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (storage.foldername(p_name))[1] = 'relatorios'
     and (private.can_manage_colporteurs()
          or exists (select 1 from public.colporteurs c
                      where c.id::text = (storage.foldername(p_name))[2] and c.profile_id = (select auth.uid()) and c.status = 'activo'));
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
  select (storage.foldername(p_name))[1] = 'relatorios'
     and (private.can_manage_colporteurs()
          or exists (select 1 from public.colporteurs c
                      where c.id::text = (storage.foldername(p_name))[2] and c.profile_id = (select auth.uid()))
          or exists (select 1 from public.colporteurs c
                      where c.id::text = (storage.foldername(p_name))[2] and private.can_missao_ver_colportor(c.id)));
$$;
revoke all on function private.pode_ler_colportagem_ficheiro(text) from public, anon;
grant execute on function private.pode_ler_colportagem_ficheiro(text) to authenticated, service_role;

drop policy if exists "colportagem: lê o colportor, a equipa e a missão" on storage.objects;
create policy "colportagem: lê o colportor, a equipa e a missão" on storage.objects for select to authenticated
  using (bucket_id = 'colportagem' and (select private.pode_ler_colportagem_ficheiro(name)));
drop policy if exists "colportagem: envia o colportor ou a equipa" on storage.objects;
create policy "colportagem: envia o colportor ou a equipa" on storage.objects for insert to authenticated
  with check (bucket_id = 'colportagem' and (select private.pode_escrever_colportagem_ficheiro(name)));
drop policy if exists "colportagem: apaga o colportor ou a equipa" on storage.objects;
create policy "colportagem: apaga o colportor ou a equipa" on storage.objects for delete to authenticated
  using (bucket_id = 'colportagem' and (select private.pode_escrever_colportagem_ficheiro(name)));

-- As fotografias de um relatório (o próprio, enquanto não está validado; ou a equipa). Cria o rascunho da semana se
-- ainda não houver relatório.
create or replace function public.colporteur_report_fotos(p_week date, p_fotos text[], p_colporteur uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff boolean := private.can_manage_colporteurs();
  v_colp uuid;
  v_week date := date_trunc('week', p_week)::date;
  v_fotos text[] := coalesce(p_fotos, '{}'::text[]);
  v_id uuid;
  v_status text;
  v_f text;
begin
  if v_staff and p_colporteur is not null then
    v_colp := p_colporteur;
  else
    select c.id into v_colp from public.colporteurs c where c.profile_id = auth.uid() and c.status = 'activo';
    if v_colp is null then raise exception 'Só um colportor activo junta fotografias ao relatório.' using errcode = '42501'; end if;
  end if;
  if v_week is null or v_week > current_date or v_week < current_date - 400 then
    raise exception 'Semana inválida.' using errcode = '22023';
  end if;
  if cardinality(v_fotos) > 6 then raise exception 'No máximo 6 fotografias por relatório.' using errcode = '22023'; end if;
  foreach v_f in array v_fotos loop
    if v_f is null or v_f !~ ('^relatorios/' || v_colp::text || '/[A-Za-z0-9._-]{1,120}$') then
      raise exception 'Fotografia fora da pasta do colportor.' using errcode = '22023';
    end if;
  end loop;
  select r.id, r.status into v_id, v_status from public.colporteur_reports r where r.colporteur_id = v_colp and r.week_start = v_week;
  if v_status = 'validado' then raise exception 'O relatório dessa semana já foi validado.' using errcode = '22023'; end if;
  if v_status = 'enviado' and not v_staff then
    raise exception 'O relatório dessa semana já foi enviado. Peça à equipa para o devolver se precisar de mudar as fotografias.' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.colporteur_reports (colporteur_id, week_start, status, created_by, fotos)
    values (v_colp, v_week, 'rascunho', auth.uid(), v_fotos)
    returning id into v_id;
  else
    update public.colporteur_reports set fotos = v_fotos, updated = now() where id = v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.colporteur_report_fotos(date, text[], uuid) from public, anon;
grant execute on function public.colporteur_report_fotos(date, text[], uuid) to authenticated;
