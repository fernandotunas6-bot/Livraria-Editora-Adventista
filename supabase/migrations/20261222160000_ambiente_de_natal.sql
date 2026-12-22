-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- O ambiente de Natal do site, temporário (pedido do dono a 22/12). Ligado e sem datas, aparece de 1 de Dezembro a 6 de
-- Janeiro e sai sozinho; o painel desliga-o ou escolhe outras datas (packages/marca/natal.mjs tem a regra).
-- Desfazer: apagar as três colunas.
alter table public.site_settings add column if not exists natal_activo boolean not null default true;
alter table public.site_settings add column if not exists natal_de date;
alter table public.site_settings add column if not exists natal_ate date;
alter table public.site_settings drop constraint if exists site_settings_natal_datas_check;
alter table public.site_settings add constraint site_settings_natal_datas_check
  check ((natal_de is null) = (natal_ate is null) and (natal_de is null or natal_de <= natal_ate));
comment on column public.site_settings.natal_activo is 'O ambiente de Natal do site (luzes no cabeçalho e a saudação no Início). Sem datas: de 1 de Dezembro a 6 de Janeiro.';
