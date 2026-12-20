// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! A secretaria da escola: o processo do aluno (a ficha, a foto, o encarregado), as declarações numeradas, as
//! transferências e as desistências, a passagem de ano e os professores.
//!
//! - **O encarregado muda na ficha**: as propinas que ainda vão sair passam a ser dele (a matrícula e a avença); as
//!   facturas já emitidas ficam com quem as recebeu.
//! - **Declarações**: numeradas por ano civil («Declaração n.º 12/2026») e guardadas, para se reimprimirem iguais. A quem
//!   tem propinas em dívida, a configuração diz se se emite, se se emite com aviso ou se se recusa.
//! - **Passagem de ano**: quem transita vai para a turma da classe seguinte e quem não transita repete; o KanGest sugere
//!   as turmas (a mesma letra na classe seguinte) e quem passa decide. As matrículas novas fazem-se como as outras, com a
//!   propina do ano novo e o desconto de irmãos.

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::Row;

use super::escola::{self, auditar, config, data_valida, hoje, limpo, txt, EncarregadoNovoIn, PERMISSAO};
use crate::db;
use crate::error::{AppError, AppResult};
use crate::state::AppState;

pub(super) const METODOS: &[&str] = &[
    "alunos",
    "aluno",
    "alunoGuardar",
    "alunoFoto",
    "alunoFotoObter",
    "alunoFotoApagar",
    "declaracao",
    "declaracaoObter",
    "declaracoes",
    "transferir",
    "readmitir",
    "passagemSugestao",
    "passagemAno",
    "professores",
    "professorGuardar",
];

pub(super) async fn despachar(st: &AppState, metodo: &str, params: Value) -> AppResult<Value> {
    use super::p;
    match metodo {
        "alunos" => alunos(st, p(params)?).await,
        "aluno" => aluno(st, p(params)?).await,
        "alunoGuardar" => aluno_guardar(st, p(params)?).await,
        "alunoFoto" => aluno_foto(st, p(params)?).await,
        "alunoFotoObter" => aluno_foto_obter(st, p(params)?).await,
        "alunoFotoApagar" => aluno_foto_apagar(st, p(params)?).await,
        "declaracao" => Box::pin(declaracao(st, p(params)?)).await,
        "declaracaoObter" => Box::pin(declaracao_obter(st, p(params)?)).await,
        "declaracoes" => declaracoes(st, p(params)?).await,
        "transferir" => transferir(st, p(params)?).await,
        "readmitir" => readmitir(st, p(params)?).await,
        "passagemSugestao" => passagem_sugestao(st, p(params)?).await,
        "passagemAno" => Box::pin(passagem_ano(st, p(params)?)).await,
        "professores" => professores(st).await,
        "professorGuardar" => professor_guardar(st, p(params)?).await,
        _ => Err(AppError::msg(format!("Método desconhecido: escola.{metodo}"))),
    }
}

// ------------------------------------------------------------------ o processo do aluno

#[derive(Deserialize, Default)]
pub struct AlunosIn {
    #[serde(default)]
    q: Option<String>,
    #[serde(default)]
    estado: Option<String>,
    #[serde(default)]
    turma_id: Option<i64>,
    #[serde(default)]
    ano_lectivo_id: Option<i64>,
    #[serde(default)]
    encarregado_id: Option<i64>,
}

/// Os alunos (até 1000), com a turma do ano pedido (ou do corrente) e o encarregado.
pub async fn alunos(st: &AppState, i: AlunosIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let mut c = st.pool.acquire().await?;
    let ano = escola::ano_ou_corrente(&mut c, i.ano_lectivo_id).await?;
    let q = limpo(&i.q).map(str::to_string);
    let rows = sqlx::query(
        "SELECT a.id, a.processo, a.nome, a.sexo, a.data_nascimento, a.documento_tipo, a.documento_numero, a.estado, a.telefone,
                e.id AS encarregado_id, e.nome AS encarregado, e.telefone AS encarregado_telefone,
                m.id AS matricula_id, m.numero, t.id AS turma_id, t.classe || ' ' || t.turma AS turma,
                EXISTS (SELECT 1 FROM aluno_fotos f WHERE f.aluno_id = a.id) AS tem_foto
         FROM alunos a
         LEFT JOIN entidades e ON e.id = a.encarregado_id
         LEFT JOIN matriculas m ON m.aluno_id = a.id AND m.ano_lectivo_id = ?1 AND m.estado = 'ACTIVA'
         LEFT JOIN turmas t ON t.id = m.turma_id
         WHERE (?2 IS NULL OR a.nome LIKE '%' || ?2 || '%' OR a.processo LIKE ?2 || '%' OR a.documento_numero = ?2 OR e.nome LIKE '%' || ?2 || '%')
           AND (?3 IS NULL OR a.estado = ?3)
           AND (?4 IS NULL OR m.turma_id = ?4)
           AND (?5 IS NULL OR a.encarregado_id = ?5)
         ORDER BY a.nome COLLATE NOCASE LIMIT 1000",
    )
    .bind(ano)
    .bind(q)
    .bind(limpo(&i.estado))
    .bind(i.turma_id)
    .bind(i.encarregado_id)
    .fetch_all(&mut *c)
    .await?;
    Ok(db::rows_json(&rows))
}

#[derive(Deserialize)]
pub struct IdIn {
    id: i64,
}

/// O que um aluno deve (propinas, emolumentos e multas), em cêntimos.
pub(super) async fn divida_do_aluno<'e, E: sqlx::SqliteExecutor<'e>>(e: E, aluno: i64) -> AppResult<i64> {
    let v: Option<i64> = sqlx::query_scalar(
        "SELECT SUM(d.valor_pendente) FROM documentos d
         WHERE d.estado = 'N' AND d.valor_pendente > 0 AND d.id IN (
             SELECT x.documento_id FROM avenca_emissoes x JOIN matriculas m ON m.avenca_id = x.avenca_id WHERE m.aluno_id = ?1
             UNION SELECT c.documento_id FROM escola_cobrancas c WHERE c.aluno_id = ?1)",
    )
    .bind(aluno)
    .fetch_one(e)
    .await?;
    Ok(v.unwrap_or(0))
}

/// A ficha completa: o aluno, o encarregado, os irmãos, as matrículas de todos os anos, as facturas e as declarações.
pub async fn aluno(st: &AppState, i: IdIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let r = sqlx::query("SELECT a.*, EXISTS (SELECT 1 FROM aluno_fotos f WHERE f.aluno_id = a.id) AS tem_foto FROM alunos a WHERE a.id = ?")
        .bind(i.id)
        .fetch_optional(&st.pool)
        .await?
        .ok_or(AppError::NaoEncontrado)?;
    let mut v = db::row_json(&r);
    let encarregado: Option<i64> = r.get("encarregado_id");
    v["encarregado"] = match encarregado {
        Some(e) => sqlx::query("SELECT id, nome, nif, telefone, email, endereco FROM entidades WHERE id = ?").bind(e).fetch_optional(&st.pool).await?.map(|x| db::row_json(&x)).unwrap_or(Value::Null),
        None => Value::Null,
    };
    v["irmaos"] = match encarregado {
        Some(e) => db::rows_json(&sqlx::query("SELECT id, processo, nome, estado FROM alunos WHERE encarregado_id = ? AND id <> ? ORDER BY nome").bind(e).bind(i.id).fetch_all(&st.pool).await?),
        None => json!([]),
    };
    v["matriculas"] = db::rows_json(
        &sqlx::query(
            "SELECT m.id, m.estado, m.motivo_fim, m.data, m.data_fim, m.desconto, m.desconto_irmaos, m.numero, m.resultado, m.resultado_manual,
                    y.id AS ano_lectivo_id, y.designacao AS ano, t.id AS turma_id, t.classe, t.turma, t.turno, e.nome AS pagador
             FROM matriculas m JOIN anos_lectivos y ON y.id = m.ano_lectivo_id JOIN turmas t ON t.id = m.turma_id JOIN entidades e ON e.id = m.entidade_id
             WHERE m.aluno_id = ? ORDER BY y.inicio DESC, m.id DESC",
        )
        .bind(i.id)
        .fetch_all(&st.pool)
        .await?,
    );
    v["documentos"] = db::rows_json(
        &sqlx::query(
            "SELECT d.id, d.numero_doc, d.data_emissao, d.data_vencimento, d.total, d.valor_pendente, d.estado, 'PROPINA' AS tipo
             FROM documentos d JOIN avenca_emissoes x ON x.documento_id = d.id JOIN matriculas m ON m.avenca_id = x.avenca_id WHERE m.aluno_id = ?1
             UNION ALL
             SELECT d.id, d.numero_doc, d.data_emissao, d.data_vencimento, d.total, d.valor_pendente, d.estado, c.tipo
             FROM documentos d JOIN escola_cobrancas c ON c.documento_id = d.id WHERE c.aluno_id = ?1
             ORDER BY 3 DESC, 1 DESC LIMIT 300",
        )
        .bind(i.id)
        .fetch_all(&st.pool)
        .await?,
    );
    v["divida"] = json!(divida_do_aluno(&st.pool, i.id).await?);
    v["declaracoes"] = db::rows_json(&sqlx::query("SELECT id, ano, numero, tipo, finalidade, emitida_em FROM escola_declaracoes WHERE aluno_id = ? ORDER BY id DESC").bind(i.id).fetch_all(&st.pool).await?);
    Ok(v)
}

#[derive(Deserialize)]
pub struct AlunoIn {
    #[serde(default)]
    id: Option<i64>,
    #[serde(default)]
    processo: Option<String>,
    nome: String,
    #[serde(default)]
    sexo: Option<String>,
    #[serde(default)]
    data_nascimento: Option<String>,
    #[serde(default)]
    naturalidade: Option<String>,
    #[serde(default)]
    provincia: Option<String>,
    #[serde(default)]
    nacionalidade: Option<String>,
    #[serde(default)]
    documento_tipo: Option<String>,
    #[serde(default)]
    documento_numero: Option<String>,
    #[serde(default)]
    pai: Option<String>,
    #[serde(default)]
    mae: Option<String>,
    #[serde(default)]
    morada: Option<String>,
    #[serde(default)]
    telefone: Option<String>,
    #[serde(default)]
    email: Option<String>,
    #[serde(default)]
    encarregado_id: Option<i64>,
    #[serde(default)]
    encarregado: Option<EncarregadoNovoIn>,
    #[serde(default)]
    parentesco: Option<String>,
    #[serde(default)]
    necessidades: Option<String>,
    #[serde(default)]
    observacoes: Option<String>,
    #[serde(default)]
    escola_anterior: Option<String>,
}

/// Confere a data de nascimento: válida, no passado e de alguém com menos de 100 anos.
pub(super) fn nascimento_valido(s: &str) -> AppResult<String> {
    let d = data_valida(s, "Data de nascimento")?;
    let hoje = txt(hoje());
    if d > hoje {
        return Err(AppError::msg("A data de nascimento não pode ser no futuro."));
    }
    if d < format!("{}{}", hoje[..4].parse::<i64>().unwrap_or(2026) - 100, &hoje[4..]) {
        return Err(AppError::msg("A data de nascimento é de há mais de 100 anos: confira o ano."));
    }
    Ok(d)
}

pub async fn aluno_guardar(st: &AppState, a: AlunoIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let nome = a.nome.trim();
    if nome.is_empty() || nome.chars().count() > 200 {
        return Err(AppError::msg("Indique o nome do aluno (até 200 caracteres)."));
    }
    let sexo = match limpo(&a.sexo).map(str::to_uppercase) {
        None => None,
        Some(x) if x == "M" || x == "F" => Some(x),
        Some(_) => return Err(AppError::msg("O sexo é M ou F.")),
    };
    let nascimento = match limpo(&a.data_nascimento) {
        Some(d) => Some(nascimento_valido(d)?),
        None => None,
    };
    let documento_tipo = limpo(&a.documento_tipo).map(str::to_uppercase).unwrap_or_else(|| "BI".into());
    if !matches!(documento_tipo.as_str(), "BI" | "CEDULA" | "PASSAPORTE" | "OUTRO") {
        return Err(AppError::msg("O documento é o BI, a cédula, o passaporte ou outro."));
    }
    let documento = limpo(&a.documento_numero).map(|d| d.chars().filter(|c| !c.is_whitespace()).collect::<String>().to_uppercase());
    if let Some(e) = limpo(&a.email) {
        if !crate::smtp::email_valido(e) {
            return Err(AppError::msg("O email do aluno não é válido."));
        }
    }
    let mut tx = db::transacao(&st.pool).await?;
    if let Some(d) = &documento {
        let outro: Option<String> = sqlx::query_scalar("SELECT nome FROM alunos WHERE documento_tipo = ? AND documento_numero = ? AND id <> ?")
            .bind(&documento_tipo)
            .bind(d)
            .bind(a.id.unwrap_or(0))
            .fetch_optional(&mut *tx)
            .await?;
        if let Some(n) = outro {
            return Err(AppError::msg(format!("O documento {d} já é de {n}.")));
        }
    }
    let processo = match limpo(&a.processo) {
        Some(p) => {
            let outro: Option<String> = sqlx::query_scalar("SELECT nome FROM alunos WHERE processo = ? AND id <> ?").bind(p).bind(a.id.unwrap_or(0)).fetch_optional(&mut *tx).await?;
            if let Some(n) = outro {
                return Err(AppError::msg(format!("O processo n.º {p} já é de {n}.")));
            }
            p.to_string()
        }
        None => match a.id {
            Some(id) => sqlx::query_scalar("SELECT processo FROM alunos WHERE id = ?").bind(id).fetch_optional(&mut *tx).await?.ok_or(AppError::NaoEncontrado)?,
            None => escola::proximo_processo(&mut tx).await?,
        },
    };
    let encarregado = match (a.encarregado_id, &a.encarregado) {
        (Some(e), _) => {
            let ok: Option<i64> = sqlx::query_scalar("SELECT id FROM entidades WHERE id = ? AND id <> 1 AND tipo IN ('C', 'A')").bind(e).fetch_optional(&mut *tx).await?;
            Some(ok.ok_or_else(|| AppError::msg("O encarregado tem de ser um cliente identificado (não o consumidor final)."))?)
        }
        (None, Some(e)) if !e.nome.trim().is_empty() => Some(escola::criar_encarregado(&mut tx, e).await?),
        _ => None,
    };
    let id = match a.id {
        Some(id) => {
            let antes: Option<i64> = sqlx::query_scalar("SELECT encarregado_id FROM alunos WHERE id = ?").bind(id).fetch_optional(&mut *tx).await?.ok_or(AppError::NaoEncontrado)?;
            sqlx::query(
                "UPDATE alunos SET processo = ?, nome = ?, sexo = ?, data_nascimento = ?, naturalidade = ?, provincia = ?, nacionalidade = ?,
                     documento_tipo = ?, documento_numero = ?, pai = ?, mae = ?, morada = ?, telefone = ?, email = ?, encarregado_id = COALESCE(?, encarregado_id),
                     parentesco = ?, necessidades = ?, observacoes = ?, escola_anterior = ?, alterado_em = datetime('now','localtime')
                 WHERE id = ?",
            )
            .bind(&processo)
            .bind(nome)
            .bind(&sexo)
            .bind(&nascimento)
            .bind(limpo(&a.naturalidade))
            .bind(limpo(&a.provincia))
            .bind(limpo(&a.nacionalidade).unwrap_or("Angolana"))
            .bind(&documento_tipo)
            .bind(&documento)
            .bind(limpo(&a.pai))
            .bind(limpo(&a.mae))
            .bind(limpo(&a.morada))
            .bind(limpo(&a.telefone))
            .bind(limpo(&a.email))
            .bind(encarregado)
            .bind(limpo(&a.parentesco))
            .bind(limpo(&a.necessidades))
            .bind(limpo(&a.observacoes))
            .bind(limpo(&a.escola_anterior))
            .bind(id)
            .execute(&mut *tx)
            .await?;
            // encarregado novo: as propinas que ainda vão sair passam a ser dele (as facturas emitidas ficam)
            if let Some(novo) = encarregado.filter(|n| Some(*n) != antes) {
                sqlx::query("UPDATE avencas SET entidade_id = ?, alterado_em = datetime('now','localtime') WHERE id IN (SELECT avenca_id FROM matriculas WHERE aluno_id = ? AND estado = 'ACTIVA')")
                    .bind(novo)
                    .bind(id)
                    .execute(&mut *tx)
                    .await?;
                let n = sqlx::query("UPDATE matriculas SET entidade_id = ? WHERE aluno_id = ? AND estado = 'ACTIVA'").bind(novo).bind(id).execute(&mut *tx).await?.rows_affected();
                let quem: String = sqlx::query_scalar("SELECT nome FROM entidades WHERE id = ?").bind(novo).fetch_one(&mut *tx).await?;
                auditar(&mut tx, s.id, format!("{nome}: o encarregado passa a ser {quem} ({n} matrícula(s) activa(s))")).await?;
            }
            id
        }
        None => sqlx::query(
            "INSERT INTO alunos (processo, nome, sexo, data_nascimento, naturalidade, provincia, nacionalidade, documento_tipo, documento_numero,
                                 pai, mae, morada, telefone, email, encarregado_id, parentesco, necessidades, observacoes, escola_anterior)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&processo)
        .bind(nome)
        .bind(&sexo)
        .bind(&nascimento)
        .bind(limpo(&a.naturalidade))
        .bind(limpo(&a.provincia))
        .bind(limpo(&a.nacionalidade).unwrap_or("Angolana"))
        .bind(&documento_tipo)
        .bind(&documento)
        .bind(limpo(&a.pai))
        .bind(limpo(&a.mae))
        .bind(limpo(&a.morada))
        .bind(limpo(&a.telefone))
        .bind(limpo(&a.email))
        .bind(encarregado)
        .bind(limpo(&a.parentesco))
        .bind(limpo(&a.necessidades))
        .bind(limpo(&a.observacoes))
        .bind(limpo(&a.escola_anterior))
        .execute(&mut *tx)
        .await?
        .last_insert_rowid(),
    };
    auditar(&mut tx, s.id, format!("Processo n.º {processo}: {nome}")).await?;
    tx.commit().await?;
    Ok(json!({ "id": id, "processo": processo, "encarregado_id": encarregado }))
}

#[derive(Deserialize)]
pub struct FotoIn {
    aluno_id: i64,
    tipo: String,
    /// a imagem em base64 (o ecrã já a reduz a uns 400 px)
    dados: String,
}

const FOTO_MAXIMA: usize = 600 * 1024;

pub async fn aluno_foto(st: &AppState, f: FotoIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    if !matches!(f.tipo.as_str(), "image/jpeg" | "image/png" | "image/webp") {
        return Err(AppError::msg("A fotografia tem de ser JPEG, PNG ou WebP."));
    }
    // aceita também o endereço «data:image/jpeg;base64,…» que o browser dá
    let texto = f.dados.trim();
    let texto = texto.split_once(',').map(|(_, r)| r).unwrap_or(texto);
    let dados = B64.decode(texto).map_err(|_| AppError::msg("A fotografia não veio inteira: escolha-a outra vez."))?;
    if dados.is_empty() || dados.len() > FOTO_MAXIMA {
        return Err(AppError::msg("A fotografia tem de ter no máximo 600 KB."));
    }
    let nome: Option<String> = sqlx::query_scalar("SELECT nome FROM alunos WHERE id = ?").bind(f.aluno_id).fetch_optional(&st.pool).await?;
    let nome = nome.ok_or(AppError::NaoEncontrado)?;
    let mut tx = db::transacao(&st.pool).await?;
    sqlx::query("INSERT INTO aluno_fotos (aluno_id, tipo, dados) VALUES (?, ?, ?) ON CONFLICT(aluno_id) DO UPDATE SET tipo = excluded.tipo, dados = excluded.dados, alterado_em = datetime('now','localtime')")
        .bind(f.aluno_id)
        .bind(&f.tipo)
        .bind(&dados)
        .execute(&mut *tx)
        .await?;
    auditar(&mut tx, s.id, format!("Fotografia do processo de {nome}")).await?;
    tx.commit().await?;
    Ok(json!({ "bytes": dados.len() }))
}

#[derive(Deserialize)]
pub struct AlunoIdIn {
    aluno_id: i64,
}

pub async fn aluno_foto_obter(st: &AppState, i: AlunoIdIn) -> AppResult<Value> {
    let s = st.sessao()?;
    if !s.tem(PERMISSAO) && !s.tem(escola::PEDAGOGICA) {
        return Err(AppError::SemPermissao);
    }
    let r: Option<(String, Vec<u8>)> = sqlx::query_as("SELECT tipo, dados FROM aluno_fotos WHERE aluno_id = ?").bind(i.aluno_id).fetch_optional(&st.pool).await?;
    Ok(match r {
        Some((tipo, dados)) => json!({ "tipo": tipo, "dados": B64.encode(dados) }),
        None => Value::Null,
    })
}

pub async fn aluno_foto_apagar(st: &AppState, i: AlunoIdIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut tx = db::transacao(&st.pool).await?;
    sqlx::query("DELETE FROM aluno_fotos WHERE aluno_id = ?").bind(i.aluno_id).execute(&mut *tx).await?;
    auditar(&mut tx, s.id, format!("Fotografia do aluno {} apagada", i.aluno_id)).await?;
    tx.commit().await?;
    Ok(Value::Null)
}

// ------------------------------------------------------------------ declarações

const TIPOS_DECLARACAO: &[&str] = &["MATRICULA", "FREQUENCIA", "TRANSFERENCIA", "HABILITACOES", "CONCLUSAO"];

#[derive(Deserialize)]
pub struct DeclaracaoIn {
    aluno_id: i64,
    tipo: String,
    #[serde(default)]
    matricula_id: Option<i64>,
    #[serde(default)]
    finalidade: Option<String>,
    /// emitir mesmo com propinas em dívida (com a configuração «avisar»)
    #[serde(default)]
    confirmar_divida: bool,
}

/// Emite uma declaração: confere a matrícula e a dívida, dá-lhe o número seguinte do ano e devolve o que se imprime.
pub async fn declaracao(st: &AppState, i: DeclaracaoIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let tipo = i.tipo.trim().to_uppercase();
    if !TIPOS_DECLARACAO.contains(&tipo.as_str()) {
        return Err(AppError::msg("Escolha a declaração: matrícula, frequência, transferência, habilitações ou conclusão."));
    }
    let cfg = config(&st.pool).await?;
    let mut tx = db::transacao(&st.pool).await?;
    let nome: Option<String> = sqlx::query_scalar("SELECT nome FROM alunos WHERE id = ?").bind(i.aluno_id).fetch_optional(&mut *tx).await?;
    let nome = nome.ok_or(AppError::NaoEncontrado)?;
    // a matrícula: a indicada, a activa, ou a mais recente
    let matricula: Option<(i64, String)> = match i.matricula_id {
        Some(m) => sqlx::query_as("SELECT id, estado FROM matriculas WHERE id = ? AND aluno_id = ?").bind(m).bind(i.aluno_id).fetch_optional(&mut *tx).await?,
        None => sqlx::query_as(
            "SELECT m.id, m.estado FROM matriculas m JOIN anos_lectivos y ON y.id = m.ano_lectivo_id WHERE m.aluno_id = ? ORDER BY m.estado = 'ACTIVA' DESC, y.inicio DESC, m.id DESC LIMIT 1",
        )
        .bind(i.aluno_id)
        .fetch_optional(&mut *tx)
        .await?,
    };
    if matches!(tipo.as_str(), "MATRICULA" | "FREQUENCIA") && !matricula.as_ref().is_some_and(|m| m.1 == "ACTIVA") {
        return Err(AppError::msg(format!("{nome} não está matriculado neste momento: a declaração de matrícula e a de frequência são de quem tem a matrícula activa.")));
    }
    if matricula.is_none() {
        return Err(AppError::msg(format!("{nome} não tem nenhuma matrícula.")));
    }
    let divida = divida_do_aluno(&mut *tx, i.aluno_id).await?;
    if divida > 0 {
        match cfg.declaracoes_devedores.as_str() {
            "BLOQUEAR" => return Err(AppError::msg(format!("{nome} tem {} de propinas em dívida: a escola não emite declarações a quem deve (Configuração da escola).", super::escola_cobranca::kz(divida)))),
            "AVISAR" if !i.confirmar_divida => {
                return Ok(json!({ "aviso_divida": divida, "mensagem": format!("{nome} tem {} de propinas em dívida. Emitir a declaração mesmo assim?", super::escola_cobranca::kz(divida)) }))
            }
            _ => {}
        }
    }
    let ano: i64 = txt(hoje())[..4].parse().unwrap_or(2026);
    let numero: i64 = sqlx::query_scalar("SELECT COALESCE(MAX(numero), 0) + 1 FROM escola_declaracoes WHERE ano = ?").bind(ano).fetch_one(&mut *tx).await?;
    let id = sqlx::query("INSERT INTO escola_declaracoes (ano, numero, tipo, aluno_id, matricula_id, finalidade, com_divida, utilizador_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(ano)
        .bind(numero)
        .bind(&tipo)
        .bind(i.aluno_id)
        .bind(matricula.map(|m| m.0))
        .bind(limpo(&i.finalidade))
        .bind((divida > 0) as i64)
        .bind(s.id)
        .execute(&mut *tx)
        .await?
        .last_insert_rowid();
    auditar(&mut tx, s.id, format!("Declaração n.º {numero}/{ano} ({tipo}) de {nome}")).await?;
    tx.commit().await?;
    declaracao_obter(st, IdIn { id }).await
}

/// O que se imprime numa declaração já emitida (para a reimprimir igual).
pub async fn declaracao_obter(st: &AppState, i: IdIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let d = sqlx::query("SELECT d.*, u.nome AS utilizador FROM escola_declaracoes d LEFT JOIN utilizadores u ON u.id = d.utilizador_id WHERE d.id = ?")
        .bind(i.id)
        .fetch_optional(&st.pool)
        .await?
        .ok_or(AppError::NaoEncontrado)?;
    let cfg = config(&st.pool).await?;
    let aluno_id: i64 = d.get("aluno_id");
    let mut v = db::row_json(&d);
    v["aluno"] = sqlx::query("SELECT a.*, e.nome AS encarregado FROM alunos a LEFT JOIN entidades e ON e.id = a.encarregado_id WHERE a.id = ?")
        .bind(aluno_id)
        .fetch_optional(&st.pool)
        .await?
        .map(|x| db::row_json(&x))
        .unwrap_or(Value::Null);
    let matricula: Option<i64> = d.get("matricula_id");
    if let Some(m) = matricula {
        v["matricula"] = sqlx::query(
            "SELECT m.id, m.estado, m.motivo_fim, m.data, m.data_fim, m.numero, m.resultado, y.designacao AS ano, t.classe, t.turma, t.turno
             FROM matriculas m JOIN anos_lectivos y ON y.id = m.ano_lectivo_id JOIN turmas t ON t.id = m.turma_id WHERE m.id = ?",
        )
        .bind(m)
        .fetch_optional(&st.pool)
        .await?
        .map(|x| db::row_json(&x))
        .unwrap_or(Value::Null);
        if matches!(d.get::<String, _>("tipo").as_str(), "HABILITACOES" | "CONCLUSAO" | "TRANSFERENCIA") {
            v["classificacoes"] = Box::pin(super::escola_pedagogica::classificacoes_finais(st, m)).await?;
        }
    }
    v["director"] = json!(cfg.director);
    v["director_cargo"] = json!(cfg.director_cargo);
    Ok(v)
}

#[derive(Deserialize, Default)]
pub struct DeclaracoesIn {
    #[serde(default)]
    aluno_id: Option<i64>,
}

pub async fn declaracoes(st: &AppState, i: DeclaracoesIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let rows = sqlx::query(
        "SELECT d.id, d.ano, d.numero, d.tipo, d.finalidade, d.com_divida, d.emitida_em, a.nome AS aluno, a.processo, u.nome AS utilizador
         FROM escola_declaracoes d JOIN alunos a ON a.id = d.aluno_id LEFT JOIN utilizadores u ON u.id = d.utilizador_id
         WHERE (?1 IS NULL OR d.aluno_id = ?1) ORDER BY d.id DESC LIMIT 500",
    )
    .bind(i.aluno_id)
    .fetch_all(&st.pool)
    .await?;
    Ok(db::rows_json(&rows))
}

// ------------------------------------------------------------------ transferências e desistências

#[derive(Deserialize)]
pub struct TransferirIn {
    matricula_id: i64,
    /// TRANSFERIDO (por omissão) ou DESISTIU
    #[serde(default)]
    motivo: Option<String>,
    #[serde(default)]
    escola_destino: Option<String>,
    #[serde(default)]
    data: Option<String>,
}

/// O aluno sai da escola a meio do ano: a matrícula acaba (as propinas deixam de sair) e a ficha diz porquê. As
/// facturas emitidas ficam; a declaração de transferência emite-se a seguir, nas declarações.
pub async fn transferir(st: &AppState, i: TransferirIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let motivo = limpo(&i.motivo).map(str::to_uppercase).unwrap_or_else(|| "TRANSFERIDO".into());
    let estado_aluno = match motivo.as_str() {
        "TRANSFERIDO" => "TRANSFERIDO",
        "DESISTIU" => "DESISTENTE",
        _ => return Err(AppError::msg("O aluno sai por transferência ou por desistência.")),
    };
    let data = match limpo(&i.data) {
        Some(d) => data_valida(d, "Data da saída")?,
        None => txt(hoje()),
    };
    let mut tx = db::transacao(&st.pool).await?;
    let m = sqlx::query("SELECT m.aluno_id, m.avenca_id, m.estado, a.nome FROM matriculas m JOIN alunos a ON a.id = m.aluno_id WHERE m.id = ?")
        .bind(i.matricula_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NaoEncontrado)?;
    if m.get::<String, _>("estado") != "ACTIVA" {
        return Err(AppError::msg("Esta matrícula já não está activa."));
    }
    let nome: String = m.get("nome");
    sqlx::query("UPDATE matriculas SET estado = 'ANULADA', motivo_fim = ?, data_fim = ? WHERE id = ?").bind(&motivo).bind(&data).bind(i.matricula_id).execute(&mut *tx).await?;
    if let Some(v) = m.get::<Option<i64>, _>("avenca_id") {
        sqlx::query("UPDATE avencas SET ativo = 0, alterado_em = datetime('now','localtime') WHERE id = ?").bind(v).execute(&mut *tx).await?;
    }
    sqlx::query("UPDATE alunos SET estado = ?, escola_destino = ?, data_saida = ?, alterado_em = datetime('now','localtime') WHERE id = ?")
        .bind(estado_aluno)
        .bind(limpo(&i.escola_destino))
        .bind(&data)
        .bind(m.get::<i64, _>("aluno_id"))
        .execute(&mut *tx)
        .await?;
    let destino = limpo(&i.escola_destino).map(|d| format!(" para {d}")).unwrap_or_default();
    auditar(&mut tx, s.id, format!("{nome}: {}{destino} a {data}", if motivo == "DESISTIU" { "desistência" } else { "transferência" })).await?;
    tx.commit().await?;
    Ok(Value::Null)
}

pub async fn readmitir(st: &AppState, i: AlunoIdIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut tx = db::transacao(&st.pool).await?;
    let nome: Option<String> = sqlx::query_scalar("SELECT nome FROM alunos WHERE id = ?").bind(i.aluno_id).fetch_optional(&mut *tx).await?;
    let nome = nome.ok_or(AppError::NaoEncontrado)?;
    sqlx::query("UPDATE alunos SET estado = 'ACTIVO', escola_destino = NULL, data_saida = NULL, alterado_em = datetime('now','localtime') WHERE id = ?").bind(i.aluno_id).execute(&mut *tx).await?;
    auditar(&mut tx, s.id, format!("{nome} readmitido")).await?;
    tx.commit().await?;
    Ok(Value::Null)
}

// ------------------------------------------------------------------ passagem de ano

#[derive(Deserialize)]
pub struct PassagemIn {
    de_ano_id: i64,
    para_ano_id: i64,
}

/// A letra da turma («A», «B»…), para sugerir a mesma no ano seguinte.
fn mesma_turma<'a>(turmas: &'a [Value], classe: i64, letra: &str) -> Option<&'a Value> {
    let da_classe: Vec<&Value> = turmas.iter().filter(|t| t["classe"].as_str().and_then(escola::numero_da_classe) == Some(classe)).collect();
    da_classe.iter().find(|t| t["turma"].as_str() == Some(letra)).or_else(|| da_classe.first()).copied()
}

/// Para cada turma do ano que acaba: quantos transitam, quantos não, quantos estão por decidir, e as turmas sugeridas no
/// ano novo (a mesma letra na classe seguinte, e a mesma classe para quem repete).
pub async fn passagem_sugestao(st: &AppState, i: PassagemIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    if i.de_ano_id == i.para_ano_id {
        return Err(AppError::msg("Escolha o ano lectivo novo (diferente do que acaba)."));
    }
    let de = db::rows_json(
        &sqlx::query(
            "SELECT t.id, t.classe, t.turma,
                    (SELECT COUNT(*) FROM matriculas m WHERE m.turma_id = t.id AND m.estado = 'ACTIVA') AS alunos,
                    (SELECT COUNT(*) FROM matriculas m WHERE m.turma_id = t.id AND m.estado = 'ACTIVA' AND m.resultado = 'TRANSITA') AS transitam,
                    (SELECT COUNT(*) FROM matriculas m WHERE m.turma_id = t.id AND m.estado = 'ACTIVA' AND m.resultado = 'NAO_TRANSITA') AS ficam,
                    (SELECT COUNT(*) FROM matriculas m WHERE m.turma_id = t.id AND m.estado = 'ACTIVA' AND m.resultado IS NULL) AS por_decidir
             FROM turmas t WHERE t.ano_lectivo_id = ? ORDER BY CAST(t.classe AS INTEGER), t.classe, t.turma",
        )
        .bind(i.de_ano_id)
        .fetch_all(&st.pool)
        .await?,
    );
    let para = db::rows_json(&sqlx::query("SELECT id, classe, turma, propina FROM turmas WHERE ano_lectivo_id = ? AND ativo = 1 ORDER BY CAST(classe AS INTEGER), classe, turma").bind(i.para_ano_id).fetch_all(&st.pool).await?);
    let para_lista = para.as_array().cloned().unwrap_or_default();
    let sugestoes: Vec<Value> = de
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .map(|mut t| {
            let classe = t["classe"].as_str().and_then(escola::numero_da_classe);
            let letra = t["turma"].as_str().unwrap_or("A").to_string();
            let seguinte = classe.and_then(|c| mesma_turma(&para_lista, c + 1, &letra)).map(|x| x["id"].clone()).unwrap_or(Value::Null);
            let repetir = classe.and_then(|c| mesma_turma(&para_lista, c, &letra)).map(|x| x["id"].clone()).unwrap_or(Value::Null);
            // sem classe seguinte no ano novo e já na última classe (12.ª ou 13.ª): quem transita conclui
            t["concluem"] = json!(seguinte.is_null() && classe.is_some_and(|c| c >= 12));
            t["para_turma_id"] = seguinte;
            t["repetir_turma_id"] = repetir;
            t
        })
        .collect();
    Ok(json!({ "de": sugestoes, "para": para }))
}

#[derive(Deserialize)]
pub struct MapaPassagemIn {
    de_turma_id: i64,
    #[serde(default)]
    para_turma_id: Option<i64>,
    #[serde(default)]
    repetir_turma_id: Option<i64>,
    /// quem transita conclui o curso (a última classe): fica «concluiu» na ficha
    #[serde(default)]
    concluem: bool,
}

#[derive(Deserialize)]
pub struct PassagemAnoIn {
    de_ano_id: i64,
    para_ano_id: i64,
    mapa: Vec<MapaPassagemIn>,
    /// mês da primeira propina no ano novo (vazio = o primeiro do ano)
    #[serde(default)]
    primeiro_mes: Option<String>,
    /// quem ainda não tem resultado: TRANSITA (por omissão) ou FICA
    #[serde(default)]
    por_decidir: Option<String>,
}

pub async fn passagem_ano(st: &AppState, i: PassagemAnoIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    if i.de_ano_id == i.para_ano_id {
        return Err(AppError::msg("Escolha o ano lectivo novo (diferente do que acaba)."));
    }
    let por_decidir_fica = limpo(&i.por_decidir).is_some_and(|x| x.eq_ignore_ascii_case("FICA"));
    let (mut matriculados, mut concluiram) = (0i64, 0i64);
    let mut ignorados: Vec<Value> = Vec::new();
    for mp in &i.mapa {
        let turma_ok: Option<i64> = sqlx::query_scalar("SELECT id FROM turmas WHERE id = ? AND ano_lectivo_id = ?").bind(mp.de_turma_id).bind(i.de_ano_id).fetch_optional(&st.pool).await?;
        if turma_ok.is_none() {
            return Err(AppError::msg("Uma das turmas não é do ano que acaba."));
        }
        for destino in [mp.para_turma_id, mp.repetir_turma_id].into_iter().flatten() {
            let ok: Option<i64> = sqlx::query_scalar("SELECT id FROM turmas WHERE id = ? AND ano_lectivo_id = ?").bind(destino).bind(i.para_ano_id).fetch_optional(&st.pool).await?;
            if ok.is_none() {
                return Err(AppError::msg("Uma das turmas de destino não é do ano lectivo novo."));
            }
        }
        let alunos = sqlx::query(
            "SELECT m.id, m.aluno_id, m.entidade_id, m.desconto, m.desconto_irmaos, m.resultado, a.nome, a.estado
             FROM matriculas m JOIN alunos a ON a.id = m.aluno_id WHERE m.turma_id = ? AND m.estado = 'ACTIVA' ORDER BY m.numero, a.nome",
        )
        .bind(mp.de_turma_id)
        .fetch_all(&st.pool)
        .await?;
        for a in alunos {
            let nome: String = a.get("nome");
            let aluno_id: i64 = a.get("aluno_id");
            if a.get::<String, _>("estado") != "ACTIVO" {
                ignorados.push(json!({ "aluno": nome, "motivo": "já não está activo" }));
                continue;
            }
            let resultado: Option<String> = a.get("resultado");
            let transita = match resultado.as_deref() {
                Some("TRANSITA") => true,
                Some("NAO_TRANSITA") => false,
                _ => !por_decidir_fica,
            };
            let destino = if transita { mp.para_turma_id } else { mp.repetir_turma_id };
            let Some(destino) = destino else {
                if transita && mp.concluem {
                    sqlx::query("UPDATE alunos SET estado = 'CONCLUIU', data_saida = ?, alterado_em = datetime('now','localtime') WHERE id = ?").bind(txt(hoje())).bind(aluno_id).execute(&st.pool).await?;
                    concluiram += 1;
                } else {
                    ignorados.push(json!({ "aluno": nome, "motivo": if transita { "sem turma de destino para quem transita" } else { "sem turma para quem repete" } }));
                }
                continue;
            };
            let ja: Option<i64> = sqlx::query_scalar("SELECT id FROM matriculas WHERE aluno_id = ? AND ano_lectivo_id = ? AND estado = 'ACTIVA'").bind(aluno_id).bind(i.para_ano_id).fetch_optional(&st.pool).await?;
            if ja.is_some() {
                ignorados.push(json!({ "aluno": nome, "motivo": "já está matriculado no ano novo" }));
                continue;
            }
            // o desconto que não era de irmãos (uma bolsa) mantém-se; o de irmãos volta a calcular-se no ano novo
            let desconto: Option<f64> = (a.get::<i64, _>("desconto_irmaos") == 0).then(|| a.get::<f64, _>("desconto"));
            let pedido = json!({
                "aluno_id": aluno_id, "encarregado_id": a.get::<i64, _>("entidade_id"), "turma_id": destino, "desconto": desconto,
                "primeiro_mes": limpo(&i.primeiro_mes), "forcar_capacidade": true,
            });
            let m: escola::MatricularIn = serde_json::from_value(pedido)?;
            match Box::pin(escola::matricular(st, m)).await {
                Ok(_) => matriculados += 1,
                Err(e) => ignorados.push(json!({ "aluno": nome, "motivo": e.to_string() })),
            }
        }
    }
    let mut c = st.pool.acquire().await?;
    auditar(&mut c, s.id, format!("Passagem de ano: {matriculados} matriculado(s) no ano novo, {concluiram} concluíram, {} por tratar", ignorados.len())).await?;
    Ok(json!({ "matriculados": matriculados, "concluiram": concluiram, "ignorados": ignorados }))
}

// ------------------------------------------------------------------ professores

/// Os professores são as fichas de funcionário activas (Recursos Humanos), com a conta do KanGest de cada um e as
/// disciplinas que dão no ano corrente.
pub async fn professores(st: &AppState) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut c = st.pool.acquire().await?;
    let ano = escola::ano_ou_corrente(&mut c, None).await?;
    let lista = db::rows_json(
        &sqlx::query(
            "SELECT f.id, f.numero, f.nome, f.telefone, f.email, p.utilizador_id, COALESCE(p.ativo, 1) AS ativo, u.nome AS utilizador, u.login,
                    (SELECT COUNT(*) FROM turma_disciplinas d JOIN turmas t ON t.id = d.turma_id WHERE d.professor_id = f.id AND t.ano_lectivo_id = ?1) AS disciplinas,
                    (SELECT group_concat(DISTINCT t.classe || ' ' || t.turma) FROM turma_disciplinas d JOIN turmas t ON t.id = d.turma_id
                     WHERE d.professor_id = f.id AND t.ano_lectivo_id = ?1) AS turmas
             FROM funcionarios f LEFT JOIN escola_professores p ON p.funcionario_id = f.id LEFT JOIN utilizadores u ON u.id = p.utilizador_id
             WHERE f.data_saida IS NULL OR f.data_saida = '' ORDER BY f.nome",
        )
        .bind(ano)
        .fetch_all(&mut *c)
        .await?,
    );
    // as contas para ligar a um professor: só quem gere os utilizadores as vê
    let utilizadores = if s.tem("sistema.utilizadores") {
        db::rows_json(&sqlx::query("SELECT id, nome, login FROM utilizadores WHERE ativo = 1 ORDER BY nome").fetch_all(&mut *c).await?)
    } else {
        json!([])
    };
    Ok(json!({ "professores": lista, "utilizadores": utilizadores }))
}

#[derive(Deserialize)]
pub struct ProfessorIn {
    funcionario_id: i64,
    #[serde(default)]
    utilizador_id: Option<i64>,
    #[serde(default, deserialize_with = "super::bool_flexivel")]
    ativo: Option<bool>,
}

pub async fn professor_guardar(st: &AppState, p: ProfessorIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut tx = db::transacao(&st.pool).await?;
    let nome: Option<String> = sqlx::query_scalar("SELECT nome FROM funcionarios WHERE id = ?").bind(p.funcionario_id).fetch_optional(&mut *tx).await?;
    let nome = nome.ok_or_else(|| AppError::msg("O professor tem de ter ficha de funcionário (Recursos Humanos)."))?;
    let antes: Option<Option<i64>> = sqlx::query_scalar("SELECT utilizador_id FROM escola_professores WHERE funcionario_id = ?").bind(p.funcionario_id).fetch_optional(&mut *tx).await?;
    // ligar (ou desligar) a conta do KanGest é dar acesso: só quem gere os utilizadores
    if antes.flatten() != p.utilizador_id && !s.tem("sistema.utilizadores") {
        return Err(AppError::msg("Só quem gere os utilizadores liga a conta do KanGest de um professor."));
    }
    if let Some(u) = p.utilizador_id {
        let outro: Option<String> = sqlx::query_scalar("SELECT f.nome FROM escola_professores p JOIN funcionarios f ON f.id = p.funcionario_id WHERE p.utilizador_id = ? AND p.funcionario_id <> ?")
            .bind(u)
            .bind(p.funcionario_id)
            .fetch_optional(&mut *tx)
            .await?;
        if let Some(o) = outro {
            return Err(AppError::msg(format!("Essa conta já é do professor {o}.")));
        }
    }
    sqlx::query("INSERT INTO escola_professores (funcionario_id, utilizador_id, ativo) VALUES (?, ?, ?) ON CONFLICT(funcionario_id) DO UPDATE SET utilizador_id = excluded.utilizador_id, ativo = excluded.ativo")
        .bind(p.funcionario_id)
        .bind(p.utilizador_id)
        .bind(p.ativo.unwrap_or(true) as i64)
        .execute(&mut *tx)
        .await?;
    auditar(&mut tx, s.id, format!("Professor {nome}: conta {}", p.utilizador_id.map(|u| u.to_string()).unwrap_or_else(|| "nenhuma".into()))).await?;
    tx.commit().await?;
    Ok(Value::Null)
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn turma_seguinte_com_a_mesma_letra() {
        let para = vec![
            json!({ "id": 1, "classe": "8.ª classe", "turma": "A" }),
            json!({ "id": 2, "classe": "8.ª classe", "turma": "B" }),
            json!({ "id": 3, "classe": "9.ª classe", "turma": "A" }),
        ];
        assert_eq!(mesma_turma(&para, 8, "B").map(|t| t["id"].clone()), Some(json!(2)));
        assert_eq!(mesma_turma(&para, 9, "C").map(|t| t["id"].clone()), Some(json!(3)), "sem a mesma letra, a primeira da classe");
        assert!(mesma_turma(&para, 10, "A").is_none());
    }

    #[test]
    fn datas_de_nascimento() {
        assert!(nascimento_valido("2015-03-12").is_ok());
        assert!(nascimento_valido("2999-01-01").unwrap_err().to_string().contains("futuro"));
        assert!(nascimento_valido("1800-01-01").unwrap_err().to_string().contains("100 anos"));
        assert!(nascimento_valido("12/03/2015").is_err());
    }
}
