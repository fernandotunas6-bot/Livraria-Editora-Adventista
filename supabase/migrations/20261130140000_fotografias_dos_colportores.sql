-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- As fotografias dos colportores (pedido do dono a 30/11: «colocar função de fotos nos colportor»).
--
-- Cada colportor passa a ter uma fotografia tipo passe:
--   * no cartão impresso, no lugar que até aqui ficava em branco («Fotografia tipo passe», para colar à mão);
--   * na verificação pública do cartão (colporteur_verify): quem verifica confere que é a mesma pessoa;
--   * com a autorização do colportor (photo_ads, que a equipa marca), na publicidade da livraria.
-- Carrega-a a equipa na ficha (Colportagem → Colportores → ficha) ou o próprio colportor na sua área. Fica no Storage,
-- no balde «media», na pasta colporteurs/<id do colportor>/ (lida pelo endereço público, sem listagem).

-- ---------------------------------------------------------------------------------------------------------------
-- 1. As colunas
-- ---------------------------------------------------------------------------------------------------------------
alter table public.colporteurs
  add column if not exists photo text not null default '',
  add column if not exists photo_ads boolean not null default false;
alter table public.colporteurs drop constraint if exists colporteurs_photo_check;
alter table public.colporteurs add constraint colporteurs_photo_check
  check (photo = '' or (photo ~ '^https://[^[:space:]]+$' and char_length(photo) <= 1000));
comment on column public.colporteurs.photo is
  'A fotografia tipo passe (media/colporteurs/<id>/…): no cartão, na verificação pública e, com photo_ads, na publicidade';
comment on column public.colporteurs.photo_ads is
  'O colportor autorizou a sua fotografia na publicidade da livraria (a equipa marca-o na ficha)';

-- ---------------------------------------------------------------------------------------------------------------
-- 2. O Storage: a pasta colporteurs/<id>/ escreve-a a equipa da colportagem ou o próprio colportor
-- ---------------------------------------------------------------------------------------------------------------
-- A mesma função de 20261114140000_imagens_e_mais_vendidos_dos_videos, com a pasta nova.
create or replace function private.can_write_media(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case (storage.foldername(p_name))[1]
    when 'stock_books' then private.has_permission('manage_catalog')
    when 'book_collections' then private.has_permission('manage_catalog')
    when 'hero_slides' then private.has_permission('manage_catalog')
    when 'site_settings' then private.has_permission('manage_settings')
    when 'physical_stores' then private.has_permission('manage_settings')
    when 'payment_methods' then private.has_permission('manage_payments')
    when 'biblioteca' then private.can_manage_video_images()
    -- As fotografias dos colportores: a equipa da colportagem, ou o próprio na sua pasta.
    when 'colporteurs' then private.can_manage_colporteurs()
                         or exists (select 1 from public.colporteurs c
                                     where c.id::text = (storage.foldername(p_name))[2]
                                       and c.profile_id = (select auth.uid()))
    -- Avatares: o próprio, ou quem gere utilizadores.
    when 'users' then (storage.foldername(p_name))[2] = (select auth.uid())::text
                      or private.has_permission('manage_users')
    else private.is_admin()
  end;
$$;
revoke all on function private.can_write_media(text) from public;
grant execute on function private.can_write_media(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. O cartão e a verificação levam a fotografia
-- ---------------------------------------------------------------------------------------------------------------
-- A mesma função de 20261114200000_colportores_igrejas_cartao_avaliacoes, com a fotografia.
create or replace function private.cartao_json(v public.colporteurs)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'code', v.code, 'full_name', v.full_name, 'category', v.category, 'status', v.status,
    'card_check', v.card_check, 'card_issued_at', v.card_issued_at,
    'valid_until', case when v.card_issued_at is null then null
                        else make_date(extract(year from v.card_issued_at at time zone 'Africa/Luanda')::int, 12, 31) end,
    'start_date', v.start_date,
    'church', (select c.name from public.churches c where c.id = v.church_id),
    'district', (select d.name from public.churches c join public.church_districts d on d.id = c.district_id where c.id = v.church_id),
    'field', (select coalesce(nullif(f.short_name, ''), f.name) from public.churches c join public.church_fields f on f.id = c.field_id where c.id = v.church_id),
    'church_other', v.church_other,
    'province', (select name from public.angola_provinces where id = v.province_id),
    'store', (select s.name from public.physical_stores s where s.id = v.store_id),
    'photo', v.photo
  );
$$;
revoke all on function private.cartao_json(public.colporteurs) from public, anon, authenticated;

-- A verificação pública (só com os dois códigos do cartão): a fotografia, para conferir que é a mesma pessoa.
create or replace function public.colporteur_verify(p_code text, p_check text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.colporteurs;
  v_ate date;
  j jsonb;
begin
  select * into v from public.colporteurs
    where code = public.normalize_person_code(p_code)
      and card_check is not null
      and card_check = upper(regexp_replace(coalesce(p_check, ''), '[\s-]', '', 'g'));
  if v.id is null then return jsonb_build_object('found', false); end if;
  j := private.cartao_json(v);
  v_ate := (j ->> 'valid_until')::date;
  return jsonb_build_object(
    'found', true,
    'valid', v.status = 'activo' and v_ate is not null and (now() at time zone 'Africa/Luanda')::date <= v_ate,
    'expired', v_ate is not null and (now() at time zone 'Africa/Luanda')::date > v_ate,
    'status', v.status,
    'code', v.code, 'full_name', v.full_name, 'category', v.category,
    'church', j ->> 'church', 'district', j ->> 'district', 'field', j ->> 'field',
    'store', j ->> 'store',
    'valid_until', v_ate, 'start_date', v.start_date,
    'photo', v.photo
  );
end;
$$;
revoke all on function public.colporteur_verify(text, text) from public;
grant execute on function public.colporteur_verify(text, text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. O próprio colportor troca a sua fotografia (na sua área)
-- ---------------------------------------------------------------------------------------------------------------
-- A equipa grava-a na ficha (a política «equipa edita»); o colportor só lê a sua linha, por isso vai por aqui. Só
-- aceita uma fotografia da pasta dele no Storage do site, ou nenhuma (para a retirar). A autorização para a
-- publicidade (photo_ads) fica com a equipa.
create or replace function public.colporteur_my_photo(p_photo text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v public.colporteurs;
  v_url text := btrim(coalesce(p_photo, ''));
begin
  select * into v from public.colporteurs where profile_id = (select auth.uid());
  if v.id is null then
    raise exception 'Esta conta não é de um colportor.' using errcode = '42501';
  end if;
  if v_url <> '' and v_url !~ ('^https://[^[:space:]]+/storage/v1/object/public/media/colporteurs/' || v.id::text || '/[A-Za-z0-9._-]{1,120}$') then
    raise exception 'Carregue a fotografia na sua área de colportor.' using errcode = '22023';
  end if;
  update public.colporteurs set photo = v_url where id = v.id;
  return jsonb_build_object('photo', v_url);
end;
$$;
revoke all on function public.colporteur_my_photo(text) from public, anon;
grant execute on function public.colporteur_my_photo(text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. O histórico da ficha: a fotografia e a autorização para a publicidade
-- ---------------------------------------------------------------------------------------------------------------
alter table public.colporteur_events drop constraint if exists colporteur_events_kind_check;
alter table public.colporteur_events add constraint colporteur_events_kind_check
  check (kind in ('candidatura', 'estado', 'categoria', 'convite', 'conta', 'percentagem', 'nota', 'cartao', 'fotografia'));

create or replace function private.colporteurs_fotografia_no_historico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.photo is distinct from old.photo then
    insert into public.colporteur_events (colporteur_id, kind, detail, actor)
    values (new.id, 'fotografia', jsonb_build_object(
      'accao', case when new.photo = '' then 'retirada' when old.photo = '' then 'carregada' else 'trocada' end,
      'pelo', case when new.profile_id is not null and new.profile_id = (select auth.uid()) then 'colportor' else 'equipa' end),
      (select auth.uid()));
  end if;
  if new.photo_ads is distinct from old.photo_ads then
    insert into public.colporteur_events (colporteur_id, kind, detail, actor)
    values (new.id, 'fotografia', jsonb_build_object('publicidade', new.photo_ads), (select auth.uid()));
  end if;
  return null;
end;
$$;
revoke all on function private.colporteurs_fotografia_no_historico() from public, anon, authenticated;
drop trigger if exists colporteurs_fotografia_no_historico on public.colporteurs;
create trigger colporteurs_fotografia_no_historico
  after update of photo, photo_ads on public.colporteurs
  for each row execute function private.colporteurs_fotografia_no_historico();
