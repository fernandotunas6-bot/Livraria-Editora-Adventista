-- O índice que faltava na chave estrangeira de private.kangest_entradas (user_id → auth.users).
--
-- O aviso do Supabase (unindexed_foreign_keys) apanhou-a a 29/11. O cenário de segurança (scripts/pglite/seguranca.mjs)
-- só olhava para as tabelas do esquema public, e esta tabela está no private; passa a olhar para os dois.
-- Sem o índice, apagar uma conta percorre a tabela toda para apagar os seus códigos de entrada (on delete cascade).
--
-- Reverter: drop index private.kangest_entradas_user_idx.

create index if not exists kangest_entradas_user_idx on private.kangest_entradas (user_id);
