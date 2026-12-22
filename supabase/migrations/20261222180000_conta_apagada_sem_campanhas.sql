-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Quem apaga a conta deixa de receber campanhas (direito ao apagamento, Lei n.º 22/11).
--
-- Até aqui apagar a conta levava o perfil, a comunidade e a leitura, mas o contacto ficava na lista das campanhas sem
-- marca nenhuma: a pessoa continuava a poder receber novidades. E as encomendas, que a lei obriga a guardar, faziam-na
-- voltar à lista do livro de oferta. Vale para quem apaga a sua conta e para as contas apagadas no painel.
--
-- O contacto não se apaga: fica com «não contactar», que é o que impede que uma encomenda antiga o traga de volta.
--
-- Desfazer: drop trigger profiles_sem_campanhas on public.profiles; drop function private.conta_apagada_sem_campanhas();

create or replace function private.conta_apagada_sem_campanhas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(old.email, '')));
begin
  if v_email = '' then return old; end if;

  update public.contacts c
     set marketing_opt_out_at = coalesce(c.marketing_opt_out_at, now()),
         tags = case when coalesce(c.tags, '[]'::jsonb) ? 'nao-contactar' then c.tags
                     else coalesce(c.tags, '[]'::jsonb) || '["nao-contactar"]'::jsonb end
   where lower(btrim(c.email)) = v_email;

  -- sem contacto mas com encomendas: a marca fica já, senão a encomenda criava um contacto por marcar
  if not found and exists (select 1 from public.orders o where lower(btrim(o.customer_email)) = v_email) then
    insert into public.contacts (name, email, source, tags, marketing_opt_out_at)
    values ('Conta apagada', v_email, 'conta', '["nao-contactar"]'::jsonb, now());
  end if;

  delete from public.newsletter n where lower(btrim(n.email)) = v_email;
  return old;
end;
$$;
comment on function private.conta_apagada_sem_campanhas() is
  'Ao apagar uma conta: o contacto dela fica com «não contactar» e a subscrição da newsletter sai.';
revoke all on function private.conta_apagada_sem_campanhas() from public, anon, authenticated;

drop trigger if exists profiles_sem_campanhas on public.profiles;
create trigger profiles_sem_campanhas
  after delete on public.profiles
  for each row execute function private.conta_apagada_sem_campanhas();
