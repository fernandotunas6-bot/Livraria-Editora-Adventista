// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! O primeiro arranque pela livraria (pedido do dono a 22/12: quem descarrega o KanGest no site «não precisa começar do
//! zero, deve ser solicitado a escolher a organização e fazer login […] e depois sincronizar tudo»;
//! docs/KANGEST-AUTORIZACAO.md).
//!
//! Num KanGest acabado de instalar, sem utilizadores:
//! 1. `organizacoes`: o site diz as organizações (a livraria, com as suas lojas) e o Auth;
//! 2. a pessoa escolhe a loja e entra com a sua conta do site: com a senha (`entrar`), com o Google ou com a sessão que já
//!    tem aberta no site (`navegador` e `concluir`), e com o código dos dois passos, se os tem;
//! 3. o site confere o papel e a loja, cria o posto já ligado e emite a autorização em nome da pessoa
//!    (`POST /kangest/autorizar`). O KanGest grava a empresa, a ligação e a conta, e a pessoa fica dentro;
//! 4. a primeira sincronização traz as configurações, os artigos, os clientes e os fornecedores (`progresso`).
//!
//! **A conta local de recurso** (ADMIN) nasce com uma senha forte tirada ao acaso, que se mostra uma vez e só a um
//! administrador do site. Instalado por um gestor ou um caixa, ninguém a conhece: um administrador que entre com a sua
//! conta define-a em Utilizadores. A sessão da pessoa no site vive só em memória (pessoa.rs), como em qualquer entrada.

use rand::seq::SliceRandom;
use serde::Deserialize;
use serde_json::{json, Value};

use super::entrada::{self, Falta, PessoaSite, Via};
use super::pessoa::{self, Auth, Tokens};
use super::{aviso_do_relogio, cifra, gravar_ligacao, mensagem_do_site, normalizar_url, post, SITE_PADRAO};
use crate::error::{AppError, AppResult};
use crate::services::{auth, licenca, modos, ramos, setup};
use crate::state::AppState;

/// O nome de acesso da conta local de recurso.
const LOGIN_DE_RECURSO: &str = "admin";

/// Só num KanGest da edição da livraria, ainda sem utilizadores, e nunca a partir da Internet.
async fn so_no_inicio(st: &AppState) -> AppResult<()> {
    if crate::edicao::ESCOLAS {
        return Err(AppError::msg("O KanGest Escolas começa pelos dados da escola."));
    }
    if crate::state::pela_internet() {
        return Err(AppError::msg("O primeiro arranque faz-se no computador onde o KanGest está instalado."));
    }
    let users: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM utilizadores").fetch_one(&st.pool).await?;
    if users > 0 {
        return Err(AppError::msg("Este KanGest já está configurado: entre com a sua conta."));
    }
    Ok(())
}

/// O site deste KanGest: o da edição. Outro endereço só no próprio computador (os ensaios).
fn site(url: Option<&str>) -> AppResult<String> {
    let u = normalizar_url(url.filter(|u| !u.trim().is_empty()).unwrap_or(SITE_PADRAO))?;
    let local = u.starts_with("http://127.0.0.1") || u.starts_with("http://localhost");
    if u != normalizar_url(SITE_PADRAO)? && !local {
        return Err(AppError::msg("Este KanGest só começa pelo site da livraria."));
    }
    Ok(u)
}

/// O que o site respondeu a `/kangest/organizacoes`: o Auth, o endereço do site e as organizações.
struct Inicio {
    auth: Auth,
    site: String,
    organizacoes: Value,
}

async fn inicio(url: Option<&str>) -> AppResult<Inicio> {
    let url = site(url)?;
    let (estado, v) = pessoa::pedido("GET", format!("{url}/kangest/organizacoes"), vec![("Accept", "application/json".to_string())], None)
        .await
        .map_err(|e| AppError::msg(e.texto()))?;
    match (v["auth"]["url"].as_str(), v["auth"]["apikey"].as_str()) {
        (Some(u), Some(k)) if estado == 200 && u.starts_with("http") && !k.is_empty() => Ok(Inicio {
            auth: Auth { url: u.trim_end_matches('/').to_string(), apikey: k.to_string(), funcoes: url },
            site: v["site"].as_str().unwrap_or_default().to_string(),
            organizacoes: v["organizacoes"].clone(),
        }),
        _ if estado == 404 => Err(AppError::msg("O site ainda não tem a instalação com a conta. Escolha «A minha empresa ou escola» e ligue o KanGest depois, em Livraria → Ligação ao site.")),
        _ => Err(AppError::msg(mensagem_do_site(&v, estado))),
    }
}

#[derive(Deserialize, Default)]
struct UrlIn {
    #[serde(default)]
    url: Option<String>,
}

/// As organizações do site, para o primeiro ecrã.
async fn organizacoes(st: &AppState, i: UrlIn) -> AppResult<Value> {
    so_no_inicio(st).await?;
    let r = inicio(i.url.as_deref()).await?;
    let lista = r.organizacoes.as_array().cloned().unwrap_or_default();
    Ok(json!({ "organizacoes": lista, "navegador": crate::state::contexto().is_none() }))
}

/// O que se escolheu no ecrã, igual para as três formas de entrar.
#[derive(Deserialize, Default)]
struct Escolha {
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    store_id: Option<String>,
}

#[derive(Deserialize)]
struct EntrarIn {
    #[serde(flatten)]
    escolha: Escolha,
    email: String,
    senha: String,
    #[serde(default)]
    codigo: Option<String>,
}

/// Uma recusa do site, ou o pedido do código dos dois passos.
fn falta(f: Falta) -> AppResult<Value> {
    match f {
        Falta::Codigo => Ok(json!({ "dois_passos": true })),
        Falta::Recusada(m) => Err(AppError::msg(m)),
        Falta::SemLigacao(m) => Err(AppError::msg(format!("Sem ligação ao site ({m}): confirme a Internet e tente outra vez."))),
    }
}

/// Com o email e a senha da conta do site.
async fn entrar(st: &AppState, i: EntrarIn) -> AppResult<Value> {
    so_no_inicio(st).await?;
    let email = i.email.trim().to_lowercase();
    if !email.contains('@') || i.senha.is_empty() {
        return Err(AppError::msg("Escreva o email e a senha da sua conta do site."));
    }
    let r = inicio(i.escolha.url.as_deref()).await?;
    match entrada::sessao_com_senha(&r.auth, &email, &i.senha, i.codigo.as_deref()).await {
        Ok(tokens) => instalar(st, &r, tokens, &i.escolha, Some(&i.senha)).await,
        Err(f) => falta(f),
    }
}

#[derive(Deserialize)]
struct NavegadorIn {
    #[serde(flatten)]
    escolha: Escolha,
    via: String,
}

/// Abre o navegador do sistema na entrada do Google ou na página do site que confirma a sessão já aberta. O retorno
/// chega pela ligação `kangest://auth`, como no ecrã de entrada.
async fn navegador(st: &AppState, i: NavegadorIn) -> AppResult<Value> {
    so_no_inicio(st).await?;
    if crate::state::contexto().is_some() {
        return Err(AppError::msg("A entrada pelo navegador é só no programa instalado neste computador. Aqui, entre com o email e a senha."));
    }
    let r = inicio(i.escolha.url.as_deref()).await?;
    let endereco = match i.via.as_str() {
        "google" => entrada::pelo_google(&r.auth, &r.site).await?,
        "site" => entrada::pelo_site(&r.site)?,
        _ => return Err(AppError::msg("Escolha como quer entrar.")),
    };
    licenca::abrir_no_navegador(&endereco)?;
    Ok(json!({ "aberto": true }))
}

#[derive(Deserialize)]
struct ConcluirIn {
    #[serde(flatten)]
    escolha: Escolha,
    estado: String,
    #[serde(default)]
    code: Option<String>,
    #[serde(default)]
    codigo: Option<String>,
}

/// O retorno do navegador (ou, na segunda volta, o código dos dois passos).
async fn concluir(st: &AppState, i: ConcluirIn) -> AppResult<Value> {
    so_no_inicio(st).await?;
    if !entrada::estado_valido(&i.estado) {
        let botao = entrada::via_em_curso().unwrap_or(Via::Site).botao();
        return Err(AppError::msg(format!("Esta entrada não é válida: carregue outra vez em {botao}.")));
    }
    let r = inicio(i.escolha.url.as_deref()).await?;
    match entrada::sessao_do_navegador(&r.auth, &i.estado, i.code.as_deref(), i.codigo.as_deref()).await {
        Ok((tokens, _)) => instalar(st, &r, tokens, &i.escolha, None).await,
        Err(f) => falta(f),
    }
}

/// O nome deste computador, para o posto se reconhecer no painel do site («Livraria — Huambo — CAIXA-01»).
fn computador() -> String {
    let limpo = |s: String| s.trim().chars().filter(|c| !c.is_control()).take(40).collect::<String>();
    ["COMPUTERNAME", "HOSTNAME"]
        .iter()
        .filter_map(|k| std::env::var(k).ok())
        .chain(std::fs::read_to_string("/etc/hostname").ok())
        .map(limpo)
        .find(|s| !s.is_empty())
        .unwrap_or_else(|| if cfg!(target_os = "macos") { "Mac".into() } else { "Computador".into() })
}

/// Uma senha forte e legível (quatro grupos de quatro, sem letras que se confundam).
fn senha_de_recurso() -> String {
    const LETRAS: &[u8] = b"abcdefghijkmnpqrstuvwxyz";
    const MAIUSCULAS: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ";
    const ALGARISMOS: &[u8] = b"23456789";
    let mut rng = rand::rngs::OsRng;
    let grupos: Vec<String> = (0..4)
        .map(|_| {
            // cada grupo tem os três tipos: cumpre qualquer política de senhas
            let mut g: Vec<u8> = [MAIUSCULAS, LETRAS, ALGARISMOS, LETRAS].iter().map(|c| *c.choose(&mut rng).unwrap_or(&b'x')).collect();
            g.shuffle(&mut rng);
            String::from_utf8_lossy(&g).to_string()
        })
        .collect();
    grupos.join("-")
}

/// A empresa que o site mandou, com o que uma factura exige (o NIF da livraria, se nenhum posto ainda o guardou).
fn empresa(v: &Value, organizacao: &str) -> AppResult<setup::EmpresaIn> {
    let mut e = if v["empresa"].is_object() { v["empresa"].clone() } else { json!({}) };
    let vazio = |x: &Value| x.as_str().is_none_or(|s| s.trim().is_empty());
    if vazio(&e["nome"]) {
        e["nome"] = json!(if organizacao.is_empty() { "Livraria Editora Adventista" } else { organizacao });
    }
    if vazio(&e["nif"]) {
        e["nif"] = json!(licenca::NIFS_DA_LIVRARIA.first().copied().unwrap_or_default());
    }
    Ok(serde_json::from_value(e)?)
}

/// Com a sessão da pessoa: o site confere, cria o posto e emite a autorização, e tudo se grava aqui.
async fn instalar(st: &AppState, r: &Inicio, tokens: Tokens, escolha: &Escolha, senha: Option<&str>) -> AppResult<Value> {
    let semente = cifra::nova_semente()?;
    let corpo = serde_json::to_vec(&json!({
        "chave_publica": cifra::chave_publica(&semente)?,
        "versao": format!("{} Livraria", env!("CARGO_PKG_VERSION")),
        "store_id": escolha.store_id.as_deref().unwrap_or_default(),
        "computador": computador(),
    }))?;
    let cabecalhos = vec![
        ("Content-Type", "application/json".to_string()),
        ("Accept", "application/json".to_string()),
        ("Authorization", format!("Bearer {}", tokens.access)),
    ];
    let resposta = post(format!("{}/kangest/autorizar", r.auth.funcoes), cabecalhos, corpo)
        .await
        .map_err(|e| AppError::msg(format!("Sem ligação ao site: {e}")))?;
    let v: Value = serde_json::from_slice(&resposta.corpo).unwrap_or(Value::Null);
    if resposta.estado == 403 && v["lojas_permitidas"].is_array() {
        // a conta entrou, mas não liga um computador a esta loja: o ecrã mostra as lojas certas, ou o pedido de acesso
        return Ok(json!({ "recusado": mensagem_do_site(&v, 403), "perfil": v["perfil"], "lojas_permitidas": v["lojas_permitidas"] }));
    }
    if resposta.estado != 200 {
        return Err(AppError::msg(mensagem_do_site(&v, resposta.estado)));
    }
    let p = &v["pessoa"];
    let (Some(id), Some(email), Some(perfil)) = (p["id"].as_str(), p["email"].as_str().filter(|e| e.contains('@')), entrada::perfil_do_site(p["perfil"].as_str())) else {
        return Err(AppError::msg("O site respondeu sem a conta."));
    };
    let organizacao = v["organizacao"]["nome"].as_str().unwrap_or_default();

    // a empresa e o tipo de gestão primeiro; os utilizadores no fim: uma falha a meio volta ao primeiro ecrã
    setup::gravar_empresa(st, &empresa(&v, organizacao)?).await?;
    ramos::gravar_ramo(&st.pool, "livraria").await?;
    modos::gravar_modo(&st.pool, "loja").await?;
    gravar_ligacao(st, &r.auth.funcoes, &semente, &v).await?;
    let instalacao = json!({ "autorizacao": v["autorizacao"], "por": p["nome"], "email": email, "em": crate::db::agora() });
    sqlx::query("INSERT INTO config (chave, valor) VALUES ('autorizacao.instalacao', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
        .bind(instalacao.to_string())
        .execute(&st.pool)
        .await?;
    crate::agt::chave(&st.pool).await?;
    licenca::registar_instalacao(&st.pool).await?;

    let recurso = senha_de_recurso();
    sqlx::query("INSERT INTO utilizadores (nome, login, senha_hash, perfil) VALUES ('Conta de recurso', ?, ?, 'ADMIN')")
        .bind(LOGIN_DE_RECURSO)
        .bind(auth::hash_senha(&recurso)?)
        .execute(&st.pool)
        .await?;
    let pessoa = PessoaSite {
        id: id.to_string(),
        nome: p["nome"].as_str().filter(|n| !n.trim().is_empty()).unwrap_or(email).trim().to_string(),
        email: email.trim().to_lowercase(),
        perfil: Some(perfil.to_string()),
        telefone: p["telefone"].as_str().map(str::trim).filter(|t| !t.is_empty()).map(|t| t.chars().take(40).collect()),
        mfa: true,
        posto_na_ficha: p["posto_na_ficha"].as_bool(),
    };
    let email = pessoa.email.clone();
    let row = auth::confirmar_conta_site(st, &email, None, pessoa, tokens, senha).await?;
    let sessao = auth::entrar(st, &row, "conta do site (primeiro arranque)").await?;
    Ok(json!({
        "sessao": sessao,
        "autorizacao": v["autorizacao"],
        "organizacao": v["organizacao"],
        "outros_computadores": v["outros_computadores"],
        "aviso": aviso_do_relogio(&v),
        // a senha de recurso mostra-se uma vez, e só a quem é administrador no site
        "recurso": (perfil == "ADMIN").then(|| json!({ "login": LOGIN_DE_RECURSO, "senha": recurso })),
    }))
}

/// Como vai a primeira sincronização: cada passo com o que já entrou, para o ecrã. Precisa de sessão.
async fn progresso(st: &AppState) -> AppResult<Value> {
    st.sessao()?;
    type Linha = (Option<String>, String, String, Option<String>, String, Option<String>);
    let l: Option<Linha> = sqlx::query_as(
        "SELECT modelo_em, modelo_origem, modelo_resultado, arranque_em, ultimo_erro, ultima_sinc FROM sinc_ligacao WHERE id = 1 AND ativa = 1",
    )
    .fetch_optional(&st.pool)
    .await?;
    let Some((modelo_em, modelo_origem, modelo_resultado, arranque_em, ultimo_erro, ultima_sinc)) = l else {
        return Ok(json!({ "ligada": false }));
    };
    let modelo: Value = serde_json::from_str(&modelo_resultado).unwrap_or(Value::Null);
    let configuracoes: i64 = modelo.as_object().map(|o| o.values().filter_map(Value::as_i64).sum()).unwrap_or(0);
    let mut passos = vec![json!({ "id": "configuracoes", "feito": modelo_em.is_some(), "novos": configuracoes, "origem": modelo_origem, "erro": modelo["erro"].as_str().unwrap_or_default() })];
    let tipos: Vec<(String, Option<String>, i64, i64, String, String)> =
        sqlx::query_as("SELECT tipo, feito_em, novos, existentes, origem, erro FROM sinc_arranque ORDER BY ordem").fetch_all(&st.pool).await?;
    for (tipo, feito_em, novos, existentes, origem, erro) in tipos {
        let id = if tipo == "artigo" { "artigos" } else { "entidades" };
        passos.push(json!({ "id": id, "feito": feito_em.is_some() || arranque_em.is_some(), "novos": novos, "existentes": existentes, "origem": origem, "erro": erro }));
    }
    let pronto = passos.iter().all(|p| p["feito"] == true) && ultima_sinc.is_some();
    Ok(json!({ "ligada": true, "passos": passos, "pronto": pronto, "ultima_sinc": ultima_sinc, "erro": ultimo_erro }))
}

/// A autorização com que este KanGest foi instalado (Sobre o KanGest), ou `Null`.
async fn autorizacao(st: &AppState) -> AppResult<Value> {
    st.sessao()?;
    let v: Option<String> = sqlx::query_scalar("SELECT valor FROM config WHERE chave = 'autorizacao.instalacao'").fetch_optional(&st.pool).await?;
    Ok(v.and_then(|v| serde_json::from_str(&v).ok()).unwrap_or(Value::Null))
}

pub async fn despachar(st: &AppState, metodo: &str, params: Value) -> AppResult<Value> {
    match metodo {
        "organizacoes" => organizacoes(st, serde_json::from_value(params).unwrap_or_default()).await,
        "entrar" => entrar(st, serde_json::from_value(params)?).await,
        "navegador" => navegador(st, serde_json::from_value(params)?).await,
        "concluir" => concluir(st, serde_json::from_value(params)?).await,
        "progresso" => progresso(st).await,
        "autorizacao" => autorizacao(st).await,
        _ => Err(AppError::msg(format!("Método desconhecido: primeiro.{metodo}"))),
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn a_senha_de_recurso_e_forte_e_legivel() {
        let s = senha_de_recurso();
        assert_eq!(s.len(), 19, "{s}");
        assert_eq!(s.split('-').count(), 4);
        for g in s.split('-') {
            assert!(g.chars().any(|c| c.is_ascii_uppercase()) && g.chars().any(|c| c.is_ascii_lowercase()) && g.chars().any(|c| c.is_ascii_digit()), "{s}");
        }
        assert!(!s.contains(['0', 'O', '1', 'l', 'I', 'o']), "{s}");
        assert_ne!(s, senha_de_recurso());
    }

    #[test]
    fn so_o_site_da_edicao_ou_o_proprio_computador() {
        assert!(site(None).is_ok());
        assert_eq!(site(Some("")).unwrap(), site(None).unwrap());
        assert!(site(Some("http://127.0.0.1:4000")).is_ok());
        assert!(site(Some("https://outro.example.org/functions/v1/app")).is_err());
    }

    #[test]
    fn a_empresa_tem_sempre_nome_e_nif() {
        assert!(empresa(&json!({}), "").is_ok());
        assert!(empresa(&json!({ "empresa": { "nome": " ", "nif": null, "bancos": null } }), "Livraria").is_ok());
        assert!(empresa(&json!({ "empresa": null }), "Livraria").is_ok());
    }
}
