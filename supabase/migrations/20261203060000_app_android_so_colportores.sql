-- A app Android é só para os colportores e para a equipa da livraria (pedido do dono, 3/12).
--
-- O balde «apps» (20261117074328) nasceu público e ficou vazio: o APK ia para uma Release do GitHub, e o
-- repositório é público, e o site servia-o a qualquer pessoa em /downloads/livraria-adventista.apk. Passa a
-- PRIVADO: o workflow «App Android» guarda aqui o APK (android/livraria-adventista.apk) e a versão
-- (android/livraria-adventista.json), e só a Edge Function os lê (GET /aplicacao/android). Ela confere a conta
-- (admin, gestor ou colportor activo) e devolve uma ligação assinada que vale 15 minutos.
--
-- Não há políticas de leitura nem de escrita para os papéis do site: só a chave de serviço entra.
-- O JSON da versão junta-se aos tipos aceites, e o limite sobe para 50 MB (o APK com o Firebase cresce).
--
-- Reverter: update storage.buckets set public = true, file_size_limit = 20971520,
--   allowed_mime_types = array['application/vnd.android.package-archive'] where id = 'apps';
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('apps', 'apps', false, 52428800, array['application/vnd.android.package-archive', 'application/json'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
