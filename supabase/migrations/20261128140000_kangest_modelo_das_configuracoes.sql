-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Um KanGest novo configurado como os das outras lojas (pedido do dono a 28/11: criar outras lojas «sem riscos» e com
-- os módulos bem organizados). O site já guarda a fotografia das configurações de cada posto (kangest_configuracoes,
-- 20261127180000). Um posto novo traz as de outro, e só o que lhe falta (sinc/modelo.rs no KanGest):
-- - **automático:** um KanGest ainda sem documentos pede-as uma vez, ao ligar. O modelo, por omissão, é o posto que
--   manda no catálogo;
-- - **manual, ao lado:** no painel escolhe-se outro posto como modelo; no KanGest, «Trazer as configurações».
-- Nunca se apaga nem se muda nada no KanGest que recebe, e os segredos não vêm (a fotografia já não os tem).

alter table public.kangest_postos add column if not exists modelo_posto_id uuid references public.kangest_postos (id) on delete set null;
-- todas as chaves estrangeiras têm índice (scripts/pglite/seguranca.mjs)
create index if not exists kangest_postos_modelo_idx on public.kangest_postos (modelo_posto_id);
alter table public.kangest_postos drop constraint if exists kangest_postos_modelo_check;
alter table public.kangest_postos add constraint kangest_postos_modelo_check check (modelo_posto_id is distinct from id);
comment on column public.kangest_postos.modelo_posto_id is
  'O posto de onde vêm as configurações iniciais deste KanGest (só o que lhe falta). Vazio: o posto que manda no catálogo.';
