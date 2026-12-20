-- Os avisos «está atrás da meta» deixam de comparar a meta com nada (análise de 29/11).
--
-- A 26/11, cinco pessoas da equipa receberam «Livraria Adventista — Huambo está atrás da meta: ao ritmo actual chega a
-- 0 Kz (0 % da meta de 27 000 000 Kz)», e o mesmo para a Catumbela, o Lubango e a empresa. O KanGest ainda não vende em
-- loja nenhuma: em vendas_ao_vivo só há uma venda, da loja online, a 7/11. As lojas não estavam atrás da meta; não tinham
-- de onde contar as vendas. E voltaria a acontecer todas as semanas, a partir do dia 7 de cada mês.
--
-- private.painel_avisos_atraso passa a contar só com quem regista vendas (alguma nos últimos 30 dias):
--   - uma loja sem nenhuma venda registada não recebe o aviso (o painel continua a mostrar o que há);
--   - a empresa: se todas as lojas com meta registam vendas, compara-se com a meta de sempre (a da empresa, se a houver);
--     se faltar alguma, com a soma das metas das que registam, e o aviso diz que lojas contam; sem nenhuma, não avisa.
-- O resto fica como em 20261119140000_painel_gestao: do dia 7 em diante, abaixo de 95 % da meta na projecção, no máximo
-- um aviso por semana para cada um.
--
-- Reverter: a private.painel_avisos_atraso de 20261119140000_painel_gestao.

create or replace function private.painel_avisos_atraso()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agora timestamp := private.hora_luanda(now());
  v_ano int := extract(year from v_agora);
  v_mes int := extract(month from v_agora);
  v_dia int := extract(day from v_agora);
  v_dias int := extract(day from (date_trunc('month', v_agora) + interval '1 month - 1 day'));
  v_ini timestamptz := private.de_luanda(date_trunc('month', v_agora));
  v_com_vendas text[];
  v_com_meta text[];
  v_parcial boolean;
  v_meta numeric;
  v_vendido numeric;
  v_nota text;
  a text;
  n int := 0;
begin
  if v_dia < 7 then
    return 0;
  end if;
  -- quem regista vendas: alguma nos últimos 30 dias
  select coalesce(array_agg(distinct v.alvo), array[]::text[]) into v_com_vendas
    from public.vendas_ao_vivo v
   where v.quando > now() - interval '30 days' and coalesce(v.alvo, '') <> '';
  select coalesce(array_agg(distinct m.alvo), array[]::text[]) into v_com_meta
    from public.metas m
   where m.ano = v_ano and m.mes = v_mes and m.alvo <> '' and m.valor > 0;
  v_parcial := exists (select 1 from unnest(v_com_meta) x where not (x = any (v_com_vendas)));

  foreach a in array array_append(v_com_meta, '') loop
    v_nota := '';
    if a = '' then
      continue when cardinality(v_com_vendas) = 0;
      if v_parcial then
        v_meta := private.meta_do_ambito(v_com_vendas, null, v_ano, v_mes);
        select coalesce(string_agg(private.nome_do_alvo(x), ', ' order by private.nome_do_alvo(x)), '') into v_nota
          from unnest(v_com_vendas) x where x = any (v_com_meta);
        v_nota := ' Contam só as lojas que já registam vendas: ' || v_nota || '.';
      else
        v_meta := private.meta_do_ambito(null, null, v_ano, v_mes);
      end if;
      select coalesce(sum(v.total), 0) into v_vendido from public.vendas_ao_vivo v
       where not v.anulado and v.quando >= v_ini and (not v_parcial or v.alvo = any (v_com_vendas));
    else
      continue when not (a = any (v_com_vendas));
      v_meta := private.meta_do_ambito(array[a], null, v_ano, v_mes);
      select coalesce(sum(v.total), 0) into v_vendido from public.vendas_ao_vivo v
       where not v.anulado and v.quando >= v_ini and v.alvo = a;
    end if;
    continue when coalesce(v_meta, 0) <= 0;
    continue when v_vendido / v_dia * v_dias >= v_meta * 0.95;
    continue when exists (select 1 from public.painel_avisos where alvo = a and tipo = 'meta_atrasada' and enviado_em > now() - interval '6 days 12 hours');
    insert into public.painel_avisos (alvo, ano, mes, tipo) values (a, v_ano, v_mes, 'meta_atrasada');
    insert into public.staff_notifications (staff_id, kind, title, body, severity)
    select d, 'meta_atrasada', left(private.nome_do_alvo(a) || ' está atrás da meta', 120),
           left('Ao ritmo actual chega a ' || private.fmt_kz(v_vendido / v_dia * v_dias) || ' (' || round(v_vendido / v_dia * v_dias / v_meta * 100)
                || ' % da meta de ' || private.fmt_kz(v_meta) || '). Faltam ' || private.fmt_kz(greatest(v_meta - v_vendido, 0)) || ' em '
                || (v_dias - v_dia + 1) || ' dias: ' || private.fmt_kz(greatest(v_meta - v_vendido, 0) / (v_dias - v_dia + 1)) || ' por dia.'
                || v_nota, 500), 'normal'
    from private.painel_destinatarios(a) d;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function private.painel_avisos_atraso() from public, anon, authenticated;
