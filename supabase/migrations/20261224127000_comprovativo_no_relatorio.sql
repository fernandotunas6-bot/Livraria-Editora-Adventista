-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- A fila «Por verificar» do relatório de pagamentos (public.payments_report, 20261107202000) diz se o cliente já enviou o
-- comprovativo da transferência (20261224126000). Lêem-na «Pagamentos e caixa» no painel e a Loja online do KanGest.
--
-- Cada pagamento da fila passa a trazer `proof`:
--   'enviado'  há comprovativo para abrir;
--   'falta'    o cliente indicou uma transferência só com a referência;
--   ''         não se pede (dinheiro recebido por quem entregou, Multicaixa).
-- O resto da função não muda.
--
-- Reverter: repor public.payments_report de 20261107202000.

do $$
declare
  v_def text := pg_get_functiondef('public.payments_report(date, date)'::regprocedure);
  v_novo text;
begin
  if position('proof_path' in v_def) = 0 then
    v_novo := replace(v_def, '''method_name'', x.method_name, ''created'', x.created) order by x.created)',
      '''method_name'', x.method_name, ''created'', x.created,
                             ''proof'', case
                               when x.proof_path <> '''' then ''enviado''
                               when x.source = ''customer'' and exists (select 1 from public.payment_methods pm
                                                                      where pm.code = x.method_code and pm.type = ''transfer'') then ''falta''
                               else '''' end) order by x.created)');
    if v_novo = v_def then raise exception 'payments_report mudou: o comprovativo não ficou na fila «Por verificar».'; end if;
    execute v_novo;
  end if;
end
$$;
