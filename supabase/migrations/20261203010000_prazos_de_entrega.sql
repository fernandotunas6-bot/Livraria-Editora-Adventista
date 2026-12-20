-- Os prazos de entrega e das devoluções que o site promete ao cliente, na configuração (2026-12-03).
--
-- Até aqui estavam escritos à mão em sete sítios (as perguntas frequentes, a página Envios e devoluções, a página de
-- cada produto, o checkout, os termos e as respostas do assistente): «5 a 7 dias úteis em Luanda» e «expressa em 24 a
-- 48 horas em Luanda», e a livraria não tem loja em Luanda. Agora o site diz «nas cidades com loja (Huambo, Catumbela
-- e Lubango)», com as cidades tiradas das lojas activas, e os prazos vêm daqui (Configurações → Envio).
--
-- shipping_days: dias úteis, mínimo e máximo, { "local": [5, 7], "outras": [7, 14], "expressa": [1, 2] }. Os números
-- dão o texto («5 a 7 dias úteis», «24 a 48 horas») e as datas de chegada da página de cada produto, que assim nunca
-- discordam. Vazio (ou um prazo em falta), valem os de sempre (app/web/src/lib/informacaoDaLoja.js).
-- returns_days: dias para devolver um livro impresso; vazio = 30.
--
-- Reverter: alter table public.site_settings drop column shipping_days, drop column returns_days.

create or replace function private.prazos_de_entrega_validos(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or (
    jsonb_typeof(p) = 'object'
    and not exists (select 1 from jsonb_object_keys(p) k where k not in ('local', 'outras', 'expressa'))
    and not exists (
      select 1 from jsonb_each(p) e
       where jsonb_typeof(e.value) <> 'array' or jsonb_array_length(e.value) <> 2
          or jsonb_typeof(e.value -> 0) <> 'number' or jsonb_typeof(e.value -> 1) <> 'number'
          or (e.value ->> 0)::numeric <> floor((e.value ->> 0)::numeric) or (e.value ->> 1)::numeric <> floor((e.value ->> 1)::numeric)
          or (e.value ->> 0)::numeric < 0 or (e.value ->> 1)::numeric < 1 or (e.value ->> 1)::numeric > 90
          or (e.value ->> 0)::numeric > (e.value ->> 1)::numeric)
  );
$$;
revoke all on function private.prazos_de_entrega_validos(jsonb) from public, anon, authenticated;

alter table public.site_settings
  add column if not exists shipping_days jsonb,
  add column if not exists returns_days integer;
alter table public.site_settings drop constraint if exists site_settings_shipping_days_check;
alter table public.site_settings add constraint site_settings_shipping_days_check check (private.prazos_de_entrega_validos(shipping_days));
alter table public.site_settings drop constraint if exists site_settings_returns_days_check;
alter table public.site_settings add constraint site_settings_returns_days_check check (returns_days is null or returns_days between 1 and 365);

comment on column public.site_settings.shipping_days is
  'Prazos de entrega em dias úteis [mínimo, máximo]: local (cidades com loja), outras (outras províncias) e expressa; vazio = 5–7, 7–14 e 1–2.';
comment on column public.site_settings.returns_days is 'Dias para devolver um livro impresso, a contar da entrega; vazio = 30.';
