// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! O portal dos encarregados de educação: no browser (telemóvel ou computador), o encarregado vê as propinas, as
//! facturas e os recibos, as notas, as faltas e o horário dos seus educandos.
//!
//! **Onde está.** No computador servidor da escola (Configurações → Rede, modo servidor), em `http://IP:7799/portal` na
//! rede da escola, e pela Internet no endereço próprio do KanGest (o túnel da Cloudflare, `acesso_web.rs`). É o
//! próprio KanGest da escola que o serve: os dados não saem do computador da escola, e cada escola que compra o
//! KanGest tem o seu portal. Liga-se em Escola → Configuração.
//!
//! **Como se entra.** Com o código do encarregado («E-0042») e um PIN de 6 algarismos, dados pela secretaria (que os
//! pode mandar por WhatsApp). O PIN guarda-se só como resumo (Argon2). Cinco PIN errados bloqueiam o código 15 minutos,
//! e cada endereço tem um limite de tentativas. A sessão vive só na memória do servidor, 2 horas desde o último uso.
//!
//! **O que se vê.** Só o que é do encarregado da sessão: os alunos de que é encarregado, as facturas e os recibos dele.
//! Nada se grava pelo portal.

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use argon2::password_hash::rand_core::{OsRng, RngCore};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::Row;

use super::escola::{self, auditar, config, hoje, txt, PERMISSAO};
use crate::db;
use crate::error::{AppError, AppResult};
use crate::state::AppState;

pub(super) const METODOS: &[&str] = &["portalEstado", "portalAcessos", "portalAcessoCriar", "portalAcessoActivo"];

pub(super) async fn despachar(st: &AppState, metodo: &str, params: Value) -> AppResult<Value> {
    use super::p;
    match metodo {
        "portalEstado" => portal_estado(st).await,
        "portalAcessos" => portal_acessos(st, p(params)?).await,
        "portalAcessoCriar" => portal_acesso_criar(st, p(params)?).await,
        "portalAcessoActivo" => portal_acesso_activo(st, p(params)?).await,
        _ => Err(AppError::msg(format!("Método desconhecido: escola.{metodo}"))),
    }
}

// ------------------------------------------------------------------ na secretaria: os acessos

pub async fn portal_estado(st: &AppState) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let cfg = config(&st.pool).await?;
    let acessos: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM portal_acessos WHERE ativo = 1").fetch_one(&st.pool).await?;
    let rede = crate::rede::config();
    Ok(json!({
        "activo": cfg.portal_activo,
        "texto": cfg.portal_texto,
        "acessos": acessos,
        // o portal está no servidor de rede deste computador: sem o modo servidor, ninguém o abre
        "servidor": rede.modo == "servidor",
        "porta": rede.porta,
        "caminho": "/portal",
    }))
}

#[derive(Deserialize, Default)]
pub struct AcessosIn {
    #[serde(default)]
    q: Option<String>,
}

/// Os encarregados com alunos activos, e o acesso ao portal de cada um.
pub async fn portal_acessos(st: &AppState, i: AcessosIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let q = escola::limpo(&i.q).map(str::to_string);
    let rows = sqlx::query(
        "SELECT e.id AS encarregado_id, e.nome, e.telefone, e.email, group_concat(a.nome, ', ') AS alunos,
                p.codigo, p.ativo, p.ultimo_acesso, p.criado_em, p.bloqueado_ate
         FROM entidades e JOIN alunos a ON a.encarregado_id = e.id AND a.estado = 'ACTIVO'
         LEFT JOIN portal_acessos p ON p.encarregado_id = e.id
         WHERE (?1 IS NULL OR e.nome LIKE '%' || ?1 || '%' OR a.nome LIKE '%' || ?1 || '%' OR p.codigo = upper(?1))
         GROUP BY e.id ORDER BY e.nome COLLATE NOCASE LIMIT 1000",
    )
    .bind(q)
    .fetch_all(&st.pool)
    .await?;
    Ok(db::rows_json(&rows))
}

#[derive(Deserialize)]
pub struct EncarregadoIn {
    encarregado_id: i64,
}

/// O código de um encarregado: «E-» e o número do cliente (com 4 algarismos, pelo menos).
pub(super) fn codigo_de(encarregado: i64) -> String {
    format!("E-{encarregado:04}")
}

/// Um PIN novo de 6 algarismos (do gerador do sistema operativo).
fn pin_novo() -> String {
    format!("{:06}", OsRng.next_u32() % 1_000_000)
}

/// Dá (ou renova) o acesso de um encarregado: o código e um PIN novo, mostrado uma só vez, e o texto para lho mandar.
pub async fn portal_acesso_criar(st: &AppState, i: EncarregadoIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let e = sqlx::query("SELECT nome, telefone FROM entidades WHERE id = ? AND id <> 1").bind(i.encarregado_id).fetch_optional(&st.pool).await?.ok_or(AppError::NaoEncontrado)?;
    let tem_alunos: Option<i64> = sqlx::query_scalar("SELECT id FROM alunos WHERE encarregado_id = ? LIMIT 1").bind(i.encarregado_id).fetch_optional(&st.pool).await?;
    if tem_alunos.is_none() {
        return Err(AppError::msg("Este cliente não é encarregado de nenhum aluno."));
    }
    let codigo = codigo_de(i.encarregado_id);
    let pin = pin_novo();
    let resumo = super::auth::hash_senha(&pin)?;
    let mut tx = db::transacao(&st.pool).await?;
    sqlx::query(
        "INSERT INTO portal_acessos (encarregado_id, codigo, pin_resumo) VALUES (?, ?, ?)
         ON CONFLICT(encarregado_id) DO UPDATE SET pin_resumo = excluded.pin_resumo, ativo = 1, tentativas = 0, bloqueado_ate = NULL",
    )
    .bind(i.encarregado_id)
    .bind(&codigo)
    .bind(&resumo)
    .execute(&mut *tx)
    .await?;
    let nome: String = e.get("nome");
    auditar(&mut tx, s.id, format!("Portal dos encarregados: acesso de {nome} ({codigo}) com PIN novo")).await?;
    tx.commit().await?;
    // o PIN sai daqui uma vez: na base só fica o resumo
    sessoes().lock().unwrap().retain(|_, v| v.encarregado != i.encarregado_id);
    let escola_nome: String = sqlx::query_scalar("SELECT COALESCE(NULLIF(designacao_comercial, ''), nome) FROM empresa WHERE id = 1").fetch_optional(&st.pool).await?.unwrap_or_default();
    let texto = format!("{escola_nome}: o seu acesso ao portal dos encarregados. Código: {codigo}. PIN: {pin}. Guarde o PIN e não o partilhe.");
    let telefone: Option<String> = e.get("telefone");
    let whatsapp = telefone.as_deref().and_then(super::partilha::telefone_whatsapp).map(|n| format!("https://wa.me/{n}?text={}", super::partilha::url_codificar(&texto)));
    Ok(json!({ "codigo": codigo, "pin": pin, "mensagem": texto, "whatsapp": whatsapp }))
}

#[derive(Deserialize)]
pub struct ActivoIn {
    encarregado_id: i64,
    #[serde(deserialize_with = "super::bool_flexivel")]
    ativo: Option<bool>,
}

pub async fn portal_acesso_activo(st: &AppState, i: ActivoIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let ativo = i.ativo.unwrap_or(false);
    let mut tx = db::transacao(&st.pool).await?;
    let n = sqlx::query("UPDATE portal_acessos SET ativo = ?, tentativas = 0, bloqueado_ate = NULL WHERE encarregado_id = ?").bind(ativo as i64).bind(i.encarregado_id).execute(&mut *tx).await?.rows_affected();
    if n == 0 {
        return Err(AppError::msg("Este encarregado ainda não tem acesso ao portal: crie-o primeiro."));
    }
    auditar(&mut tx, s.id, format!("Portal dos encarregados: acesso {} {}", codigo_de(i.encarregado_id), if ativo { "reactivado" } else { "desligado" })).await?;
    tx.commit().await?;
    if !ativo {
        sessoes().lock().unwrap().retain(|_, v| v.encarregado != i.encarregado_id);
    }
    Ok(Value::Null)
}

// ------------------------------------------------------------------ as sessões e os limites (só em memória)

const SESSAO_DURA: Duration = Duration::from_secs(2 * 3600);
const ERROS_POR_CODIGO: i64 = 5;
const BLOQUEIO_MINUTOS: i64 = 15;
const ERROS_POR_ENDERECO: u32 = 20;
const JANELA_ENDERECO: Duration = Duration::from_secs(15 * 60);

#[derive(Clone)]
struct SessaoPortal {
    encarregado: i64,
    ultimo: Instant,
}

fn sessoes() -> &'static Mutex<HashMap<String, SessaoPortal>> {
    static S: OnceLock<Mutex<HashMap<String, SessaoPortal>>> = OnceLock::new();
    S.get_or_init(Default::default)
}

/// Tentativas falhadas por endereço (todas as contas): (quantas, desde quando).
fn erros_por_endereco() -> &'static Mutex<HashMap<String, (u32, Instant)>> {
    static E: OnceLock<Mutex<HashMap<String, (u32, Instant)>>> = OnceLock::new();
    E.get_or_init(Default::default)
}

fn endereco_bloqueado(endereco: &str) -> bool {
    let mut m = erros_por_endereco().lock().unwrap();
    m.retain(|_, (_, desde)| desde.elapsed() < JANELA_ENDERECO);
    m.get(endereco).is_some_and(|(n, _)| *n >= ERROS_POR_ENDERECO)
}

fn endereco_errou(endereco: &str) {
    let mut m = erros_por_endereco().lock().unwrap();
    let e = m.entry(endereco.to_string()).or_insert((0, Instant::now()));
    e.0 += 1;
}

fn token_novo() -> String {
    let mut b = [0u8; 32];
    OsRng.fill_bytes(&mut b);
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// O encarregado da sessão (e a sessão renovada), ou nada se o token não vale.
fn sessao_de(token: &str) -> Option<i64> {
    let mut m = sessoes().lock().unwrap();
    m.retain(|_, s| s.ultimo.elapsed() < SESSAO_DURA);
    let s = m.get_mut(token)?;
    s.ultimo = Instant::now();
    Some(s.encarregado)
}

// ------------------------------------------------------------------ no browser: a página e a API

const HTML: &str = include_str!("portal/portal.html");
const JS: &str = include_str!("portal/portal.js");
const CSS: &str = include_str!("portal/portal.css");

/// Um ficheiro da página do portal, ou nada se o caminho não é do portal.
pub(crate) fn ficheiro(caminho: &str) -> Option<(&'static str, &'static str)> {
    match caminho.split('?').next().unwrap_or("") {
        "/portal" | "/portal/" | "/portal/index.html" => Some((HTML, "text/html; charset=utf-8")),
        "/portal/portal.js" => Some((JS, "text/javascript; charset=utf-8")),
        "/portal/portal.css" => Some((CSS, "text/css; charset=utf-8")),
        _ => None,
    }
}

/// A resposta HTTP inteira a um GET do portal (com a política de segurança das páginas do servidor).
pub(crate) fn resposta_pagina(caminho: &str, cabeca: bool) -> Vec<u8> {
    let (corpo, tipo, estado) = match ficheiro(caminho) {
        Some((c, t)) => (c, t, "200 OK"),
        None => ("<!doctype html><meta charset=\"utf-8\"><title>Portal</title><p>Não encontrado.</p>", "text/html; charset=utf-8", "404 Not Found"),
    };
    let mut r = format!(
        "HTTP/1.1 {estado}\r\nContent-Type: {tipo}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nContent-Security-Policy: {}\r\n\
X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nX-Frame-Options: DENY\r\nConnection: close\r\n\r\n",
        corpo.len(),
        crate::web::CSP
    )
    .into_bytes();
    if !cabeca {
        r.extend_from_slice(corpo.as_bytes());
    }
    r
}

/// A resposta HTTP a um pedido à API do portal (JSON).
pub(crate) fn resposta_api(estado: u16, v: &Value) -> Vec<u8> {
    let texto = v.to_string();
    let linha = match estado {
        200 => "200 OK",
        401 => "401 Unauthorized",
        403 => "403 Forbidden",
        404 => "404 Not Found",
        429 => "429 Too Many Requests",
        500 => "500 Internal Server Error",
        _ => "400 Bad Request",
    };
    format!(
        "HTTP/1.1 {linha}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n{texto}",
        texto.len()
    )
    .into_bytes()
}

/// O portal está ligado (modo escola e a opção da configuração)?
async fn ligado(st: &AppState) -> AppResult<bool> {
    if super::modos::modo(&st.pool).await? != "escola" {
        return Ok(false);
    }
    Ok(config(&st.pool).await?.portal_activo)
}

/// Um pedido à API do portal: `entrar`, `dados` ou `sair`. Devolve o estado HTTP e o corpo.
pub(crate) async fn api(st: &AppState, caminho: &str, corpo: &str, endereco: &str) -> (u16, Value) {
    match api_interna(st, caminho, corpo, endereco).await {
        Ok(v) => (200, v),
        Err((estado, mensagem)) => (estado, json!({ "erro": mensagem })),
    }
}

type Falha = (u16, String);

fn falha(estado: u16, m: &str) -> Falha {
    (estado, m.to_string())
}

fn interna(e: AppError) -> Falha {
    eprintln!("Portal dos encarregados: {e}");
    (500, "O portal teve um problema. Tente daqui a pouco.".to_string())
}

async fn api_interna(st: &AppState, caminho: &str, corpo: &str, endereco: &str) -> Result<Value, Falha> {
    if !ligado(st).await.map_err(interna)? {
        return Err(falha(404, "O portal dos encarregados não está ligado nesta escola."));
    }
    let v: Value = serde_json::from_str(corpo).map_err(|_| falha(400, "Pedido inválido."))?;
    match caminho {
        "/portal/api/entrar" => entrar(st, &v, endereco).await,
        "/portal/api/dados" => {
            let encarregado = sessao_de(v["token"].as_str().unwrap_or("")).ok_or_else(|| falha(401, "A sessão acabou: entre outra vez."))?;
            dados(st, encarregado).await.map_err(interna)
        }
        "/portal/api/sair" => {
            sessoes().lock().unwrap().remove(v["token"].as_str().unwrap_or(""));
            Ok(json!({ "ok": true }))
        }
        _ => Err(falha(404, "Pedido desconhecido.")),
    }
}

async fn entrar(st: &AppState, v: &Value, endereco: &str) -> Result<Value, Falha> {
    if endereco_bloqueado(endereco) {
        return Err(falha(429, "Demasiadas tentativas a partir deste aparelho. Aguarde 15 minutos."));
    }
    let codigo = v["codigo"].as_str().unwrap_or("").trim().to_uppercase().replace(' ', "");
    let pin: String = v["pin"].as_str().unwrap_or("").chars().filter(char::is_ascii_digit).collect();
    if codigo.is_empty() || pin.len() != 6 {
        return Err(falha(400, "Escreva o código do encarregado e o PIN de 6 algarismos."));
    }
    let r = sqlx::query("SELECT encarregado_id, pin_resumo, ativo, tentativas, bloqueado_ate FROM portal_acessos WHERE codigo = ?")
        .bind(&codigo)
        .fetch_optional(&st.pool)
        .await
        .map_err(|e| interna(e.into()))?;
    let agora = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    let Some(r) = r else {
        endereco_errou(endereco);
        return Err(falha(401, "Código ou PIN errados."));
    };
    let encarregado: i64 = r.get("encarregado_id");
    if r.get::<i64, _>("ativo") == 0 {
        return Err(falha(403, "Este acesso está desligado. Fale com a secretaria da escola."));
    }
    if r.get::<Option<String>, _>("bloqueado_ate").is_some_and(|b| b > agora) {
        return Err(falha(429, "Este código ficou bloqueado depois de várias tentativas. Tente daqui a 15 minutos ou peça um PIN novo à secretaria."));
    }
    let resumo: String = r.get("pin_resumo");
    // o Argon2 é lento de propósito: fora do fio do servidor assíncrono
    let confere = tokio::task::spawn_blocking(move || super::auth::senha_confere(&pin, &resumo)).await.unwrap_or(false);
    if !confere {
        endereco_errou(endereco);
        let tentativas = r.get::<i64, _>("tentativas") + 1;
        let bloqueio = (tentativas >= ERROS_POR_CODIGO)
            .then(|| (chrono::Local::now() + chrono::Duration::minutes(BLOQUEIO_MINUTOS)).format("%Y-%m-%d %H:%M:%S").to_string());
        sqlx::query("UPDATE portal_acessos SET tentativas = ?, bloqueado_ate = ? WHERE encarregado_id = ?")
            .bind(if bloqueio.is_some() { 0 } else { tentativas })
            .bind(&bloqueio)
            .bind(encarregado)
            .execute(&st.pool)
            .await
            .map_err(|e| interna(e.into()))?;
        return Err(falha(401, "Código ou PIN errados."));
    }
    sqlx::query("UPDATE portal_acessos SET tentativas = 0, bloqueado_ate = NULL, ultimo_acesso = ? WHERE encarregado_id = ?")
        .bind(&agora)
        .bind(encarregado)
        .execute(&st.pool)
        .await
        .map_err(|e| interna(e.into()))?;
    let token = token_novo();
    sessoes().lock().unwrap().insert(token.clone(), SessaoPortal { encarregado, ultimo: Instant::now() });
    Ok(json!({ "token": token }))
}

/// Tudo o que o encarregado vê: a escola, os seus alunos (com as propinas, as notas, as faltas e o horário) e as suas
/// facturas e recibos.
pub(super) async fn dados(st: &AppState, encarregado: i64) -> AppResult<Value> {
    let cfg = config(&st.pool).await?;
    let empresa = sqlx::query("SELECT COALESCE(NULLIF(designacao_comercial, ''), nome) AS nome, telefone, email, endereco, localidade FROM empresa WHERE id = 1").fetch_optional(&st.pool).await?;
    let e = sqlx::query("SELECT nome FROM entidades WHERE id = ?").bind(encarregado).fetch_one(&st.pool).await?;
    // os alunos de que é encarregado, com a matrícula mais recente
    let alunos = sqlx::query(
        "SELECT a.id, a.processo, a.nome, a.estado,
                (SELECT m.id FROM matriculas m JOIN anos_lectivos y ON y.id = m.ano_lectivo_id WHERE m.aluno_id = a.id AND m.estado = 'ACTIVA' ORDER BY y.inicio DESC LIMIT 1) AS matricula_id
         FROM alunos a WHERE a.encarregado_id = ? ORDER BY a.nome",
    )
    .bind(encarregado)
    .fetch_all(&st.pool)
    .await?;
    let mut lista = Vec::new();
    for a in &alunos {
        let aluno_id: i64 = a.get("id");
        let mut v = json!({ "nome": a.get::<String, _>("nome"), "processo": a.get::<String, _>("processo"), "estado": a.get::<String, _>("estado") });
        if let Some(m) = a.get::<Option<i64>, _>("matricula_id") {
            let t = sqlx::query("SELECT m.turma_id, m.ano_lectivo_id, t.classe || ' ' || t.turma AS turma, t.turno, y.designacao FROM matriculas m JOIN turmas t ON t.id = m.turma_id JOIN anos_lectivos y ON y.id = m.ano_lectivo_id WHERE m.id = ?")
                .bind(m)
                .fetch_one(&st.pool)
                .await?;
            let (turma, ano): (i64, i64) = (t.get("turma_id"), t.get("ano_lectivo_id"));
            v["turma"] = json!(t.get::<String, _>("turma"));
            v["turno"] = json!(t.get::<String, _>("turno"));
            v["ano"] = json!(t.get::<String, _>("designacao"));
            let (meses, linhas) = escola::mapa(st, ano, Some(turma)).await?;
            if let Some(l) = linhas.into_iter().find(|l| l["aluno_id"].as_i64() == Some(aluno_id)) {
                v["propinas"] = json!({ "meses": meses, "celulas": l["celulas"], "em_divida": l["em_divida"], "vencido": l["vencido"], "valor_mes": l["valor_mes"] });
            }
            v["boletim"] = Box::pin(super::escola_pedagogica::boletim_de(st, m, turma)).await?;
            v["horario"] = db::rows_json(
                &sqlx::query(
                    "SELECT h.dia, h.inicio, h.fim, d.nome AS disciplina, f.nome AS professor, h.sala FROM horarios h JOIN disciplinas d ON d.id = h.disciplina_id
                     LEFT JOIN funcionarios f ON f.id = h.professor_id WHERE h.turma_id = ? ORDER BY h.dia, h.inicio",
                )
                .bind(turma)
                .fetch_all(&st.pool)
                .await?,
            );
            v["faltas_recentes"] = db::rows_json(
                &sqlx::query(
                    "SELECT f.data, f.tipo, d.nome AS disciplina FROM faltas f LEFT JOIN disciplinas d ON d.id = f.disciplina_id WHERE f.matricula_id = ? ORDER BY f.data DESC LIMIT 30",
                )
                .bind(m)
                .fetch_all(&st.pool)
                .await?,
            );
        }
        lista.push(v);
    }
    // as facturas e os recibos do encarregado (os 60 mais recentes)
    let documentos = sqlx::query(
        "SELECT tipo_codigo AS tipo, numero_doc, data_emissao, data_vencimento, total, valor_pendente, estado FROM documentos
         WHERE entidade_id = ? AND tipo_codigo IN ('FT', 'FR', 'RC', 'NC') AND estado <> 'A' ORDER BY data_hora DESC LIMIT 60",
    )
    .bind(encarregado)
    .fetch_all(&st.pool)
    .await?;
    let divida: Option<i64> = sqlx::query_scalar("SELECT SUM(valor_pendente) FROM documentos WHERE entidade_id = ? AND estado = 'N' AND valor_pendente > 0").bind(encarregado).fetch_one(&st.pool).await?;
    Ok(json!({
        "escola": empresa.map(|x| db::row_json(&x)).unwrap_or(Value::Null),
        "texto": cfg.portal_texto,
        "encarregado": e.get::<String, _>("nome"),
        "alunos": lista,
        "documentos": db::rows_json(&documentos),
        "em_divida": divida.unwrap_or(0),
        "hoje": txt(hoje()),
    }))
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn codigos_pins_e_paginas() {
        assert_eq!(codigo_de(42), "E-0042");
        assert_eq!(codigo_de(123_456), "E-123456");
        let p = pin_novo();
        assert!(p.len() == 6 && p.chars().all(|c| c.is_ascii_digit()));
        assert_ne!(token_novo(), token_novo());
        assert!(ficheiro("/portal").is_some_and(|(_, t)| t.starts_with("text/html")));
        assert!(ficheiro("/portal/portal.js?v=2").is_some_and(|(_, t)| t.starts_with("text/javascript")));
        assert!(ficheiro("/portal/../segredo").is_none());
        let r = String::from_utf8(resposta_pagina("/portal", false)).unwrap();
        assert!(r.starts_with("HTTP/1.1 200 OK") && r.contains("Content-Security-Policy") && r.contains("X-Frame-Options: DENY"));
        assert!(String::from_utf8(resposta_pagina("/portal/x", true)).unwrap().starts_with("HTTP/1.1 404"));
    }

    #[test]
    fn bloqueio_por_endereco() {
        let e = format!("teste-{}", std::process::id());
        for _ in 0..ERROS_POR_ENDERECO {
            assert!(!endereco_bloqueado(&e));
            endereco_errou(&e);
        }
        assert!(endereco_bloqueado(&e));
    }
}
