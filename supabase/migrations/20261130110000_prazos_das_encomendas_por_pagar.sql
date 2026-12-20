-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Os prazos para cancelar sozinhas as encomendas por pagar passam a estar ligados por omissão (análise crítica de
-- 30/11, «sim, corrija tudo»; e a regra do dono de 25/11: automático por omissão, com a configuração manual ao lado).
--
-- Cada encomenda reserva o stock ao ser feita, antes do pagamento. A vigilância das encomendas já sabia cancelar as
-- que ficam por pagar e devolver o stock (`unpaid_cancel_days`, 20261106050000, e `unconfirmed_cancel_days`,
-- 20261120105000), mas os dois prazos estavam a 0 («nunca») em produção. Assim, uma encomenda feita por um programa,
-- ou por alguém que nunca mais aparece, segurava o livro e o site mostrava-o esgotado a quem o queria comprar.
--
-- - transferência e Multicaixa sem pagamento nem referência: 5 dias (uma transferência leva 2 a 3 dias úteis);
-- - pagamento no fim (na entrega, no balcão) que ninguém da equipa confirmou: 7 dias.
--
-- Mudam-se em Configurações → Regras da loja; 0 volta a «nunca». Só se mudam os que ainda estavam no valor por omissão
-- (0): um prazo que a loja já escolheu fica como está. O stock volta ao catálogo e o cliente e a equipa são avisados,
-- como antes (checkoutRules.ts, `unpaidOrdersToCancel` e `unconfirmedOrdersToCancel`).
--
-- Reverter: alter table … alter column … set default 0, e pôr os dois prazos a 0 no painel.

alter table public.site_settings alter column unpaid_cancel_days set default 5;
alter table public.site_settings alter column unconfirmed_cancel_days set default 7;

update public.site_settings set unpaid_cancel_days = 5 where unpaid_cancel_days = 0;
update public.site_settings set unconfirmed_cancel_days = 7 where unconfirmed_cancel_days = 0;

comment on column public.site_settings.unpaid_cancel_days is
  'Dias até cancelar uma encomenda paga antes do envio (transferência, Multicaixa) sem pagamento nem referência. 0 = nunca. Por omissão, 5 (20261130110000).';
comment on column public.site_settings.unconfirmed_cancel_days is
  'Dias até cancelar uma encomenda de pagamento no fim que ninguém da equipa confirmou. 0 = nunca. Por omissão, 7 (20261130110000).';
