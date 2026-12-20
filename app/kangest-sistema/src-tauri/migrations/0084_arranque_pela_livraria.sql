-- Os dados da livraria num KanGest novo (sinc/arranque.rs; pedido do dono a 1/12): ligado ao site e ainda sem
-- documentos feitos nele, o KanGest traz sozinho da base central os artigos (com o stock, se a origem for da mesma
-- loja) e os clientes e os fornecedores, uma página de cada vez. Só entra o que falta; nada se apaga nem se muda.
ALTER TABLE sinc_ligacao ADD COLUMN arranque_pedido INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sinc_ligacao ADD COLUMN arranque_em TEXT;
ALTER TABLE sinc_ligacao ADD COLUMN arranque_resultado TEXT NOT NULL DEFAULT '';

-- uma linha por tipo, pela ordem: o cursor (a última chave da origem que já entrou) e o que entrou
CREATE TABLE sinc_arranque (
    tipo TEXT PRIMARY KEY CHECK (tipo IN ('artigo', 'entidade')),
    ordem INTEGER NOT NULL,
    depois INTEGER NOT NULL DEFAULT 0,
    feito_em TEXT,
    origem TEXT NOT NULL DEFAULT '',
    origem_id TEXT NOT NULL DEFAULT '',
    mesma_loja INTEGER NOT NULL DEFAULT 0,
    novos INTEGER NOT NULL DEFAULT 0,
    existentes INTEGER NOT NULL DEFAULT 0,
    com_stock INTEGER NOT NULL DEFAULT 0,
    erro TEXT NOT NULL DEFAULT ''
);
INSERT INTO sinc_arranque (tipo, ordem) VALUES ('artigo', 1), ('entidade', 2);
