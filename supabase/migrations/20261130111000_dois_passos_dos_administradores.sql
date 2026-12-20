-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Verificação em dois passos obrigatória para os administradores, com 14 dias para a activarem (análise crítica de
-- 30/11, «sim, corrija tudo»).
--
-- Desde 27/11 (20261127150000) os dois passos são opcionais para toda a equipa, por decisão do dono. A análise de 30/11
-- mostrou o custo disso: o login vai directo ao Auth, os 5 administradores entram só com a palavra-passe e nenhum tem
-- o código activado. Uma palavra-passe de administrador reutilizada noutro site abre o painel inteiro (o IBAN, as
-- permissões, os segredos e o KanGest como Administrador).
--
-- Agora a política tem dois interruptores:
-- - `obrigatoria` (a equipa toda, admin e gestor): continua como o dono o deixou, desligado;
-- - `obrigatoria_admin` (só quem tem o papel de administrador): ligado, a partir de `enforce_after_admin`, 14 dias depois
--   desta migração. Até lá, o site mostra aos administradores o aviso com a data (components/StaffMfaGate.jsx); depois,
--   um administrador sem o código vale como um cliente até o activar, como a equipa valia antes de 27/11.
--
-- Os dois mudam-se no painel (Utilizadores → «Verificação em dois passos»), só por um administrador, e ficam no
-- registo de segurança. Os gestores e os clientes não mudam. O KanGest também não: o `kangest_eu` usa as mesmas funções
-- de permissão, e quem não tem o código recebe a mensagem para o activar no site.
--
-- Reverter: repor private.staff_mfa_enforce_after e public.staff_mfa_status de 20261127150000, apagar
-- public.staff_mfa_deadlines e public.staff_mfa_administradores_definir, e as duas colunas.

-- 1. O interruptor dos administradores (ligado) e o prazo deles.
alter table private.staff_mfa_policy add column if not exists obrigatoria_admin boolean not null default true;
alter table private.staff_mfa_policy add column if not exists enforce_after_admin timestamptz not null default (now() + interval '14 days');
comment on column private.staff_mfa_policy.obrigatoria_admin is
  'Ligado: os administradores precisam dos dois passos a partir de enforce_after_admin, mesmo com a equipa em opcional (20261130111000).';
comment on column private.staff_mfa_policy.enforce_after_admin is
  'A partir de quando um administrador sem os dois passos vale como um cliente (com obrigatoria_admin ligado).';

-- 2. O prazo da própria conta: o da equipa, ou o dos administradores para quem tem esse papel, o que vier primeiro.
--    Sem a linha da política, continua a fechar (`-infinity`). Usada por private.mfa_satisfied e pelo staff_mfa_status.
create or replace function private.staff_mfa_enforce_after()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select case
       when p.obrigatoria_admin
            and exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role = 'admin')
         then least(case when p.obrigatoria then p.enforce_after else 'infinity'::timestamptz end, p.enforce_after_admin)
       when p.obrigatoria then p.enforce_after
       else 'infinity'::timestamptz
     end
     from private.staff_mfa_policy p where p.id = 1),
    '-infinity'::timestamptz);
$$;
revoke all on function private.staff_mfa_enforce_after() from public, anon, authenticated;

-- 3. Para o site: a situação da própria conta. `obrigatoria` passa a dizer «obrigatória para mim» (a equipa, ou o
--    papel de administrador); o painel lê os dois interruptores em `obrigatoria_equipa` e `obrigatoria_admin`.
create or replace function public.staff_mfa_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'staff', coalesce((select p.role in ('admin', 'manager') from public.profiles p where p.id = (select auth.uid())), false),
    'has_factor', exists (
      select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified'
    ),
    'aal', coalesce((select auth.jwt() ->> 'aal'), 'aal1'),
    'obrigatoria', coalesce((
      select p.obrigatoria
          or (p.obrigatoria_admin and exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role = 'admin'))
      from private.staff_mfa_policy p where p.id = 1), true),
    'obrigatoria_equipa', coalesce((select p.obrigatoria from private.staff_mfa_policy p where p.id = 1), true),
    'enforce_after_equipa', (select p.enforce_after from private.staff_mfa_policy p where p.id = 1),
    'obrigatoria_admin', coalesce((select p.obrigatoria_admin from private.staff_mfa_policy p where p.id = 1), true),
    'enforce_after_admin', (select p.enforce_after_admin from private.staff_mfa_policy p where p.id = 1),
    'enforce_after', private.staff_mfa_enforce_after(),
    'enforced', now() >= private.staff_mfa_enforce_after()
  );
$$;
revoke all on function public.staff_mfa_status() from public, anon;
grant execute on function public.staff_mfa_status() to authenticated;

-- 4. Para a Edge Function (service role): os dois prazos, para ela escolher pelo papel de cada sessão (mfa.ts,
--    `prazoDaConta`). `infinity` = sem obrigação; sem a linha, `-infinity` = já.
create or replace function public.staff_mfa_deadlines()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object(
       'equipa', case when p.obrigatoria then p.enforce_after else 'infinity'::timestamptz end,
       'admin', case when p.obrigatoria_admin then p.enforce_after_admin else 'infinity'::timestamptz end)
     from private.staff_mfa_policy p where p.id = 1),
    jsonb_build_object('equipa', '-infinity'::timestamptz, 'admin', '-infinity'::timestamptz));
$$;
revoke all on function public.staff_mfa_deadlines() from public, anon, authenticated;
grant execute on function public.staff_mfa_deadlines() to service_role;

-- 5. Para o painel: ligar ou desligar a obrigação dos administradores. Só um administrador (com os poderes da equipa,
--    isto é, com o código se o tiver activado). Ao ligar, o prazo conta a partir de agora (`p_dias`, 0 a 90).
create or replace function public.staff_mfa_administradores_definir(p_obrigatoria boolean, p_dias integer default 14)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes record;
  v_dias integer := least(greatest(coalesce(p_dias, 14), 0), 90);
begin
  if not private.is_admin() then
    raise exception 'Só um administrador muda a verificação em dois passos dos administradores.' using errcode = '42501';
  end if;
  if p_obrigatoria is null then
    raise exception 'Diga se a verificação em dois passos dos administradores fica obrigatória ou opcional.' using errcode = '22023';
  end if;
  select obrigatoria_admin, enforce_after_admin into v_antes from private.staff_mfa_policy where id = 1;
  insert into private.staff_mfa_policy (id, enforce_after, obrigatoria, obrigatoria_admin, enforce_after_admin, updated)
  values (1, now() + interval '7 days', false, p_obrigatoria, now() + make_interval(days => v_dias), now())
  on conflict (id) do update
    set obrigatoria_admin = excluded.obrigatoria_admin,
        -- ao ligar, o prazo conta a partir de agora; ao desligar, fica o que estava (não pesa)
        enforce_after_admin = case when excluded.obrigatoria_admin and not coalesce(v_antes.obrigatoria_admin, false)
                                   then excluded.enforce_after_admin else private.staff_mfa_policy.enforce_after_admin end,
        updated = now();
  perform private.audit_write(
    'staff_mfa_policy', '1', 'update',
    case when p_obrigatoria
      then 'Verificação em dois passos obrigatória para os administradores, com ' || v_dias || ' dia(s) de prazo'
      else 'Verificação em dois passos opcional para os administradores' end,
    jsonb_build_object('obrigatoria_admin', jsonb_build_object('antes', v_antes.obrigatoria_admin, 'depois', p_obrigatoria)),
    true);
  return public.staff_mfa_status();
end;
$$;
revoke all on function public.staff_mfa_administradores_definir(boolean, integer) from public, anon;
grant execute on function public.staff_mfa_administradores_definir(boolean, integer) to authenticated;
