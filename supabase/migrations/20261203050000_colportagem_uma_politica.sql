-- Uma só política de leitura em colporteurs e em colporteur_reports (2026-12-03).
--
-- 20261202230000 (as missões) juntou a cada tabela uma segunda política de leitura para a equipa da missão. Com duas
-- políticas permissivas para o mesmo papel e a mesma acção, o Postgres avalia as duas em cada linha (o aviso
-- «multiple_permissive_policies» do Supabase). Ficam numa só, com o mesmo acesso: quem gere a colportagem, o próprio
-- colportor e a equipa da missão dele. As verificações baratas vêm primeiro.
--
-- Reverter: drop das duas políticas novas e repor as de 20261107100000/20261107102000 e de 20261202230000.

drop policy if exists "colporteurs: a missão lê os seus" on public.colporteurs;
drop policy if exists "colporteurs: equipa ou o próprio lê" on public.colporteurs;
drop policy if exists "colporteurs: equipa, o próprio ou a missão lê" on public.colporteurs;
create policy "colporteurs: equipa, o próprio ou a missão lê" on public.colporteurs for select to authenticated
  using (
    (select private.can_manage_colporteurs())
    or profile_id = (select auth.uid())
    or private.can_missao_ver_colportor(id)
  );

drop policy if exists "colporteur_reports: a missão lê os seus" on public.colporteur_reports;
drop policy if exists "colporteur_reports: equipa ou o próprio lê" on public.colporteur_reports;
drop policy if exists "colporteur_reports: equipa, o próprio ou a missão lê" on public.colporteur_reports;
create policy "colporteur_reports: equipa, o próprio ou a missão lê" on public.colporteur_reports for select to authenticated
  using (
    (select private.can_manage_colporteurs())
    or exists (select 1 from public.colporteurs c where c.id = colporteur_reports.colporteur_id and c.profile_id = (select auth.uid()))
    or private.can_missao_ver_colportor(colporteur_id)
  );
