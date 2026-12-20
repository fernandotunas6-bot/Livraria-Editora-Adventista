-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- O vigia do sistema (análise crítica de 28/11: «ninguém é avisado quando algo falha»).
--
-- De 15 em 15 minutos, avisa os administradores do que parou sem ninguém ver. Os avisos aparecem no sino do painel e
-- seguem pelos canais dos avisos à equipa (private.run_staff_dispatch):
--   1. um posto do KanGest activo sem sincronizar há mais de 24 h (o computador desligado, ou um emparelhamento antigo);
--   2. um posto cuja última volta deu erro;
--   3. emails que esgotaram as tentativas nas últimas 24 h;
--   4. uma tarefa agendada que falhou na última hora;
--   5. cinco ou mais erros do site na última hora (uma publicação que partiu a loja);
--   6. o site que não responde em duas voltas seguidas (pelo pg_net, sem serviço de fora).
-- Cada aviso sai uma vez por período (private.vigia_avisos), para não encher o sino. Corre-se à mão com
-- `select private.vigia_do_sistema();`, que diz quantos avisos deu.

-- ---------------------------------------------------------------------------
-- 1. O tipo novo nos avisos da equipa («sistema»), com o padrão de 20261119140000_painel_gestao.sql
-- ---------------------------------------------------------------------------
do $$
declare
  v_def text;
  v_kinds text[];
begin
  select pg_get_constraintdef(c.oid) into v_def
  from pg_constraint c
  where c.conrelid = 'public.staff_notifications'::regclass and c.conname = 'staff_notifications_kind_check';
  select coalesce(array_agg(distinct coalesce(m[1], m[2])), array[]::text[]) into v_kinds
  from regexp_matches(coalesce(v_def, ''), '''([a-z_]+)''|[{,]([a-z_]+)(?=[,}])', 'g') as m;
  if v_def is not null and cardinality(v_kinds) = 0 then
    raise exception 'staff_notifications_kind_check com um formato inesperado: %', v_def;
  end if;
  if not ('sistema' = any (v_kinds)) then v_kinds := array_append(v_kinds, 'sistema'); end if;
  alter table public.staff_notifications drop constraint if exists staff_notifications_kind_check;
  execute format('alter table public.staff_notifications add constraint staff_notifications_kind_check check (kind = any (array[%s]))',
    (select string_agg(quote_literal(k), ', ' order by k) from unnest(v_kinds) as k));
end
$$;

-- ---------------------------------------------------------------------------
-- 2. O que já se avisou, e o pedido ao site da volta anterior
-- ---------------------------------------------------------------------------
create table if not exists private.vigia_avisos (
  chave text primary key check (char_length(chave) between 1 and 200),
  avisado_em timestamptz not null default now()
);
alter table private.vigia_avisos enable row level security;
revoke all on private.vigia_avisos from public, anon, authenticated;
comment on table private.vigia_avisos is
  'O vigia do sistema (private.vigia_do_sistema): quando saiu cada aviso, para sair uma vez por período.';

create table if not exists private.vigia_site (
  id integer primary key default 1 check (id = 1),
  pedido bigint,
  falhas integer not null default 0,
  respondeu_em timestamptz
);
alter table private.vigia_site enable row level security;
revoke all on private.vigia_site from public, anon, authenticated;
comment on table private.vigia_site is
  'O vigia do sistema: o pedido do pg_net ao site da volta anterior e as falhas seguidas.';

-- ---------------------------------------------------------------------------
-- 3. Avisar os administradores, uma vez por chave e por período
-- ---------------------------------------------------------------------------
create or replace function private.vigia_avisar(p_chave text, p_titulo text, p_texto text, p_gravidade text, p_repetir interval)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer := 0;
begin
  if exists (select 1 from private.vigia_avisos a where a.chave = left(p_chave, 200) and a.avisado_em > now() - p_repetir) then
    return 0;
  end if;
  insert into private.vigia_avisos (chave, avisado_em) values (left(p_chave, 200), now())
    on conflict (chave) do update set avisado_em = excluded.avisado_em;
  insert into public.staff_notifications (staff_id, kind, severity, title, body)
  select p.id, 'sistema', p_gravidade, left(p_titulo, 120), left(coalesce(nullif(btrim(p_texto), ''), '—'), 500)
  from public.profiles p
  where p.role = 'admin';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function private.vigia_avisar(text, text, text, text, interval) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. A volta do vigia
-- ---------------------------------------------------------------------------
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

  return jsonb_build_object('avisos', v_avisos);
end;
$$;
revoke all on function private.vigia_do_sistema() from public, anon, authenticated;
comment on function private.vigia_do_sistema() is
  'O vigia do sistema (análise de 28/11): avisa os administradores dos postos parados, das sincronizações com erro, dos emails que não saem, das tarefas que falham, dos erros do site e do site sem resposta.';

-- ---------------------------------------------------------------------------
-- 5. De 15 em 15 minutos
-- ---------------------------------------------------------------------------
do $$
begin
  perform cron.unschedule('vigia-sistema');
exception when others then null;
end
$$;
do $$
begin
  perform cron.schedule('vigia-sistema', '*/15 * * * *', 'select private.vigia_do_sistema();');
exception when others then
  raise notice 'Não foi possível agendar o vigia do sistema (%): corre-se à mão com select private.vigia_do_sistema().', sqlerrm;
end
$$;
