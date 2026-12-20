-- KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- As configurações de outra loja num KanGest novo (sinc/modelo.rs): pedidas uma vez, sozinhas, num KanGest ainda sem
-- documentos, ou a pedido («Trazer as configurações»). Só o que falta entra; nada se apaga nem se muda.
ALTER TABLE sinc_ligacao ADD COLUMN modelo_pedido INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sinc_ligacao ADD COLUMN modelo_em TEXT;
ALTER TABLE sinc_ligacao ADD COLUMN modelo_origem TEXT NOT NULL DEFAULT '';
ALTER TABLE sinc_ligacao ADD COLUMN modelo_resultado TEXT NOT NULL DEFAULT '';
