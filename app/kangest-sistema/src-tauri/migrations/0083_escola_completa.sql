-- KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- Gestão escolar completa (análise crítica de 30/11: as quatro fases, para vender como o KanGest).
--
-- Até aqui (0043) a escola era só a parte financeira e o aluno era o cliente das facturas. Na prática a factura vai no
-- nome e no NIF do encarregado de educação, e três irmãos pagam numa só conta corrente. Agora:
--
-- 1. Financeira: o aluno tem a sua ficha (`alunos`) e o encarregado é o cliente (`alunos.encarregado_id`, a
--    `matriculas.entidade_id` passa a ser quem paga). Os emolumentos facturam-se com a matrícula; as multas por atraso
--    vêm do dia-limite (`escola_config`), automáticas e com dispensa à mão (`escola_multas`).
-- 2. Secretaria: o processo do aluno (n.º, documento, filiação, foto), as declarações numeradas, as transferências, a
--    passagem de ano e os professores (as fichas dos Recursos Humanos).
-- 3. Pedagógica: disciplinas, o plano de cada turma, horários, notas por trimestre (MAC, NPP, NPT), exames, faltas,
--    pautas e o resultado de cada aluno.
-- 4. Portal: o encarregado vê as propinas, os recibos, as notas e as faltas no browser, com um código e um PIN.
--
-- As matrículas que já existem ficam como estavam: cada aluno de antes ganha a sua ficha, com ele próprio como
-- encarregado (as facturas emitidas não mudam). O encarregado verdadeiro escolhe-se depois na ficha.

-- ------------------------------------------------------------------ configuração da escola (uma linha)
CREATE TABLE escola_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    -- propinas: o dia do mês até ao qual se paga sem multa
    dia_limite INTEGER NOT NULL DEFAULT 10 CHECK (dia_limite BETWEEN 1 AND 28),
    -- multa por atraso: % da propina ou valor fixo (cêntimos); 0 = sem multa
    multa_tipo TEXT NOT NULL DEFAULT 'PERCENTAGEM' CHECK (multa_tipo IN ('PERCENTAGEM', 'VALOR')),
    multa_valor REAL NOT NULL DEFAULT 0 CHECK (multa_valor >= 0),
    -- dias depois do dia-limite antes de a multa contar
    multa_carencia INTEGER NOT NULL DEFAULT 0 CHECK (multa_carencia BETWEEN 0 AND 60),
    -- aplicar as multas sozinho, uma vez por dia (com a dispensa à mão ao lado)
    multa_automatica INTEGER NOT NULL DEFAULT 1,
    -- desconto de irmãos com o mesmo encarregado no mesmo ano: o 2.º e do 3.º em diante (%)
    irmaos_automatico INTEGER NOT NULL DEFAULT 1,
    desconto_irmao2 REAL NOT NULL DEFAULT 0 CHECK (desconto_irmao2 BETWEEN 0 AND 100),
    desconto_irmao3 REAL NOT NULL DEFAULT 0 CHECK (desconto_irmao3 BETWEEN 0 AND 100),
    -- média trimestral: pesos da MAC (avaliação contínua), da NPP (prova do professor) e da NPT (prova trimestral)
    peso_mac REAL NOT NULL DEFAULT 1 CHECK (peso_mac >= 0),
    peso_npp REAL NOT NULL DEFAULT 1 CHECK (peso_npp >= 0),
    peso_npt REAL NOT NULL DEFAULT 1 CHECK (peso_npt >= 0),
    -- classificação final das disciplinas com exame: % do exame (o resto é a média dos trimestres)
    peso_exame REAL NOT NULL DEFAULT 40 CHECK (peso_exame BETWEEN 0 AND 100),
    -- quantas disciplinas negativas ainda deixam transitar
    max_negativas INTEGER NOT NULL DEFAULT 2 CHECK (max_negativas BETWEEN 0 AND 20),
    -- faltas injustificadas numa disciplina a partir das quais o aluno não transita (0 = sem limite)
    faltas_limite INTEGER NOT NULL DEFAULT 0 CHECK (faltas_limite >= 0),
    -- declarações a quem tem propinas em dívida: emitir, emitir com aviso ou recusar
    declaracoes_devedores TEXT NOT NULL DEFAULT 'AVISAR' CHECK (declaracoes_devedores IN ('PERMITIR', 'AVISAR', 'BLOQUEAR')),
    -- prefixo dos números de processo (ex.: «2026/»); os números seguem-se
    processo_prefixo TEXT NOT NULL DEFAULT '',
    -- quem assina as declarações
    director TEXT NOT NULL DEFAULT '',
    director_cargo TEXT NOT NULL DEFAULT 'O Director',
    -- o texto do aviso de propinas em atraso: {encarregado}, {alunos}, {valor}, {meses}, {escola}
    aviso_mensagem TEXT NOT NULL DEFAULT '',
    -- o portal dos encarregados
    portal_activo INTEGER NOT NULL DEFAULT 0,
    portal_texto TEXT NOT NULL DEFAULT '',
    -- a última vez que as multas se aplicaram sozinhas (AAAA-MM-DD)
    multas_aplicadas_em TEXT,
    -- o dia em que a multa se ligou: só as propinas que vencem a partir dele levam multa (ligá-la não multa de uma vez
    -- as propinas antigas em atraso)
    multas_desde TEXT,
    alterado_em TEXT
);
INSERT INTO escola_config (id) VALUES (1);

-- ------------------------------------------------------------------ o aluno (o processo)
CREATE TABLE alunos (
    id INTEGER PRIMARY KEY,
    processo TEXT NOT NULL UNIQUE,                 -- n.º de processo
    nome TEXT NOT NULL,
    sexo TEXT CHECK (sexo IN ('M', 'F')),
    data_nascimento TEXT,                          -- AAAA-MM-DD
    naturalidade TEXT,                             -- onde nasceu (comuna, município)
    provincia TEXT,
    nacionalidade TEXT NOT NULL DEFAULT 'Angolana',
    documento_tipo TEXT NOT NULL DEFAULT 'BI' CHECK (documento_tipo IN ('BI', 'CEDULA', 'PASSAPORTE', 'OUTRO')),
    documento_numero TEXT,
    pai TEXT,
    mae TEXT,
    morada TEXT,
    telefone TEXT,
    email TEXT,
    encarregado_id INTEGER REFERENCES entidades(id),   -- quem paga: o cliente das facturas
    parentesco TEXT,                               -- Pai, Mãe, Tio…
    necessidades TEXT,                             -- saúde, necessidades educativas especiais
    observacoes TEXT,
    escola_anterior TEXT,
    estado TEXT NOT NULL DEFAULT 'ACTIVO' CHECK (estado IN ('ACTIVO', 'TRANSFERIDO', 'DESISTENTE', 'CONCLUIU')),
    escola_destino TEXT,
    data_saida TEXT,
    criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    alterado_em TEXT
);
CREATE INDEX idx_alunos_encarregado ON alunos(encarregado_id);
CREATE INDEX idx_alunos_nome ON alunos(nome);
-- o mesmo documento não aparece em dois alunos (vazio não conta)
CREATE UNIQUE INDEX idx_alunos_documento ON alunos(documento_tipo, documento_numero) WHERE documento_numero IS NOT NULL AND documento_numero <> '';

CREATE TABLE aluno_fotos (
    aluno_id INTEGER PRIMARY KEY REFERENCES alunos(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,                            -- image/jpeg, image/png, image/webp
    dados BLOB NOT NULL,
    alterado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- os alunos de antes: um por cliente com matrícula, com o próprio cliente como encarregado
INSERT INTO alunos (processo, nome, telefone, email, morada, encarregado_id)
SELECT printf('%05d', ROW_NUMBER() OVER (ORDER BY e.id)), e.nome, e.telefone, e.email, e.endereco, e.id
FROM entidades e
WHERE e.id IN (SELECT DISTINCT entidade_id FROM matriculas);

-- ------------------------------------------------------------------ matrículas e turmas
ALTER TABLE matriculas ADD COLUMN aluno_id INTEGER REFERENCES alunos(id);
UPDATE matriculas SET aluno_id = (SELECT a.id FROM alunos a WHERE a.encarregado_id = matriculas.entidade_id ORDER BY a.id LIMIT 1);
-- o n.º do aluno na turma (a ordem das pautas e das listas)
ALTER TABLE matriculas ADD COLUMN numero INTEGER;
-- como acabou, se acabou antes do fim do ano: ANULADA, TRANSFERIDO, DESISTIU
ALTER TABLE matriculas ADD COLUMN motivo_fim TEXT;
ALTER TABLE matriculas ADD COLUMN data_fim TEXT;
-- o resultado do ano: TRANSITA ou NAO_TRANSITA (vazio = por decidir); com resultado_manual, decidido à mão
ALTER TABLE matriculas ADD COLUMN resultado TEXT;
ALTER TABLE matriculas ADD COLUMN resultado_manual INTEGER NOT NULL DEFAULT 0;
-- o desconto veio do desconto de irmãos (automático)
ALTER TABLE matriculas ADD COLUMN desconto_irmaos INTEGER NOT NULL DEFAULT 0;
UPDATE matriculas SET motivo_fim = 'ANULADA' WHERE estado = 'ANULADA';
UPDATE matriculas SET numero = (
    SELECT COUNT(*) FROM matriculas m2 JOIN alunos a2 ON a2.id = m2.aluno_id
    WHERE m2.turma_id = matriculas.turma_id AND m2.estado = 'ACTIVA'
      AND (a2.nome < (SELECT a1.nome FROM alunos a1 WHERE a1.id = matriculas.aluno_id)
           OR (a2.nome = (SELECT a1.nome FROM alunos a1 WHERE a1.id = matriculas.aluno_id) AND m2.id <= matriculas.id))
) WHERE estado = 'ACTIVA';
-- uma só matrícula viva por aluno e ano lectivo: agora pelo aluno (dois irmãos têm o mesmo encarregado)
DROP INDEX idx_matricula_ano;
CREATE UNIQUE INDEX idx_matricula_aluno_ano ON matriculas(aluno_id, ano_lectivo_id) WHERE estado = 'ACTIVA';
CREATE INDEX idx_matriculas_entidade ON matriculas(entidade_id);
CREATE INDEX idx_matriculas_avenca ON matriculas(avenca_id);

ALTER TABLE turmas ADD COLUMN turno TEXT NOT NULL DEFAULT '';          -- Manhã, Tarde, Noite
ALTER TABLE turmas ADD COLUMN sala TEXT NOT NULL DEFAULT '';
ALTER TABLE turmas ADD COLUMN capacidade INTEGER NOT NULL DEFAULT 0;   -- 0 = sem limite
ALTER TABLE turmas ADD COLUMN director_id INTEGER REFERENCES funcionarios(id);   -- director de turma
-- a escala das notas: 0 a 20 (ou 0 a 10 no ensino primário) e a nota mínima para a positiva
ALTER TABLE turmas ADD COLUMN escala_max INTEGER NOT NULL DEFAULT 20;
ALTER TABLE turmas ADD COLUMN nota_minima REAL NOT NULL DEFAULT 10;
-- o ensino primário (iniciação à 6.ª classe) em 0 a 10, com a positiva a 5
UPDATE turmas SET escala_max = 10, nota_minima = 5
WHERE CAST(classe AS INTEGER) BETWEEN 1 AND 6 OR lower(classe) LIKE 'inicia%';

-- ------------------------------------------------------------------ emolumentos e multas
-- o que se facturou a cada aluno fora das propinas (estas estão nas avenças)
CREATE TABLE escola_cobrancas (
    id INTEGER PRIMARY KEY,
    aluno_id INTEGER NOT NULL REFERENCES alunos(id),
    matricula_id INTEGER REFERENCES matriculas(id),
    documento_id INTEGER NOT NULL REFERENCES documentos(id),
    tipo TEXT NOT NULL CHECK (tipo IN ('EMOLUMENTO', 'MULTA')),
    criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX idx_escola_cobrancas_aluno ON escola_cobrancas(aluno_id);
CREATE INDEX idx_escola_cobrancas_documento ON escola_cobrancas(documento_id);

-- uma multa por factura de propina vencida, aplicada ou dispensada (nunca duas)
CREATE TABLE escola_multas (
    propina_documento_id INTEGER PRIMARY KEY REFERENCES documentos(id),
    estado TEXT NOT NULL CHECK (estado IN ('APLICADA', 'DISPENSADA')),
    multa_documento_id INTEGER REFERENCES documentos(id),
    valor INTEGER NOT NULL DEFAULT 0,
    motivo TEXT,
    utilizador_id INTEGER,
    em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

-- ------------------------------------------------------------------ secretaria
CREATE TABLE escola_declaracoes (
    id INTEGER PRIMARY KEY,
    ano INTEGER NOT NULL,
    numero INTEGER NOT NULL,                       -- «Declaração n.º 12/2026»
    tipo TEXT NOT NULL CHECK (tipo IN ('MATRICULA', 'FREQUENCIA', 'TRANSFERENCIA', 'HABILITACOES', 'CONCLUSAO')),
    aluno_id INTEGER NOT NULL REFERENCES alunos(id),
    matricula_id INTEGER REFERENCES matriculas(id),
    finalidade TEXT,
    com_divida INTEGER NOT NULL DEFAULT 0,         -- emitida com propinas em dívida (com aviso)
    utilizador_id INTEGER,
    emitida_em TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE (ano, numero)
);
CREATE INDEX idx_escola_declaracoes_aluno ON escola_declaracoes(aluno_id);

-- os professores: fichas dos Recursos Humanos, com a conta do KanGest de cada um (para lançar só as notas e as faltas
-- das suas turmas)
CREATE TABLE escola_professores (
    funcionario_id INTEGER PRIMARY KEY REFERENCES funcionarios(id),
    utilizador_id INTEGER UNIQUE REFERENCES utilizadores(id),
    ativo INTEGER NOT NULL DEFAULT 1
);

-- ------------------------------------------------------------------ pedagógica
CREATE TABLE disciplinas (
    id INTEGER PRIMARY KEY,
    nome TEXT NOT NULL UNIQUE COLLATE NOCASE,
    sigla TEXT NOT NULL DEFAULT '',
    ordem INTEGER NOT NULL DEFAULT 0,
    ativo INTEGER NOT NULL DEFAULT 1
);

-- o plano de cada turma: as disciplinas, o professor, os tempos por semana e se tem exame
CREATE TABLE turma_disciplinas (
    id INTEGER PRIMARY KEY,
    turma_id INTEGER NOT NULL REFERENCES turmas(id) ON DELETE CASCADE,
    disciplina_id INTEGER NOT NULL REFERENCES disciplinas(id),
    professor_id INTEGER REFERENCES funcionarios(id),
    carga_semanal INTEGER NOT NULL DEFAULT 0,
    exame INTEGER NOT NULL DEFAULT 0,
    -- uma negativa nesta disciplina não deixa transitar (ex.: Língua Portuguesa)
    obrigatoria_positiva INTEGER NOT NULL DEFAULT 0,
    UNIQUE (turma_id, disciplina_id)
);
CREATE INDEX idx_turma_disciplinas_professor ON turma_disciplinas(professor_id);

-- as notas de cada trimestre: MAC (avaliação contínua), NPP (prova do professor) e NPT (prova trimestral)
CREATE TABLE avaliacoes (
    matricula_id INTEGER NOT NULL REFERENCES matriculas(id),
    disciplina_id INTEGER NOT NULL REFERENCES disciplinas(id),
    trimestre INTEGER NOT NULL CHECK (trimestre BETWEEN 1 AND 3),
    mac REAL,
    npp REAL,
    npt REAL,
    utilizador_id INTEGER,
    alterado_em TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    PRIMARY KEY (matricula_id, disciplina_id, trimestre)
);

CREATE TABLE exames (
    matricula_id INTEGER NOT NULL REFERENCES matriculas(id),
    disciplina_id INTEGER NOT NULL REFERENCES disciplinas(id),
    nota REAL,
    recurso REAL,                                  -- o exame de recurso, se o houve
    utilizador_id INTEGER,
    alterado_em TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    PRIMARY KEY (matricula_id, disciplina_id)
);

CREATE TABLE faltas (
    id INTEGER PRIMARY KEY,
    matricula_id INTEGER NOT NULL REFERENCES matriculas(id),
    disciplina_id INTEGER REFERENCES disciplinas(id),   -- vazio: o dia inteiro
    data TEXT NOT NULL,                            -- AAAA-MM-DD
    tipo TEXT NOT NULL DEFAULT 'INJUSTIFICADA' CHECK (tipo IN ('INJUSTIFICADA', 'JUSTIFICADA')),
    motivo TEXT,
    utilizador_id INTEGER,
    criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE UNIQUE INDEX idx_faltas_unica ON faltas(matricula_id, COALESCE(disciplina_id, 0), data);
CREATE INDEX idx_faltas_data ON faltas(data);

CREATE TABLE horarios (
    id INTEGER PRIMARY KEY,
    turma_id INTEGER NOT NULL REFERENCES turmas(id) ON DELETE CASCADE,
    dia INTEGER NOT NULL CHECK (dia BETWEEN 1 AND 6),   -- 1 segunda-feira … 6 sábado
    inicio TEXT NOT NULL,                          -- HH:MM
    fim TEXT NOT NULL,
    disciplina_id INTEGER NOT NULL REFERENCES disciplinas(id),
    professor_id INTEGER REFERENCES funcionarios(id),
    sala TEXT NOT NULL DEFAULT '',
    CHECK (fim > inicio)
);
CREATE INDEX idx_horarios_turma ON horarios(turma_id);
CREATE INDEX idx_horarios_professor ON horarios(professor_id);

-- ------------------------------------------------------------------ portal dos encarregados
CREATE TABLE portal_acessos (
    encarregado_id INTEGER PRIMARY KEY REFERENCES entidades(id),
    codigo TEXT NOT NULL UNIQUE,                   -- o que o encarregado escreve para entrar (ex.: «E-0042»)
    pin_resumo TEXT NOT NULL,                      -- o PIN, só como resumo (Argon2)
    ativo INTEGER NOT NULL DEFAULT 1,
    tentativas INTEGER NOT NULL DEFAULT 0,
    bloqueado_ate TEXT,
    ultimo_acesso TEXT,
    criado_em TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
