// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! A ligação do KanGest Livraria à base central da livraria (docs/SINCRONIZACAO.md; docs/KANGEST-SINCRONIZACAO.md
//! na raiz da livraria; fase 4 de docs/ECOSSISTEMA.md).
//!
//! - **A fila.** Cada documento emitido, anulado ou facturado entra em `sinc_saida` por um gatilho, na mesma
//!   transacção que o grava (migração 0053). A fila sobrevive a um fecho inesperado e a dias sem Internet.
//! - **O envio.** De 30 em 30 segundos, havendo ligação e documentos na fila, até 100 saem num lote assinado com a
//!   chave Ed25519 deste posto e selado para o centro (`cifra.rs`). Sem documentos, as novidades da Loja online
//!   (loja.rs) pedem-se de 2 em 2 minutos. O centro não grava nada em dobro, por isso repetir um lote é
//!   seguro.
//! - **O catálogo** (catalogo.rs): no mesmo lote, até 100 artigos cujo stock ou preço mudou, com o estado de agora.
//! - **O tamanho do pedido.** Documentos, catálogo, fechos e movimentos juntos nunca passam `MAX_ITENS_LOTE` (`montar_lote`):
//!   o que não cabe segue na volta seguinte, que sai logo.
//! - **As encomendas online** (encomendas.rs): a resposta traz as tarefas (NE, FR, NC, anulações) que este KanGest
//!   emite pela própria API; os resultados seguem no pedido seguinte.
//! - **Sem Internet**, a loja vende como sempre e a fila espera; volta a tentar na volta seguinte. Um documento que o
//!   centro recusa fica com erro e volta a tentar ao fim de 1, 2, 4… minutos (até 6 horas).
//! - As facturas são emitidas e assinadas aqui (AGT); o centro guarda uma cópia que não se altera.
//! - Só o servidor da loja corre o ciclo: num posto em rede, a base e a fila estão no servidor.

pub mod arranque;
pub mod atendimento;
pub mod avisos;
pub mod capas;
pub mod catalogo;
pub mod cifra;
pub mod configuracoes;
pub mod encomendas;
pub mod entrada;
pub mod estado;
pub mod fechos;
pub mod fichas;
pub mod financeiro;
pub mod livro;
pub mod loja;
pub mod modelo;
pub mod pagamentos;
pub mod pessoa;
pub mod primeiro;
pub mod produtos;
pub mod promocoes;
pub mod registos;
pub mod saude;
pub mod series;
pub mod sessoes;
pub mod tempo_real;
pub mod versao;

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::Arc;
use std::time::Duration;

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::SqlitePool;

use crate::db;
use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// Documentos por lote (dentro de `MAX_ITENS_LOTE`).
const LOTE: i64 = 100;
/// Itens do `lote` num pedido: documentos, catálogo, fechos e movimentos juntos (os resultados das tarefas contam à parte
/// no site). A 3/12, logo depois de ligar um KanGest com o histórico do KIGEST, a 1.4.13 juntava até 270 itens (100
/// documentos, 100 do catálogo, 20 fechos e 50 movimentos) e o site, que aceitava 200, recusou o pedido inteiro durante
/// perto de uma hora (400 «No máximo 200 itens por lote.», e aqui «Sem ligação»). O site passou a aceitar 300; isto fica
/// nos 200 para servir qualquer versão dele.
pub const MAX_ITENS_LOTE: i64 = 200;
/// Segundos entre voltas do ciclo em segundo plano. Sem nada para enviar, a volta sai logo (só contagens locais, sem
/// pedidos ao site) e as novidades chegam pelo tempo real ou de 2 em 2 minutos (SONDAGEM); com uma venda na fila, ela
/// segue em segundos (o dono, 2/12: «enviar e receber em tempo real»). Eram 30 s.
pub const INTERVALO: u64 = 3;
/// Permissão para ligar, ver e desligar (a mesma da API e Integrações).
const PERMISSAO: &str = "sistema.api";
/// Sem documentos na fila, pergunta pelas novidades de 2 em 2 minutos: cada pedido é uma chamada à Edge Function, que
/// conta na quota do Supabase (de 30 em 30 segundos seriam ~2 900 por dia e por loja).
const SONDAGEM: i64 = 120;
/// Quando foi o último pedido que o site atendeu.
static ULTIMA_SONDAGEM: AtomicI64 = AtomicI64::new(0);

/// Uma volta de cada vez (o ciclo e o «Sincronizar agora» podiam cruzar-se).
static A_CORRER: AtomicBool = AtomicBool::new(false);

/// Voltas falhadas seguidas (sem Internet, o site em baixo) e quando o ciclo volta a tentar (segundos Unix). Sem
/// Internet trabalha-se com a cópia local, sem pedidos nem avisos a interromper: o ciclo só recua, e tudo o que ficou na
/// fila segue sozinho quando a ligação volta (o tempo real, ao voltar a ligar, sincroniza logo).
static FALHAS: AtomicI64 = AtomicI64::new(0);
static PROXIMA: AtomicI64 = AtomicI64::new(0);

/// Quanto esperar depois de `falhas` voltas falhadas seguidas: 5 s, 10 s, 20 s… até 2 minutos.
pub(crate) fn espera_depois_de_falhas(falhas: i64) -> i64 {
    if falhas <= 0 {
        return 0;
    }
    (5i64 << (falhas - 1).min(5)).min(120)
}

/// Regista como correu uma volta: uma falha empurra a próxima tentativa do ciclo; um sucesso solta-a.
fn registar_volta(r: &AppResult<Value>) {
    let falhou = match r {
        Ok(v) => v.get("erro").is_some(),
        Err(_) => true,
    };
    if falhou {
        let n = FALHAS.fetch_add(1, Ordering::Relaxed) + 1;
        PROXIMA.store(agora_s() + espera_depois_de_falhas(n), Ordering::Relaxed);
    } else {
        FALHAS.store(0, Ordering::Relaxed);
        PROXIMA.store(0, Ordering::Relaxed);
    }
}

/// O ciclo está a recuar depois de falhas (para o indicador do topo: «sem Internet», com a fila à espera).
pub fn a_recuar() -> bool {
    agora_s() < PROXIMA.load(Ordering::Relaxed)
}

/// A vez de correr: enquanto existir, ninguém mais entra; ao sair (mesmo com erro), solta.
struct Vez(&'static AtomicBool);

impl Vez {
    fn tentar(bandeira: &'static AtomicBool) -> Option<Vez> {
        bandeira.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).ok().map(|_| Vez(bandeira))
    }
}

impl Drop for Vez {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

fn agora_s() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

/// Quando volta a tentar um documento que o centro recusou: 1, 2, 4… minutos, até 6 horas.
pub fn proxima_tentativa(tentativas: i64, agora: i64) -> i64 {
    let minutos = (1i64 << tentativas.clamp(0, 9)).min(360);
    agora + minutos * 60
}

/// O modo sem Internet (KANGEST ONE, fase A): quem entrou com a cópia local da conta do site não tem a sessão do site.
/// Quando um pedido que precisa do site falha nessa sessão, a mensagem diz porquê e o que fazer. Nada é bloqueado de
/// antemão: a Internet pode ter voltado entretanto.
pub fn explicar_sem_internet(st: &AppState, r: AppResult<Value>) -> AppResult<Value> {
    match r {
        Err(e) if st.sessao_opcional().is_some_and(|s| s.offline) => Err(AppError::msg(format!(
            "Está no modo sem Internet (entrou com a cópia local da sua conta do site). {e} Quando houver Internet, saia e entre outra vez no KanGest."
        ))),
        r => r,
    }
}

/// O endereço que o painel do site mostra («https://<projecto>.supabase.co/functions/v1/app»), sem a barra do fim.
pub fn normalizar_url(url: &str) -> AppResult<String> {
    let u = url.trim().trim_end_matches('/');
    let u = u.strip_suffix("/kangest/sinc").or_else(|| u.strip_suffix("/kangest/emparelhar")).unwrap_or(u);
    let local = u.starts_with("http://127.0.0.1") || u.starts_with("http://localhost");
    if !(u.starts_with("https://") || local) || u.contains(char::is_whitespace) {
        return Err(AppError::msg("O endereço da ligação começa por https://: copie-o do painel do site (Sistema → Ligação ao KanGest → Postos)."));
    }
    Ok(u.to_string())
}

/// A mensagem de erro que o site mandou, ou o código HTTP.
fn mensagem_do_site(v: &Value, estado: u16) -> String {
    v["message"].as_str().or_else(|| v["error"].as_str()).map(str::to_string).unwrap_or_else(|| format!("O site respondeu {estado}."))
}

/// O `ultimo_erro` é uma recusa do site (respondeu, mas não aceitou o pedido) e não a falta de ligação, que o `Display` de
/// `Falha::SemLigacao` começa por «Sem ligação ao site». Os ecrãs mostram «Recusado pelo site» e não «Sem Internet» ou
/// «Sem ligação»: a 3/12 o dono via «Sem ligação» com a Internet e o site de pé.
pub fn erro_e_recusa(erro: &str) -> bool {
    let e = erro.trim();
    !e.is_empty() && !e.starts_with("Sem ligação ao site")
}

struct Ligacao {
    url: String,
    posto_id: String,
    semente: [u8; 32],
    kid: String,
    centro: String,
}

async fn ligacao(pool: &SqlitePool) -> AppResult<Option<Ligacao>> {
    let Some((url, posto_id, chave, kid, centro)) = sqlx::query_as::<_, (String, String, String, String, String)>(
        "SELECT url, posto_id, chave_assinatura, centro_kid, centro_chave FROM sinc_ligacao WHERE id = 1 AND ativa = 1",
    )
    .fetch_optional(pool)
    .await?
    else {
        return Ok(None);
    };
    let semente = crate::segredos::decifrar(&chave)
        .ok()
        .and_then(|s| B64.decode(s.trim()).ok())
        .and_then(|v| <[u8; 32]>::try_from(v).ok())
        .ok_or_else(|| AppError::msg("A chave deste posto não se abre (o cofre do sistema mudou?): desligue e emparelhe outra vez."))?;
    Ok(Some(Ligacao { url, posto_id, semente, kid, centro }))
}

async fn post(url: String, cabecalhos: Vec<(&'static str, String)>, corpo: Vec<u8>) -> AppResult<crate::http::Resposta> {
    tokio::task::spawn_blocking(move || crate::http::pedido("POST", &url, &cabecalhos, Some(corpo.as_slice()), Duration::from_secs(30)))
        .await
        .map_err(|e| AppError::msg(e.to_string()))?
}

// ---------------------------------------------------------------------------------------------------------------
// A fila e o lote
// ---------------------------------------------------------------------------------------------------------------

/// Põe na fila todos os documentos deste KanGest que ainda não seguiram, também o histórico importado do KIGEST (pedido
/// do dono a 27/11: «migrar todos os dados actuais da loja»; segue marcado como importado). O centro ignora os que já
/// tiver.
pub async fn enfileirar_tudo(pool: &SqlitePool) -> AppResult<i64> {
    let r = sqlx::query(
        "INSERT INTO sinc_saida (documento_id, operacao)
         SELECT d.id, 'emitido' FROM documentos d
          WHERE NOT EXISTS (SELECT 1 FROM sinc_saida s WHERE s.documento_id = d.id AND s.operacao = 'emitido')
          ORDER BY d.id",
    )
    .execute(pool)
    .await?;
    Ok(r.rows_affected() as i64)
}

/// Um documento como vai no lote: o que foi assinado, o `hash_anterior` (o hash do anterior da mesma série, para o
/// centro conferir a cadeia) e as linhas. O estado é o de agora: uma anulação que ainda não seguiu vai já com ele.
pub async fn item_do_documento(pool: &SqlitePool, id: i64) -> AppResult<Option<Value>> {
    let Some(d) = sqlx::query(
        "SELECT d.id, d.tipo_codigo, t.grupo, d.serie, d.numero, d.numero_doc, d.data_emissao, d.data_hora, d.entidade_nif,
                d.entidade_nome, d.total_liquido, d.total_iva, d.total, d.estado, d.motivo_anulacao, d.referencia, d.hash,
                d.hash_controlo, d.hash_versao, d.armazem_id, d.importado,
                COALESCE((SELECT a.hash FROM documentos a
                           WHERE a.tipo_codigo = d.tipo_codigo AND a.serie = d.serie AND a.numero = d.numero - 1), '') AS hash_anterior,
                -- para os relatórios do site (1.4.5): de onde veio a venda, quem a fez, o vencimento, o que falta
                -- pagar e o documento de origem (uma NC aponta para a factura)
                CASE WHEN d.api_chave_id IS NOT NULL THEN 'api' ELSE 'balcao' END AS canal,
                COALESCE(u.nome, '') AS operador, d.data_vencimento AS vencimento, d.valor_pendente,
                COALESCE(o.numero_doc, '') AS doc_origem
           FROM documentos d JOIN tipos_documento t ON t.codigo = d.tipo_codigo
           LEFT JOIN utilizadores u ON u.id = d.utilizador_id
           LEFT JOIN documentos o ON o.id = d.doc_origem_id
          WHERE d.id = ?",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    else {
        return Ok(None);
    };
    let linhas = db::query_json_bind(
        pool,
        "SELECT linha, referencia, descricao, quantidade, preco_unitario, desconto_pct, taxa_iva_pct, valor_liquido, valor_iva, total
           FROM documento_linhas WHERE documento_id = ? ORDER BY linha",
        id,
    )
    .await?;
    let impressao = impressao_do_documento(pool, id).await?;
    Ok(Some(json!({ "tipo": "documento", "documento": db::row_json(&d), "linhas": linhas, "impressao": impressao })))
}

/// O que o site precisa para mostrar o documento como o KanGest o imprime, no talão e no A4 (pedido do dono a 27/11:
/// «implementar o estilo de recibos do KanGest na livraria… visualizar os recibos igual ao do KanGest»):
/// - o nome e a classe do tipo de documento;
/// - o desconto, o que se entregou, o troco e a moeda;
/// - o que se pagou com cada modo de pagamento;
/// - num recibo, os documentos que liquida;
/// - em cada linha, a unidade, a isenção e o lote;
/// - o n.º do certificado com que foi processado (o do KanGest, ou o do KIGEST no histórico importado).
///
/// Não leva os dados do cliente (seguem cifrados, à parte) nem as observações livres.
pub async fn impressao_do_documento(pool: &SqlitePool, id: i64) -> AppResult<Value> {
    let cabecalho = db::query_json_bind(
        pool,
        "SELECT t.descricao AS tipo_desc, t.classe, t.prefixo_extenso, t.texto_rodape, d.total_bruto, d.total_desconto,
                d.total_retencao, d.valor_entregue, d.troco, d.moeda, d.cambio, d.total_moeda, d.motivo, d.importado
           FROM documentos d JOIN tipos_documento t ON t.codigo = d.tipo_codigo WHERE d.id = ?",
        id,
    )
    .await?;
    let mut i = cabecalho.as_array().and_then(|l| l.first().cloned()).unwrap_or_else(|| json!({}));
    let importado = i["importado"].as_i64() == Some(1);
    let certificado = if importado {
        sqlx::query_scalar::<_, String>("SELECT valor FROM config WHERE chave = 'agt.certificado_anterior'")
            .fetch_optional(pool)
            .await?
            .unwrap_or_default()
    } else {
        crate::agt::certificado(pool).await?
    };
    i["certificado"] = json!(certificado.trim());
    i["pagamentos"] = db::query_json_bind(
        pool,
        "SELECT p.modo_codigo, COALESCE(m.descricao, p.modo_codigo) AS descricao, p.valor, p.moeda, p.valor_moeda, p.cambio
           FROM documento_pagamentos p LEFT JOIN modos_pagamento m ON m.codigo = p.modo_codigo
          WHERE p.documento_id = ? ORDER BY p.id",
        id,
    )
    .await?;
    i["liquidacoes"] = db::query_json_bind(
        pool,
        "SELECT d.numero_doc, d.data_emissao, d.total, r.valor FROM recibo_documentos r
           JOIN documentos d ON d.id = r.documento_id WHERE r.recibo_id = ? ORDER BY d.data_emissao, d.id",
        id,
    )
    .await?;
    i["linhas"] = db::query_json_bind(
        pool,
        "SELECT linha, unidade, motivo_isencao, lote, validade FROM documento_linhas WHERE documento_id = ? ORDER BY linha",
        id,
    )
    .await?;
    Ok(i)
}

enum Falha {
    /// Sem resposta (sem Internet, o site em baixo): tenta-se na volta seguinte, sem contar como tentativa.
    SemLigacao(String),
    /// O site respondeu, mas recusou o pedido inteiro.
    Recusado(String),
}

impl std::fmt::Display for Falha {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Falha::SemLigacao(m) => write!(f, "Sem ligação ao site: {m}"),
            Falha::Recusado(m) => write!(f, "{m}"),
        }
    }
}

/// Um pedido ao centro: assinado, selado, e a resposta aberta com a chave da sessão.
async fn enviar(l: &Ligacao, dados: &Value) -> Result<Value, Falha> {
    let recusa = |e: AppError| Falha::Recusado(e.to_string());
    let hora = agora_s().to_string();
    let nonce = cifra::nonce().map_err(recusa)?;
    let claro = serde_json::to_vec(dados).map_err(|e| Falha::Recusado(e.to_string()))?;
    let (envelope, chave_resposta) = cifra::selar(&l.centro, &l.kid, &cifra::aad_do_pedido(&l.posto_id, &hora, &nonce), &claro).map_err(recusa)?;
    let corpo = serde_json::to_vec(&envelope).map_err(|e| Falha::Recusado(e.to_string()))?;
    let assinatura = cifra::assinar(&l.semente, &cifra::mensagem_assinada(&l.posto_id, &hora, &nonce, &corpo)).map_err(recusa)?;
    let cabecalhos = vec![
        ("Content-Type", "application/json".to_string()),
        ("Accept", "application/json".to_string()),
        ("x-kangest-posto", l.posto_id.clone()),
        ("x-kangest-hora", hora),
        ("x-kangest-nonce", nonce.clone()),
        ("x-kangest-assinatura", assinatura),
    ];
    let r = post(format!("{}/kangest/sinc", l.url), cabecalhos, corpo).await.map_err(|e| Falha::SemLigacao(e.to_string()))?;
    let v: Value = serde_json::from_slice(&r.corpo).unwrap_or(Value::Null);
    if r.estado != 200 {
        return Err(Falha::Recusado(mensagem_do_site(&v, r.estado)));
    }
    let selado: cifra::Selado = serde_json::from_value(v).map_err(|_| Falha::Recusado("O site respondeu sem a resposta selada.".into()))?;
    let aberto = cifra::abrir_resposta(&chave_resposta, &nonce, &selado).map_err(recusa)?;
    serde_json::from_slice(&aberto).map_err(|_| Falha::Recusado("A resposta do site não é JSON.".into()))
}

async fn anotar_erro(pool: &SqlitePool, erro: &str) -> AppResult<()> {
    sqlx::query("UPDATE sinc_ligacao SET ultimo_erro = ? WHERE id = 1").bind(erro.chars().take(300).collect::<String>()).execute(pool).await?;
    Ok(())
}

/// Quanto ainda cabe no pedido para a fila seguinte: o que sobra de `MAX_ITENS_LOTE`, sem passar o lote dessa fila.
fn quanto_cabe(usados: usize, lote_da_fila: i64) -> i64 {
    (MAX_ITENS_LOTE - i64::try_from(usados).unwrap_or(i64::MAX)).clamp(0, lote_da_fila)
}

/// O lote de uma volta, sem as fichas (vão no campo `registos`) nem os resultados das tarefas (o site conta-os à parte).
pub(crate) struct Lote {
    /// As linhas de `sinc_saida` (id, documento, tentativas) e os documentos, sem repetidos.
    pub fila: Vec<(i64, i64, i64)>,
    pub ids: Vec<i64>,
    pub itens: Vec<Value>,
    pub catalogo: Vec<catalogo::Pendente>,
    pub fechos: Vec<(i64, i64)>,
    pub financeiro: Vec<(i64, i64)>,
    /// Alguma fila veio cheia ou ficou cortada pelo tamanho do pedido: há mais, e a volta seguinte sai logo.
    pub cheio: bool,
}

/// Os documentos devidos e, com o que sobra de `MAX_ITENS_LOTE`, o catálogo, os fechos e os movimentos, por esta ordem.
pub(crate) async fn montar_lote(pool: &SqlitePool, agora: i64) -> AppResult<Lote> {
    let fila: Vec<(i64, i64, i64)> = sqlx::query_as(
        "SELECT id, documento_id, tentativas FROM sinc_saida WHERE estado IN ('pendente', 'erro') AND proximo_em <= ? ORDER BY id LIMIT ?",
    )
    .bind(agora)
    .bind(LOTE.min(MAX_ITENS_LOTE))
    .fetch_all(pool)
    .await?;
    let mut cheio = fila.len() as i64 == LOTE.min(MAX_ITENS_LOTE);
    let mut ids: Vec<i64> = fila.iter().map(|f| f.1).collect();
    ids.sort_unstable();
    ids.dedup();
    let mut itens = Vec::with_capacity(ids.len());
    for id in &ids {
        if let Some(item) = item_do_documento(pool, *id).await? {
            itens.push(item);
        }
    }
    // o catálogo que mudou (stock, preço, artigos), no mesmo pedido
    let limite = quanto_cabe(itens.len(), catalogo::LOTE);
    let (cat_pendentes, cat_itens) = catalogo::devidos(pool, agora, limite).await?;
    cheio |= cat_pendentes.len() as i64 >= limite;
    itens.extend(cat_itens);
    // os fechos de caixa arquivados, para a cópia no site (sem os nomes dos clientes)
    let limite = quanto_cabe(itens.len(), fechos::LOTE);
    let (fechos_pendentes, fechos_itens) = fechos::devidos(pool, agora, limite).await?;
    cheio |= fechos_pendentes.len() as i64 >= limite;
    itens.extend(fechos_itens);
    // os movimentos da tesouraria, para o ERP central (sem a descrição nem o cliente)
    let limite = quanto_cabe(itens.len(), financeiro::LOTE);
    let (fin_pendentes, fin_itens) = financeiro::devidos(pool, agora, limite).await?;
    cheio |= fin_pendentes.len() as i64 >= limite;
    itens.extend(fin_itens);
    Ok(Lote { fila, ids, itens, catalogo: cat_pendentes, fechos: fechos_pendentes, financeiro: fin_pendentes, cheio })
}

/// O que deu um pedido ao site.
enum Volta {
    Feita { enviados: usize, catalogo: usize, encomendas: usize, produtos: usize, resultado: Value, continuar: bool },
    Falhou(String),
}

/// Um pedido: os documentos devidos (se os houver) e os cursores da Loja online. Cada documento fica feito ou com erro,
/// conforme a resposta; as novidades vão para a cópia local (loja.rs). Mesmo sem documentos o pedido sai: traz as
/// novidades e mostra logo um posto revogado.
async fn volta(st: &AppState, l: &Ligacao) -> AppResult<Volta> {
    let pool = &st.pool;
    let agora = agora_s();
    // os documentos, o catálogo, os fechos e os movimentos, sem passar o que o site aceita num pedido
    let Lote { fila, ids, itens: mut lote, catalogo: cat_pendentes, fechos: fechos_pendentes, financeiro: fin_pendentes, cheio } =
        montar_lote(pool, agora).await?;
    // as fichas (entidades, artigos completos, utilizadores; registos.rs): no campo `registos` do pedido
    let (reg_pendentes, reg_itens) = registos::devidos(pool, agora, registos::LOTE).await?;
    // o que este KanGest fez com as tarefas da volta anterior (as encomendas online; o site conta-as à parte)
    let (tarefas_feitas, tarefas_itens) = encomendas::resultados(pool).await?;
    lote.extend(tarefas_itens);
    let cursores = loja::ler_cursores(pool).await?;
    // o estado deste computador (espaço, cópias, AGT…), para o painel do site (estado.rs)
    let estado_pc = estado::do_computador(st).await;
    // as sessões abertas (quem, perfil, aparelho; nunca tokens), para o painel do site as ver e terminar (sessoes.rs)
    let sessoes_abertas = sessoes::abertas(st).await;
    // o livro único de stock (livro.rs): a abertura, na primeira volta deste posto, e depois os movimentos de stock.
    // Nunca impede o resto da volta.
    if let Err(e) = livro::abrir_se_preciso(pool, &l.posto_id).await {
        eprintln!("Livro de stock: a abertura fica para a volta seguinte ({e}).");
    }
    let livro_devidos = livro::devidos(pool, agora).await.unwrap_or_default();
    let mut dados = json!({ "lote": lote, "cursores": &cursores, "estado": estado_pc, "sessoes": sessoes_abertas, "stock_livro": &livro_devidos.dados });
    // os dados das fichas para os produtos do site que não os têm (fichas.rs). Nunca impedem o resto da volta.
    let livros = fichas::livros_para_o_site(pool, agora).await.unwrap_or_else(|e| {
        eprintln!("Dados dos livros para o site: ficam para a volta seguinte ({e}).");
        Vec::new()
    });
    if !livros.is_empty() {
        dados["livros"] = Value::Array(livros.iter().map(|l| l.item.clone()).collect());
    }
    // as promoções dos artigos para os produtos do site (promocoes.rs). Também nunca impedem o resto da volta.
    let promos = promocoes::para_o_site(pool, agora).await.unwrap_or_else(|e| {
        eprintln!("Promoções para o site: ficam para a volta seguinte ({e}).");
        Vec::new()
    });
    if !promos.is_empty() {
        dados["promocoes"] = Value::Array(promos.iter().map(|p| p.item.clone()).collect());
    }
    if !reg_itens.is_empty() {
        dados["registos"] = Value::Array(reg_itens);
    }
    // as configurações (configuracoes.rs), só quando mudaram e se o pedido ainda as levar dentro do limite do site. Nunca
    // impedem o resto da volta.
    let config = configuracoes::para_enviar(pool, agora).await.unwrap_or_else(|e| {
        eprintln!("Configurações para o site: ficam para a volta seguinte ({e}).");
        None
    });
    let config = config.filter(|(_, f)| {
        let pedido = serde_json::to_string(&dados).map(|t| t.len()).unwrap_or(usize::MAX);
        pedido.saturating_add(serde_json::to_string(f).map_or(usize::MAX, |t| t.len())) <= capas::MAX_PEDIDO
    });
    if let Some((resumo, f)) = &config {
        dados["configuracoes"] = json!({ "resumo": resumo, "dados": f });
    }
    // uma fotografia de um artigo para o produto do site sem capa (capas.rs), se o pedido ainda a levar dentro do limite
    // do site. Nunca impede o resto da volta.
    let foto = match capas::para_o_site(pool, agora).await {
        Ok(f) => f,
        Err(e) => {
            eprintln!("Fotografias para o site: ficam para a volta seguinte ({e}).");
            None
        }
    };
    let foto = foto.filter(|f| {
        let pedido = serde_json::to_string(&dados).map(|t| t.len()).unwrap_or(usize::MAX);
        pedido.saturating_add(f.item["imagem"].as_str().map_or(0, str::len)).saturating_add(512) <= capas::MAX_PEDIDO
    });
    if let Some(f) = &foto {
        dados["fotos"] = json!([f.item]);
    }
    // as configurações de outra loja, num KanGest novo ou a pedido (modelo.rs): pede-se, e a resposta trá-las
    let pedir_modelo = modelo::deve_pedir(st).await.unwrap_or(false);
    if pedir_modelo {
        dados["pedir_modelo"] = json!(true);
    }
    // os dados da livraria num KanGest novo, ou a pedido (arranque.rs): uma página de cada vez
    let pedido_arranque = arranque::proximo_pedido(st).await.unwrap_or_else(|e| {
        eprintln!("Dados da livraria: ficam para a volta seguinte ({e}).");
        None
    });
    if let Some(p) = &pedido_arranque {
        dados["arranque"] = p.clone();
    }
    match enviar(l, &dados).await {
        Ok(r) => {
            // o painel pediu o fim de alguma: termina-se primeiro, antes de tudo o resto
            let revogadas = sessoes::revogar(st, &r["sessoes_revogar"]).await;
            if revogadas > 0 {
                eprintln!("Sincronização: {revogadas} sessão(ões) terminada(s) a pedido do painel do site.");
            }
            livro::concluir(pool, &livro_devidos, &r["stock_livro"], agora).await?;
            if let Some(f) = &foto {
                if let Err(e) = capas::concluir_envio(pool, f, &r["fotos"], agora).await {
                    eprintln!("Fotografias para o site: a resposta não se registou ({e}).");
                }
            }
            if !livros.is_empty() {
                if let Err(e) = fichas::concluir_livros(pool, &livros, &r["livros"], agora).await {
                    eprintln!("Dados dos livros para o site: a resposta não se registou ({e}).");
                }
            }
            if !promos.is_empty() {
                if let Err(e) = promocoes::concluir(pool, &promos, &r["promocoes"], agora).await {
                    eprintln!("Promoções para o site: a resposta não se registou ({e}).");
                }
            }
            if let Some((resumo, _)) = &config {
                if let Err(e) = configuracoes::concluir(pool, resumo, &r["configuracoes"], agora).await {
                    eprintln!("Configurações para o site: a resposta não se registou ({e}).");
                }
            }
            if pedir_modelo {
                if let Err(e) = modelo::concluir(st, &r["modelo_configuracoes"]).await {
                    eprintln!("Configurações de outra loja: não ficaram aplicadas ({e}).");
                }
            }
            // depois das configurações (as taxas de IVA dos artigos vêm com elas)
            let mut arranque_mais = false;
            if let Some(p) = &pedido_arranque {
                match arranque::concluir(st, p, &r["arranque"]).await {
                    Ok(mais) => arranque_mais = mais,
                    Err(e) => eprintln!("Dados da livraria: a página não entrou; volta a pedir-se ({e})."),
                }
            }
            // a versão mínima do KanGest que o site aceita (versao.rs)
            versao::guardar(pool, r["kangest_min_version"].as_str()).await?;
            catalogo::concluir(pool, &cat_pendentes, &catalogo::erros_do_resultado(&r["resultado"]), agora).await?;
            if !reg_pendentes.is_empty() {
                registos::concluir(pool, &reg_pendentes, &r["registos"], agora).await?;
            }
            fechos::concluir(pool, &fechos_pendentes, &fechos::erros_do_resultado(&r["resultado"]), agora).await?;
            financeiro::concluir(pool, &fin_pendentes, &financeiro::erros_do_resultado(&r["resultado"]), agora).await?;
            encomendas::marcar_enviados(pool, &tarefas_feitas).await?;
            // as tarefas novas emitem-se já; os resultados seguem na volta seguinte (logo a seguir, por causa do «continuar»)
            let por_seguir = encomendas::executar(st, &r["tarefas"]).await?;
            let erros: HashMap<i64, String> = r["resultado"]["erros"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|e| Some((e["documento_id"].as_i64()?, e["erro"].as_str().unwrap_or("erro").to_string())))
                .collect();
            let feito = db::agora();
            for (fila_id, documento_id, tentativas) in &fila {
                match erros.get(documento_id) {
                    Some(erro) => {
                        sqlx::query("UPDATE sinc_saida SET estado = 'erro', tentativas = tentativas + 1, proximo_em = ?, erro = ? WHERE id = ?")
                            .bind(proxima_tentativa(*tentativas, agora))
                            .bind(erro.chars().take(300).collect::<String>())
                            .bind(fila_id)
                            .execute(pool)
                            .await?;
                    }
                    None => {
                        sqlx::query("UPDATE sinc_saida SET estado = 'feito', feito_em = ?, erro = '' WHERE id = ?").bind(&feito).bind(fila_id).execute(pool).await?;
                    }
                }
            }
            sqlx::query(
                "UPDATE sinc_ligacao SET ultima_sinc = ?, ultimo_erro = '', posto_nome = COALESCE(?, posto_nome), loja = COALESCE(?, loja),
                   site_url = COALESCE(NULLIF(?, ''), site_url), auth_url = COALESCE(NULLIF(?, ''), auth_url),
                   auth_apikey = COALESCE(NULLIF(?, ''), auth_apikey), tempo_real_topico = COALESCE(?, tempo_real_topico) WHERE id = 1",
            )
            .bind(&feito)
            .bind(r["posto"]["nome"].as_str())
            .bind(r["posto"]["loja"].as_str())
            .bind(r["site"].as_str().unwrap_or_default())
            .bind(r["auth"]["url"].as_str().unwrap_or_default())
            .bind(r["auth"]["apikey"].as_str().unwrap_or_default())
            .bind(r["tempo_real"]["topico"].as_str())
            .execute(pool)
            .await?;
            // o prefixo das séries deste posto, único na rede (series.rs): nos postos sem prefixo, sozinho
            if let Err(e) = series::aplicar(st, &r["posto"]).await {
                eprintln!("KanGest: o prefixo das séries do site não ficou aplicado ({e}).");
            }
            // as encomendas novas (não na primeira cópia, que traz todas de uma vez) avisam no computador da loja
            let primeira = cursores["encomendas"].as_object().is_none_or(|o| o.is_empty());
            let novas = if primeira { Vec::new() } else { loja::encomendas_novas(pool, &r["novidades"]).await? };
            let (encomendas, produtos) = loja::aplicar(pool, &r["novidades"]).await?;
            avisar_encomendas_novas(&novas);
            // os dados dos livros do site nas fichas dos artigos que não os têm (fichas.rs)
            if produtos > 0 && fichas::ligado(pool).await {
                if let Err(e) = fichas::completar(pool).await {
                    eprintln!("Dados dos livros do site: ficam para a volta seguinte ({e}).");
                }
            }
            if encomendas > 0 || produtos > 0 {
                crate::nativo::avisar_ecra("loja-novidades");
            }
            // o que já seguiu há mais de 30 dias sai da fila
            sqlx::query("DELETE FROM sinc_saida WHERE estado = 'feito' AND feito_em < strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime', '-30 days')")
                .execute(pool)
                .await?;
            let mais = ["encomendas", "produtos", "igrejas"].iter().any(|k| r["novidades"]["mais"][k].as_bool() == Some(true));
            Ok(Volta::Feita {
                enviados: ids.len(),
                catalogo: cat_pendentes.len(),
                encomendas,
                produtos,
                resultado: r["resultado"].clone(),
                continuar: cheio
                    || reg_pendentes.len() as i64 == registos::LOTE
                    || por_seguir > 0
                    || livro_devidos.cheio()
                    || livros.len() == fichas::MAX_LIVROS
                    || promos.len() == promocoes::MAX
                    || arranque_mais
                    || mais,
            })
        }
        Err(Falha::SemLigacao(m)) => {
            let erro = Falha::SemLigacao(m).to_string();
            anotar_erro(pool, &erro).await?;
            Ok(Volta::Falhou(erro))
        }
        Err(Falha::Recusado(m)) => {
            // o pedido inteiro foi recusado (posto revogado, relógio errado…): os documentos esperam, cada vez mais
            for (fila_id, _, tentativas) in &fila {
                sqlx::query("UPDATE sinc_saida SET tentativas = tentativas + 1, proximo_em = ? WHERE id = ?")
                    .bind(proxima_tentativa(*tentativas, agora))
                    .bind(fila_id)
                    .execute(pool)
                    .await?;
            }
            catalogo::adiar(pool, &cat_pendentes, agora).await?;
            registos::adiar(pool, &reg_pendentes, agora, "O site recusou o pedido.").await?;
            if config.is_some() {
                configuracoes::adiar(pool, agora, "O site recusou o pedido.").await?;
            }
            anotar_erro(pool, &m).await?;
            Ok(Volta::Falhou(m))
        }
    }
}

/// Um aviso do sistema por encomenda nova (até 3; mais do que isso, um só com o número).
fn avisar_encomendas_novas(novas: &[(String, String)]) {
    if novas.len() > 3 {
        crate::nativo::notificar("loja-encomendas-novas", "Encomendas novas na loja online", &format!("{} encomendas novas para esta loja.", novas.len()));
        return;
    }
    for (numero, cliente) in novas {
        let texto = if cliente.is_empty() { numero.clone() } else { format!("{numero} · {cliente}") };
        crate::nativo::notificar(&format!("loja-encomenda-{numero}"), "Encomenda nova na loja online", &texto);
    }
}

/// Uma volta do ciclo em segundo plano: os documentos saem logo; sem documentos, as novidades de 2 em 2 minutos.
/// Depois de falhas seguidas espera (espera_depois_de_falhas), em vez de tentar de 3 em 3 segundos sem Internet.
pub async fn ciclo(st: &AppState) -> AppResult<Value> {
    if a_recuar() {
        return Ok(json!({ "ligada": true, "enviados": 0, "em_espera": true, "a_recuar": true }));
    }
    let r = ciclo_com(st, false).await;
    registar_volta(&r);
    r
}

/// Uma volta: até 10 pedidos seguidos, enquanto houver documentos na fila ou novidades no site. `forcar` (o
/// «Sincronizar agora») pergunta ao site mesmo sem documentos e antes dos 2 minutos.
async fn ciclo_com(st: &AppState, forcar: bool) -> AppResult<Value> {
    let Some(_vez) = Vez::tentar(&A_CORRER) else {
        return Ok(json!({ "ocupado": true }));
    };
    let pool = &st.pool;
    let Some(l) = ligacao(pool).await? else {
        return Ok(json!({ "ligada": false }));
    };
    if !forcar {
        let devidos: i64 = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM sinc_saida WHERE estado IN ('pendente', 'erro') AND proximo_em <= ?")
            .bind(agora_s())
            .fetch_one(pool)
            .await?
            + catalogo::devidos_agora(pool, agora_s()).await?
            + registos::devidos_agora(pool, agora_s()).await?
            + encomendas::por_enviar(pool).await?;
        if devidos == 0
            && !pessoa::ha_comandos(pool).await?
            && !arranque::devido(st).await.unwrap_or(false)
            && agora_s() - ULTIMA_SONDAGEM.load(Ordering::Relaxed) < SONDAGEM
        {
            return Ok(json!({ "ligada": true, "enviados": 0, "em_espera": true }));
        }
    }
    let (mut enviados, mut cat, mut encomendas, mut produtos) = (0, 0, 0, 0);
    let mut resultado = Value::Null;
    for _ in 0..10 {
        match volta(st, &l).await? {
            Volta::Feita { enviados: e, catalogo: c, encomendas: n, produtos: p, resultado: r, continuar } => {
                ULTIMA_SONDAGEM.store(agora_s(), Ordering::Relaxed);
                enviados += e;
                cat += c;
                encomendas += n;
                produtos += p;
                resultado = r;
                if !continuar {
                    break;
                }
            }
            Volta::Falhou(erro) => return Ok(json!({ "ligada": true, "enviados": enviados, "erro": erro })),
        }
    }
    // com ligação, as alterações às encomendas que ficaram à espera (pessoa.rs), em nome de quem as fez
    let comandos = pessoa::enviar_comandos(pool).await.unwrap_or(0);
    Ok(json!({ "ligada": true, "enviados": enviados, "catalogo": cat, "encomendas": encomendas, "produtos": produtos, "comandos": comandos, "resultado": resultado }))
}

/// Sincroniza já, mesmo sem documentos na fila (depois de uma alteração a uma encomenda, para a cópia local a ter; um
/// sinal do tempo real; o tempo real a voltar a ligar). Não espera pelo recuo: é sinal de que há ligação.
pub(crate) async fn sincronizar_ja(st: &AppState) -> AppResult<Value> {
    let r = ciclo_com(st, true).await;
    registar_volta(&r);
    r
}

/// O ciclo em segundo plano, como os avisos da API (webhooks.rs): só no servidor da loja.
pub fn iniciar(st: Arc<AppState>) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(INTERVALO)).await;
            if crate::rede::config().cliente() {
                continue;
            }
            if let Err(e) = ciclo(&st).await {
                eprintln!("Ligação à livraria: {e}");
            }
        }
    });
}

// ---------------------------------------------------------------------------------------------------------------
// Os métodos do ecrã (Livraria → Ligação ao site)
// ---------------------------------------------------------------------------------------------------------------

#[derive(Deserialize)]
struct EmparelharIn {
    url: String,
    codigo: String,
}

/// Emparelha este KanGest com um posto criado no painel do site: gera a chave Ed25519 (só a pública sai), regista-a
/// com o código de uso único e guarda a chave do centro. A semente fica cifrada com a chave mestra (segredos.rs).
async fn emparelhar(st: &AppState, e: EmparelharIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let url = normalizar_url(&e.url)?;
    let codigo: String = e.codigo.chars().filter(char::is_ascii_alphanumeric).collect::<String>().to_ascii_uppercase();
    if codigo.len() != 8 {
        return Err(AppError::msg("Escreva o código de 8 letras que o painel do site mostrou."));
    }
    let semente = cifra::nova_semente()?;
    let corpo = serde_json::to_vec(&json!({
        "codigo": codigo,
        "chave_publica": cifra::chave_publica(&semente)?,
        "versao": format!("{} Livraria", env!("CARGO_PKG_VERSION")),
    }))?;
    let cabecalhos = vec![("Content-Type", "application/json".to_string()), ("Accept", "application/json".to_string())];
    let r = post(format!("{url}/kangest/emparelhar"), cabecalhos, corpo).await.map_err(|e| AppError::msg(format!("Sem ligação ao site: {e}")))?;
    let v: Value = serde_json::from_slice(&r.corpo).unwrap_or(Value::Null);
    if r.estado != 200 {
        return Err(AppError::msg(mensagem_do_site(&v, r.estado)));
    }
    guardar_ligacao(st, &url, &semente, &v).await
}

/// Guarda a ligação que o site deu (o posto, a chave do centro e o Auth) e põe tudo na fila: o mesmo para o código do
/// painel e para a ligação com a conta do site.
async fn guardar_ligacao(st: &AppState, url: &str, semente: &[u8; 32], v: &Value) -> AppResult<Value> {
    gravar_ligacao(st, url, semente, v).await?;
    let mut e = estado(st).await?;
    if let Some(aviso) = aviso_do_relogio(v) {
        e["aviso"] = json!(aviso);
    }
    Ok(e)
}

/// O relógio deste computador está longe da hora do site (os envios assinados só valem cinco minutos).
fn aviso_do_relogio(v: &Value) -> Option<&'static str> {
    let hora = v["hora"].as_i64().unwrap_or(0);
    (hora > 0 && (agora_s() - hora).abs() > 120)
        .then_some("A hora deste computador está diferente da hora certa: acerte o relógio, senão o site recusa os envios.")
}

/// Grava a ligação e põe tudo na fila. Não precisa de sessão: serve também o primeiro arranque (primeiro.rs).
async fn gravar_ligacao(st: &AppState, url: &str, semente: &[u8; 32], v: &Value) -> AppResult<()> {
    let (Some(posto_id), Some(kid), Some(centro)) = (v["posto"]["id"].as_str(), v["centro"]["kid"].as_str(), v["centro"]["chave_publica"].as_str()) else {
        return Err(AppError::msg("O site respondeu sem o posto ou sem a chave do centro."));
    };
    if B64.decode(centro).map(|c| c.len()).unwrap_or(0) != 32 {
        return Err(AppError::msg("A chave do centro que o site mandou não é válida."));
    }
    let anterior: Option<String> = sqlx::query_scalar("SELECT posto_id FROM sinc_ligacao WHERE id = 1").fetch_optional(&st.pool).await?;
    if anterior.is_none() {
        // KANGEST ONE (A2): o prazo das contas locais conta a partir da ligação ao site
        crate::services::auth::prazo_das_contas_locais_ao_ligar(&st.pool).await?;
    }
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, posto_nome, loja, chave_assinatura, centro_kid, centro_chave, ativa, emparelhado_em, ultimo_erro)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, 1, ?, '')
         ON CONFLICT(id) DO UPDATE SET url = excluded.url, posto_id = excluded.posto_id, posto_nome = excluded.posto_nome, loja = excluded.loja,
           chave_assinatura = excluded.chave_assinatura, centro_kid = excluded.centro_kid, centro_chave = excluded.centro_chave, ativa = 1,
           emparelhado_em = excluded.emparelhado_em, ultimo_erro = ''",
    )
    .bind(url)
    .bind(posto_id)
    .bind(v["posto"]["nome"].as_str().unwrap_or_default())
    .bind(v["posto"]["loja"].as_str().unwrap_or_default())
    .bind(crate::segredos::cifrar(&B64.encode(semente)))
    .bind(kid)
    .bind(centro)
    .bind(db::agora())
    .execute(&st.pool)
    .await?;
    // para as pessoas entrarem com a conta do site (pessoa.rs) e o tempo real (tempo_real.rs)
    sqlx::query("UPDATE sinc_ligacao SET auth_url = ?, auth_apikey = ?, tempo_real_topico = ?, site_url = COALESCE(NULLIF(?, ''), site_url) WHERE id = 1")
        .bind(v["auth"]["url"].as_str().unwrap_or_default())
        .bind(v["auth"]["apikey"].as_str().unwrap_or_default())
        .bind(v["tempo_real"]["topico"].as_str().unwrap_or_default())
        .bind(v["site"].as_str().unwrap_or_default())
        .execute(&st.pool)
        .await?;
    // outro posto: o que já tinha seguido foi para o anterior, por isso volta tudo à fila; e a cópia da Loja online
    // era de outra loja
    if anterior.as_deref().is_some_and(|a| a != posto_id) {
        sqlx::query("DELETE FROM sinc_saida").execute(&st.pool).await?;
        loja::apagar(&st.pool).await?;
        catalogo::apagar(&st.pool).await?;
        fechos::apagar(&st.pool).await?;
        financeiro::apagar(&st.pool).await?;
        livro::apagar(&st.pool).await?;
        registos::apagar(&st.pool).await?;
    }
    // as configurações seguem na primeira volta (também ao ligar outra vez ao mesmo posto)
    configuracoes::repetir(&st.pool).await?;
    enfileirar_tudo(&st.pool).await?;
    // as fichas (entidades, artigos completos, utilizadores) seguem todas uma vez
    registos::enfileirar_tudo(&st.pool).await?;
    // os fechos de caixa arquivados também seguem (o site guarda uma cópia)
    fechos::enfileirar_tudo(&st.pool).await?;
    // os movimentos da tesouraria (o ERP central: financeiro.rs), os do último ano
    financeiro::enfileirar_tudo(&st.pool).await?;
    // o catálogo todo segue uma vez: o site fica com o stock e os preços de agora
    catalogo::enfileirar_tudo(&st.pool).await?;
    Ok(())
}

// ---------------------------------------------------------------------------------------------------------------
// A ligação automática com a conta do site (pedido do dono a 27/11)
// ---------------------------------------------------------------------------------------------------------------

/// O site da livraria (a Edge Function) que um KanGest por ligar conhece: o da compilação (`KANGEST_SITE_PADRAO`) ou o da
/// produção. Não é segredo: é o mesmo endereço que o painel mostra.
pub const SITE_PADRAO: &str = match option_env!("KANGEST_SITE_PADRAO") {
    Some(s) => s,
    None => "https://bggqkjjqbjhbjsckzopj.supabase.co/functions/v1/app",
};

#[derive(Deserialize, Default)]
struct SiteIn {
    #[serde(default)]
    url: Option<String>,
}

/// O Auth do site (o endereço e a chave pública), pela rota pública `/kangest/auth`.
async fn auth_do_site(url: &str) -> AppResult<(String, String)> {
    let (estado, v) = pessoa::pedido("GET", format!("{url}/kangest/auth"), vec![("Accept", "application/json".to_string())], None)
        .await
        .map_err(|e| AppError::msg(format!("Sem ligação ao site: {}", e.texto())))?;
    match (v["auth"]["url"].as_str(), v["auth"]["apikey"].as_str()) {
        (Some(u), Some(k)) if estado == 200 && u.starts_with("http") && !k.is_empty() => Ok((u.trim_end_matches('/').to_string(), k.to_string())),
        _ => Err(AppError::msg("O site ainda não tem a ligação automática: ligue com o código do painel (em baixo).")),
    }
}

/// Para o ecrã da ligação automática: o site (o de omissão ou o escrito) e as lojas dele, para escolher a desta.
async fn ligar_inicio(st: &AppState, i: SiteIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let url = normalizar_url(i.url.as_deref().filter(|u| !u.trim().is_empty()).unwrap_or(SITE_PADRAO))?;
    let (auth_url, apikey) = auth_do_site(&url).await?;
    let lojas = match pessoa::pedido(
        "GET",
        format!("{auth_url}/rest/v1/physical_stores?select=id,name,province&active=eq.true&order=name"),
        pessoa::cabecalhos(&apikey, None),
        None,
    )
    .await
    {
        Ok((200, l)) if l.is_array() => l,
        _ => json!([]),
    };
    Ok(json!({ "url": url, "lojas": lojas }))
}

#[derive(Deserialize)]
struct ComContaIn {
    #[serde(default)]
    url: Option<String>,
    email: String,
    senha: String,
    /// o código dos dois passos, na segunda volta
    #[serde(default)]
    codigo: Option<String>,
    #[serde(default)]
    store_id: Option<String>,
    #[serde(default)]
    nome: Option<String>,
}

/// Liga este KanGest com a conta do site de quem tem «Gerir configurações»: entra no Auth do site (com os dois passos,
/// se os tem), e o site cria o posto e emparelha-o no mesmo pedido, com a chave pública que se gera aqui. A sessão da
/// pessoa serve só para este pedido e nunca se guarda.
async fn ligar_com_a_conta(st: &AppState, i: ComContaIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let url = normalizar_url(i.url.as_deref().filter(|u| !u.trim().is_empty()).unwrap_or(SITE_PADRAO))?;
    let email = i.email.trim().to_lowercase();
    if !email.contains('@') || i.senha.is_empty() {
        return Err(AppError::msg("Escreva o email e a senha da sua conta do site."));
    }
    let (auth_url, apikey) = auth_do_site(&url).await?;
    let pedir = |metodo: &'static str, caminho: String, token: Option<String>, corpo: Value| {
        let apikey = apikey.clone();
        let auth_url = auth_url.clone();
        async move {
            pessoa::pedido(metodo, format!("{auth_url}{caminho}"), pessoa::cabecalhos(&apikey, token.as_deref()), Some(corpo))
                .await
                .map_err(|e| AppError::msg(format!("Sem ligação ao site: {}", e.texto())))
        }
    };
    let (estado, v) = pedir("POST", "/auth/v1/token?grant_type=password".into(), None, json!({ "email": email, "password": i.senha })).await?;
    let Some(mut token) = v["access_token"].as_str().filter(|_| estado == 200).map(str::to_string) else {
        return Err(AppError::msg(pessoa::mensagem(&v, estado)));
    };
    // com os dois passos, a sessão só serve depois do código (aal2), como no painel
    if let Some(factor) = entrada::factor_totp(&v) {
        let codigo: String = i.codigo.unwrap_or_default().chars().filter(char::is_ascii_digit).collect();
        if codigo.len() != 6 {
            return Ok(json!({ "dois_passos": true }));
        }
        let (estado, d) = pedir("POST", format!("/auth/v1/factors/{factor}/challenge"), Some(token.clone()), json!({})).await?;
        let Some(desafio) = d["id"].as_str().filter(|_| estado == 200).map(str::to_string) else {
            return Err(AppError::msg(pessoa::mensagem(&d, estado)));
        };
        let (estado, t) = pedir("POST", format!("/auth/v1/factors/{factor}/verify"), Some(token.clone()), json!({ "challenge_id": desafio, "code": codigo })).await?;
        match t["access_token"].as_str().filter(|_| estado == 200) {
            Some(novo) => token = novo.to_string(),
            None => return Err(AppError::msg(pessoa::mensagem(&t, estado))),
        }
    }
    let semente = cifra::nova_semente()?;
    let corpo = serde_json::to_vec(&json!({
        "chave_publica": cifra::chave_publica(&semente)?,
        "versao": format!("{} Livraria", env!("CARGO_PKG_VERSION")),
        "store_id": i.store_id.unwrap_or_default(),
        "nome": i.nome.unwrap_or_default(),
    }))?;
    let cabecalhos = vec![
        ("Content-Type", "application/json".to_string()),
        ("Accept", "application/json".to_string()),
        ("Authorization", format!("Bearer {token}")),
    ];
    let r = post(format!("{url}/kangest/ligar-com-a-conta"), cabecalhos, corpo).await.map_err(|e| AppError::msg(format!("Sem ligação ao site: {e}")))?;
    let v: Value = serde_json::from_slice(&r.corpo).unwrap_or(Value::Null);
    if r.estado != 200 {
        return Err(AppError::msg(mensagem_do_site(&v, r.estado)));
    }
    guardar_ligacao(st, &url, &semente, &v).await
}

async fn estado(st: &AppState) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let ligacao = sqlx::query(
        "SELECT url, posto_id, posto_nome, loja, ativa, emparelhado_em, ultima_sinc, ultimo_erro FROM sinc_ligacao WHERE id = 1",
    )
    .fetch_optional(&st.pool)
    .await?
    .map(|r| db::row_json(&r));
    let contagem: Vec<(String, i64)> = sqlx::query_as("SELECT estado, COUNT(*) FROM sinc_saida GROUP BY estado").fetch_all(&st.pool).await?;
    let conta = |e: &str| contagem.iter().find(|(k, _)| k == e).map(|(_, n)| *n).unwrap_or(0);
    let erros = db::query_json(
        &st.pool,
        "SELECT s.id, s.documento_id, d.numero_doc, s.operacao, s.tentativas, s.erro, s.proximo_em
           FROM sinc_saida s LEFT JOIN documentos d ON d.id = s.documento_id
          WHERE s.estado = 'erro' ORDER BY s.id DESC LIMIT 20",
    )
    .await?;
    // o site respondeu e recusou (não é falta de ligação): o ecrã diz «Recusado pelo site»
    let recusado = ligacao.as_ref().and_then(|l| l["ultimo_erro"].as_str()).is_some_and(erro_e_recusa);
    Ok(json!({
        "ligada": ligacao.is_some(),
        "ligacao": ligacao,
        "recusado": recusado,
        "pendentes": conta("pendente") + conta("erro"),
        "com_erro": conta("erro"),
        "feitos": conta("feito"),
        "erros": erros,
        "catalogo": catalogo::contagem(&st.pool).await?,
        "registos": registos::contagem(&st.pool).await?,
        "configuracoes": configuracoes::estado(&st.pool).await?,
        "livro": livro::contagem(&st.pool).await?,
        "intervalo": INTERVALO,
    }))
}

async fn agora(st: &AppState) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let r = ciclo_com(st, true).await?;
    let mut e = estado(st).await?;
    e["volta"] = r;
    Ok(e)
}

async fn repetir(st: &AppState) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    sqlx::query("UPDATE sinc_saida SET estado = 'pendente', tentativas = 0, proximo_em = 0 WHERE estado = 'erro'").execute(&st.pool).await?;
    catalogo::repetir(&st.pool).await?;
    registos::repetir(&st.pool).await?;
    configuracoes::repetir(&st.pool).await?;
    estado(st).await
}

/// Desliga este KanGest do site: a chave deste posto e a cópia da Loja online são apagadas. O posto continua no painel
/// do site até alguém o revogar lá.
async fn desligar(st: &AppState) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    // a chave interna das encomendas online desactiva-se (antes de a ligação sair, que é ela que a aponta)
    encomendas::apagar(&st.pool).await?;
    sqlx::query("DELETE FROM sinc_ligacao").execute(&st.pool).await?;
    // a fila toda: ao ligar outra vez (ao mesmo posto ou a outro), tudo o que este KanGest emitiu volta a seguir; o
    // mesmo posto não grava nada em dobro, e outro posto fica com tudo, como ao ligar a outro posto sem desligar
    sqlx::query("DELETE FROM sinc_saida").execute(&st.pool).await?;
    catalogo::apagar(&st.pool).await?;
    fechos::apagar(&st.pool).await?;
    financeiro::apagar(&st.pool).await?;
    // o livro de stock abre outra vez na ligação seguinte (só o que faltar entra no livro do site)
    livro::apagar(&st.pool).await?;
    registos::apagar(&st.pool).await?;
    // sem ligação, a versão mínima do site deixa de valer
    versao::guardar(&st.pool, None).await?;
    // a cópia da Loja online tem dados de clientes, e as sessões do site são das pessoas: sem ligação, não ficam
    loja::apagar(&st.pool).await?;
    pessoa::apagar_tudo(&st.pool).await?;
    estado(st).await
}

/// Despachante próprio dos métodos `sinc.*` (services/mod.rs: o `match` grande já usa muita pilha).
pub async fn despachar(st: &AppState, metodo: &str, params: Value) -> AppResult<Value> {
    match metodo {
        "estado" => estado(st).await,
        "emparelhar" => emparelhar(st, serde_json::from_value(params)?).await,
        // a ligação automática com a conta do site
        "ligar_inicio" => ligar_inicio(st, serde_json::from_value(params).unwrap_or_default()).await,
        "ligar_com_a_conta" => ligar_com_a_conta(st, serde_json::from_value(params)?).await,
        "agora" => agora(st).await,
        "repetir" => repetir(st).await,
        "desligar" => desligar(st).await,
        "encomendas" => encomendas::estado(st).await,
        "encomendas.configurar" => encomendas::configurar(st, serde_json::from_value(params)?).await,
        "encomendas.desligar" => encomendas::desligar(st).await,
        // o prefixo das séries que o site deu (series.rs)
        "series" => series::estado(st).await,
        "series.usar_do_site" => series::usar_do_site(st).await,
        // as configurações de outra loja (modelo.rs)
        "modelo" => modelo::estado(st).await,
        "modelo.pedir" => modelo::pedir(st).await,
        // os dados da livraria num KanGest novo (arranque.rs)
        "arranque" => arranque::estado(st).await,
        "arranque.pedir" => arranque::pedir(st).await,
        _ => Err(AppError::msg(format!("Método desconhecido: sinc.{metodo}"))),
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn sem_internet_o_ciclo_recua_ate_dois_minutos() {
        assert_eq!(espera_depois_de_falhas(0), 0);
        assert_eq!(espera_depois_de_falhas(1), 5);
        assert_eq!(espera_depois_de_falhas(2), 10);
        assert_eq!(espera_depois_de_falhas(3), 20);
        assert_eq!(espera_depois_de_falhas(5), 80);
        assert_eq!(espera_depois_de_falhas(6), 120);
        assert_eq!(espera_depois_de_falhas(50), 120);
        // a volta seguinte, com uma venda na fila, sai em segundos (não espera pelos 30 de antes); verificado ao compilar
        const { assert!(INTERVALO <= 5) };
    }

    #[test]
    fn uma_volta_falhada_recua_e_uma_certa_solta() {
        registar_volta(&Ok(json!({ "ligada": true, "erro": "sem Internet" })));
        assert!(a_recuar());
        registar_volta(&Ok(json!({ "ligada": true, "enviados": 1 })));
        assert!(!a_recuar());
        assert_eq!(FALHAS.load(Ordering::Relaxed), 0);
    }

    #[test]
    fn o_site_por_omissao_e_um_endereco_valido() {
        let u = normalizar_url(SITE_PADRAO).unwrap();
        assert!(u.starts_with("https://") && u.ends_with("/functions/v1/app"), "{u}");
    }

    #[test]
    fn tentativas_cada_vez_mais_espacadas_ate_6_horas() {
        assert_eq!(proxima_tentativa(0, 1000), 1000 + 60);
        assert_eq!(proxima_tentativa(1, 1000), 1000 + 120);
        assert_eq!(proxima_tentativa(3, 1000), 1000 + 480);
        assert_eq!(proxima_tentativa(9, 1000), 1000 + 360 * 60);
        assert_eq!(proxima_tentativa(50, 1000), 1000 + 360 * 60);
    }

    #[test]
    fn endereco_do_painel() {
        let u = "https://abc.supabase.co/functions/v1/app";
        assert_eq!(normalizar_url(&format!(" {u}/ ")).unwrap(), u);
        assert_eq!(normalizar_url(&format!("{u}/kangest/sinc")).unwrap(), u);
        assert_eq!(normalizar_url(&format!("{u}/kangest/emparelhar")).unwrap(), u);
        assert!(normalizar_url("http://abc.supabase.co/functions/v1/app").is_err());
        assert!(normalizar_url("abc.supabase.co").is_err());
        assert!(normalizar_url("http://127.0.0.1:54321/functions/v1/app").is_ok());
    }

    #[test]
    fn mensagem_do_site_ou_o_codigo() {
        assert_eq!(mensagem_do_site(&json!({ "message": "Código inválido." }), 400), "Código inválido.");
        assert_eq!(mensagem_do_site(&Value::Null, 502), "O site respondeu 502.");
    }

    #[test]
    fn o_pedido_nunca_passa_o_que_o_site_aceita() {
        // os documentos primeiro; o catálogo, os fechos e os movimentos levam o que sobra
        assert_eq!(quanto_cabe(0, fechos::LOTE), fechos::LOTE);
        assert_eq!(quanto_cabe(100, catalogo::LOTE), 100);
        assert_eq!(quanto_cabe(170, financeiro::LOTE), 30);
        assert_eq!(quanto_cabe(200, fechos::LOTE), 0);
        assert_eq!(quanto_cabe(500, catalogo::LOTE), 0);
        // o pior caso, com todas as filas cheias: era 270 na 1.4.13, e o site recusava o pedido inteiro acima de 200
        let mut usados = LOTE.min(MAX_ITENS_LOTE);
        for lote in [catalogo::LOTE, fechos::LOTE, financeiro::LOTE] {
            usados += quanto_cabe(usize::try_from(usados).unwrap(), lote);
        }
        assert_eq!(usados, MAX_ITENS_LOTE);
    }

    #[test]
    fn a_recusa_do_site_nao_e_falta_de_ligacao() {
        assert!(erro_e_recusa("No máximo 200 itens por lote."));
        assert!(erro_e_recusa("Assinatura inválida."));
        assert!(!erro_e_recusa(&Falha::SemLigacao("tempo esgotado".into()).to_string()));
        assert!(!erro_e_recusa(""));
        assert!(!erro_e_recusa("   "));
    }

    #[test]
    fn uma_volta_de_cada_vez() {
        // uma bandeira só deste teste: os testes correm em paralelo com o da fila (services/tests.rs)
        static TESTE: AtomicBool = AtomicBool::new(false);
        let a = Vez::tentar(&TESTE);
        assert!(a.is_some());
        assert!(Vez::tentar(&TESTE).is_none());
        drop(a);
        assert!(Vez::tentar(&TESTE).is_some());
    }
}
