-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- A verificação em dois passos volta a ser opcional também para os administradores (pedido do dono a 30/11: «permita
-- que o sistema coloque como opção a autenticação em dois factores, não obrigatório»).
--
-- A 20261130111000 (análise de 30/11) ligou a obrigação só para os administradores, com prazo até 14/12. O dono já
-- tinha escolhido a 27/11 (20261127150000) a escolha de cada pessoa, e repete-o agora. Fica como para a equipa:
-- - cada pessoa activa ou retira os dois passos no seu perfil, e quem os activou continua a precisar do código;
-- - a obrigação liga-se no painel (Utilizadores → «Verificação em dois passos»), pela
--   public.staff_mfa_administradores_definir, com o prazo que se escolher e no registo de segurança;
-- - sem a linha da política, continua a fechar (o `coalesce(…, true)` do staff_mfa_status não muda).
--
-- Só muda o valor e o valor por omissão: as funções da 20261130111000 ficam iguais.

-- 1. Uma política nova (ou recriada) começa opcional para os administradores.
alter table private.staff_mfa_policy alter column obrigatoria_admin set default false;

-- 2. Desligar a obrigação que está em vigor, e deixá-lo no registo de segurança (sem alerta: é a decisão do dono).
do $$
declare
  v_antes boolean;
begin
  select obrigatoria_admin into v_antes from private.staff_mfa_policy where id = 1;
  if coalesce(v_antes, false) then
    update private.staff_mfa_policy set obrigatoria_admin = false, updated = now() where id = 1;
    perform private.audit_write(
      'staff_mfa_policy', '1', 'update',
      'Verificação em dois passos opcional para os administradores (decisão do dono a 30/11)',
      jsonb_build_object('obrigatoria_admin', jsonb_build_object('antes', true, 'depois', false)),
      false);
  end if;
end;
$$;
