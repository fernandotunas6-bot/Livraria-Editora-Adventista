-- KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
-- O calendário escolar (services/escola_pedagogica.rs, «eventos»; edição KanGest Escolas, 21/12): as provas, as
-- reuniões de pais, os feriados, as interrupções lectivas e os outros eventos do ano, da escola toda ou de uma turma.
-- A secretaria («escola») marca-os; os professores («escola.pedagogica») vêem-nos; o painel da escola mostra os
-- próximos.
CREATE TABLE escola_eventos (
    id INTEGER PRIMARY KEY,
    ano_lectivo_id INTEGER REFERENCES anos_lectivos(id) ON DELETE CASCADE,
    titulo TEXT NOT NULL CHECK (length(trim(titulo)) > 0),
    tipo TEXT NOT NULL DEFAULT 'EVENTO' CHECK (tipo IN ('PROVA', 'REUNIAO', 'FERIADO', 'INTERRUPCAO', 'EVENTO')),
    inicio TEXT NOT NULL,                          -- AAAA-MM-DD
    fim TEXT NOT NULL,                             -- AAAA-MM-DD; igual ao início num evento de um dia
    turma_id INTEGER REFERENCES turmas(id) ON DELETE CASCADE,  -- vazio: a escola toda
    descricao TEXT NOT NULL DEFAULT '',
    criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    CHECK (fim >= inicio)
);
CREATE INDEX idx_escola_eventos_inicio ON escola_eventos(inicio);
