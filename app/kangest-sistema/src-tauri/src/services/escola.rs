// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! Gestão escolar: anos lectivos, turmas, matrículas, propinas e devedores (este ficheiro), e as outras partes em
//! ficheiros próprios — a cobrança (multas, avisos e o mapa do mês, `escola_cobranca.rs`), a secretaria (o processo do
//! aluno, as declarações, as transferências, a passagem de ano e os professores, `escola_secretaria.rs`), a pedagógica
//! (disciplinas, horários, notas, faltas e pautas, `escola_pedagogica.rs`) e o portal dos encarregados
//! (`escola_portal.rs`).
//!
//! **Quem paga é o encarregado** (migração 0083). O aluno tem a sua ficha (`alunos`); a matrícula liga o aluno a uma
//! turma num ano lectivo e diz quem paga (`matriculas.entidade_id`, o cliente das facturas). Três irmãos com o mesmo
//! encarregado pagam numa só conta corrente, e o desconto de irmãos aplica-se sozinho (com a opção manual ao lado).
//! A propina mensal de cada matrícula é uma avença (avencas.rs): uma factura por mês, do mês de entrada ao fim do ano
//! lectivo, nunca repetida, com o vencimento no dia-limite do mês. A dívida é a das facturas
//! (`documentos.valor_pendente`), paga com um recibo.

use std::collections::HashMap;

use chrono::{Datelike, Months, NaiveDate};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{Row, SqliteConnection};

use crate::db;
use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// A escola toda: turmas, matrículas, propinas, cobrança e secretaria.
pub(super) const PERMISSAO: &str = "escola";
/// Só a parte pedagógica (notas, faltas, pautas e horários): a conta dos professores.
pub(super) const PEDAGOGICA: &str = "escola.pedagogica";
/// Referência do artigo da propina mensal (criado na instalação em modo escola).
pub const ARTIGO_PROPINA: &str = "PROP";
/// Referência do artigo da multa por atraso (criado na primeira multa).
pub(super) const ARTIGO_MULTA: &str = "MULTA";
/// A família dos artigos do ensino (propinas, emolumentos e multas).
pub(super) const FAMILIA_ENSINO: &str = "Propinas e emolumentos";
/// O motivo de isenção do ensino (art. 12.º, n.º 1, al. l) do CIVA).
pub(super) const MOTIVO_ENSINO: &str = "M21";

/// `escola.*` (ver o despachante em services/mod.rs). Cada parte tem o seu despachante, em caixa: os futuros ficam
/// pequenos e o `match` de cada uma também.
pub async fn despachar(st: &AppState, metodo: &str, params: Value) -> AppResult<Value> {
    use super::p;
    match metodo {
        "config" => config_obter(st).await,
        "configGuardar" => config_guardar(st, p(params)?).await,
        "anos" => anos(st).await,
        "anoGuardar" => ano_guardar(st, p(params)?).await,
        "turmas" => turmas(st, p(params)?).await,
        "turmaGuardar" => turma_guardar(st, p(params)?).await,
        "turmaApagar" => turma_apagar(st, p(params)?).await,
        "renumerar" => renumerar(st, p(params)?).await,
        "matricular" => Box::pin(matricular(st, p(params)?)).await,
        "matriculaAnular" => matricula_anular(st, p(params)?).await,
        "mudarTurma" => mudar_turma(st, p(params)?).await,
        "sugerirDesconto" => sugerir_desconto(st, p(params)?).await,
        "propinas" => Box::pin(propinas(st, p(params)?)).await,
        "devedores" => Box::pin(devedores(st, p(params)?)).await,
        m if super::escola_cobranca::METODOS.contains(&m) => Box::pin(super::escola_cobranca::despachar(st, m, params)).await,
        m if super::escola_secretaria::METODOS.contains(&m) => Box::pin(super::escola_secretaria::despachar(st, m, params)).await,
        m if super::escola_pedagogica::METODOS.contains(&m) => Box::pin(super::escola_pedagogica::despachar(st, m, params)).await,
        m if super::escola_portal::METODOS.contains(&m) => Box::pin(super::escola_portal::despachar(st, m, params)).await,
        _ => Err(AppError::msg(format!("Método desconhecido: escola.{metodo}"))),
    }
}

// ------------------------------------------------------------------ datas e textos

/// «AAAA-MM» ou «AAAA-MM-DD» → o dia 1 desse mês.
pub(super) fn mes(s: &str) -> AppResult<NaiveDate> {
    let s = s.trim();
    let d = NaiveDate::parse_from_str(s, "%Y-%m-%d").or_else(|_| NaiveDate::parse_from_str(&format!("{s}-01"), "%Y-%m-%d"));
    d.map(|d| d.with_day(1).unwrap_or(d)).map_err(|_| AppError::msg(format!("Data inválida: {s}")))
}

pub(super) fn txt(d: NaiveDate) -> String {
    d.format("%Y-%m-%d").to_string()
}

pub(super) fn hoje() -> NaiveDate {
    chrono::Local::now().date_naive()
}

/// Uma data AAAA-MM-DD válida (o ecrã manda sempre neste formato), ou o erro com o nome do campo.
pub(super) fn data_valida(s: &str, campo: &str) -> AppResult<String> {
    NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").map(txt).map_err(|_| AppError::msg(format!("{campo}: data inválida ({s}).")))
}

/// Meses de `inicio` a `fim` (dias 1), inclusive.
pub(super) fn meses_entre(inicio: NaiveDate, fim: NaiveDate) -> Vec<NaiveDate> {
    let mut out = Vec::new();
    let mut m = inicio;
    while m <= fim && out.len() < 36 {
        out.push(m);
        match m.checked_add_months(Months::new(1)) {
            Some(n) => m = n,
            None => break,
        }
    }
    out
}

pub(super) fn limpo(s: &Option<String>) -> Option<&str> {
    s.as_deref().map(str::trim).filter(|x| !x.is_empty())
}

pub(super) async fn auditar(c: &mut SqliteConnection, utilizador: i64, detalhe: String) -> AppResult<()> {
    sqlx::query("INSERT INTO auditoria (utilizador_id, acao, detalhe) VALUES (?, 'ESCOLA', ?)").bind(utilizador).bind(detalhe).execute(&mut *c).await?;
    Ok(())
}

/// O ano pedido, ou o corrente (ou o mais recente) quando não se diz qual.
pub(super) async fn ano_ou_corrente(c: &mut SqliteConnection, id: Option<i64>) -> AppResult<Option<i64>> {
    if id.is_some() {
        return Ok(id);
    }
    Ok(sqlx::query_scalar("SELECT id FROM anos_lectivos ORDER BY corrente DESC, inicio DESC LIMIT 1").fetch_optional(&mut *c).await?)
}

async fn artigo_propina(c: &mut SqliteConnection) -> AppResult<Option<i64>> {
    Ok(sqlx::query_scalar("SELECT id FROM artigos WHERE referencia = ? AND ativo = 1").bind(ARTIGO_PROPINA).fetch_optional(&mut *c).await?)
}

/// O artigo do ensino com esta referência; criado na família do ensino, isento (M21), se ainda não existe.
pub(super) async fn artigo_do_ensino(c: &mut SqliteConnection, referencia: &str, descricao: &str, preco: i64) -> AppResult<i64> {
    if let Some(id) = sqlx::query_scalar::<_, i64>("SELECT id FROM artigos WHERE referencia = ?").bind(referencia).fetch_optional(&mut *c).await? {
        return Ok(id);
    }
    let base: super::modos::BaseIn = serde_json::from_value(json!({
        "familias": [FAMILIA_ENSINO],
        "artigos": [{ "referencia": referencia, "descricao": descricao, "familia": FAMILIA_ENSINO, "preco": preco, "motivo_isencao": MOTIVO_ENSINO }],
    }))?;
    super::modos::validar_base(c, &base).await?;
    super::modos::criar_base(c, &base).await?;
    Ok(sqlx::query_scalar("SELECT id FROM artigos WHERE referencia = ?").bind(referencia).fetch_one(&mut *c).await?)
}

// ------------------------------------------------------------------ configuração da escola

/// A configuração da escola (migração 0083), já com os valores por omissão.
#[derive(Debug, Clone)]
pub(super) struct Config {
    pub dia_limite: u32,
    pub multa_tipo: String,
    pub multa_valor: f64,
    pub multa_carencia: i64,
    pub multa_automatica: bool,
    pub irmaos_automatico: bool,
    pub desconto_irmao2: f64,
    pub desconto_irmao3: f64,
    pub peso_mac: f64,
    pub peso_npp: f64,
    pub peso_npt: f64,
    pub peso_exame: f64,
    pub max_negativas: i64,
    pub faltas_limite: i64,
    pub declaracoes_devedores: String,
    pub processo_prefixo: String,
    pub director: String,
    pub director_cargo: String,
    pub aviso_mensagem: String,
    pub portal_activo: bool,
    pub portal_texto: String,
    pub multas_aplicadas_em: Option<String>,
}

pub(super) async fn config<'e, E: sqlx::SqliteExecutor<'e>>(e: E) -> AppResult<Config> {
    let r = sqlx::query("SELECT * FROM escola_config WHERE id = 1").fetch_optional(e).await?;
    let Some(r) = r else {
        return Err(AppError::msg("Falta a configuração da escola na base (migração 0083)."));
    };
    Ok(Config {
        dia_limite: r.get::<i64, _>("dia_limite").clamp(1, 28) as u32,
        multa_tipo: r.get("multa_tipo"),
        multa_valor: r.get("multa_valor"),
        multa_carencia: r.get("multa_carencia"),
        multa_automatica: r.get::<i64, _>("multa_automatica") != 0,
        irmaos_automatico: r.get::<i64, _>("irmaos_automatico") != 0,
        desconto_irmao2: r.get("desconto_irmao2"),
        desconto_irmao3: r.get("desconto_irmao3"),
        peso_mac: r.get("peso_mac"),
        peso_npp: r.get("peso_npp"),
        peso_npt: r.get("peso_npt"),
        peso_exame: r.get("peso_exame"),
        max_negativas: r.get("max_negativas"),
        faltas_limite: r.get("faltas_limite"),
        declaracoes_devedores: r.get("declaracoes_devedores"),
        processo_prefixo: r.get("processo_prefixo"),
        director: r.get("director"),
        director_cargo: r.get("director_cargo"),
        aviso_mensagem: r.get("aviso_mensagem"),
        portal_activo: r.get::<i64, _>("portal_activo") != 0,
        portal_texto: r.get("portal_texto"),
        multas_aplicadas_em: r.get("multas_aplicadas_em"),
    })
}

pub async fn config_obter(st: &AppState) -> AppResult<Value> {
    let s = st.sessao()?;
    if !s.tem(PERMISSAO) && !s.tem(PEDAGOGICA) {
        return Err(AppError::SemPermissao);
    }
    let row = sqlx::query("SELECT * FROM escola_config WHERE id = 1").fetch_one(&st.pool).await?;
    let mut v = db::row_json(&row);
    // os emolumentos que se podem facturar com a matrícula: os artigos activos da família do ensino, sem a propina e a multa
    v["emolumentos"] = db::query_json(
        &st.pool,
        &format!(
            "SELECT a.id, a.referencia, a.descricao, a.pvp1 AS preco FROM artigos a JOIN familias f ON f.id = a.familia_id
             WHERE a.ativo = 1 AND f.descricao = '{FAMILIA_ENSINO}' AND a.referencia NOT IN ('{ARTIGO_PROPINA}', '{ARTIGO_MULTA}') ORDER BY a.descricao"
        ),
    )
    .await?;
    Ok(v)
}

#[derive(Deserialize)]
pub struct ConfigIn {
    dia_limite: i64,
    multa_tipo: String,
    multa_valor: f64,
    #[serde(default)]
    multa_carencia: i64,
    #[serde(default, deserialize_with = "super::bool_flexivel")]
    multa_automatica: Option<bool>,
    #[serde(default, deserialize_with = "super::bool_flexivel")]
    irmaos_automatico: Option<bool>,
    #[serde(default)]
    desconto_irmao2: f64,
    #[serde(default)]
    desconto_irmao3: f64,
    #[serde(default = "um")]
    peso_mac: f64,
    #[serde(default = "um")]
    peso_npp: f64,
    #[serde(default = "um")]
    peso_npt: f64,
    #[serde(default = "quarenta")]
    peso_exame: f64,
    #[serde(default = "dois")]
    max_negativas: i64,
    #[serde(default)]
    faltas_limite: i64,
    #[serde(default = "avisar")]
    declaracoes_devedores: String,
    #[serde(default)]
    processo_prefixo: String,
    #[serde(default)]
    director: String,
    #[serde(default)]
    director_cargo: String,
    #[serde(default)]
    aviso_mensagem: String,
    #[serde(default, deserialize_with = "super::bool_flexivel")]
    portal_activo: Option<bool>,
    #[serde(default)]
    portal_texto: String,
}
fn um() -> f64 {
    1.0
}
fn quarenta() -> f64 {
    40.0
}
fn dois() -> i64 {
    2
}
fn avisar() -> String {
    "AVISAR".into()
}

pub async fn config_guardar(st: &AppState, c: ConfigIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    if !(1..=28).contains(&c.dia_limite) {
        return Err(AppError::msg("O dia-limite das propinas tem de estar entre 1 e 28."));
    }
    if !matches!(c.multa_tipo.as_str(), "PERCENTAGEM" | "VALOR") {
        return Err(AppError::msg("A multa é uma percentagem da propina ou um valor fixo."));
    }
    if c.multa_valor < 0.0 || (c.multa_tipo == "PERCENTAGEM" && c.multa_valor > 100.0) {
        return Err(AppError::msg("A multa não pode ser negativa, nem passar de 100% da propina."));
    }
    if !(0..=60).contains(&c.multa_carencia) {
        return Err(AppError::msg("Os dias de tolerância da multa vão de 0 a 60."));
    }
    for d in [c.desconto_irmao2, c.desconto_irmao3] {
        if !(0.0..=100.0).contains(&d) {
            return Err(AppError::msg("O desconto de irmãos tem de estar entre 0 e 100%."));
        }
    }
    if [c.peso_mac, c.peso_npp, c.peso_npt].iter().any(|p| *p < 0.0) || c.peso_mac + c.peso_npp + c.peso_npt <= 0.0 {
        return Err(AppError::msg("Os pesos da média trimestral não podem ser negativos, e pelo menos um tem de contar."));
    }
    if !(0.0..=100.0).contains(&c.peso_exame) {
        return Err(AppError::msg("O peso do exame tem de estar entre 0 e 100%."));
    }
    if !(0..=20).contains(&c.max_negativas) || c.faltas_limite < 0 {
        return Err(AppError::msg("Indique quantas negativas deixam transitar (0 a 20) e o limite de faltas (0 = sem limite)."));
    }
    if !matches!(c.declaracoes_devedores.as_str(), "PERMITIR" | "AVISAR" | "BLOQUEAR") {
        return Err(AppError::msg("Escolha o que fazer às declarações de quem tem propinas em dívida."));
    }
    let prefixo = c.processo_prefixo.trim();
    if prefixo.chars().count() > 10 {
        return Err(AppError::msg("O prefixo dos números de processo tem no máximo 10 caracteres."));
    }
    let mensagem = c.aviso_mensagem.trim();
    if mensagem.chars().count() > 1000 || c.portal_texto.trim().chars().count() > 1000 {
        return Err(AppError::msg("O texto do aviso e o do portal têm no máximo 1000 caracteres."));
    }
    let mut tx = db::transacao(&st.pool).await?;
    // a multa a ligar-se agora (de 0 para um valor): conta para as propinas que vencem a partir de hoje
    sqlx::query("UPDATE escola_config SET multas_desde = ? WHERE id = 1 AND multa_valor = 0 AND ? > 0")
        .bind(txt(hoje()))
        .bind(c.multa_valor)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "UPDATE escola_config SET dia_limite = ?, multa_tipo = ?, multa_valor = ?, multa_carencia = ?, multa_automatica = ?,
             irmaos_automatico = ?, desconto_irmao2 = ?, desconto_irmao3 = ?, peso_mac = ?, peso_npp = ?, peso_npt = ?, peso_exame = ?,
             max_negativas = ?, faltas_limite = ?, declaracoes_devedores = ?, processo_prefixo = ?, director = ?, director_cargo = ?,
             aviso_mensagem = ?, portal_activo = ?, portal_texto = ?, alterado_em = datetime('now','localtime')
         WHERE id = 1",
    )
    .bind(c.dia_limite)
    .bind(&c.multa_tipo)
    .bind(c.multa_valor)
    .bind(c.multa_carencia)
    .bind(c.multa_automatica.unwrap_or(true) as i64)
    .bind(c.irmaos_automatico.unwrap_or(true) as i64)
    .bind(c.desconto_irmao2)
    .bind(c.desconto_irmao3)
    .bind(c.peso_mac)
    .bind(c.peso_npp)
    .bind(c.peso_npt)
    .bind(c.peso_exame)
    .bind(c.max_negativas)
    .bind(c.faltas_limite)
    .bind(&c.declaracoes_devedores)
    .bind(prefixo)
    .bind(c.director.trim())
    .bind(if c.director_cargo.trim().is_empty() { "O Director" } else { c.director_cargo.trim() })
    .bind(mensagem)
    .bind(c.portal_activo.unwrap_or(false) as i64)
    .bind(c.portal_texto.trim())
    .execute(&mut *tx)
    .await?;
    let multa = if c.multa_valor > 0.0 {
        if c.multa_tipo == "PERCENTAGEM" {
            format!("multa de {}% depois do dia {}", c.multa_valor, c.dia_limite)
        } else {
            format!("multa de {} Kz depois do dia {}", c.multa_valor / 100.0, c.dia_limite)
        }
    } else {
        format!("sem multa (dia-limite {})", c.dia_limite)
    };
    auditar(&mut tx, s.id, format!("Configuração da escola: {multa}; irmãos {}%/{}%", c.desconto_irmao2, c.desconto_irmao3)).await?;
    tx.commit().await?;
    config_obter(st).await
}

/// O vencimento da factura da propina de `periodo`: o dia-limite desse mês, ou hoje se a factura sai depois dele.
pub async fn vencimento_propina(p: &sqlx::SqlitePool, periodo: NaiveDate) -> AppResult<String> {
    let c = config(p).await?;
    let limite = periodo.with_day(c.dia_limite).unwrap_or(periodo);
    Ok(txt(limite.max(hoje())))
}

// ------------------------------------------------------------------ anos lectivos

pub async fn anos(st: &AppState) -> AppResult<Value> {
    let s = st.sessao()?;
    if !s.tem(PERMISSAO) && !s.tem(PEDAGOGICA) {
        return Err(AppError::SemPermissao);
    }
    db::query_json(
        &st.pool,
        "SELECT a.*, (SELECT COUNT(*) FROM matriculas m WHERE m.ano_lectivo_id = a.id AND m.estado = 'ACTIVA') AS alunos
         FROM anos_lectivos a ORDER BY a.inicio DESC",
    )
    .await
}

#[derive(Deserialize)]
pub struct AnoIn {
    id: Option<i64>,
    designacao: String,
    /// mês da primeira propina (AAAA-MM)
    inicio: String,
    /// mês da última propina
    fim: String,
    #[serde(default)]
    corrente: bool,
}

pub async fn ano_guardar(st: &AppState, a: AnoIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let designacao = a.designacao.trim();
    if designacao.is_empty() || designacao.chars().count() > 20 {
        return Err(AppError::msg("Indique o ano lectivo (ex.: 2026/2027)."));
    }
    let (inicio, fim) = (mes(&a.inicio)?, mes(&a.fim)?);
    if fim < inicio {
        return Err(AppError::msg("O último mês de propina é anterior ao primeiro."));
    }
    if meses_entre(inicio, fim).len() > 24 {
        return Err(AppError::msg("Um ano lectivo tem no máximo 24 meses de propinas."));
    }
    let mut tx = db::transacao(&st.pool).await?;
    let repetido: Option<i64> = sqlx::query_scalar("SELECT id FROM anos_lectivos WHERE designacao = ? AND id <> ?").bind(designacao).bind(a.id.unwrap_or(0)).fetch_optional(&mut *tx).await?;
    if repetido.is_some() {
        return Err(AppError::msg(format!("O ano lectivo {designacao} já existe.")));
    }
    let id = match a.id {
        Some(id) => {
            let antes = sqlx::query("SELECT inicio, fim FROM anos_lectivos WHERE id = ?").bind(id).fetch_optional(&mut *tx).await?.ok_or(AppError::NaoEncontrado)?;
            let matriculas: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM matriculas WHERE ano_lectivo_id = ?").bind(id).fetch_one(&mut *tx).await?;
            if matriculas > 0 && antes.get::<String, _>("inicio") != txt(inicio) {
                return Err(AppError::msg("O ano já tem matrículas: o primeiro mês de propina já não se muda."));
            }
            sqlx::query("UPDATE anos_lectivos SET designacao = ?, inicio = ?, fim = ? WHERE id = ?").bind(designacao).bind(txt(inicio)).bind(txt(fim)).bind(id).execute(&mut *tx).await?;
            // o fim do ano vale para as propinas das matrículas vivas (as facturas emitidas ficam)
            if antes.get::<String, _>("fim") != txt(fim) {
                sqlx::query("UPDATE avencas SET fim = ?, alterado_em = datetime('now','localtime') WHERE id IN (SELECT avenca_id FROM matriculas WHERE ano_lectivo_id = ? AND estado = 'ACTIVA')")
                    .bind(txt(fim))
                    .bind(id)
                    .execute(&mut *tx)
                    .await?;
            }
            id
        }
        None => sqlx::query("INSERT INTO anos_lectivos (designacao, inicio, fim) VALUES (?, ?, ?)").bind(designacao).bind(txt(inicio)).bind(txt(fim)).execute(&mut *tx).await?.last_insert_rowid(),
    };
    let outro_corrente: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM anos_lectivos WHERE corrente = 1 AND id <> ?").bind(id).fetch_one(&mut *tx).await?;
    if a.corrente || outro_corrente == 0 {
        sqlx::query("UPDATE anos_lectivos SET corrente = (id = ?)").bind(id).execute(&mut *tx).await?;
    }
    auditar(&mut tx, s.id, format!("Ano lectivo {designacao} ({} a {})", &txt(inicio)[..7], &txt(fim)[..7])).await?;
    tx.commit().await?;
    Ok(json!({ "id": id }))
}

// ------------------------------------------------------------------ turmas

#[derive(Deserialize)]
pub struct AnoFiltro {
    #[serde(default)]
    ano_lectivo_id: Option<i64>,
    #[serde(default)]
    turma_id: Option<i64>,
}

/// O número da classe («7.ª classe» → 7; «Iniciação» → 0), para ordenar e para sugerir a escala e a classe seguinte.
pub(super) fn numero_da_classe(classe: &str) -> Option<i64> {
    let t = classe.trim().to_lowercase();
    if t.starts_with("inicia") {
        return Some(0);
    }
    let digitos: String = t.chars().take_while(char::is_ascii_digit).collect();
    digitos.parse().ok()
}

/// A escala das notas por omissão: 0 a 10 no ensino primário (iniciação à 6.ª classe), 0 a 20 a partir da 7.ª.
pub(super) fn escala_por_omissao(classe: &str) -> (i64, f64) {
    match numero_da_classe(classe) {
        Some(n) if n <= 6 => (10, 5.0),
        _ => (20, 10.0),
    }
}

pub async fn turmas(st: &AppState, f: AnoFiltro) -> AppResult<Value> {
    let s = st.sessao()?;
    if !s.tem(PERMISSAO) && !s.tem(PEDAGOGICA) {
        return Err(AppError::SemPermissao);
    }
    let mut c = st.pool.acquire().await?;
    let Some(ano) = ano_ou_corrente(&mut c, f.ano_lectivo_id).await? else { return Ok(json!([])) };
    let rows = sqlx::query(
        "SELECT t.*, fu.nome AS director,
                (SELECT COUNT(*) FROM matriculas m WHERE m.turma_id = t.id AND m.estado = 'ACTIVA') AS alunos,
                (SELECT COUNT(*) FROM turma_disciplinas d WHERE d.turma_id = t.id) AS disciplinas
         FROM turmas t LEFT JOIN funcionarios fu ON fu.id = t.director_id
         WHERE t.ano_lectivo_id = ? ORDER BY t.ativo DESC, CAST(t.classe AS INTEGER), t.classe, t.turma",
    )
    .bind(ano)
    .fetch_all(&mut *c)
    .await?;
    let mut lista: Vec<Value> = rows.iter().map(db::row_json).collect();
    // um professor (só a parte pedagógica) vê as turmas onde dá aulas ou é director
    if !s.tem(PERMISSAO) {
        let minhas = super::escola_pedagogica::turmas_do_professor(&mut c, s.id).await?;
        lista.retain(|t| t["id"].as_i64().is_some_and(|id| minhas.contains(&id)));
    }
    Ok(Value::Array(lista))
}

#[derive(Deserialize)]
pub struct TurmaIn {
    id: Option<i64>,
    ano_lectivo_id: i64,
    classe: String,
    #[serde(default)]
    turma: Option<String>,
    /// propina mensal em cêntimos
    #[serde(default)]
    propina: i64,
    #[serde(default, deserialize_with = "super::bool_flexivel")]
    ativo: Option<bool>,
    #[serde(default)]
    turno: Option<String>,
    #[serde(default)]
    sala: Option<String>,
    #[serde(default)]
    capacidade: Option<i64>,
    #[serde(default)]
    director_id: Option<i64>,
    /// 10 ou 20; sem ela, pela classe (0 a 10 até à 6.ª)
    #[serde(default)]
    escala_max: Option<i64>,
    #[serde(default)]
    nota_minima: Option<f64>,
}

pub async fn turma_guardar(st: &AppState, t: TurmaIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let classe = t.classe.trim();
    if classe.is_empty() || classe.chars().count() > 40 {
        return Err(AppError::msg("Indique a classe (ex.: 7.ª classe)."));
    }
    let turma = limpo(&t.turma).unwrap_or("A");
    if t.propina < 0 {
        return Err(AppError::msg("A propina não pode ser negativa."));
    }
    let (escala_omissao, minima_omissao) = escala_por_omissao(classe);
    let escala = t.escala_max.unwrap_or(escala_omissao);
    if !matches!(escala, 10 | 20) {
        return Err(AppError::msg("A escala das notas é de 0 a 10 ou de 0 a 20."));
    }
    let minima = t.nota_minima.unwrap_or(if escala == escala_omissao { minima_omissao } else { escala as f64 / 2.0 });
    if !(0.0..=escala as f64).contains(&minima) {
        return Err(AppError::msg(format!("A nota mínima da positiva tem de estar entre 0 e {escala}.")));
    }
    let capacidade = t.capacidade.unwrap_or(0);
    if !(0..=500).contains(&capacidade) {
        return Err(AppError::msg("A capacidade da turma vai de 0 (sem limite) a 500 alunos."));
    }
    let turno = limpo(&t.turno).unwrap_or("");
    if !turno.is_empty() && !matches!(turno, "Manhã" | "Tarde" | "Noite") {
        return Err(AppError::msg("O turno é Manhã, Tarde ou Noite."));
    }
    let mut tx = db::transacao(&st.pool).await?;
    let ano: Option<String> = sqlx::query_scalar("SELECT designacao FROM anos_lectivos WHERE id = ?").bind(t.ano_lectivo_id).fetch_optional(&mut *tx).await?;
    let ano = ano.ok_or_else(|| AppError::msg("Ano lectivo inválido."))?;
    if let Some(d) = t.director_id {
        let existe: Option<i64> = sqlx::query_scalar("SELECT id FROM funcionarios WHERE id = ?").bind(d).fetch_optional(&mut *tx).await?;
        if existe.is_none() {
            return Err(AppError::msg("O director de turma tem de ser um funcionário (Recursos Humanos)."));
        }
    }
    let repetida: Option<i64> = sqlx::query_scalar("SELECT id FROM turmas WHERE ano_lectivo_id = ? AND classe = ? AND turma = ? AND id <> ?")
        .bind(t.ano_lectivo_id)
        .bind(classe)
        .bind(turma)
        .bind(t.id.unwrap_or(0))
        .fetch_optional(&mut *tx)
        .await?;
    if repetida.is_some() {
        return Err(AppError::msg(format!("A turma {classe} {turma} já existe em {ano}.")));
    }
    let mut actualizadas = 0;
    let id = match t.id {
        Some(id) => {
            let antes = sqlx::query("SELECT ano_lectivo_id, propina FROM turmas WHERE id = ?").bind(id).fetch_optional(&mut *tx).await?.ok_or(AppError::NaoEncontrado)?;
            let com_alunos: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM matriculas WHERE turma_id = ?").bind(id).fetch_one(&mut *tx).await?;
            if com_alunos > 0 && antes.get::<i64, _>("ano_lectivo_id") != t.ano_lectivo_id {
                return Err(AppError::msg("A turma já tem matrículas: não muda de ano lectivo."));
            }
            sqlx::query(
                "UPDATE turmas SET ano_lectivo_id = ?, classe = ?, turma = ?, propina = ?, ativo = ?, turno = ?, sala = ?, capacidade = ?,
                     director_id = ?, escala_max = ?, nota_minima = ? WHERE id = ?",
            )
            .bind(t.ano_lectivo_id)
            .bind(classe)
            .bind(turma)
            .bind(t.propina)
            .bind(t.ativo.unwrap_or(true) as i64)
            .bind(turno)
            .bind(limpo(&t.sala).unwrap_or(""))
            .bind(capacidade)
            .bind(t.director_id)
            .bind(escala)
            .bind(minima)
            .bind(id)
            .execute(&mut *tx)
            .await?;
            // propina nova: vale para os próximos meses das matrículas vivas (as facturas emitidas ficam)
            if antes.get::<i64, _>("propina") != t.propina {
                if let Some(art) = artigo_propina(&mut tx).await? {
                    actualizadas = sqlx::query(
                        "UPDATE avenca_linhas SET preco = ? WHERE artigo_id = ? AND avenca_id IN (SELECT avenca_id FROM matriculas WHERE turma_id = ? AND estado = 'ACTIVA')",
                    )
                    .bind((t.propina > 0).then_some(t.propina))
                    .bind(art)
                    .bind(id)
                    .execute(&mut *tx)
                    .await?
                    .rows_affected();
                }
            }
            id
        }
        None => sqlx::query(
            "INSERT INTO turmas (ano_lectivo_id, classe, turma, propina, ativo, turno, sala, capacidade, director_id, escala_max, nota_minima)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(t.ano_lectivo_id)
        .bind(classe)
        .bind(turma)
        .bind(t.propina)
        .bind(t.ativo.unwrap_or(true) as i64)
        .bind(turno)
        .bind(limpo(&t.sala).unwrap_or(""))
        .bind(capacidade)
        .bind(t.director_id)
        .bind(escala)
        .bind(minima)
        .execute(&mut *tx)
        .await?
        .last_insert_rowid(),
    };
    auditar(&mut tx, s.id, format!("Turma {classe} {turma} de {ano}")).await?;
    tx.commit().await?;
    Ok(json!({ "id": id, "matriculas_actualizadas": actualizadas }))
}

#[derive(Deserialize)]
pub struct IdIn {
    id: i64,
}

/// Apaga uma turma sem matrículas. A contagem e o apagar vão na mesma transacção (uma matrícula feita noutro posto
/// entre os dois não fica órfã) e o apagar fica na auditoria, como o resto do módulo.
pub async fn turma_apagar(st: &AppState, i: IdIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut tx = db::transacao(&st.pool).await?;
    let t = sqlx::query("SELECT t.classe || ' ' || t.turma AS rotulo, y.designacao FROM turmas t JOIN anos_lectivos y ON y.id = t.ano_lectivo_id WHERE t.id = ?")
        .bind(i.id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NaoEncontrado)?;
    let matriculas: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM matriculas WHERE turma_id = ?").bind(i.id).fetch_one(&mut *tx).await?;
    if matriculas > 0 {
        return Err(AppError::msg("A turma tem matrículas: desactive-a em vez de a apagar."));
    }
    sqlx::query("DELETE FROM horarios WHERE turma_id = ?").bind(i.id).execute(&mut *tx).await?;
    sqlx::query("DELETE FROM turma_disciplinas WHERE turma_id = ?").bind(i.id).execute(&mut *tx).await?;
    sqlx::query("DELETE FROM turmas WHERE id = ?").bind(i.id).execute(&mut *tx).await?;
    auditar(&mut tx, s.id, format!("Turma {} de {} apagada", t.get::<String, _>("rotulo"), t.get::<String, _>("designacao"))).await?;
    tx.commit().await?;
    Ok(Value::Null)
}

#[derive(Deserialize)]
pub struct TurmaIdIn {
    turma_id: i64,
}

/// Volta a numerar os alunos da turma por ordem alfabética (o n.º das pautas e das listas).
pub async fn renumerar(st: &AppState, i: TurmaIdIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut tx = db::transacao(&st.pool).await?;
    let ids: Vec<i64> = sqlx::query_scalar(
        "SELECT m.id FROM matriculas m JOIN alunos a ON a.id = m.aluno_id WHERE m.turma_id = ? AND m.estado = 'ACTIVA' ORDER BY a.nome COLLATE NOCASE, m.id",
    )
    .bind(i.turma_id)
    .fetch_all(&mut *tx)
    .await?;
    for (n, id) in ids.iter().enumerate() {
        sqlx::query("UPDATE matriculas SET numero = ? WHERE id = ?").bind(n as i64 + 1).bind(id).execute(&mut *tx).await?;
    }
    auditar(&mut tx, s.id, format!("Turma {}: {} alunos numerados por ordem alfabética", i.turma_id, ids.len())).await?;
    tx.commit().await?;
    Ok(json!({ "alunos": ids.len() }))
}

// ------------------------------------------------------------------ matrículas

/// O aluno novo (a ficha mínima: o resto preenche-se no processo).
#[derive(Deserialize)]
pub struct AlunoNovoIn {
    nome: String,
    #[serde(default)]
    nif: Option<String>,
    #[serde(default)]
    telefone: Option<String>,
    #[serde(default)]
    sexo: Option<String>,
    #[serde(default)]
    data_nascimento: Option<String>,
    #[serde(default)]
    documento_numero: Option<String>,
}

/// O encarregado novo (fica cliente, para receber as facturas).
#[derive(Deserialize)]
pub struct EncarregadoNovoIn {
    pub nome: String,
    #[serde(default)]
    pub nif: Option<String>,
    #[serde(default)]
    pub telefone: Option<String>,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub endereco: Option<String>,
}

#[derive(Deserialize)]
pub struct EmolumentoIn {
    artigo_id: i64,
    #[serde(default = "um")]
    quantidade: f64,
}

#[derive(Deserialize)]
pub struct MatricularIn {
    /// o aluno que já tem ficha…
    #[serde(default)]
    aluno_id: Option<i64>,
    /// …ou um novo
    #[serde(default)]
    aluno: Option<AlunoNovoIn>,
    /// o cliente que já existe e é o próprio aluno (como antes da 0083): fica aluno e encarregado
    #[serde(default)]
    entidade_id: Option<i64>,
    /// quem paga: um cliente que já existe…
    #[serde(default)]
    encarregado_id: Option<i64>,
    /// …ou um novo; sem nenhum dos dois, o encarregado do aluno (ou o próprio aluno)
    #[serde(default)]
    encarregado: Option<EncarregadoNovoIn>,
    turma_id: i64,
    /// bolsa ou desconto na propina, %; sem ele, o desconto de irmãos (automático)
    #[serde(default)]
    desconto: Option<f64>,
    /// mês da primeira propina (vazio = este mês, ou o início do ano se for antes)
    #[serde(default)]
    primeiro_mes: Option<String>,
    /// emolumentos a facturar já (matrícula, cartão, fardamento…)
    #[serde(default)]
    emolumentos: Vec<EmolumentoIn>,
    /// matricular mesmo com a turma cheia
    #[serde(default)]
    forcar_capacidade: bool,
}

struct TurmaLida {
    ano_id: i64,
    ano: String,
    inicio: NaiveDate,
    fim: NaiveDate,
    rotulo: String,
    propina: i64,
    capacidade: i64,
}

async fn ler_turma(c: &mut SqliteConnection, id: i64) -> AppResult<TurmaLida> {
    let t = sqlx::query("SELECT t.*, y.designacao, y.inicio, y.fim FROM turmas t JOIN anos_lectivos y ON y.id = t.ano_lectivo_id WHERE t.id = ? AND t.ativo = 1")
        .bind(id)
        .fetch_optional(&mut *c)
        .await?
        .ok_or_else(|| AppError::msg("A turma não existe ou está desactivada."))?;
    Ok(TurmaLida {
        ano_id: t.get("ano_lectivo_id"),
        ano: t.get("designacao"),
        inicio: mes(&t.get::<String, _>("inicio"))?,
        fim: mes(&t.get::<String, _>("fim"))?,
        rotulo: format!("{} {}", t.get::<String, _>("classe"), t.get::<String, _>("turma")),
        propina: t.get("propina"),
        capacidade: t.get("capacidade"),
    })
}

/// Textos da avença da propina ({periodo} = o mês facturado): descrição, observações e linha.
fn textos_propina(nome: &str, turma: &str, ano: &str) -> (String, String, String) {
    (format!("Propina — {nome} ({turma})"), format!("Propina de {{periodo}} — {nome}, {turma}, ano lectivo {ano}"), format!("Propina {{periodo}} — {nome}, {turma}"))
}

/// Cria o encarregado (cliente). O NIF fica o do consumidor final quando não se diz.
pub(super) async fn criar_encarregado(c: &mut SqliteConnection, e: &EncarregadoNovoIn) -> AppResult<i64> {
    let nome = e.nome.trim();
    if nome.is_empty() || nome.chars().count() > 200 {
        return Err(AppError::msg("Indique o nome do encarregado de educação."));
    }
    let nif = limpo(&e.nif).map(|n| n.chars().filter(|c| !c.is_whitespace()).collect::<String>().to_uppercase()).unwrap_or_else(|| "999999999".into());
    // um NIF que já é de um cliente: é esse cliente
    if nif != "999999999" {
        if let Some(id) = sqlx::query_scalar::<_, i64>("SELECT id FROM entidades WHERE nif = ? AND id <> 1 ORDER BY id LIMIT 1").bind(&nif).fetch_optional(&mut *c).await? {
            sqlx::query("UPDATE entidades SET tipo = CASE WHEN tipo = 'F' THEN 'A' ELSE tipo END, telefone = COALESCE(telefone, ?), email = COALESCE(email, ?) WHERE id = ?")
                .bind(limpo(&e.telefone))
                .bind(limpo(&e.email))
                .bind(id)
                .execute(&mut *c)
                .await?;
            return Ok(id);
        }
    }
    Ok(sqlx::query("INSERT INTO entidades (tipo, nome, nif, telefone, email, endereco) VALUES ('C', ?, ?, ?, ?, ?)")
        .bind(nome)
        .bind(&nif)
        .bind(limpo(&e.telefone))
        .bind(limpo(&e.email))
        .bind(limpo(&e.endereco))
        .execute(&mut *c)
        .await?
        .last_insert_rowid())
}

/// O próximo n.º de processo: o prefixo da configuração e o número seguinte (5 algarismos).
pub(super) async fn proximo_processo(c: &mut SqliteConnection) -> AppResult<String> {
    let prefixo = config(&mut *c).await?.processo_prefixo;
    let usados: Vec<String> = sqlx::query_scalar("SELECT processo FROM alunos WHERE processo LIKE ? || '%'").bind(&prefixo).fetch_all(&mut *c).await?;
    let maior = usados.iter().filter_map(|p| p.strip_prefix(&prefixo)).filter_map(|r| r.trim().parse::<i64>().ok()).max().unwrap_or(0);
    let mut n = maior + 1;
    loop {
        let candidato = format!("{prefixo}{n:05}");
        let ja: Option<i64> = sqlx::query_scalar("SELECT id FROM alunos WHERE processo = ?").bind(&candidato).fetch_optional(&mut *c).await?;
        if ja.is_none() {
            return Ok(candidato);
        }
        n += 1;
    }
}

/// O desconto de irmãos que cabe a uma matrícula nova: o encarregado já tem `n` alunos matriculados neste ano.
pub(super) fn desconto_de_irmaos(cfg: &Config, irmaos_ja_matriculados: i64) -> f64 {
    if !cfg.irmaos_automatico {
        return 0.0;
    }
    match irmaos_ja_matriculados {
        0 => 0.0,
        1 => cfg.desconto_irmao2,
        _ => cfg.desconto_irmao3,
    }
}

async fn irmaos_matriculados(c: &mut SqliteConnection, encarregado: i64, ano: i64, sem_aluno: i64) -> AppResult<i64> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM matriculas WHERE entidade_id = ? AND ano_lectivo_id = ? AND estado = 'ACTIVA' AND aluno_id <> ?")
        .bind(encarregado)
        .bind(ano)
        .bind(sem_aluno)
        .fetch_one(&mut *c)
        .await?)
}

#[derive(Deserialize)]
pub struct SugerirDescontoIn {
    encarregado_id: i64,
    #[serde(default)]
    ano_lectivo_id: Option<i64>,
    #[serde(default)]
    aluno_id: Option<i64>,
}

/// O desconto de irmãos que a matrícula vai ter (o ecrã mostra-o já preenchido, e pode mudar-se).
pub async fn sugerir_desconto(st: &AppState, i: SugerirDescontoIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let mut c = st.pool.acquire().await?;
    let Some(ano) = ano_ou_corrente(&mut c, i.ano_lectivo_id).await? else { return Ok(json!({ "desconto": 0, "irmaos": 0 })) };
    let cfg = config(&mut *c).await?;
    let n = irmaos_matriculados(&mut c, i.encarregado_id, ano, i.aluno_id.unwrap_or(0)).await?;
    Ok(json!({ "desconto": desconto_de_irmaos(&cfg, n), "irmaos": n, "automatico": cfg.irmaos_automatico }))
}

pub async fn matricular(st: &AppState, m: MatricularIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    if let Some(d) = m.desconto {
        if !(0.0..=100.0).contains(&d) {
            return Err(AppError::msg("A bolsa ou desconto tem de estar entre 0 e 100%."));
        }
    }
    let mut tx = db::transacao(&st.pool).await?;
    let cfg = config(&mut *tx).await?;
    // a turma confere-se já, antes de criar a ficha de um aluno novo
    ler_turma(&mut tx, m.turma_id).await?;

    // o aluno: a ficha que já existe, uma nova, ou o cliente que era o próprio aluno (como antes da 0083)
    let (aluno_id, nome, encarregado_do_aluno): (i64, String, Option<i64>) = match (&m.aluno, m.aluno_id, m.entidade_id) {
        (Some(a), _, _) if !a.nome.trim().is_empty() => {
            let nome = a.nome.trim().to_string();
            if nome.chars().count() > 200 {
                return Err(AppError::msg("O nome do aluno tem no máximo 200 caracteres."));
            }
            let sexo = limpo(&a.sexo).map(|x| x.to_uppercase()).filter(|x| x == "M" || x == "F");
            let nascimento = match limpo(&a.data_nascimento) {
                Some(d) => Some(data_valida(d, "Data de nascimento")?),
                None => None,
            };
            let processo = proximo_processo(&mut tx).await?;
            let id = sqlx::query("INSERT INTO alunos (processo, nome, sexo, data_nascimento, documento_numero, telefone) VALUES (?, ?, ?, ?, ?, ?)")
                .bind(&processo)
                .bind(&nome)
                .bind(sexo)
                .bind(nascimento)
                .bind(limpo(&a.documento_numero))
                .bind(limpo(&a.telefone))
                .execute(&mut *tx)
                .await?
                .last_insert_rowid();
            // sem encarregado indicado, o aluno paga as suas propinas (como antes): fica cliente com o NIF dele
            if m.encarregado_id.is_none() && m.encarregado.is_none() {
                let e = EncarregadoNovoIn { nome: nome.clone(), nif: a.nif.clone(), telefone: a.telefone.clone(), email: None, endereco: None };
                let enc = criar_encarregado(&mut tx, &e).await?;
                sqlx::query("UPDATE alunos SET encarregado_id = ?, parentesco = 'O próprio' WHERE id = ?").bind(enc).bind(id).execute(&mut *tx).await?;
                (id, nome, Some(enc))
            } else {
                (id, nome, None)
            }
        }
        (_, Some(id), _) => {
            let r = sqlx::query("SELECT nome, encarregado_id, estado FROM alunos WHERE id = ?").bind(id).fetch_optional(&mut *tx).await?.ok_or_else(|| AppError::msg("O aluno não existe."))?;
            if r.get::<String, _>("estado") != "ACTIVO" {
                return Err(AppError::msg(format!("{} não está activo (transferido, desistente ou concluiu): readmita-o no processo antes de o matricular.", r.get::<String, _>("nome"))));
            }
            (id, r.get("nome"), r.get("encarregado_id"))
        }
        (_, _, Some(cliente)) => {
            let nome: Option<String> = sqlx::query_scalar("SELECT nome FROM entidades WHERE id = ? AND id <> 1 AND tipo IN ('C', 'A')").bind(cliente).fetch_optional(&mut *tx).await?;
            let nome = nome.ok_or_else(|| AppError::msg("O aluno tem de ser um cliente identificado (não o consumidor final)."))?;
            // a ficha que já é deste cliente (a das matrículas de antes da 0083), ou uma nova
            let ja: Option<i64> = sqlx::query_scalar("SELECT id FROM alunos WHERE encarregado_id = ? AND nome = ? ORDER BY id LIMIT 1").bind(cliente).bind(&nome).fetch_optional(&mut *tx).await?;
            let id = match ja {
                Some(id) => id,
                None => {
                    let processo = proximo_processo(&mut tx).await?;
                    sqlx::query("INSERT INTO alunos (processo, nome, encarregado_id, parentesco) VALUES (?, ?, ?, 'O próprio')")
                        .bind(&processo)
                        .bind(&nome)
                        .bind(cliente)
                        .execute(&mut *tx)
                        .await?
                        .last_insert_rowid()
                }
            };
            (id, nome, Some(cliente))
        }
        _ => return Err(AppError::msg("Indique o aluno.")),
    };

    // quem paga: o indicado, um novo, ou o encarregado da ficha do aluno
    let encarregado: i64 = match (m.encarregado_id, &m.encarregado) {
        (Some(e), _) => {
            let ok: Option<i64> = sqlx::query_scalar("SELECT id FROM entidades WHERE id = ? AND id <> 1 AND tipo IN ('C', 'A')").bind(e).fetch_optional(&mut *tx).await?;
            ok.ok_or_else(|| AppError::msg("O encarregado tem de ser um cliente identificado (não o consumidor final)."))?
        }
        (None, Some(e)) => criar_encarregado(&mut tx, e).await?,
        (None, None) => encarregado_do_aluno.ok_or_else(|| AppError::msg(format!("Indique o encarregado de educação de {nome} (quem paga as propinas).")))?,
    };
    let pedido = PedidoMatricula {
        aluno_id,
        nome: &nome,
        encarregado,
        turma_id: m.turma_id,
        desconto: m.desconto,
        primeiro_mes: limpo(&m.primeiro_mes),
        forcar_capacidade: m.forcar_capacidade,
    };
    let feita = matricular_em(&mut tx, &cfg, &pedido).await?;
    auditar(
        &mut tx,
        s.id,
        format!("Matrícula de {nome} em {} ({}){}", feita.rotulo, feita.ano, if feita.de_irmaos { format!(", desconto de irmãos {}%", feita.desconto) } else { String::new() }),
    )
    .await?;
    tx.commit().await?;

    // os emolumentos facturam-se depois da matrícula gravada (a factura tem a sua própria transacção); uma falha não
    // desfaz a matrícula: diz-se e pode facturar-se à mão
    let mut r = json!({ "id": feita.id, "aluno_id": aluno_id, "entidade_id": encarregado, "avenca_id": feita.avenca_id, "numero": feita.numero,
                        "desconto": feita.desconto, "desconto_irmaos": feita.de_irmaos });
    if !m.emolumentos.is_empty() {
        match facturar_emolumentos(st, aluno_id, Some(feita.id), encarregado, &m.emolumentos, &format!("Emolumentos da matrícula de {nome} — {}, ano lectivo {}", feita.rotulo, feita.ano)).await {
            Ok(doc) => r["emolumentos"] = doc,
            Err(e) => r["emolumentos_erro"] = json!(e.to_string()),
        }
    }
    Ok(r)
}

/// Uma matrícula a fazer, com o aluno e quem paga já decididos.
pub(super) struct PedidoMatricula<'a> {
    pub aluno_id: i64,
    pub nome: &'a str,
    pub encarregado: i64,
    pub turma_id: i64,
    /// sem ele, o desconto de irmãos (automático)
    pub desconto: Option<f64>,
    pub primeiro_mes: Option<&'a str>,
    pub forcar_capacidade: bool,
}

/// A matrícula feita: o que a seguir se mostra e audita.
pub(super) struct MatriculaFeita {
    pub id: i64,
    pub avenca_id: Option<i64>,
    pub numero: i64,
    pub desconto: f64,
    pub de_irmaos: bool,
    pub rotulo: String,
    pub ano: String,
}

/// Faz a matrícula dentro de uma transacção já aberta (a do ecrã, ou a da importação de uma lista de turma, que a
/// simulação desfaz): confere a turma, a capacidade e o mês, põe o desconto, cria a propina (a avença) e o n.º na turma.
pub(super) async fn matricular_em(c: &mut SqliteConnection, cfg: &Config, p: &PedidoMatricula<'_>) -> AppResult<MatriculaFeita> {
    let t = ler_turma(c, p.turma_id).await?;
    let nome = p.nome;
    // a ficha do aluno fica com o encarregado de agora, se ainda não tinha
    sqlx::query("UPDATE alunos SET encarregado_id = COALESCE(encarregado_id, ?), alterado_em = datetime('now','localtime') WHERE id = ?").bind(p.encarregado).bind(p.aluno_id).execute(&mut *c).await?;
    let ja: Option<String> = sqlx::query_scalar(
        "SELECT t.classe || ' ' || t.turma FROM matriculas m JOIN turmas t ON t.id = m.turma_id WHERE m.aluno_id = ? AND m.ano_lectivo_id = ? AND m.estado = 'ACTIVA'",
    )
    .bind(p.aluno_id)
    .bind(t.ano_id)
    .fetch_optional(&mut *c)
    .await?;
    if let Some(onde) = ja {
        return Err(AppError::msg(format!("{nome} já está matriculado em {onde} no ano lectivo {}.", t.ano)));
    }
    if t.capacidade > 0 && !p.forcar_capacidade {
        let ocupados: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM matriculas WHERE turma_id = ? AND estado = 'ACTIVA'").bind(p.turma_id).fetch_one(&mut *c).await?;
        if ocupados >= t.capacidade {
            return Err(AppError::msg(format!("A turma {} está cheia ({} alunos). Matricule noutra turma ou aumente a capacidade.", t.rotulo, t.capacidade)));
        }
    }
    let primeiro = match p.primeiro_mes {
        Some(x) => mes(x)?,
        None => mes(&txt(hoje()))?.max(t.inicio),
    };
    if primeiro < t.inicio || primeiro > t.fim {
        return Err(AppError::msg(format!("O primeiro mês de propina tem de estar no ano lectivo {} ({} a {}).", t.ano, &txt(t.inicio)[..7], &txt(t.fim)[..7])));
    }
    // o desconto: o indicado, ou o de irmãos (automático)
    let irmaos = irmaos_matriculados(c, p.encarregado, t.ano_id, p.aluno_id).await?;
    let (desconto, de_irmaos) = match p.desconto {
        Some(d) => (d, false),
        None => {
            let d = desconto_de_irmaos(cfg, irmaos);
            (d, d > 0.0)
        }
    };
    // bolsa integral: sem propina a facturar
    let avenca_id = if desconto < 100.0 {
        let artigo = artigo_propina(c).await?.ok_or_else(|| AppError::msg(format!("Crie primeiro o artigo da propina mensal (referência {ARTIGO_PROPINA}) em Artigos.")))?;
        let preco_artigo: i64 = sqlx::query_scalar("SELECT preco1 FROM artigos WHERE id = ?").bind(artigo).fetch_one(&mut *c).await?;
        if t.propina == 0 && preco_artigo == 0 {
            return Err(AppError::msg(format!("Defina a propina da turma {} antes de matricular.", t.rotulo)));
        }
        let (descricao, observacoes, linha) = textos_propina(nome, &t.rotulo, &t.ano);
        let id = sqlx::query("INSERT INTO avencas (entidade_id, descricao, periodicidade, proxima, fim, observacoes, ativo) VALUES (?, ?, 'MENSAL', ?, ?, ?, 1)")
            .bind(p.encarregado)
            .bind(&descricao)
            .bind(txt(primeiro))
            .bind(txt(t.fim))
            .bind(&observacoes)
            .execute(&mut *c)
            .await?
            .last_insert_rowid();
        sqlx::query("INSERT INTO avenca_linhas (avenca_id, artigo_id, descricao, quantidade, preco, desconto) VALUES (?, ?, ?, 1, ?, ?)")
            .bind(id)
            .bind(artigo)
            .bind(&linha)
            .bind((t.propina > 0).then_some(t.propina))
            .bind(desconto)
            .execute(&mut *c)
            .await?;
        Some(id)
    } else {
        None
    };
    let numero: i64 = sqlx::query_scalar("SELECT COALESCE(MAX(numero), 0) + 1 FROM matriculas WHERE turma_id = ? AND estado = 'ACTIVA'").bind(p.turma_id).fetch_one(&mut *c).await?;
    let id = sqlx::query(
        "INSERT INTO matriculas (entidade_id, aluno_id, turma_id, ano_lectivo_id, data, desconto, desconto_irmaos, avenca_id, numero) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(p.encarregado)
    .bind(p.aluno_id)
    .bind(p.turma_id)
    .bind(t.ano_id)
    .bind(txt(hoje()))
    .bind(desconto)
    .bind(de_irmaos as i64)
    .bind(avenca_id)
    .bind(numero)
    .execute(&mut *c)
    .await?
    .last_insert_rowid();
    Ok(MatriculaFeita { id, avenca_id, numero, desconto, de_irmaos, rotulo: t.rotulo, ano: t.ano })
}

/// Factura emolumentos (uma FT ao encarregado) e liga a factura ao aluno.
pub(super) async fn facturar_emolumentos(st: &AppState, aluno_id: i64, matricula_id: Option<i64>, encarregado: i64, linhas: &[EmolumentoIn], observacoes: &str) -> AppResult<Value> {
    if linhas.iter().any(|l| l.quantidade <= 0.0 || l.quantidade > 1000.0) {
        return Err(AppError::msg("As quantidades dos emolumentos têm de ser positivas."));
    }
    let pedido = json!({
        "tipo": "FT",
        "entidade_id": encarregado,
        "linhas": linhas.iter().map(|l| json!({ "artigo_id": l.artigo_id, "quantidade": l.quantidade })).collect::<Vec<_>>(),
        "observacoes": observacoes,
        "referencia": "Emolumentos",
    });
    let p: super::documentos::EmitirIn = serde_json::from_value(pedido).map_err(|e| AppError::msg(format!("Pedido inválido: {e}")))?;
    let doc = Box::pin(super::documentos::emitir(st, p)).await?;
    let doc_id = doc["documento"]["id"].as_i64().ok_or_else(|| AppError::msg("A factura dos emolumentos não devolveu o número."))?;
    sqlx::query("INSERT INTO escola_cobrancas (aluno_id, matricula_id, documento_id, tipo) VALUES (?, ?, ?, 'EMOLUMENTO')")
        .bind(aluno_id)
        .bind(matricula_id)
        .bind(doc_id)
        .execute(&st.pool)
        .await?;
    Ok(json!({ "documento_id": doc_id, "numero": doc["documento"]["numero_doc"], "total": doc["documento"]["total"] }))
}

/// Anula a matrícula: as propinas deixam de se facturar. As facturas já emitidas ficam (anule-as com uma nota de
/// crédito, se for o caso).
pub async fn matricula_anular(st: &AppState, i: IdIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut tx = db::transacao(&st.pool).await?;
    let m = sqlx::query("SELECT m.avenca_id, m.estado, a.nome FROM matriculas m JOIN alunos a ON a.id = m.aluno_id WHERE m.id = ?")
        .bind(i.id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NaoEncontrado)?;
    if m.get::<String, _>("estado") != "ACTIVA" {
        return Err(AppError::msg("Esta matrícula já está anulada."));
    }
    sqlx::query("UPDATE matriculas SET estado = 'ANULADA', motivo_fim = 'ANULADA', data_fim = ? WHERE id = ?").bind(txt(hoje())).bind(i.id).execute(&mut *tx).await?;
    if let Some(v) = m.get::<Option<i64>, _>("avenca_id") {
        sqlx::query("UPDATE avencas SET ativo = 0, alterado_em = datetime('now','localtime') WHERE id = ?").bind(v).execute(&mut *tx).await?;
    }
    auditar(&mut tx, s.id, format!("Matrícula de {} anulada", m.get::<String, _>("nome"))).await?;
    tx.commit().await?;
    Ok(Value::Null)
}

#[derive(Deserialize)]
pub struct MudarTurmaIn {
    id: i64,
    turma_id: i64,
}

/// Muda o aluno de turma no mesmo ano lectivo: as próximas propinas passam a ser as da turma nova, e as notas e as
/// faltas ficam com ele (são da matrícula).
pub async fn mudar_turma(st: &AppState, mt: MudarTurmaIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut tx = db::transacao(&st.pool).await?;
    let m = sqlx::query("SELECT m.ano_lectivo_id, m.turma_id, m.avenca_id, m.estado, a.nome FROM matriculas m JOIN alunos a ON a.id = m.aluno_id WHERE m.id = ?")
        .bind(mt.id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NaoEncontrado)?;
    if m.get::<String, _>("estado") != "ACTIVA" {
        return Err(AppError::msg("Esta matrícula está anulada."));
    }
    if m.get::<i64, _>("turma_id") == mt.turma_id {
        return Ok(Value::Null);
    }
    let t = ler_turma(&mut tx, mt.turma_id).await?;
    if t.ano_id != m.get::<i64, _>("ano_lectivo_id") {
        return Err(AppError::msg("A turma nova tem de ser do mesmo ano lectivo (para outro ano, faça uma matrícula nova)."));
    }
    let nome: String = m.get("nome");
    let numero: i64 = sqlx::query_scalar("SELECT COALESCE(MAX(numero), 0) + 1 FROM matriculas WHERE turma_id = ? AND estado = 'ACTIVA'").bind(mt.turma_id).fetch_one(&mut *tx).await?;
    sqlx::query("UPDATE matriculas SET turma_id = ?, numero = ? WHERE id = ?").bind(mt.turma_id).bind(numero).bind(mt.id).execute(&mut *tx).await?;
    if let Some(v) = m.get::<Option<i64>, _>("avenca_id") {
        let (descricao, observacoes, linha) = textos_propina(&nome, &t.rotulo, &t.ano);
        sqlx::query("UPDATE avencas SET descricao = ?, observacoes = ?, alterado_em = datetime('now','localtime') WHERE id = ?").bind(descricao).bind(observacoes).bind(v).execute(&mut *tx).await?;
        if let Some(art) = artigo_propina(&mut tx).await? {
            sqlx::query("UPDATE avenca_linhas SET descricao = ?, preco = ? WHERE avenca_id = ? AND artigo_id = ?")
                .bind(linha)
                .bind((t.propina > 0).then_some(t.propina))
                .bind(v)
                .bind(art)
                .execute(&mut *tx)
                .await?;
        }
    }
    auditar(&mut tx, s.id, format!("{nome} mudou para a turma {}", t.rotulo)).await?;
    tx.commit().await?;
    Ok(Value::Null)
}

// ------------------------------------------------------------------ propinas e devedores

/// Mapa das propinas: os meses do ano e, por matrícula, o estado de cada mês
/// (PAGA, PARCIAL, DIVIDA, ANULADA, POR_FACTURAR, FUTURO, FORA ou BOLSA).
///
/// Três consultas para o ano todo (as matrículas, as facturas das propinas e as multas), e não uma por aluno: numa
/// escola de 1 500 alunos, num posto cliente da rede, cada ida à base contava.
pub(super) async fn mapa(st: &AppState, ano: i64, turma: Option<i64>) -> AppResult<(Vec<String>, Vec<Value>)> {
    let y = sqlx::query("SELECT inicio, fim FROM anos_lectivos WHERE id = ?").bind(ano).fetch_optional(&st.pool).await?.ok_or(AppError::NaoEncontrado)?;
    let chaves: Vec<String> = meses_entre(mes(&y.get::<String, _>("inicio"))?, mes(&y.get::<String, _>("fim"))?).iter().map(|m| txt(*m)[..7].to_string()).collect();
    let este_mes = txt(hoje())[..7].to_string();
    let rows = sqlx::query(
        "SELECT m.id AS matricula_id, m.aluno_id, m.entidade_id, m.avenca_id, m.desconto, m.desconto_irmaos, m.estado, m.numero, m.motivo_fim,
                a.processo, a.nome, a.telefone AS telefone_aluno, e.nome AS encarregado, e.nif, COALESCE(e.telefone, a.telefone) AS telefone, e.email,
                t.id AS turma_id, t.classe || ' ' || t.turma AS turma, v.proxima, v.ativo AS propina_activa,
                (SELECT ROUND(SUM(l.quantidade * COALESCE(l.preco, ar.preco1) * (1 - l.desconto / 100.0) * (1 + tx.percentagem / 100.0)))
                 FROM avenca_linhas l JOIN artigos ar ON ar.id = l.artigo_id JOIN taxas_iva tx ON tx.id = ar.taxa_iva_id WHERE l.avenca_id = m.avenca_id) AS valor_mes
         FROM matriculas m JOIN alunos a ON a.id = m.aluno_id JOIN entidades e ON e.id = m.entidade_id JOIN turmas t ON t.id = m.turma_id
              LEFT JOIN avencas v ON v.id = m.avenca_id
         WHERE m.ano_lectivo_id = ?1 AND (?2 IS NULL OR m.turma_id = ?2)
           AND (m.estado = 'ACTIVA' OR EXISTS (SELECT 1 FROM avenca_emissoes x WHERE x.avenca_id = m.avenca_id))
         ORDER BY CAST(t.classe AS INTEGER), t.classe, t.turma, m.numero, a.nome",
    )
    .bind(ano)
    .bind(turma)
    .fetch_all(&st.pool)
    .await?;
    // as facturas das propinas do ano (de uma vez), com a multa de cada uma
    let emissoes = sqlx::query(
        "SELECT x.avenca_id, substr(x.periodo, 1, 7) AS mes, d.id AS documento_id, d.numero_doc, d.total, d.valor_pendente, d.estado, d.data_vencimento,
                em.estado AS multa_estado, em.valor AS multa_valor
         FROM avenca_emissoes x LEFT JOIN documentos d ON d.id = x.documento_id LEFT JOIN escola_multas em ON em.propina_documento_id = d.id
         WHERE x.avenca_id IN (SELECT m.avenca_id FROM matriculas m WHERE m.ano_lectivo_id = ?1 AND (?2 IS NULL OR m.turma_id = ?2) AND m.avenca_id IS NOT NULL)",
    )
    .bind(ano)
    .bind(turma)
    .fetch_all(&st.pool)
    .await?;
    let mut por_avenca: HashMap<i64, Vec<&sqlx::sqlite::SqliteRow>> = HashMap::new();
    for e in &emissoes {
        por_avenca.entry(e.get::<i64, _>("avenca_id")).or_default().push(e);
    }
    let mut linhas = Vec::with_capacity(rows.len());
    for r in &rows {
        let avenca: Option<i64> = r.get("avenca_id");
        let activa = r.get::<String, _>("estado") == "ACTIVA" && r.get::<Option<i64>, _>("propina_activa") == Some(1);
        let vazias = Vec::new();
        let emissoes = avenca.and_then(|v| por_avenca.get(&v)).unwrap_or(&vazias);
        // primeiro mês da propina: o mais antigo emitido, ou o próximo a emitir
        let primeiro = emissoes.iter().map(|e| e.get::<String, _>("mes")).chain(r.get::<Option<String>, _>("proxima").map(|p| p[..7].to_string())).min();
        let valor_mes = r.get::<Option<f64>, _>("valor_mes").unwrap_or(0.0) as i64;
        let (mut em_divida, mut pago, mut por_facturar, mut meses_divida, mut vencido) = (0i64, 0i64, 0i64, 0i64, 0i64);
        let mut desde: Option<String> = None;
        let mut celulas = Vec::with_capacity(chaves.len());
        let hoje_txt = txt(hoje());
        for k in &chaves {
            if avenca.is_none() {
                celulas.push(json!({ "mes": k, "estado": "BOLSA" }));
                continue;
            }
            if let Some(e) = emissoes.iter().find(|e| &e.get::<String, _>("mes") == k) {
                let total: i64 = e.get::<Option<i64>, _>("total").unwrap_or(0);
                let pendente: i64 = e.get::<Option<i64>, _>("valor_pendente").unwrap_or(0);
                let estado = match e.get::<Option<String>, _>("estado").as_deref() {
                    Some("N") if pendente == 0 => "PAGA",
                    Some("N") if pendente < total => "PARCIAL",
                    Some("N") => "DIVIDA",
                    Some(_) => "ANULADA",
                    None => "POR_FACTURAR",
                };
                let vence: Option<String> = e.get("data_vencimento");
                match estado {
                    "PAGA" => pago += total,
                    "PARCIAL" | "DIVIDA" => {
                        em_divida += pendente;
                        pago += total - pendente;
                        meses_divida += 1;
                        if vence.as_deref().is_some_and(|v| v < hoje_txt.as_str()) {
                            vencido += pendente;
                        }
                        desde.get_or_insert_with(|| k.clone());
                    }
                    _ => {}
                }
                celulas.push(json!({ "mes": k, "estado": estado, "total": total, "pendente": pendente, "vence": vence,
                                     "documento_id": e.get::<Option<i64>, _>("documento_id"), "numero_doc": e.get::<Option<String>, _>("numero_doc"),
                                     "multa": e.get::<Option<String>, _>("multa_estado"), "multa_valor": e.get::<Option<i64>, _>("multa_valor") }));
                continue;
            }
            let estado = if primeiro.as_ref().is_none_or(|p| k < p) || !activa {
                "FORA"
            } else if k <= &este_mes {
                por_facturar += 1;
                "POR_FACTURAR"
            } else {
                "FUTURO"
            };
            celulas.push(json!({ "mes": k, "estado": estado, "total": valor_mes }));
        }
        let mut l = db::row_json(r);
        l["valor_mes"] = json!(valor_mes);
        l["celulas"] = Value::Array(celulas);
        l["em_divida"] = json!(em_divida);
        l["vencido"] = json!(vencido);
        l["pago"] = json!(pago);
        l["por_facturar"] = json!(por_facturar);
        l["meses_em_divida"] = json!(meses_divida);
        l["divida_desde"] = json!(desde);
        linhas.push(l);
    }
    Ok((chaves, linhas))
}

/// Alunos com propinas por facturar até hoje (para o aviso no painel).
pub async fn por_facturar(p: &sqlx::SqlitePool) -> AppResult<i64> {
    Ok(sqlx::query_scalar(
        "SELECT COUNT(*) FROM matriculas m JOIN avencas v ON v.id = m.avenca_id
         WHERE m.estado = 'ACTIVA' AND v.ativo = 1 AND v.proxima <= ?1 AND (v.fim IS NULL OR v.fim = '' OR v.proxima <= v.fim)",
    )
    .bind(txt(hoje()))
    .fetch_one(p)
    .await?)
}

pub async fn propinas(st: &AppState, f: AnoFiltro) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    // as multas do dia, sozinhas, uma vez por dia (com a dispensa à mão no ecrã da cobrança); um erro não impede o mapa
    let multas = if s.tem("vendas.fatura") {
        match Box::pin(super::escola_cobranca::multas_automaticas(st)).await {
            Ok(n) => n,
            Err(e) => {
                eprintln!("Escola: as multas automáticas falharam ({e}).");
                0
            }
        }
    } else {
        0
    };
    let mut c = st.pool.acquire().await?;
    let ano = ano_ou_corrente(&mut c, f.ano_lectivo_id).await?;
    drop(c);
    let Some(ano) = ano else { return Ok(json!({ "ano_lectivo_id": null, "meses": [], "linhas": [] })) };
    let (meses, linhas) = mapa(st, ano, f.turma_id).await?;
    let soma = |k: &str| linhas.iter().map(|l| l[k].as_i64().unwrap_or(0)).sum::<i64>();
    // avenças com meses por facturar até hoje (o botão «Facturar propinas» emite só estas)
    let facturar: Vec<i64> = linhas.iter().filter(|l| l["por_facturar"].as_i64().unwrap_or(0) > 0).filter_map(|l| l["avenca_id"].as_i64()).collect();
    Ok(json!({
        "ano_lectivo_id": ano,
        "meses": meses,
        "linhas": linhas,
        "totais": { "em_divida": soma("em_divida"), "vencido": soma("vencido"), "pago": soma("pago"), "meses_por_facturar": soma("por_facturar") },
        "avencas_por_facturar": facturar,
        "multas_aplicadas_agora": multas,
    }))
}

/// Devedores por turma: só os alunos com propinas por pagar, do atraso mais antigo para o mais recente.
pub async fn devedores(st: &AppState, f: AnoFiltro) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let mut c = st.pool.acquire().await?;
    let ano = ano_ou_corrente(&mut c, f.ano_lectivo_id).await?;
    drop(c);
    let Some(ano) = ano else { return Ok(json!({ "ano_lectivo_id": null, "turmas": [], "total": 0 })) };
    let (_, linhas) = mapa(st, ano, f.turma_id).await?;
    let mut turmas: Vec<Value> = Vec::new();
    for l in linhas.into_iter().filter(|l| l["em_divida"].as_i64().unwrap_or(0) > 0) {
        let aluno = json!({
            "entidade_id": l["entidade_id"], "aluno_id": l["aluno_id"], "nome": l["nome"], "encarregado": l["encarregado"], "telefone": l["telefone"],
            "meses": l["meses_em_divida"], "desde": l["divida_desde"], "valor": l["em_divida"], "vencido": l["vencido"],
        });
        let valor = l["em_divida"].as_i64().unwrap_or(0);
        match turmas.iter_mut().find(|t| t["turma_id"] == l["turma_id"]) {
            Some(t) => {
                t["total"] = json!(t["total"].as_i64().unwrap_or(0) + valor);
                if let Some(a) = t["alunos"].as_array_mut() {
                    a.push(aluno);
                }
            }
            None => turmas.push(json!({ "turma_id": l["turma_id"], "turma": l["turma"], "total": valor, "alunos": [aluno] })),
        }
    }
    for t in &mut turmas {
        if let Some(a) = t["alunos"].as_array_mut() {
            a.sort_by(|x, y| x["desde"].as_str().cmp(&y["desde"].as_str()).then(y["valor"].as_i64().cmp(&x["valor"].as_i64())));
        }
    }
    let total: i64 = turmas.iter().map(|t| t["total"].as_i64().unwrap_or(0)).sum();
    Ok(json!({ "ano_lectivo_id": ano, "turmas": turmas, "total": total }))
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn meses_do_ano() {
        let d = |s: &str| NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap();
        assert_eq!(mes("2026-09").unwrap(), d("2026-09-01"));
        assert_eq!(mes("2026-09-17").unwrap(), d("2026-09-01"));
        assert!(mes("2026-13").is_err());
        let m = meses_entre(d("2026-09-01"), d("2027-06-01"));
        assert_eq!(m.len(), 10);
        assert_eq!((m[0], m[9]), (d("2026-09-01"), d("2027-06-01")));
    }

    #[test]
    fn classes_e_escalas() {
        assert_eq!(numero_da_classe("7.ª classe"), Some(7));
        assert_eq!(numero_da_classe("12ª Classe"), Some(12));
        assert_eq!(numero_da_classe("Iniciação"), Some(0));
        assert_eq!(numero_da_classe("Pré-escolar"), None);
        assert_eq!(escala_por_omissao("3.ª classe"), (10, 5.0));
        assert_eq!(escala_por_omissao("6.ª classe"), (10, 5.0));
        assert_eq!(escala_por_omissao("7.ª classe"), (20, 10.0));
        assert_eq!(escala_por_omissao("Curso de Informática"), (20, 10.0));
    }

    #[test]
    fn desconto_de_irmaos_por_ordem() {
        let mut cfg = Config {
            dia_limite: 10, multa_tipo: "PERCENTAGEM".into(), multa_valor: 0.0, multa_carencia: 0, multa_automatica: true, irmaos_automatico: true,
            desconto_irmao2: 10.0, desconto_irmao3: 15.0, peso_mac: 1.0, peso_npp: 1.0, peso_npt: 1.0, peso_exame: 40.0, max_negativas: 2,
            faltas_limite: 0, declaracoes_devedores: "AVISAR".into(), processo_prefixo: String::new(), director: String::new(),
            director_cargo: String::new(), aviso_mensagem: String::new(), portal_activo: false, portal_texto: String::new(), multas_aplicadas_em: None,
        };
        assert_eq!(desconto_de_irmaos(&cfg, 0), 0.0);
        assert_eq!(desconto_de_irmaos(&cfg, 1), 10.0);
        assert_eq!(desconto_de_irmaos(&cfg, 4), 15.0);
        cfg.irmaos_automatico = false;
        assert_eq!(desconto_de_irmaos(&cfg, 2), 0.0);
    }
}
