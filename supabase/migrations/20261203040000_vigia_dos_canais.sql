-- O vigia do sistema passa a ver os canais de avisos que só falham (2026-12-03).
--
-- A 2/12, os alertas da equipa por WhatsApp (segurança, encomendas por assumir) falharam todos durante uma semana: a
-- Meta recusava a chave de acesso configurada (erro 190, «Expected 1 '.' in the input between the postcard and the
-- payload»). Ficava escrito no Registo de envios, mas ninguém era avisado, e com o email ainda por configurar os
-- alertas só chegavam ao sino do painel.
--
-- Agora o vigia (de 15 em 15 minutos) avisa os administradores no sino quando um canal (WhatsApp, SMS ou email) teve
-- três ou mais falhas nas últimas 24 horas e nenhum envio certo, uma vez por dia, com o último erro e o que fazer (no
-- erro 190 da Meta, como trocar a chave).
--
-- Reverter: repor private.vigia_do_sistema de 20261128150000.

create or replace function private.vigia_do_sistema()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_avisos integer := 0;
  v_n integer;
  v_comum text;
  v_pedido bigint;
  v_estado integer;
  v_erro text;
  v_falhas integer;
begin
  -- 1. os postos do KanGest parados
  for r in
    select p.id, p.nome, p.serie_prefixo, coalesce(p.ultima_sinc, p.emparelhado_em) as visto
    from public.kangest_postos p
    where p.estado = 'activo' and p.revogado_em is null
      and coalesce(p.ultima_sinc, p.emparelhado_em) < now() - interval '24 hours'
  loop
    v_avisos := v_avisos + private.vigia_avisar(
      'posto-parado:' || r.id,
      'KanGest: o posto ' || r.nome || coalesce(' (' || nullif(r.serie_prefixo, '') || ')', '') || ' não sincroniza',
      'Não sincroniza desde ' || to_char(r.visto at time zone 'Africa/Luanda', 'DD/MM/YYYY "às" HH24:MI') || '. '
        || 'Se o computador está desligado ou sem Internet, ligue-o. Se é um emparelhamento antigo, revogue-o no painel: '
        || 'Sistema → KanGest → Postos.',
      'high', interval '24 hours');
  end loop;

  -- 2. a última volta de um posto deu erro
  for r in
    select p.id, p.nome, p.ultimo_erro
    from public.kangest_postos p
    where p.estado = 'activo' and p.revogado_em is null and coalesce(p.ultimo_erro, '') <> ''
  loop
    v_avisos := v_avisos + private.vigia_avisar(
      'posto-erro:' || r.id || ':' || md5(r.ultimo_erro),
      'KanGest: a sincronização do posto ' || r.nome || ' deu erro',
      left(r.ultimo_erro, 300) || ' — veja o posto no painel: Sistema → KanGest → Postos.',
      'high', interval '24 hours');
  end loop;

  -- 3. emails que esgotaram as tentativas
  select count(*) into v_n from public.email_queue q where q.status = 'failed' and q.updated > now() - interval '24 hours';
  if v_n > 0 then
    v_avisos := v_avisos + private.vigia_avisar(
      'emails-falhados',
      'Email: ' || v_n || ' mensagem(ns) não saíram nas últimas 24 horas',
      'Esgotaram as tentativas de envio. Confira o fornecedor de email no painel (Sistema → Configurações → Email): a chave e o domínio.',
      'high', interval '24 hours');
  end if;

  -- 4. as tarefas agendadas que falharam na última hora (sem o pg_cron, como no PGlite dos testes, não há o que ver)
  begin
    for r in
      select j.jobname, count(*) as n, left(max(d.return_message), 200) as msg
      from cron.job_run_details d
      join cron.job j on j.jobid = d.jobid
      where d.status = 'failed' and d.start_time > now() - interval '1 hour'
      group by j.jobname
    loop
      v_avisos := v_avisos + private.vigia_avisar(
        'tarefa-falhou:' || r.jobname,
        'Tarefa agendada: «' || r.jobname || '» falhou',
        r.n || ' vez(es) na última hora: ' || coalesce(r.msg, 'sem mensagem') || '.',
        'high', interval '24 hours');
    end loop;
  exception when others then
    null;
  end;

  -- 5. muitos erros do site na última hora (a telemetria da Saúde do site)
  select count(*) into v_n from private.site_events e where e.kind = 'error' and e.created_at > now() - interval '1 hour';
  if v_n >= 5 then
    select left(e.name, 120) into v_comum
    from private.site_events e
    where e.kind = 'error' and e.created_at > now() - interval '1 hour'
    group by e.name
    order by count(*) desc
    limit 1;
    v_avisos := v_avisos + private.vigia_avisar(
      'erros-do-site',
      'Site: ' || v_n || ' erros na última hora',
      'O mais comum: ' || coalesce(v_comum, '—') || '. Veja Sistema → Saúde do site. Pode ser uma publicação nova com um problema.',
      'critical', interval '6 hours');
  end if;

  -- 6. o site responde? Lê-se a resposta do pedido da volta anterior e faz-se o desta (o pg_net é assíncrono). Duas
  --    falhas seguidas (meia hora) dão o aviso. Sem o pg_net, nada.
  begin
    select s.pedido into v_pedido from private.vigia_site s where s.id = 1;
    if v_pedido is not null then
      select h.status_code, h.error_msg into v_estado, v_erro from net._http_response h where h.id = v_pedido;
      if found then
        if v_estado = 200 then
          update private.vigia_site set falhas = 0, respondeu_em = now() where id = 1;
        else
          update private.vigia_site set falhas = falhas + 1 where id = 1 returning falhas into v_falhas;
          if v_falhas >= 2 then
            v_avisos := v_avisos + private.vigia_avisar(
              'site-sem-resposta',
              'Site: livrariaadventista.ao não responde',
              'Duas verificações seguidas falharam (' || coalesce(v_estado::text, left(v_erro, 120), 'sem resposta') || '). '
                || 'A loja online pode estar em baixo: confira o domínio e a Cloudflare. O KanGest continua a vender.',
              'critical', interval '3 hours');
          end if;
        end if;
      end if;
    end if;
    v_pedido := net.http_get(url => 'https://livrariaadventista.ao/version.json', timeout_milliseconds => 15000);
    insert into private.vigia_site (id, pedido) values (1, v_pedido)
      on conflict (id) do update set pedido = excluded.pedido;
  exception when others then
    null;
  end;

  -- 7. um canal de avisos que só falha (20261203040000): três ou mais falhas nas últimas 24 h e nenhum envio certo.
  --    A 2/12, os alertas da equipa por WhatsApp falharam uma semana (a Meta recusava a chave) sem ninguém saber.
  for r in
    select l.type as canal, count(*) as n,
           (select left(x.detail, 300) from public.notification_logs x
             where x.type = l.type and x.status = 'failed' order by x.created desc limit 1) as erro
      from public.notification_logs l
     where l.status = 'failed' and l.created > now() - interval '24 hours'
       and not exists (select 1 from public.notification_logs s
                        where s.type = l.type and s.status = 'sent' and s.created > now() - interval '24 hours')
     group by l.type
    having count(*) >= 3
  loop
    v_avisos := v_avisos + private.vigia_avisar(
      'canal-a-falhar:' || r.canal,
      case r.canal when 'whatsapp' then 'WhatsApp' when 'sms' then 'SMS' when 'email' then 'Email' else r.canal end
        || ': os avisos não estão a sair',
      r.n || ' envios falharam nas últimas 24 horas e nenhum saiu. '
        || case
             when r.canal = 'whatsapp' and r.erro ~ '"code"\s*:\s*190' then
               'A Meta recusou a chave de acesso (erro 190): está mal copiada ou expirou. Gere uma chave permanente '
               || '(utilizador do sistema) no Meta Business e cole-a em Sistema → Integrações → WhatsApp Business.'
             when r.canal = 'whatsapp' then 'Confira a integração em Sistema → Integrações → WhatsApp Business.'
             when r.canal = 'sms' then 'Confira o serviço de SMS (a chave e o saldo) no painel.'
             else 'Confira o fornecedor de email no painel (Configurações → Email, push e chat): a chave e o domínio.'
           end
        || ' Último erro: ' || coalesce(r.erro, '—'),
      'high', interval '24 hours');
  end loop;

  return jsonb_build_object('avisos', v_avisos);
end;
$$;
revoke all on function private.vigia_do_sistema() from public, anon, authenticated;
