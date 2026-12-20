// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! As pessoas no KanGest com a conta do site (Livraria → Loja online; docs/LOJA-ONLINE.md).
//!
//! Para alterar uma encomenda a partir do KanGest, cada pessoa entra com a **sua** conta do site: o email, a senha e o
//! código MFA, se o tiver. Cada alteração vai com a sessão dela, pelos mesmos caminhos do painel do site, com as
//! permissões dela e os avisos ao cliente:
//! - confirmar, pelo PostgREST (com a RLS);
//! - os passos da entrega, o «entregue» com o pagamento recebido e o cancelamento, por `POST /delivery-event`.
//!
//! A sessão é de cada utilizador deste KanGest e **vive só em memória** (KANGEST ONE, fase A): nenhum token do site se
//! grava no disco. Morre quando o programa fecha, também à força, e ao abrir outra vez é preciso entrar de novo. Renova-se
//! sozinha e acaba ao fim de 12 horas (um turno), ao sair ou ao desligar a ligação. Sem Internet, a alteração fica em `loja_comandos`, em
//! nome de quem a fez, e sai quando a ligação voltar (o ciclo de mod.rs chama `enviar_comandos`).

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::Duration;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::SqlitePool;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Quanto dura uma sessão do site no KanGest: um turno.
pub const TURNO: i64 = 12 * 3600;

/// As alterações que se podem pedir e o estado da entrega de cada uma (o mesmo do painel; «pronta» é o `shipped` de
/// uma encomenda de levantamento, como o site a mostra ao cliente). `confirmar` vai pelo PostgREST.
pub fn estado_da_entrega(accao: &str) -> Option<&'static str> {
    match accao {
        "preparar" => Some("preparing"),
        "pronta" | "enviada" => Some("shipped"),
        "entregue" => Some("delivered"),
        "cancelar" => Some("cancelled"),
        _ => None,
    }
}

pub fn accao_valida(accao: &str) -> bool {
    accao == "confirmar" || estado_da_entrega(accao).is_some()
}

/// O id de uma encomenda do site só tem letras e algarismos: vai num endereço do PostgREST.
pub fn id_valido(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub fn turno_acabou(entrou_em: i64, agora: i64) -> bool {
    agora - entrou_em > TURNO
}

/// O nível de autenticação (`aal1`, `aal2`) que vem no token do Supabase.
pub fn aal(token: &str) -> String {
    token
        .split('.')
        .nth(1)
        .and_then(|p| URL_SAFE_NO_PAD.decode(p.trim_end_matches('=')).ok())
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .and_then(|v| v["aal"].as_str().map(str::to_string))
        .unwrap_or_default()
}

/// A mensagem do Supabase Auth ou do site, em português para os casos mais comuns.
pub fn mensagem(v: &Value, estado: u16) -> String {
    let m = ["error_description", "msg", "message", "error"].iter().find_map(|k| v[*k].as_str()).unwrap_or_default().to_string();
    let baixo = m.to_ascii_lowercase();
    if baixo.contains("invalid login credentials") {
        "Email ou senha errados.".into()
    } else if baixo.contains("email not confirmed") {
        "Confirme primeiro o email da conta do site.".into()
    } else if baixo.contains("invalid totp") || baixo.contains("invalid mfa") || (baixo.contains("code") && baixo.contains("invalid")) {
        "Código errado ou fora de tempo: use o código que a aplicação mostra agora.".into()
    } else if baixo.contains("captcha") || v["error_code"].as_str() == Some("captcha_failed") {
        // o captcha do Auth do site (análise de 30/11): a entrada com a senha precisa do «não sou um robô», que só o
        // browser mostra. O Google e a sessão do site não passam por ele.
        "O site pede agora a confirmação «não sou um robô» para entrar com a senha, e o KanGest não a consegue mostrar. No ecrã de entrada, use «Entrar com a sessão do site» (abre o site no browser) ou «Entrar com o Google».".into()
    } else if m.is_empty() {
        format!("O site respondeu {estado}.")
    } else {
        m
    }
}

fn agora_s() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Tokens {
    pub access: String,
    pub refresh: String,
    /// segundos Unix
    pub expira: i64,
}

pub(super) fn tokens_da_resposta(v: &Value) -> Option<Tokens> {
    Some(Tokens {
        access: v["access_token"].as_str()?.to_string(),
        refresh: v["refresh_token"].as_str()?.to_string(),
        expira: agora_s() + v["expires_in"].as_i64().unwrap_or(3600),
    })
}

/// Porque é que uma alteração não foi.
#[derive(Debug)]
pub enum Erro {
    /// Sem resposta: fica na fila.
    SemLigacao(String),
    /// Sem sessão do site (ou acabou): a pessoa tem de entrar outra vez.
    SemSessao(String),
    /// O site respondeu que não (permissões, estado da encomenda, falta o pagamento…).
    Recusado(String),
}

impl From<AppError> for Erro {
    fn from(e: AppError) -> Self {
        Erro::Recusado(e.to_string())
    }
}

impl Erro {
    pub(super) fn texto(&self) -> String {
        match self {
            Erro::SemLigacao(m) => format!("Sem ligação ao site: {m}"),
            Erro::SemSessao(m) | Erro::Recusado(m) => m.clone(),
        }
    }
}

pub(super) struct Auth {
    pub(super) url: String,
    pub(super) apikey: String,
    pub(super) funcoes: String,
}

pub(super) async fn auth(pool: &SqlitePool) -> AppResult<Auth> {
    let Some((funcoes, url, apikey)) =
        sqlx::query_as::<_, (String, String, String)>("SELECT url, auth_url, auth_apikey FROM sinc_ligacao WHERE id = 1 AND ativa = 1")
            .fetch_optional(pool)
            .await?
    else {
        return Err(AppError::msg("Este KanGest não está ligado ao site: ligue-o em Livraria → Ligação ao site."));
    };
    if url.is_empty() || apikey.is_empty() {
        return Err(AppError::msg(
            "O site ainda não mandou o que é preciso para entrar: sincronize em Livraria → Ligação ao site (e, no site, confirme o KANGEST_CHAVE_PUBLICA_SITE).",
        ));
    }
    Ok(Auth { url: url.trim_end_matches('/').to_string(), apikey, funcoes })
}

pub(super) async fn pedido(metodo: &'static str, url: String, cabecalhos: Vec<(&'static str, String)>, corpo: Option<Value>) -> Result<(u16, Value), Erro> {
    let corpo = corpo.map(|c| c.to_string().into_bytes());
    let r = tokio::task::spawn_blocking(move || crate::http::pedido(metodo, &url, &cabecalhos, corpo.as_deref(), Duration::from_secs(30)))
        .await
        .map_err(|e| Erro::SemLigacao(e.to_string()))?
        .map_err(|e| Erro::SemLigacao(e.to_string()))?;
    Ok((r.estado, serde_json::from_slice(&r.corpo).unwrap_or(Value::Null)))
}

pub(super) fn cabecalhos(apikey: &str, token: Option<&str>) -> Vec<(&'static str, String)> {
    let mut c = vec![("apikey", apikey.to_string()), ("Content-Type", "application/json".to_string()), ("Accept", "application/json".to_string())];
    if let Some(t) = token {
        c.push(("Authorization", format!("Bearer {t}")));
    }
    c
}

// ---------------------------------------------------------------------------------------------------------------
// A sessão de cada pessoa
// ---------------------------------------------------------------------------------------------------------------

#[derive(Clone)]
struct Sessao {
    email: String,
    tokens: Tokens,
    factor_id: String,
    entrou_em: i64,
}

/// A chave de uma sessão em memória: o ficheiro da base e o utilizador. Num programa há uma só base; nos testes, que
/// correm juntos no mesmo processo com bases diferentes, os ids dos utilizadores repetem-se.
type ChaveSessao = (PathBuf, i64);

/// As sessões do site, **só em memória**: nada disto toca no disco (KANGEST ONE, fase A).
fn sessoes() -> MutexGuard<'static, HashMap<ChaveSessao, Sessao>> {
    static S: OnceLock<Mutex<HashMap<ChaveSessao, Sessao>>> = OnceLock::new();
    S.get_or_init(Default::default).lock().unwrap_or_else(|e| e.into_inner())
}

fn base_de(pool: &SqlitePool) -> PathBuf {
    pool.connect_options().get_filename().to_path_buf()
}

pub(crate) async fn guardar(pool: &SqlitePool, utilizador: i64, email: &str, t: &Tokens, factor_id: &str, entrou_em: i64) -> AppResult<()> {
    let s = Sessao { email: email.to_string(), tokens: t.clone(), factor_id: factor_id.to_string(), entrou_em };
    sessoes().insert((base_de(pool), utilizador), s);
    Ok(())
}

async fn sessao_de(pool: &SqlitePool, utilizador: i64) -> AppResult<Option<Sessao>> {
    Ok(sessoes().get(&(base_de(pool), utilizador)).cloned())
}

pub(super) async fn apagar_sessao(pool: &SqlitePool, utilizador: i64) -> AppResult<()> {
    sessoes().remove(&(base_de(pool), utilizador));
    Ok(())
}

/// Há sessão do site deste utilizador (para os testes).
#[cfg(test)]
pub(crate) fn tem_sessao(pool: &SqlitePool, utilizador: i64) -> bool {
    sessoes().contains_key(&(base_de(pool), utilizador))
}

/// Para os testes: a sessão entrou há mais `segundos` (o fim do turno sem esperar 12 horas).
#[cfg(test)]
pub(crate) fn envelhecer_sessao(pool: &SqlitePool, utilizador: i64, segundos: i64) {
    if let Some(s) = sessoes().get_mut(&(base_de(pool), utilizador)) {
        s.entrou_em -= segundos;
    }
}

/// Um token válido da pessoa: renova-o se faltar menos de um minuto; ao fim do turno, a sessão acaba.
pub(super) async fn token_valido(pool: &SqlitePool, a: &Auth, utilizador: i64) -> Result<String, Erro> {
    let Some(s) = sessao_de(pool, utilizador).await? else {
        return Err(Erro::SemSessao("Entre com a sua conta do site para alterar encomendas (Livraria → Loja online).".into()));
    };
    if !s.factor_id.is_empty() {
        return Err(Erro::SemSessao("Falta o código da aplicação de autenticação para acabar de entrar.".into()));
    }
    let agora = agora_s();
    if turno_acabou(s.entrou_em, agora) {
        apagar_sessao(pool, utilizador).await?;
        return Err(Erro::SemSessao("A sessão do site acabou (dura 12 horas): entre outra vez.".into()));
    }
    if s.tokens.expira - agora > 60 {
        return Ok(s.tokens.access);
    }
    let (estado, v) = pedido(
        "POST",
        format!("{}/auth/v1/token?grant_type=refresh_token", a.url),
        cabecalhos(&a.apikey, None),
        Some(json!({ "refresh_token": s.tokens.refresh })),
    )
    .await?;
    match (estado, tokens_da_resposta(&v)) {
        (200, Some(t)) => {
            guardar(pool, utilizador, &s.email, &t, "", s.entrou_em).await?;
            Ok(t.access)
        }
        _ => {
            apagar_sessao(pool, utilizador).await?;
            Err(Erro::SemSessao("A sessão do site já não vale: entre outra vez.".into()))
        }
    }
}

// ---------------------------------------------------------------------------------------------------------------
// As alterações
// ---------------------------------------------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Comando {
    pub encomenda_id: String,
    pub accao: String,
    /// `payment` ({amount, methodCode, reference, collectedBy}) ou `unpaidReason`, no «entregue»
    #[serde(default)]
    pub dados: Value,
}

/// Faz a alteração no site, em nome da pessoa.
async fn executar(pool: &SqlitePool, a: &Auth, utilizador: i64, c: &Comando) -> Result<Value, Erro> {
    if !id_valido(&c.encomenda_id) || !accao_valida(&c.accao) {
        return Err(Erro::Recusado("Alteração desconhecida.".into()));
    }
    let token = token_valido(pool, a, utilizador).await?;
    let (estado, v) = if c.accao == "confirmar" {
        let mut cab = cabecalhos(&a.apikey, Some(&token));
        cab.push(("Prefer", "return=representation".into()));
        pedido("PATCH", format!("{}/rest/v1/orders?id=eq.{}", a.url, c.encomenda_id), cab, Some(json!({ "status": "confirmed" }))).await?
    } else {
        let mut corpo = json!({ "orderId": c.encomenda_id, "status": estado_da_entrega(&c.accao) });
        for k in ["payment", "unpaidReason"] {
            if !c.dados[k].is_null() {
                corpo[k] = c.dados[k].clone();
            }
        }
        pedido("POST", format!("{}/delivery-event", a.funcoes), cabecalhos(&a.apikey, Some(&token)), Some(corpo)).await?
    };
    match estado {
        200 | 201 if c.accao == "confirmar" && v.as_array().is_some_and(|l| l.is_empty()) => {
            Err(Erro::Recusado("O site não deixou: a sua conta não pode mudar esta encomenda (ou ela já não existe).".into()))
        }
        200..=299 => Ok(v),
        401 => {
            apagar_sessao(pool, utilizador).await?;
            Err(Erro::SemSessao("A sessão do site não vale: entre outra vez.".into()))
        }
        _ => Err(Erro::Recusado(mensagem(&v, estado))),
    }
}

/// Envia as alterações que ficaram à espera de Internet, pela ordem em que foram feitas. Pára na primeira sem ligação.
pub async fn enviar_comandos(pool: &SqlitePool) -> AppResult<usize> {
    let pendentes: Vec<(i64, i64, String, String, String)> = sqlx::query_as(
        "SELECT id, utilizador_id, encomenda_id, accao, dados FROM loja_comandos WHERE estado = 'pendente' ORDER BY id LIMIT 20",
    )
    .fetch_all(pool)
    .await?;
    if pendentes.is_empty() {
        return Ok(0);
    }
    let a = auth(pool).await?;
    let mut feitos = 0;
    for (id, utilizador, encomenda_id, accao, dados) in pendentes {
        let c = Comando { encomenda_id, accao, dados: serde_json::from_str(&dados).unwrap_or(Value::Null) };
        match executar(pool, &a, utilizador, &c).await {
            Ok(_) => {
                sqlx::query("UPDATE loja_comandos SET estado = 'feito', feito_em = ?, erro = '' WHERE id = ?").bind(crate::db::agora()).bind(id).execute(pool).await?;
                feitos += 1;
            }
            Err(Erro::SemLigacao(_)) => break,
            Err(e) => {
                sqlx::query("UPDATE loja_comandos SET estado = 'erro', tentativas = tentativas + 1, erro = ? WHERE id = ?")
                    .bind(e.texto().chars().take(300).collect::<String>())
                    .bind(id)
                    .execute(pool)
                    .await?;
            }
        }
    }
    Ok(feitos)
}

/// Há alterações à espera (para o ciclo não esperar os 2 minutos da sondagem).
pub async fn ha_comandos(pool: &SqlitePool) -> AppResult<bool> {
    Ok(sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM loja_comandos WHERE estado = 'pendente'").fetch_one(pool).await? > 0)
}

/// Ao desligar a ligação: as sessões e as alterações por enviar saem.
pub async fn apagar_tudo(pool: &SqlitePool) -> AppResult<()> {
    let base = base_de(pool);
    sessoes().retain(|(b, _), _| *b != base);
    sqlx::query("DELETE FROM loja_comandos WHERE estado <> 'feito'").execute(pool).await?;
    Ok(())
}

// ---------------------------------------------------------------------------------------------------------------
// Os métodos do ecrã
// ---------------------------------------------------------------------------------------------------------------

#[derive(Deserialize)]
struct EntrarIn {
    email: String,
    senha: String,
}

#[derive(Deserialize)]
struct CodigoIn {
    codigo: String,
}

#[derive(Deserialize)]
struct AccaoIn {
    id: String,
    accao: String,
    #[serde(default)]
    pagamento: Value,
    #[serde(default)]
    motivo: String,
}

async fn conta(st: &AppState) -> AppResult<Value> {
    let s = st.sessao()?;
    let pendentes: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM loja_comandos WHERE utilizador_id = ? AND estado = 'pendente'")
        .bind(s.id)
        .fetch_one(&st.pool)
        .await?;
    let sessao = sessao_de(&st.pool, s.id).await?;
    let valida = sessao.as_ref().is_some_and(|x| !turno_acabou(x.entrou_em, agora_s()));
    Ok(json!({
        "entrou": valida && sessao.as_ref().is_some_and(|x| x.factor_id.is_empty()),
        "falta_codigo": valida && sessao.as_ref().is_some_and(|x| !x.factor_id.is_empty()),
        "email": sessao.as_ref().map(|x| x.email.clone()),
        "aal": sessao.as_ref().map(|x| aal(&x.tokens.access)),
        "acaba_em": sessao.as_ref().map(|x| x.entrou_em + TURNO),
        "pendentes": pendentes,
    }))
}

async fn entrar(st: &AppState, e: EntrarIn) -> AppResult<Value> {
    super::loja::permitir(st)?;
    let s = st.sessao()?;
    let email = e.email.trim().to_lowercase();
    if !email.contains('@') || e.senha.is_empty() {
        return Err(AppError::msg("Escreva o email e a senha da sua conta do site."));
    }
    let a = auth(&st.pool).await?;
    let (estado, v) = pedido(
        "POST",
        format!("{}/auth/v1/token?grant_type=password", a.url),
        cabecalhos(&a.apikey, None),
        Some(json!({ "email": email, "password": e.senha })),
    )
    .await
    .map_err(|e| AppError::msg(e.texto()))?;
    let Some(t) = tokens_da_resposta(&v).filter(|_| estado == 200) else {
        return Err(AppError::msg(mensagem(&v, estado)));
    };
    // com MFA, a sessão só serve depois do código (aal2), como no painel
    let factor = v["user"]["factors"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|f| f["status"] == "verified" && f["factor_type"] == "totp")
        .and_then(|f| f["id"].as_str())
        .unwrap_or_default()
        .to_string();
    guardar(&st.pool, s.id, &email, &t, &factor, agora_s()).await?;
    conta(st).await
}

async fn codigo(st: &AppState, c: CodigoIn) -> AppResult<Value> {
    let s = st.sessao()?;
    let codigo: String = c.codigo.chars().filter(char::is_ascii_digit).collect();
    if codigo.len() != 6 {
        return Err(AppError::msg("O código tem 6 algarismos."));
    }
    let Some(x) = sessao_de(&st.pool, s.id).await?.filter(|x| !x.factor_id.is_empty()) else {
        return Err(AppError::msg("Entre primeiro com o email e a senha."));
    };
    let a = auth(&st.pool).await?;
    let base = format!("{}/auth/v1/factors/{}", a.url, x.factor_id);
    let (estado, v) = pedido("POST", format!("{base}/challenge"), cabecalhos(&a.apikey, Some(&x.tokens.access)), Some(json!({})))
        .await
        .map_err(|e| AppError::msg(e.texto()))?;
    let Some(desafio) = v["id"].as_str().filter(|_| estado == 200) else {
        return Err(AppError::msg(mensagem(&v, estado)));
    };
    let (estado, v) = pedido(
        "POST",
        format!("{base}/verify"),
        cabecalhos(&a.apikey, Some(&x.tokens.access)),
        Some(json!({ "challenge_id": desafio, "code": codigo })),
    )
    .await
    .map_err(|e| AppError::msg(e.texto()))?;
    let Some(t) = tokens_da_resposta(&v).filter(|_| estado == 200) else {
        return Err(AppError::msg(mensagem(&v, estado)));
    };
    guardar(&st.pool, s.id, &x.email, &t, "", x.entrou_em).await?;
    conta(st).await
}

async fn sair(st: &AppState) -> AppResult<Value> {
    let s = st.sessao()?;
    if let (Some(x), Ok(a)) = (sessao_de(&st.pool, s.id).await?, auth(&st.pool).await) {
        // acaba também a sessão no site; sem Internet, acaba aqui na mesma
        let _ = pedido("POST", format!("{}/auth/v1/logout?scope=local", a.url), cabecalhos(&a.apikey, Some(&x.tokens.access)), None).await;
    }
    apagar_sessao(&st.pool, s.id).await?;
    conta(st).await
}

/// Uma alteração a uma encomenda: vai já, ou, sem Internet, fica na fila em nome desta pessoa.
async fn accao(st: &AppState, i: AccaoIn) -> AppResult<Value> {
    super::loja::permitir(st)?;
    let s = st.sessao()?;
    if !id_valido(&i.id) || !accao_valida(&i.accao) {
        return Err(AppError::msg("Alteração desconhecida."));
    }
    let mut dados = json!({});
    if i.accao == "entregue" {
        if i.pagamento.is_object() {
            dados["payment"] = i.pagamento.clone();
        } else if i.motivo.trim().chars().count() >= 5 {
            dados["unpaidReason"] = json!(i.motivo.trim());
        }
    }
    let c = Comando { encomenda_id: i.id.clone(), accao: i.accao.clone(), dados };
    let a = auth(&st.pool).await?;
    match executar(&st.pool, &a, s.id, &c).await {
        Ok(v) => {
            // a cópia local fica já com a alteração
            let _ = super::sincronizar_ja(st).await;
            Ok(json!({ "feito": true, "aviso": v["notice"].as_str() }))
        }
        Err(Erro::SemLigacao(_)) => {
            let numero: Option<String> = sqlx::query_scalar("SELECT numero FROM loja_encomendas WHERE id = ?").bind(&c.encomenda_id).fetch_optional(&st.pool).await?;
            sqlx::query("INSERT INTO loja_comandos (utilizador_id, encomenda_id, numero, accao, dados) VALUES (?, ?, ?, ?, ?)")
                .bind(s.id)
                .bind(&c.encomenda_id)
                .bind(numero.unwrap_or_default())
                .bind(&c.accao)
                .bind(c.dados.to_string())
                .execute(&st.pool)
                .await?;
            Ok(json!({ "feito": false, "na_fila": true }))
        }
        Err(e) => Err(AppError::msg(e.texto())),
    }
}

async fn comandos(st: &AppState) -> AppResult<Value> {
    let s = st.sessao()?;
    let linhas = sqlx::query(
        "SELECT id, numero, accao, estado, erro, criado_em, feito_em FROM loja_comandos
          WHERE utilizador_id = ? AND (estado <> 'feito' OR feito_em >= strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime', '-1 day'))
          ORDER BY id DESC LIMIT 50",
    )
    .bind(s.id)
    .fetch_all(&st.pool)
    .await?;
    Ok(Value::Array(linhas.iter().map(crate::db::row_json).collect()))
}

async fn repetir(st: &AppState) -> AppResult<Value> {
    let s = st.sessao()?;
    sqlx::query("UPDATE loja_comandos SET estado = 'pendente', erro = '' WHERE utilizador_id = ? AND estado = 'erro'").bind(s.id).execute(&st.pool).await?;
    let _ = super::sincronizar_ja(st).await;
    comandos(st).await
}

/// Os métodos de pagamento activos do site, para o «entregue» com o dinheiro recebido (rota pública do site).
async fn metodos(st: &AppState) -> AppResult<Value> {
    st.sessao()?;
    let a = auth(&st.pool).await?;
    match pedido("GET", format!("{}/payment-methods", a.funcoes), vec![("Accept", "application/json".to_string())], None).await {
        Ok((200, v)) => Ok(v),
        _ => Ok(json!([])),
    }
}

#[derive(Deserialize)]
struct AbrirIn {
    /// o caminho no site (`/admin?tab=orders&encomenda=…`); o site só aceita as páginas da sua lista
    #[serde(default)]
    destino: String,
}

/// O endereço que o site devolve para abrir já com a sessão: só do próprio site (HTTPS, ou o computador num ensaio) e
/// só a página `/kangest/abrir`, com o resumo no fragmento.
pub fn abertura_valida(u: &str) -> bool {
    let site_ok = u.starts_with("https://") || u.starts_with("http://127.0.0.1") || u.starts_with("http://localhost");
    site_ok && u.contains("/kangest/abrir#t=") && !u.contains(char::is_whitespace)
}

/// Abrir uma página do painel do site já com a sessão (pedido do dono a 27/11: «o login deve funcionar para os dois»):
/// o site dá um endereço com o resumo de um link de entrada da conta da pessoa, de uso único. Sem a sessão do site neste
/// KanGest (entrou com a senha local, ou está sem Internet), o `url` vem vazio e o ecrã abre a página sem a sessão.
async fn abrir_no_site(st: &AppState, i: AbrirIn) -> AppResult<Value> {
    let s = st.sessao()?;
    let Ok(a) = auth(&st.pool).await else { return Ok(json!({ "url": null })) };
    let token = match token_valido(&st.pool, &a, s.id).await {
        Ok(t) => t,
        Err(Erro::SemSessao(_)) => return Ok(json!({ "url": null })),
        Err(e) => return Ok(json!({ "url": null, "erro": e.texto() })),
    };
    let destino: String = i.destino.chars().take(500).collect();
    match pedido("POST", format!("{}/kangest/abrir-no-site", a.funcoes), cabecalhos(&a.apikey, Some(&token)), Some(json!({ "destino": destino }))).await {
        Ok((200, v)) if v["url"].as_str().is_some_and(abertura_valida) => Ok(json!({ "url": v["url"] })),
        Ok((estado, v)) => Ok(json!({ "url": null, "erro": mensagem(&v, estado) })),
        Err(e) => Ok(json!({ "url": null, "erro": e.texto() })),
    }
}

// ---------------------------------------------------------------------------------------------------------------
// As entregas por colportor de uma encomenda
// ---------------------------------------------------------------------------------------------------------------

/// Um uuid (o id de um colportor ou de uma entrega do site), antes de ir num pedido.
pub fn uuid_valido(u: &str) -> bool {
    u.len() == 36
        && u.char_indices().all(|(i, c)| if [8, 13, 18, 23].contains(&i) { c == '-' } else { c.is_ascii_hexdigit() })
}

#[derive(Deserialize)]
struct ColportorIn {
    /// a encomenda
    id: String,
    /// «passar» (ao seguinte, ou ao `colportor` escolhido) ou «retirar» (a `entrega`, com o `motivo`)
    #[serde(default)]
    accao: String,
    #[serde(default)]
    colportor: String,
    #[serde(default)]
    entrega: String,
    #[serde(default)]
    motivo: String,
}

/// A quem foi oferecida a entrega de uma encomenda e os colportores possíveis, pela ordem da oferta automática, ao vivo e
/// com a sessão do site da pessoa (pedido do dono a 1/12: «no KanGest, gerir a parte das encomendas: receber e direcionar
/// ao colportor caso o que estiver mais próximo não estiver disponível»). Sem a sessão, diz porquê em vez de dar erro.
async fn colportor_estado(st: &AppState, i: ColportorIn) -> AppResult<Value> {
    super::loja::permitir(st)?;
    let s = st.sessao()?;
    if !id_valido(&i.id) {
        return Err(AppError::msg("Encomenda inválida."));
    }
    let a = auth(&st.pool).await?;
    let token = match token_valido(&st.pool, &a, s.id).await {
        Ok(t) => t,
        Err(e) => return Ok(json!({ "sem_sessao": true, "erro": e.texto() })),
    };
    let ler = |funcao: &'static str| {
        let url = format!("{}/rest/v1/rpc/{funcao}", a.url);
        let cab = cabecalhos(&a.apikey, Some(&token));
        let corpo = json!({ "p_order_id": i.id });
        async move { pedido("POST", url, cab, Some(corpo)).await }
    };
    let (estado, entregas) = ler("order_colporteur_deliveries").await.map_err(|e| AppError::msg(e.texto()))?;
    if !(200..300).contains(&estado) {
        return Err(AppError::msg(mensagem(&entregas, estado)));
    }
    // a lista dos possíveis vem da migração 20261201150000: num site sem ela, fica vazia
    let candidatos = match ler("order_delivery_candidates").await {
        Ok((200..=299, v)) if v.is_array() => v,
        _ => json!([]),
    };
    Ok(json!({ "entregas": entregas, "candidatos": candidatos }))
}

/// Passar a oferta ao seguinte (ou a um colportor escolhido), ou retirá-la ao colportor: no site, em nome da pessoa.
/// Só com Internet: uma oferta é para agora, não fica na fila.
async fn colportor_accao(st: &AppState, i: ColportorIn) -> AppResult<Value> {
    super::loja::permitir(st)?;
    let s = st.sessao()?;
    if !id_valido(&i.id) {
        return Err(AppError::msg("Encomenda inválida."));
    }
    let (caminho, corpo) = match i.accao.as_str() {
        "passar" => {
            let c = i.colportor.trim();
            if !c.is_empty() && !uuid_valido(c) {
                return Err(AppError::msg("Colportor inválido."));
            }
            let mut corpo = json!({ "orderId": i.id });
            if !c.is_empty() {
                corpo["colporteurId"] = json!(c);
            }
            ("/admin/colportores/entregas/passar", corpo)
        }
        "retirar" => {
            let motivo = i.motivo.trim();
            if motivo.chars().count() < 5 {
                return Err(AppError::msg("Diga ao colportor porque lhe retira a entrega."));
            }
            if !uuid_valido(i.entrega.trim()) {
                return Err(AppError::msg("Entrega inválida."));
            }
            ("/admin/colportores/entregas/retirar", json!({ "deliveryId": i.entrega.trim(), "reason": motivo }))
        }
        _ => return Err(AppError::msg("Acção desconhecida.")),
    };
    let a = auth(&st.pool).await?;
    let token = token_valido(&st.pool, &a, s.id).await.map_err(|e| AppError::msg(e.texto()))?;
    let (estado, v) = pedido("POST", format!("{}{caminho}", a.funcoes), cabecalhos(&a.apikey, Some(&token)), Some(corpo))
        .await
        .map_err(|e| AppError::msg(e.texto()))?;
    match estado {
        200..=299 => {
            let _ = super::sincronizar_ja(st).await;
            Ok(v)
        }
        401 => {
            apagar_sessao(&st.pool, s.id).await?;
            Err(AppError::msg("A sessão do site não vale: entre outra vez."))
        }
        _ => Err(AppError::msg(mensagem(&v, estado))),
    }
}

// ---------------------------------------------------------------------------------------------------------------
// As guias do colportor emitidas na loja (pedido do dono, 19/12)
// ---------------------------------------------------------------------------------------------------------------

/// O documento de stock do KanGest para cada tipo de guia do site: os livros saem da loja na consignação e na compra
/// (SS, «Saída de Stock») e voltam na devolução (ES, «Entrada de Stock»).
pub fn documento_da_guia(tipo: &str) -> Option<&'static str> {
    match tipo {
        "entrega" | "compra" => Some("SS"),
        "devolucao" => Some("ES"),
        _ => None,
    }
}

/// O nome de cada tipo de guia, para as observações do documento e as mensagens.
pub fn nome_da_guia(tipo: &str) -> &'static str {
    match tipo {
        "entrega" => "consignação",
        "devolucao" => "devolução",
        "compra" => "compra",
        _ => "guia",
    }
}

/// A linha de uma guia, como vem do ecrã: o artigo do KanGest e a quantidade (inteira: são livros).
#[derive(Deserialize, Clone)]
pub struct LinhaGuiaIn {
    pub artigo_id: i64,
    pub quantidade: f64,
}

/// As linhas antes de sair alguma coisa: pelo menos uma, no máximo 200, quantidades inteiras de 1 a 10 000 e cada artigo
/// uma vez só (o site recusa o mesmo livro duas vezes).
pub fn linhas_da_guia_validas(linhas: &[LinhaGuiaIn]) -> Result<(), String> {
    if linhas.is_empty() {
        return Err("A guia não tem livros.".into());
    }
    if linhas.len() > 200 {
        return Err("Guia demasiado grande (máximo 200 linhas).".into());
    }
    let mut vistos = std::collections::HashSet::new();
    for l in linhas {
        if l.quantidade.fract() != 0.0 || l.quantidade < 1.0 || l.quantidade > 10_000.0 {
            return Err("As quantidades são livros inteiros, de 1 a 10 000.".into());
        }
        if !vistos.insert(l.artigo_id) {
            return Err("O mesmo artigo aparece duas vezes na guia.".into());
        }
    }
    Ok(())
}

/// As observações do documento de stock: a guia do site, o colportor e o tipo, para se encontrar uma pela outra.
pub fn observacoes_da_guia(numero: &str, tipo: &str, codigo: &str, nome: &str, notas: &str) -> String {
    let mut o = format!("Guia {numero} ({}) do colportor {codigo}", nome_da_guia(tipo));
    if !nome.trim().is_empty() {
        o.push_str(&format!(" — {}", nome.trim()));
    }
    if !notas.trim().is_empty() {
        o.push_str(&format!(". {}", notas.trim()));
    }
    o.chars().take(500).collect()
}

#[derive(Deserialize)]
struct GuiaIn {
    colportor: String,
    tipo: String,
    #[serde(default)]
    linhas: Vec<LinhaGuiaIn>,
    #[serde(default)]
    notas: String,
    /// o código e o nome do colportor, para as observações (vêm da lista)
    #[serde(default)]
    codigo: String,
    #[serde(default)]
    nome: String,
}

#[derive(Deserialize)]
struct EmMaoIn {
    colportor: String,
}

/// O token do site da pessoa, ou porquê não há (sem dar erro: o ecrã mostra «entre com a conta do site»).
async fn token_ou_porque(st: &AppState) -> AppResult<Result<(Auth, String), String>> {
    let s = st.sessao()?;
    let a = auth(&st.pool).await?;
    Ok(match token_valido(&st.pool, &a, s.id).await {
        Ok(t) => Ok((a, t)),
        Err(e) => Err(e.texto()),
    })
}

/// Uma função do site (`/rest/v1/rpc/…`) com a sessão da pessoa. Só com Internet: uma guia é para agora.
async fn rpc_do_site(st: &AppState, a: &Auth, token: &str, funcao: &str, corpo: Value) -> AppResult<Value> {
    let (estado, v) = pedido("POST", format!("{}/rest/v1/rpc/{funcao}", a.url), cabecalhos(&a.apikey, Some(token)), Some(corpo))
        .await
        .map_err(|e| AppError::msg(e.texto()))?;
    match estado {
        200..=299 => Ok(v),
        401 => {
            let s = st.sessao()?;
            apagar_sessao(&st.pool, s.id).await?;
            Err(AppError::msg("A sessão do site não vale: entre outra vez."))
        }
        _ => Err(AppError::msg(mensagem(&v, estado))),
    }
}

/// A loja deste KanGest no site (o nome que o site mandou ao emparelhar), para a guia ficar nela.
async fn loja_do_posto(pool: &SqlitePool) -> String {
    sqlx::query_scalar::<_, String>("SELECT loja FROM sinc_ligacao WHERE id = 1").fetch_optional(pool).await.ok().flatten().unwrap_or_default()
}

/// Os colportores a quem esta loja pode passar uma guia (os dela primeiro), com o que têm em mão e o saldo.
async fn colportores(st: &AppState) -> AppResult<Value> {
    super::loja::permitir(st)?;
    let (a, token) = match token_ou_porque(st).await? {
        Ok(x) => x,
        Err(e) => return Ok(json!({ "sem_sessao": true, "erro": e })),
    };
    let loja = loja_do_posto(&st.pool).await;
    rpc_do_site(st, &a, &token, "colporteur_guias_kangest_lista", json!({ "p_loja": loja })).await
}

/// Os livros que o colportor tem à consignação, com o artigo do KanGest de cada um (pela referência), para a devolução.
async fn colportor_em_mao(st: &AppState, i: EmMaoIn) -> AppResult<Value> {
    super::loja::permitir(st)?;
    if !uuid_valido(i.colportor.trim()) {
        return Err(AppError::msg("Colportor inválido."));
    }
    let (a, token) = match token_ou_porque(st).await? {
        Ok(x) => x,
        Err(e) => return Ok(json!({ "sem_sessao": true, "erro": e })),
    };
    let mut livros = rpc_do_site(st, &a, &token, "colporteur_em_mao_kangest", json!({ "p_colporteur": i.colportor.trim() })).await?;
    if let Some(lista) = livros.as_array_mut() {
        for l in lista.iter_mut() {
            let referencia = l["referencia"].as_str().unwrap_or_default().to_string();
            let artigo: Option<(i64, String)> = if referencia.is_empty() {
                None
            } else {
                sqlx::query_as("SELECT id, descricao FROM artigos WHERE referencia = ?").bind(&referencia).fetch_optional(&st.pool).await?
            };
            l["artigo_id"] = artigo.as_ref().map(|x| json!(x.0)).unwrap_or(Value::Null);
            l["descricao"] = artigo.map(|x| json!(x.1)).unwrap_or(Value::Null);
        }
    }
    Ok(json!({ "livros": livros }))
}

/// A guia do colportor emitida na loja: primeiro no site (o stock à venda, a conta do colportor, o limite e o aviso na
/// app, tudo como no painel), depois o documento de stock do KanGest (SS na saída, ES na devolução), com o número da
/// guia nas observações, para o stock da loja acompanhar. Se o site recusar, nada sai. Se o documento de stock falhar
/// depois de a guia sair no site, devolve a guia com o erro, para se emitir o documento à mão (a guia não se desfaz).
async fn colportor_guia(st: &AppState, i: GuiaIn) -> AppResult<Value> {
    super::loja::permitir(st)?;
    let tipo_doc = documento_da_guia(&i.tipo).ok_or_else(|| AppError::msg("Tipo de guia inválido."))?;
    // a permissão do documento de stock antes de ir ao site: quem não pode mexer no stock não emite a guia
    st.exigir_perm(if tipo_doc == "SS" { "stock.saida" } else { "stock.entrada" })?;
    let colportor = i.colportor.trim();
    if !uuid_valido(colportor) {
        return Err(AppError::msg("Escolha o colportor."));
    }
    linhas_da_guia_validas(&i.linhas).map_err(AppError::Msg)?;

    // os artigos: activos, de stock (P) e com a referência que o site conhece; na saída, com existência na loja
    let armazem = st.posto().armazem_id;
    let politica = crate::services::documentos::politica_sem_stock(&st.pool).await?;
    let mut para_o_site = Vec::with_capacity(i.linhas.len());
    for l in &i.linhas {
        let artigo: Option<(String, String, String, i64, i64)> =
            sqlx::query_as("SELECT referencia, descricao, tipo, ativo, permite_negativo FROM artigos WHERE id = ?").bind(l.artigo_id).fetch_optional(&st.pool).await?;
        let Some((referencia, descricao, tipo, ativo, permite_negativo)) = artigo else {
            return Err(AppError::msg("Um dos artigos da guia já não existe."));
        };
        if ativo != 1 || tipo != "P" {
            return Err(AppError::msg(format!("\"{descricao}\" não é um artigo de stock activo: não entra em guias.")));
        }
        if tipo_doc == "SS" {
            let existencia: f64 = sqlx::query_scalar("SELECT COALESCE((SELECT quantidade FROM stock WHERE artigo_id = ? AND armazem_id = ?), 0.0)")
                .bind(l.artigo_id)
                .bind(armazem)
                .fetch_one(&st.pool)
                .await?;
            let pode_negativo = politica == "artigo" && permite_negativo == 1;
            if existencia + 1e-9 < l.quantidade && !pode_negativo {
                return Err(AppError::msg(format!(
                    "Stock insuficiente para \"{descricao}\" nesta loja: existência {existencia}, pedido {}.",
                    l.quantidade
                )));
            }
        }
        para_o_site.push(json!({ "referencia": referencia, "qty": l.quantidade as i64 }));
    }

    let (a, token) = token_ou_porque(st).await?.map_err(AppError::Msg)?;
    let loja = loja_do_posto(&st.pool).await;
    let guia = rpc_do_site(
        st,
        &a,
        &token,
        "colporteur_issue_document_kangest",
        json!({ "p_colporteur": colportor, "p_kind": i.tipo, "p_lines": para_o_site, "p_notes": i.notas.trim(), "p_loja": loja }),
    )
    .await?;
    let numero = guia["number"].as_str().unwrap_or_default().to_string();

    let linhas: Vec<Value> = i.linhas.iter().map(|l| json!({ "artigo_id": l.artigo_id, "quantidade": l.quantidade })).collect();
    let pedido_doc = json!({
        "tipo": tipo_doc,
        "linhas": linhas,
        "referencia": numero,
        "observacoes": observacoes_da_guia(&numero, &i.tipo, &i.codigo, &i.nome, &i.notas),
    });
    let documento = match serde_json::from_value(pedido_doc) {
        Ok(entrada) => crate::services::documentos::emitir(st, entrada).await,
        Err(e) => Err(AppError::msg(e.to_string())),
    };
    let _ = super::sincronizar_ja(st).await;
    Ok(match documento {
        Ok(d) => json!({ "guia": guia, "documento": { "id": d["documento"]["id"], "numero": d["documento"]["numero_doc"] } }),
        Err(e) => json!({
            "guia": guia,
            "documento": Value::Null,
            "erro_documento": format!(
                "A guia {numero} saiu no site, mas o documento de stock ({tipo_doc}) não: {e}. Emita-o à mão em Stock, com a referência {numero}."
            ),
        }),
    })
}

/// Despachante dos métodos `loja.conta.*` (loja.rs).
pub async fn despachar(st: &AppState, metodo: &str, params: Value) -> AppResult<Value> {
    match metodo {
        // as entregas por colportor de uma encomenda (ver, passar ao seguinte ou a um escolhido, retirar)
        "colportor" => colportor_estado(st, serde_json::from_value(params)?).await,
        "colportor.accao" => colportor_accao(st, serde_json::from_value(params)?).await,
        // as guias do colportor emitidas na loja: a lista, o que tem em mão e a guia (no site e no stock da loja)
        "colportores" => colportores(st).await,
        "colportor.em_mao" => colportor_em_mao(st, serde_json::from_value(params)?).await,
        "colportor.guia" => colportor_guia(st, serde_json::from_value(params)?).await,
        "abrir_no_site" => abrir_no_site(st, serde_json::from_value(params)?).await,
        "estado" => conta(st).await,
        "entrar" => entrar(st, serde_json::from_value(params)?).await,
        "codigo" => codigo(st, serde_json::from_value(params)?).await,
        "sair" => sair(st).await,
        "accao" => accao(st, serde_json::from_value(params)?).await,
        "comandos" => comandos(st).await,
        "repetir" => repetir(st).await,
        "metodos" => metodos(st).await,
        _ => Err(AppError::msg(format!("Método desconhecido: loja.conta.{metodo}"))),
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn as_guias_do_colportor() {
        assert_eq!(documento_da_guia("entrega"), Some("SS"));
        assert_eq!(documento_da_guia("compra"), Some("SS"));
        assert_eq!(documento_da_guia("devolucao"), Some("ES"));
        assert_eq!(documento_da_guia("venda"), None);
        let l = |artigo_id, quantidade| LinhaGuiaIn { artigo_id, quantidade };
        assert!(linhas_da_guia_validas(&[l(1, 2.0), l(2, 10_000.0)]).is_ok());
        assert!(linhas_da_guia_validas(&[]).unwrap_err().contains("não tem livros"));
        assert!(linhas_da_guia_validas(&[l(1, 1.5)]).unwrap_err().contains("inteiros"));
        assert!(linhas_da_guia_validas(&[l(1, 0.0)]).is_err());
        assert!(linhas_da_guia_validas(&[l(1, 10_001.0)]).is_err());
        assert!(linhas_da_guia_validas(&[l(1, 1.0), l(1, 2.0)]).unwrap_err().contains("duas vezes"));
        assert!(linhas_da_guia_validas(&(0..201).map(|i| l(i, 1.0)).collect::<Vec<_>>()).unwrap_err().contains("200"));
        assert_eq!(
            observacoes_da_guia("GUI-000012", "entrega", "CPT-0007", " Ana ", ""),
            "Guia GUI-000012 (consignação) do colportor CPT-0007 — Ana"
        );
        assert_eq!(observacoes_da_guia("GUI-1", "devolucao", "CPT-1", "", "Fim da campanha"), "Guia GUI-1 (devolução) do colportor CPT-1. Fim da campanha");
        assert_eq!(observacoes_da_guia("GUI-1", "compra", "CPT-1", "", &"x".repeat(900)).chars().count(), 500);
    }

    #[test]
    fn os_ids_das_entregas_e_dos_colportores() {
        assert!(uuid_valido("3b1e9a56-fc4a-4572-9590-5e9347a1f0cf"));
        assert!(!uuid_valido("3b1e9a56-fc4a-4572-9590-5e9347a1f0c"), "curto");
        assert!(!uuid_valido("3b1e9a56xfc4a-4572-9590-5e9347a1f0cf"), "sem o traço");
        assert!(!uuid_valido("3b1e9a56-fc4a-4572-9590-5e9347a1f0cg"), "letra que não é hexadecimal");
        assert!(!uuid_valido("' or 1=1 --"));
    }

    #[test]
    fn so_se_abre_a_pagina_de_abertura_do_proprio_site() {
        assert!(abertura_valida("https://livrariaadventista.ao/kangest/abrir#t=abc&d=%2Fadmin"));
        assert!(abertura_valida("http://127.0.0.1:3010/kangest/abrir#t=abc&d=%2Fadmin"));
        assert!(!abertura_valida("http://livrariaadventista.ao/kangest/abrir#t=abc"), "sem HTTPS, não");
        assert!(!abertura_valida("https://livrariaadventista.ao/admin"));
        assert!(!abertura_valida("javascript:alert(1)//kangest/abrir#t="));
        assert!(!abertura_valida("https://x.ao/kangest/abrir#t=a b"));
    }

    #[test]
    fn accoes_e_estados_da_entrega() {
        assert_eq!(estado_da_entrega("pronta"), Some("shipped"));
        assert_eq!(estado_da_entrega("entregue"), Some("delivered"));
        assert_eq!(estado_da_entrega("cancelar"), Some("cancelled"));
        assert_eq!(estado_da_entrega("confirmar"), None);
        assert!(accao_valida("confirmar") && accao_valida("preparar"));
        assert!(!accao_valida("apagar") && !accao_valida(""));
    }

    #[test]
    fn ids_que_podem_ir_num_endereco() {
        assert!(id_valido("abc123XYZ") && id_valido("o-1_2"));
        assert!(!id_valido("") && !id_valido("a&id=eq.b") && !id_valido("a b") && !id_valido(&"x".repeat(65)));
    }

    #[test]
    fn turno_de_12_horas() {
        assert!(!turno_acabou(1000, 1000 + TURNO));
        assert!(turno_acabou(1000, 1000 + TURNO + 1));
    }

    #[test]
    fn nivel_do_token() {
        let corpo = URL_SAFE_NO_PAD.encode(br#"{"sub":"u1","aal":"aal2"}"#);
        assert_eq!(aal(&format!("cabecalho.{corpo}.assinatura")), "aal2");
        assert_eq!(aal("nao-e-um-token"), "");
    }

    #[test]
    fn mensagens_em_portugues() {
        assert_eq!(mensagem(&json!({ "error_description": "Invalid login credentials" }), 400), "Email ou senha errados.");
        assert_eq!(mensagem(&json!({ "msg": "Invalid TOTP code entered" }), 422), "Código errado ou fora de tempo: use o código que a aplicação mostra agora.");
        assert_eq!(mensagem(&json!({ "message": "Esta encomenda tem 5 700 Kz por receber." }), 409), "Esta encomenda tem 5 700 Kz por receber.");
        assert_eq!(mensagem(&Value::Null, 502), "O site respondeu 502.");
        // com o captcha ligado no Auth do site, a entrada com a senha encaminha para a sessão do site ou o Google
        let captcha = mensagem(&json!({ "code": 400, "error_code": "captcha_failed", "msg": "captcha protection: request disallowed (no-captcha-response)" }), 400);
        assert!(captcha.contains("Entrar com a sessão do site") && captcha.contains("Google"), "{captcha}");
        assert_eq!(mensagem(&json!({ "error_code": "captcha_failed" }), 400), captcha);
    }
}
