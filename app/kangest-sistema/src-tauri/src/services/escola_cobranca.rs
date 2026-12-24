// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! A cobrança da escola: as multas por atraso, os avisos aos encarregados e o mapa de cobrança do mês.
//!
//! **Multas.** Cada factura de propina vence no dia-limite do mês (`escola_config.dia_limite`, avencas.rs). Passado ele
//! (e os dias de tolerância), uma propina por pagar leva uma multa: uma factura à parte, ao encarregado, com o artigo
//! «MULTA» (isento, como o ensino). Aplicam-se sozinhas uma vez por dia, quando alguém com permissão de facturar abre a
//! Escola, e à mão no ecrã da cobrança; cada uma pode dispensar-se, com o motivo. Uma propina nunca leva duas multas
//! (`escola_multas`, chave na factura da propina). Ao ligar a multa, só contam as propinas que vencem a partir desse
//! dia (`multas_desde`): ligá-la não multa de uma vez as propinas antigas em atraso.
//!
//! **Avisos.** Para cada encarregado com propinas vencidas: o texto (o da configuração, ou o de omissão), a ligação do
//! WhatsApp e o envio por email, pelo servidor de email da empresa (Configurações › Email).

use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::Row;

use super::escola::{self, auditar, config, hoje, txt, ARTIGO_MULTA, PERMISSAO};
use crate::db;
use crate::error::{AppError, AppResult};
use crate::state::AppState;

pub(super) const METODOS: &[&str] = &["multas", "multasAplicar", "multaDispensar", "avisos", "avisoEmail", "cobranca", "emolumentosFacturar"];

pub(super) async fn despachar(st: &AppState, metodo: &str, params: Value) -> AppResult<Value> {
    use super::p;
    match metodo {
        "multas" => multas(st).await,
        "multasAplicar" => Box::pin(multas_aplicar(st, p(params)?)).await,
        "multaDispensar" => multa_dispensar(st, p(params)?).await,
        "avisos" => avisos(st, p(params)?).await,
        "avisoEmail" => Box::pin(aviso_email(st, p(params)?)).await,
        "cobranca" => cobranca(st, p(params)?).await,
        "emolumentosFacturar" => Box::pin(emolumentos_facturar(st, p(params)?)).await,
        _ => Err(AppError::msg(format!("Método desconhecido: escola.{metodo}"))),
    }
}

// ------------------------------------------------------------------ multas

/// O valor da multa de uma propina (cêntimos): a percentagem do total da factura, ou o valor fixo.
pub(super) fn valor_da_multa(tipo: &str, valor: f64, total_propina: i64) -> i64 {
    if valor <= 0.0 {
        return 0;
    }
    if tipo == "VALOR" {
        valor.round() as i64
    } else {
        (total_propina as f64 * valor / 100.0).round() as i64
    }
}

/// As propinas vencidas, por pagar e ainda sem multa (nem dispensa), com o valor que a multa teria.
async fn por_aplicar(st: &AppState) -> AppResult<Vec<Value>> {
    let cfg = config(&st.pool).await?;
    if cfg.multa_valor <= 0.0 {
        return Ok(Vec::new());
    }
    let rows = sqlx::query(
        "SELECT d.id AS documento_id, d.numero_doc, d.data_vencimento, d.total, d.valor_pendente, d.entidade_id, e.nome AS encarregado,
                a.id AS aluno_id, a.nome AS aluno, m.id AS matricula_id, t.classe || ' ' || t.turma AS turma, substr(x.periodo, 1, 7) AS mes
         FROM avenca_emissoes x
         JOIN documentos d ON d.id = x.documento_id
         JOIN matriculas m ON m.avenca_id = x.avenca_id
         JOIN alunos a ON a.id = m.aluno_id
         JOIN turmas t ON t.id = m.turma_id
         JOIN entidades e ON e.id = d.entidade_id
         WHERE d.estado = 'N' AND d.valor_pendente > 0 AND d.data_vencimento IS NOT NULL
           AND date(d.data_vencimento, '+' || ?1 || ' days') < ?2
           AND d.data_vencimento >= COALESCE((SELECT multas_desde FROM escola_config WHERE id = 1), '9999-12-31')
           AND NOT EXISTS (SELECT 1 FROM escola_multas em WHERE em.propina_documento_id = d.id)
         ORDER BY d.data_vencimento, a.nome",
    )
    .bind(cfg.multa_carencia)
    .bind(txt(hoje()))
    .fetch_all(&st.pool)
    .await?;
    Ok(rows
        .iter()
        .map(|r| {
            let mut v = db::row_json(r);
            v["valor_multa"] = json!(valor_da_multa(&cfg.multa_tipo, cfg.multa_valor, r.get::<i64, _>("total")));
            v
        })
        .filter(|v| v["valor_multa"].as_i64().unwrap_or(0) > 0)
        .collect())
}

pub async fn multas(st: &AppState) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let cfg = config(&st.pool).await?;
    let feitas = db::query_json(
        &st.pool,
        "SELECT em.*, d.numero_doc AS propina, d.data_vencimento, md.numero_doc AS multa, md.valor_pendente AS multa_pendente, a.nome AS aluno, e.nome AS encarregado,
                u.nome AS utilizador
         FROM escola_multas em
         JOIN documentos d ON d.id = em.propina_documento_id
         LEFT JOIN documentos md ON md.id = em.multa_documento_id
         LEFT JOIN entidades e ON e.id = d.entidade_id
         LEFT JOIN avenca_emissoes x ON x.documento_id = d.id
         LEFT JOIN matriculas m ON m.avenca_id = x.avenca_id
         LEFT JOIN alunos a ON a.id = m.aluno_id
         LEFT JOIN utilizadores u ON u.id = em.utilizador_id
         ORDER BY em.em DESC LIMIT 500",
    )
    .await?;
    Ok(json!({
        "por_aplicar": por_aplicar(st).await?,
        "feitas": feitas,
        "config": { "dia_limite": cfg.dia_limite, "multa_tipo": cfg.multa_tipo, "multa_valor": cfg.multa_valor, "multa_carencia": cfg.multa_carencia,
                    "multa_automatica": cfg.multa_automatica },
    }))
}

#[derive(Deserialize, Default)]
pub struct AplicarIn {
    /// facturas de propina a multar (vazio = todas as que estão por aplicar)
    #[serde(default)]
    ids: Vec<i64>,
}

async fn aplicar(st: &AppState, ids: &[i64]) -> AppResult<(Vec<Value>, Vec<Value>)> {
    let s = st.exigir_perm(PERMISSAO)?;
    let lista = por_aplicar(st).await?;
    if lista.is_empty() {
        return Ok((Vec::new(), Vec::new()));
    }
    // o artigo da multa (isento, na família do ensino), criado na primeira; a ligação larga-se antes de facturar
    let artigo = {
        let mut c = st.pool.acquire().await?;
        escola::artigo_do_ensino(&mut c, ARTIGO_MULTA, "Multa por atraso no pagamento da propina", 0).await?
    };
    let mut feitas = Vec::new();
    let mut erros = Vec::new();
    for m in lista {
        let doc = m["documento_id"].as_i64().unwrap_or(0);
        if !ids.is_empty() && !ids.contains(&doc) {
            continue;
        }
        let valor = m["valor_multa"].as_i64().unwrap_or(0);
        // reserva a multa desta propina: um segundo pedido em paralelo não a factura outra vez
        let reservada = sqlx::query("INSERT OR IGNORE INTO escola_multas (propina_documento_id, estado, valor, utilizador_id) VALUES (?, 'APLICADA', ?, ?)")
            .bind(doc)
            .bind(valor)
            .bind(s.id)
            .execute(&st.pool)
            .await?;
        if reservada.rows_affected() == 0 {
            continue;
        }
        let descricao = format!(
            "Multa por atraso — propina {} ({}) — {}",
            m["mes"].as_str().unwrap_or(""),
            m["numero_doc"].as_str().unwrap_or(""),
            m["aluno"].as_str().unwrap_or("")
        );
        let pedido = json!({
            "tipo": "FT",
            "entidade_id": m["entidade_id"],
            "linhas": [{ "artigo_id": artigo, "descricao": descricao, "quantidade": 1, "preco_unitario": valor }],
            "observacoes": format!("{descricao}. Venceu a {}.", m["data_vencimento"].as_str().unwrap_or("")),
            "referencia": format!("Multa {}", m["numero_doc"].as_str().unwrap_or("")),
        });
        let resultado = match serde_json::from_value::<super::documentos::EmitirIn>(pedido) {
            Ok(p) => Box::pin(super::documentos::emitir(st, p)).await,
            Err(e) => Err(AppError::msg(format!("Pedido inválido: {e}"))),
        };
        match resultado {
            Ok(d) => {
                let id = d["documento"]["id"].as_i64();
                sqlx::query("UPDATE escola_multas SET multa_documento_id = ? WHERE propina_documento_id = ?").bind(id).bind(doc).execute(&st.pool).await?;
                sqlx::query("INSERT INTO escola_cobrancas (aluno_id, matricula_id, documento_id, tipo) VALUES (?, ?, ?, 'MULTA')")
                    .bind(m["aluno_id"].as_i64())
                    .bind(m["matricula_id"].as_i64())
                    .bind(id)
                    .execute(&st.pool)
                    .await?;
                feitas.push(json!({ "propina": m["numero_doc"], "multa": d["documento"]["numero_doc"], "valor": valor, "aluno": m["aluno"] }));
            }
            Err(e) => {
                sqlx::query("DELETE FROM escola_multas WHERE propina_documento_id = ? AND multa_documento_id IS NULL").bind(doc).execute(&st.pool).await?;
                erros.push(json!({ "propina": m["numero_doc"], "aluno": m["aluno"], "erro": e.to_string() }));
            }
        }
    }
    if !feitas.is_empty() {
        let mut c = st.pool.acquire().await?;
        auditar(&mut c, s.id, format!("{} multa(s) por atraso aplicada(s)", feitas.len())).await?;
    }
    Ok((feitas, erros))
}

pub async fn multas_aplicar(st: &AppState, i: AplicarIn) -> AppResult<Value> {
    let (feitas, erros) = aplicar(st, &i.ids).await?;
    Ok(json!({ "aplicadas": feitas, "erros": erros }))
}

/// As multas do dia, sozinhas: uma vez por dia, com a multa e a opção automática ligadas. Devolve quantas saíram.
pub(super) async fn multas_automaticas(st: &AppState) -> AppResult<i64> {
    let cfg = config(&st.pool).await?;
    let hoje = txt(hoje());
    if !cfg.multa_automatica || cfg.multa_valor <= 0.0 || cfg.multas_aplicadas_em.as_deref() == Some(hoje.as_str()) {
        return Ok(0);
    }
    // marca o dia antes: um erro numa multa não faz tentar outra vez em cada abertura (fica para amanhã, ou à mão)
    let marcado = sqlx::query("UPDATE escola_config SET multas_aplicadas_em = ? WHERE id = 1 AND COALESCE(multas_aplicadas_em, '') <> ?")
        .bind(&hoje)
        .bind(&hoje)
        .execute(&st.pool)
        .await?;
    if marcado.rows_affected() == 0 {
        return Ok(0);
    }
    let (feitas, erros) = aplicar(st, &[]).await?;
    for e in &erros {
        eprintln!("Escola: multa automática por aplicar ({e}).");
    }
    Ok(feitas.len() as i64)
}

#[derive(Deserialize)]
pub struct DispensarIn {
    documento_id: i64,
    motivo: String,
}

/// Dispensa a multa de uma propina (fica no registo, com o motivo). Uma multa já facturada anula-se com uma nota de
/// crédito, como qualquer factura.
pub async fn multa_dispensar(st: &AppState, i: DispensarIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let motivo = i.motivo.trim();
    if motivo.chars().count() < 3 {
        return Err(AppError::msg("Diga porque se dispensa a multa."));
    }
    let mut tx = db::transacao(&st.pool).await?;
    let ja: Option<(String, Option<String>)> = sqlx::query_as(
        "SELECT em.estado, md.numero_doc FROM escola_multas em LEFT JOIN documentos md ON md.id = em.multa_documento_id WHERE em.propina_documento_id = ?",
    )
    .bind(i.documento_id)
    .fetch_optional(&mut *tx)
    .await?;
    match ja {
        Some((estado, Some(n))) if estado == "APLICADA" => {
            return Err(AppError::msg(format!("Esta propina já tem a multa {n}: para a tirar, emita uma nota de crédito dessa factura.")));
        }
        Some((estado, _)) if estado == "DISPENSADA" => return Err(AppError::msg("A multa desta propina já está dispensada.")),
        Some(_) => return Err(AppError::msg("A multa desta propina está a ser facturada agora: tente daqui a pouco.")),
        None => {}
    }
    let propina: Option<String> = sqlx::query_scalar(
        "SELECT d.numero_doc FROM documentos d JOIN avenca_emissoes x ON x.documento_id = d.id JOIN matriculas m ON m.avenca_id = x.avenca_id WHERE d.id = ?",
    )
    .bind(i.documento_id)
    .fetch_optional(&mut *tx)
    .await?;
    let propina = propina.ok_or_else(|| AppError::msg("Essa factura não é de uma propina."))?;
    sqlx::query("INSERT INTO escola_multas (propina_documento_id, estado, motivo, utilizador_id) VALUES (?, 'DISPENSADA', ?, ?)")
        .bind(i.documento_id)
        .bind(motivo)
        .bind(s.id)
        .execute(&mut *tx)
        .await?;
    auditar(&mut tx, s.id, format!("Multa da propina {propina} dispensada: {motivo}")).await?;
    tx.commit().await?;
    Ok(Value::Null)
}

// ------------------------------------------------------------------ avisos aos encarregados

#[derive(Deserialize, Default)]
pub struct AnoIn {
    #[serde(default)]
    ano_lectivo_id: Option<i64>,
}

const AVISO_OMISSAO: &str = "Caro(a) {encarregado}, lembramos que estão por pagar {valor} de propinas ({meses}) de {alunos}. Se já pagou, ignore esta mensagem. Obrigado. {escola}";

/// O aviso de um encarregado, com as palavras trocadas pelos valores.
pub(super) fn texto_aviso(modelo: &str, encarregado: &str, alunos: &str, valor: i64, meses: i64, escola: &str) -> String {
    let modelo = if modelo.trim().is_empty() { AVISO_OMISSAO } else { modelo };
    modelo
        .replace("{encarregado}", encarregado)
        .replace("{alunos}", alunos)
        .replace("{valor}", &kz(valor))
        .replace("{meses}", &format!("{meses} {}", if meses == 1 { "mês" } else { "meses" }))
        .replace("{escola}", escola)
}

/// Kwanzas como se escrevem cá: «25 000,00 Kz».
pub(super) fn kz(centimos: i64) -> String {
    let inteiro = (centimos.abs() / 100).to_string();
    let mut grupos = Vec::new();
    let b = inteiro.as_bytes();
    let mut fim = b.len();
    while fim > 3 {
        grupos.push(&inteiro[fim - 3..fim]);
        fim -= 3;
    }
    grupos.push(&inteiro[..fim]);
    grupos.reverse();
    format!("{}{},{:02} Kz", if centimos < 0 { "-" } else { "" }, grupos.join(" "), centimos.abs() % 100)
}

/// Os encarregados com propinas vencidas (do ano pedido, ou do corrente), com o texto do aviso e a ligação do WhatsApp.
pub async fn avisos(st: &AppState, i: AnoIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let cfg = config(&st.pool).await?;
    let mut c = st.pool.acquire().await?;
    let Some(ano) = escola::ano_ou_corrente(&mut c, i.ano_lectivo_id).await? else { return Ok(json!([])) };
    let escola_nome: String = sqlx::query_scalar("SELECT COALESCE(NULLIF(designacao_comercial, ''), nome) FROM empresa WHERE id = 1").fetch_optional(&mut *c).await?.unwrap_or_default();
    drop(c);
    let (_, linhas) = escola::mapa(st, ano, None).await?;
    // por encarregado: os alunos, os meses e o valor vencidos
    let mut por: BTreeMap<i64, Aviso> = BTreeMap::new();
    for l in &linhas {
        let vencido = l["vencido"].as_i64().unwrap_or(0);
        if vencido <= 0 {
            continue;
        }
        let meses = l["celulas"].as_array().map(|cs| cs.iter().filter(|c| matches!(c["estado"].as_str(), Some("DIVIDA" | "PARCIAL"))).count() as i64).unwrap_or(0);
        let e = por.entry(l["entidade_id"].as_i64().unwrap_or(0)).or_insert_with(|| Aviso {
            nome: l["encarregado"].as_str().unwrap_or("").to_string(),
            telefone: l["telefone"].as_str().map(str::to_string),
            email: l["email"].as_str().map(str::to_string),
            ..Default::default()
        });
        e.alunos.push(l["nome"].as_str().unwrap_or("").to_string());
        e.valor += vencido;
        e.meses += meses;
    }
    let lista: Vec<Value> = por
        .into_iter()
        .map(|(id, a)| {
            let nomes = a.alunos.join(", ");
            let texto = texto_aviso(&cfg.aviso_mensagem, &a.nome, &nomes, a.valor, a.meses, &escola_nome);
            let numero = a.telefone.as_deref().and_then(super::partilha::telefone_whatsapp);
            let url = numero.as_ref().map(|n| format!("https://wa.me/{n}?text={}", super::partilha::url_codificar(&texto)));
            json!({ "entidade_id": id, "encarregado": a.nome, "telefone": a.telefone, "email": a.email, "alunos": a.alunos, "valor": a.valor, "meses": a.meses,
                    "mensagem": texto, "whatsapp": url })
        })
        .collect();
    Ok(Value::Array(lista))
}

/// O que se junta de cada encarregado para o aviso.
#[derive(Default)]
struct Aviso {
    nome: String,
    telefone: Option<String>,
    email: Option<String>,
    alunos: Vec<String>,
    valor: i64,
    meses: i64,
}

/// As contas de uma turma no mapa de cobrança do mês.
#[derive(Default)]
struct Soma {
    alunos: i64,
    facturas: i64,
    facturado: i64,
    recebido: i64,
    divida: i64,
    bolsas: i64,
}

fn percentagem(parte: i64, todo: i64) -> f64 {
    if todo > 0 {
        (parte as f64 * 1000.0 / todo as f64).round() / 10.0
    } else {
        0.0
    }
}

#[derive(Deserialize)]
pub struct AvisoEmailIn {
    entidade_id: i64,
    #[serde(default)]
    ano_lectivo_id: Option<i64>,
}

/// Manda o aviso por email ao encarregado, pelo servidor de email da empresa.
pub async fn aviso_email(st: &AppState, i: AvisoEmailIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let lista = avisos(st, AnoIn { ano_lectivo_id: i.ano_lectivo_id }).await?;
    let aviso = lista.as_array().and_then(|l| l.iter().find(|a| a["entidade_id"].as_i64() == Some(i.entidade_id))).cloned();
    let aviso = aviso.ok_or_else(|| AppError::msg("Este encarregado já não tem propinas vencidas."))?;
    let email = aviso["email"].as_str().map(str::trim).filter(|e| crate::smtp::email_valido(e)).ok_or_else(|| AppError::msg("Este encarregado não tem um email válido na ficha."))?;
    let (srv, copia) = super::partilha::servidor(st).await?;
    let texto = aviso["mensagem"].as_str().unwrap_or("").to_string();
    let m = crate::smtp::Mensagem { para: vec![email.to_string()], bcc: copia, assunto: "Propinas por pagar".into(), texto, html: None, anexos: vec![] };
    super::partilha::enviar(srv, m).await?;
    let mut c = st.pool.acquire().await?;
    auditar(&mut c, s.id, format!("Aviso de propinas por email a {}", aviso["encarregado"].as_str().unwrap_or(""))).await?;
    Ok(json!({ "enviado": email }))
}

// ------------------------------------------------------------------ mapa de cobrança do mês

#[derive(Deserialize)]
pub struct CobrancaIn {
    #[serde(default)]
    ano_lectivo_id: Option<i64>,
    /// AAAA-MM (vazio = este mês)
    #[serde(default)]
    mes: Option<String>,
}

/// O mapa de cobrança de um mês, por turma: alunos, propinas facturadas, recebido, em dívida e a percentagem cobrada.
pub async fn cobranca(st: &AppState, i: CobrancaIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let mut c = st.pool.acquire().await?;
    let Some(ano) = escola::ano_ou_corrente(&mut c, i.ano_lectivo_id).await? else { return Ok(json!({ "turmas": [] })) };
    drop(c);
    let mes = match escola::limpo(&i.mes) {
        Some(m) => txt(escola::mes(m)?)[..7].to_string(),
        None => txt(hoje())[..7].to_string(),
    };
    let (_, linhas) = escola::mapa(st, ano, None).await?;
    // pela ordem do mapa de propinas (a 4.ª antes da 10.ª), e não pela alfabética
    let mut turmas: Vec<(String, Soma)> = Vec::new();
    for l in &linhas {
        let do_mes = l["celulas"].as_array().and_then(|cs| cs.iter().find(|c| c["mes"] == mes.as_str())).cloned();
        let facturada = do_mes.as_ref().is_some_and(|c| !c["documento_id"].is_null());
        if l["estado"] != "ACTIVA" && !facturada {
            continue;
        }
        let turma = l["turma"].as_str().unwrap_or("");
        let k = turmas.iter().position(|(n, _)| n == turma).unwrap_or_else(|| {
            turmas.push((turma.to_string(), Soma::default()));
            turmas.len() - 1
        });
        let t = &mut turmas[k].1;
        if l["estado"] == "ACTIVA" {
            t.alunos += 1;
        }
        if let Some(cel) = do_mes {
            match cel["estado"].as_str() {
                Some("PAGA" | "PARCIAL" | "DIVIDA") => {
                    let total = cel["total"].as_i64().unwrap_or(0);
                    let pendente = cel["pendente"].as_i64().unwrap_or(0);
                    t.facturas += 1;
                    t.facturado += total;
                    t.recebido += total - pendente;
                    t.divida += pendente;
                }
                Some("BOLSA") => t.bolsas += 1,
                _ => {}
            }
        }
    }
    let lista: Vec<Value> = turmas
        .iter()
        .map(|(turma, s)| {
            let pct = percentagem(s.recebido, s.facturado);
            json!({ "turma": turma, "alunos": s.alunos, "facturas": s.facturas, "facturado": s.facturado, "recebido": s.recebido, "em_divida": s.divida,
                    "bolsas": s.bolsas, "cobrado_pct": pct })
        })
        .collect();
    let soma = |k: &str| lista.iter().map(|t| t[k].as_i64().unwrap_or(0)).sum::<i64>();
    let (facturado, recebido) = (soma("facturado"), soma("recebido"));
    let pct = percentagem(recebido, facturado);
    // os emolumentos e as multas facturados nesse mês
    let extras = sqlx::query(
        "SELECT c.tipo, COUNT(*) AS facturas, COALESCE(SUM(d.total), 0) AS total, COALESCE(SUM(d.total - d.valor_pendente), 0) AS recebido
         FROM escola_cobrancas c JOIN documentos d ON d.id = c.documento_id
         WHERE d.estado = 'N' AND substr(d.data_emissao, 1, 7) = ? GROUP BY c.tipo",
    )
    .bind(&mes)
    .fetch_all(&st.pool)
    .await?;
    Ok(json!({
        "ano_lectivo_id": ano, "mes": mes, "turmas": lista, "extras": db::rows_json(&extras),
        "totais": { "alunos": soma("alunos"), "facturas": soma("facturas"), "facturado": facturado, "recebido": recebido, "em_divida": soma("em_divida"),
                    "bolsas": soma("bolsas"), "cobrado_pct": pct },
    }))
}

// ------------------------------------------------------------------ emolumentos fora da matrícula

#[derive(Deserialize)]
pub struct EmolumentosIn {
    aluno_id: i64,
    linhas: Vec<escola::EmolumentoIn>,
}

/// Factura emolumentos a um aluno fora da matrícula (uma declaração, um exame, o fardamento…), ao encarregado dele.
pub async fn emolumentos_facturar(st: &AppState, i: EmolumentosIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    if i.linhas.is_empty() {
        return Err(AppError::msg("Escolha os emolumentos a facturar."));
    }
    let r = sqlx::query(
        "SELECT a.nome, a.encarregado_id, (SELECT m.id FROM matriculas m WHERE m.aluno_id = a.id AND m.estado = 'ACTIVA' ORDER BY m.id DESC LIMIT 1) AS matricula_id
         FROM alunos a WHERE a.id = ?",
    )
    .bind(i.aluno_id)
    .fetch_optional(&st.pool)
    .await?
    .ok_or(AppError::NaoEncontrado)?;
    let encarregado: Option<i64> = r.get("encarregado_id");
    let encarregado = encarregado.ok_or_else(|| AppError::msg("Indique primeiro o encarregado de educação do aluno (quem paga), no processo."))?;
    let nome: String = r.get("nome");
    escola::facturar_emolumentos(st, i.aluno_id, r.get("matricula_id"), encarregado, &i.linhas, &format!("Emolumentos — {nome}")).await
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn valor_das_multas() {
        assert_eq!(valor_da_multa("PERCENTAGEM", 10.0, 2_500_000), 250_000);
        assert_eq!(valor_da_multa("PERCENTAGEM", 7.5, 1_999_999), 150_000);
        assert_eq!(valor_da_multa("VALOR", 300_000.0, 2_500_000), 300_000);
        assert_eq!(valor_da_multa("PERCENTAGEM", 0.0, 2_500_000), 0);
    }

    #[test]
    fn kwanzas_e_avisos() {
        assert_eq!(kz(2_500_000), "25 000,00 Kz");
        assert_eq!(kz(150), "1,50 Kz");
        assert_eq!(kz(123_456_789), "1 234 567,89 Kz");
        let t = texto_aviso("", "Maria", "Ana e Rui", 5_000_000, 2, "Colégio Kianda");
        assert!(t.contains("Maria") && t.contains("50 000,00 Kz") && t.contains("2 meses") && t.contains("Ana e Rui") && t.ends_with("Colégio Kianda"), "{t}");
        assert_eq!(texto_aviso("{encarregado}: {meses}", "João", "", 0, 1, ""), "João: 1 mês");
    }
}
