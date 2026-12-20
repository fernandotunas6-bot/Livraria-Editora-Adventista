-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Os dados de ensaio do KanGest do MacBook de desenvolvimento (o dono, 1/12: «limpar aquelas vendas de 1 milhão que fiz
-- ontem de testes e outros dados que foram enviados durante o período de testes»).
--
-- O posto «Loja do Huambo» (3b1e9a56-…) é o KanGest desse computador. A 1/12, o que ele tinha feito e mandado no
-- ensaio era:
--   * 5 FR feitas no KanGest a 30/11 (FR N2026/1 a 5, 1 093 757 Kz, «Administrador», ao balcão), com 38 linhas;
--   * os 36 movimentos de stock dessas vendas;
--   * 1 fecho de caixa de ensaio (o Z n.º 1 do «Posto#1», a 30/11, com 0 vendido e 365 850 Kz contados).
-- Ficam os 1 879 documentos importados do KIGEST (o histórico real da loja do Huambo, `importado`), as 409 aberturas de
-- stock, os livros e tudo o resto. A escolha é explícita (este posto, estes números, este dia): um documento que o
-- posto mande depois não se apaga aqui.
--
-- As cópias do KanGest não se alteram nem se apagam (os gatilhos *_fixo e stock_movimentos_imutavel): desligam-se só
-- durante esta limpeza, e voltam a ligar-se no fim. Antes de apagar, cada linha fica guardada em
-- private.dados_de_ensaio_apagados, para se poder repor. Cenário: scripts/pglite/limpeza-ensaio.mjs.

create table if not exists private.dados_de_ensaio_apagados (
  id bigint generated always as identity primary key,
  tabela text not null,
  dados jsonb not null,
  motivo text not null,
  apagado_em timestamptz not null default now()
);
comment on table private.dados_de_ensaio_apagados is
  'O que se apagou dos dados de ensaio (20261201110000), linha a linha, para se poder repor.';
revoke all on private.dados_de_ensaio_apagados from public, anon, authenticated;

alter table public.kangest_documento_linhas disable trigger kangest_documento_linhas_fixa;
alter table public.kangest_documentos disable trigger kangest_documentos_fixo;
alter table public.stock_movimentos disable trigger stock_movimentos_imutavel;
alter table public.kangest_fechos disable trigger kangest_fechos_fixo;

-- 1. As linhas das 5 vendas de ensaio
insert into private.dados_de_ensaio_apagados (tabela, dados, motivo)
select 'kangest_documento_linhas', to_jsonb(l), 'Vendas de ensaio do KanGest do MacBook (30/11), apagadas a pedido do dono a 1/12'
  from public.kangest_documento_linhas l
  join public.kangest_documentos d on d.id = l.documento
 where d.posto_id = '3b1e9a56-fc4a-4572-9590-5e9347a1f0cf' and not d.importado and d.data_emissao = date '2026-11-30'
   and d.numero_doc in ('FR N2026/1', 'FR N2026/2', 'FR N2026/3', 'FR N2026/4', 'FR N2026/5');

delete from public.kangest_documento_linhas l
 using public.kangest_documentos d
 where d.id = l.documento
   and d.posto_id = '3b1e9a56-fc4a-4572-9590-5e9347a1f0cf' and not d.importado and d.data_emissao = date '2026-11-30'
   and d.numero_doc in ('FR N2026/1', 'FR N2026/2', 'FR N2026/3', 'FR N2026/4', 'FR N2026/5');

-- 2. Os movimentos de stock dessas vendas
insert into private.dados_de_ensaio_apagados (tabela, dados, motivo)
select 'stock_movimentos', to_jsonb(m), 'Movimentos de stock das vendas de ensaio do KanGest do MacBook (30/11), apagados a pedido do dono a 1/12'
  from public.stock_movimentos m
 where m.posto_id = '3b1e9a56-fc4a-4572-9590-5e9347a1f0cf' and m.tipo = 'venda'
   and m.documento in ('FR N2026/1', 'FR N2026/2', 'FR N2026/3', 'FR N2026/4', 'FR N2026/5');

delete from public.stock_movimentos m
 where m.posto_id = '3b1e9a56-fc4a-4572-9590-5e9347a1f0cf' and m.tipo = 'venda'
   and m.documento in ('FR N2026/1', 'FR N2026/2', 'FR N2026/3', 'FR N2026/4', 'FR N2026/5');

-- 3. As 5 vendas
insert into private.dados_de_ensaio_apagados (tabela, dados, motivo)
select 'kangest_documentos', to_jsonb(d), 'Vendas de ensaio do KanGest do MacBook (30/11), apagadas a pedido do dono a 1/12'
  from public.kangest_documentos d
 where d.posto_id = '3b1e9a56-fc4a-4572-9590-5e9347a1f0cf' and not d.importado and d.data_emissao = date '2026-11-30'
   and d.numero_doc in ('FR N2026/1', 'FR N2026/2', 'FR N2026/3', 'FR N2026/4', 'FR N2026/5');

delete from public.kangest_documentos d
 where d.posto_id = '3b1e9a56-fc4a-4572-9590-5e9347a1f0cf' and not d.importado and d.data_emissao = date '2026-11-30'
   and d.numero_doc in ('FR N2026/1', 'FR N2026/2', 'FR N2026/3', 'FR N2026/4', 'FR N2026/5');

-- 4. O fecho de caixa de ensaio (e as encomendas que ele tivesse fechado: nenhuma, a 1/12)
insert into private.dados_de_ensaio_apagados (tabela, dados, motivo)
select 'kangest_fecho_encomendas', to_jsonb(e), 'Fecho de caixa de ensaio do KanGest do MacBook (30/11), apagado a pedido do dono a 1/12'
  from public.kangest_fecho_encomendas e
  join public.kangest_fechos f on f.id = e.fecho
 where f.posto_id = '3b1e9a56-fc4a-4572-9590-5e9347a1f0cf' and f.numero_z = 1 and f.fechada_em::text like '2026-11-30%';

delete from public.kangest_fecho_encomendas e
 using public.kangest_fechos f
 where f.id = e.fecho
   and f.posto_id = '3b1e9a56-fc4a-4572-9590-5e9347a1f0cf' and f.numero_z = 1 and f.fechada_em::text like '2026-11-30%';

insert into private.dados_de_ensaio_apagados (tabela, dados, motivo)
select 'kangest_fechos', to_jsonb(f), 'Fecho de caixa de ensaio do KanGest do MacBook (30/11), apagado a pedido do dono a 1/12'
  from public.kangest_fechos f
 where f.posto_id = '3b1e9a56-fc4a-4572-9590-5e9347a1f0cf' and f.numero_z = 1 and f.fechada_em::text like '2026-11-30%';

delete from public.kangest_fechos f
 where f.posto_id = '3b1e9a56-fc4a-4572-9590-5e9347a1f0cf' and f.numero_z = 1 and f.fechada_em::text like '2026-11-30%';

alter table public.kangest_documento_linhas enable trigger kangest_documento_linhas_fixa;
alter table public.kangest_documentos enable trigger kangest_documentos_fixo;
alter table public.stock_movimentos enable trigger stock_movimentos_imutavel;
alter table public.kangest_fechos enable trigger kangest_fechos_fixo;

-- 5. Com o stock pelo livro (a B3 ligada), o stock dos livros dessas vendas recalcula-se sem elas. A 1/12 a fonte é
-- «fotografias», por isso não muda nada.
do $$
declare
  v_ref text;
begin
  if private.stock_livro_fonte() = 'livro' then
    for v_ref in select distinct dados ->> 'referencia' from private.dados_de_ensaio_apagados where tabela = 'stock_movimentos' loop
      perform public.kangest_recalcular_stock(v_ref);
    end loop;
  end if;
end;
$$;
