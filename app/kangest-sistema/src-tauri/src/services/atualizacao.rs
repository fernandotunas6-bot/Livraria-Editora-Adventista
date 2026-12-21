// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! Verificar Atualização (Nb_Atualizacao do KIGEST GC).
//!
//! A origem é um endereço (http/https) ou uma pasta partilhada na rede com o ficheiro
//! `kangest-atualizacao.json`:
//!
//! ```json
//! { "versao": "0.2.0", "data": "2026-12-01", "notas": "…",
//!   "pacotes": { "windows-x86_64": { "ficheiro": "KanGest_0.2.0_x64-setup.exe", "sha256": "…", "assinatura": "…" },
//!                "macos-aarch64":  { "ficheiro": "KanGest_0.2.0_aarch64.dmg", "sha256": "…" } } }
//! ```
//!
//! O pacote é sempre conferido pelo SHA-256 do manifesto. Com uma chave pública configurada
//! (minisign, a mesma do `tauri signer`), a assinatura do pacote passa a ser obrigatória.
//! Antes de instalar é feita uma cópia de segurança da base, verificada (`copias/kangest-antes-de-<versão>.db`): é a
//! que se oferece se a verificação depois da actualização encontrar problemas (services/verificacao.rs).
//!
//! Sem origem escrita, usa-se a oficial da edição; se ela não responder (o domínio .ao em baixo), a mesma publicação no
//! endereço da Cloudflare sem o domínio (`ORIGEM_DE_RECURSO`, a opção C da análise de 28/11). As actualizações
//! procuram-se sozinhas ao abrir o KanGest e depois de hora a hora, no computador que guarda a base (`iniciar`). Com uma
//! versão nova, descarrega-se e confere-se sozinha (o SHA-256 e a assinatura) e avisa-se: uma notificação no computador
//! e a faixa no topo do programa com «Actualizar agora» (components/AvisoActualizacao.tsx). A procura e o descarregar
//! sozinhos desligam-se em Sobre o KanGest.
//!
//! Instalar é um clique de quem tem a permissão (`agora`): faz a cópia da base, fecha o KanGest, instala a versão nova e
//! volta a abri-lo: no Windows pelo instalador sem perguntas, no Mac trocando a aplicação a partir do .dmg (pedido do
//! dono a 30/11: «permita que o KanGest se actualize sozinho sempre que há uma nova versão, com um botão no topo»).
//!
//! Desde a 1.4.13, a versão nova já descarregada também se instala sozinha, com os mesmos passos, nos momentos em que
//! não pára ninguém (`altura_de_instalar`; pedido do dono a 1/12: «actualizar automaticamente sem ter de instalar
//! novamente»): ao abrir o KanGest, antes de alguém entrar; quando ninguém o usa há 10 minutos (sem sessão, ou com ela
//! bloqueada), num computador de que nenhum outro depende; e de madrugada, das 2h às 5h, com a loja fechada. Uma
//! instalação que não pegou (o KanGest voltou a abrir na versão antiga) não se repete antes de 6 horas, e ao fim de 3
//! fica só o botão. Desliga-se em Sobre o KanGest («Instalar sozinho»).

use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::error::{AppError, AppResult};
use crate::http;
use crate::state::AppState;

pub const MANIFESTO: &str = "kangest-atualizacao.json";

/// Origem oficial das actualizações da edição da livraria. Nunca a do KanGest oficial: as versões dele não servem a
/// esta edição (outro identificador, outra base, a ligação à livraria).
pub const ORIGEM_OFICIAL: &str = crate::edicao::ORIGEM_ACTUALIZACOES;
/// A mesma publicação da origem oficial, no endereço da Cloudflare Pages sem o domínio .ao: serve quando o domínio não
/// responde. O manifesto e os pacotes são os mesmos e conferem-se pelo mesmo SHA-256 e pela mesma assinatura, por isso
/// uma cópia noutro sítio não instala nada que a livraria não tenha assinado.
pub const ORIGEM_DE_RECURSO: &str = crate::edicao::ORIGEM_DE_RECURSO;
/// As origens do KanGest oficial (as releases do GitHub e o site dele). Uma configuração copiada do oficial que as
/// tenha gravadas passa a usar a da edição, para nunca instalar por cima a versão genérica.
const ORIGENS_DO_OFICIAL: [&str; 2] = ["https://github.com/fernandotunas6-bot/KanGest/releases", "https://kangest.pages.dev"];

/// A origem a usar de facto: a gravada, com as do KanGest oficial e as da outra edição (livraria ou escolas,
/// edicao.rs) trocadas pela desta; sem origem gravada, a oficial da edição.
pub fn fonte_efectiva(fonte: &str) -> String {
    let f = fonte.trim().trim_end_matches(['/', '\\']);
    let minusculas = f.to_ascii_lowercase();
    let alheia = |o: &&str| minusculas.starts_with(&o.to_ascii_lowercase());
    if f.is_empty() || ORIGENS_DO_OFICIAL.iter().any(alheia) || crate::edicao::ORIGENS_DA_OUTRA.iter().any(alheia) {
        return ORIGEM_OFICIAL.to_string();
    }
    f.to_string()
}

/// De quantas em quantas horas se procuram actualizações sozinho (e sempre ao abrir o KanGest).
const INTERVALO_HORAS: i64 = 1;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Config {
    #[serde(default)]
    pub fonte: String,
    #[serde(default)]
    pub chave_publica: String,
    #[serde(default)]
    pub ultima_verificacao: Option<String>,
    /// Procurar actualizações sozinho (`None`: sim, por omissão; desliga-se em Sobre o KanGest).
    #[serde(default)]
    pub automatica: Option<bool>,
    /// A versão nova encontrada na última procura (sozinha ou à mão), se houver.
    #[serde(default)]
    pub disponivel: Option<String>,
    /// A última versão nova de que se avisou no computador (avisa-se uma vez por versão).
    #[serde(default)]
    pub avisada: Option<String>,
    /// As notas da versão nova (as do manifesto), para a faixa do topo as mostrar antes de actualizar.
    #[serde(default)]
    pub notas: Option<String>,
    /// Descarregar e conferir sozinho a versão nova que a procura encontrar (`None`: sim, por omissão).
    #[serde(default)]
    pub descarregar: Option<bool>,
    /// Instalar sozinho a versão nova já descarregada, quando não pára ninguém (`None`: sim, por omissão).
    #[serde(default)]
    pub instalar: Option<bool>,
    /// A versão da última instalação sozinha, quantas vezes se tentou e quando (uma que não pegou não se repete logo).
    #[serde(default)]
    pub tentada: Option<String>,
    #[serde(default)]
    pub tentativas: u32,
    #[serde(default)]
    pub tentada_em: Option<String>,
}

impl Config {
    pub fn procura_sozinho(&self) -> bool {
        self.automatica != Some(false)
    }

    pub fn descarrega_sozinho(&self) -> bool {
        self.procura_sozinho() && self.descarregar != Some(false)
    }

    pub fn instala_sozinho(&self) -> bool {
        self.descarrega_sozinho() && self.instalar != Some(false)
    }

    /// Pode tentar-se agora instalar sozinho a versão `versao`? Uma tentativa que não a deixou instalada (o KanGest
    /// voltou a abrir na versão antiga) só se repete passadas `HORAS_ENTRE_TENTATIVAS` horas, e ao fim de
    /// `MAX_TENTATIVAS` fica só o botão «Actualizar agora».
    fn pode_tentar(&self, versao: &str, agora: chrono::NaiveDateTime) -> bool {
        if self.tentada.as_deref() != Some(versao) {
            return true;
        }
        self.tentativas < MAX_TENTATIVAS && vencida(self.tentada_em.as_deref(), agora, HORAS_ENTRE_TENTATIVAS)
    }
}

/// Instalações sozinhas da mesma versão, no máximo, e as horas entre elas.
const MAX_TENTATIVAS: u32 = 3;
const HORAS_ENTRE_TENTATIVAS: i64 = 6;
/// Minutos sem ninguém a usar o KanGest (sem sessão, ou com ela bloqueada) até a versão nova se instalar sozinha.
const MINUTOS_LIVRE: u64 = 10;
/// A madrugada (das 2h às 5h, hora deste computador): a loja está fechada e instala-se mesmo com uma sessão aberta.
const MADRUGADA: std::ops::Range<u32> = 2..5;

fn ficheiro_cfg(dir: &Path) -> PathBuf {
    dir.join("atualizacao.json")
}

pub(crate) fn ler_cfg(dir: &Path) -> Config {
    std::fs::read_to_string(ficheiro_cfg(dir)).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

fn gravar_cfg(dir: &Path, c: &Config) -> AppResult<()> {
    std::fs::write(ficheiro_cfg(dir), serde_json::to_string_pretty(c)?).map_err(|e| AppError::msg(format!("Não foi possível gravar a configuração: {e}")))
}

pub fn plataforma() -> String {
    format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH)
}

/// Compara versões "a.b.c" (partes em falta valem 0; sufixos como "-beta" são ignorados).
pub fn mais_recente(nova: &str, atual: &str) -> bool {
    let p = |v: &str| -> Vec<u64> { v.trim().trim_start_matches('v').split(['.', '-', '+']).take(3).map(|x| x.parse().unwrap_or(0)).collect() };
    let (mut a, mut b) = (p(nova), p(atual));
    a.resize(3, 0);
    b.resize(3, 0);
    a > b
}

fn e_url(s: &str) -> bool {
    s.starts_with("http://") || s.starts_with("https://")
}

/// Endereço do manifesto e base para os pacotes.
fn localizar(fonte: &str) -> (String, String) {
    let f = fonte.trim().trim_end_matches(['/', '\\']);
    if f.to_ascii_lowercase().ends_with(".json") {
        let base = f.rsplit_once(['/', '\\']).map(|x| x.0).unwrap_or("").to_string();
        (f.to_string(), base)
    } else if e_url(f) {
        (format!("{f}/{MANIFESTO}"), f.to_string())
    } else {
        (Path::new(f).join(MANIFESTO).display().to_string(), f.to_string())
    }
}

fn ler_origem(caminho: &str) -> AppResult<Vec<u8>> {
    if e_url(caminho) {
        let r = http::get(caminho)?;
        if r.estado != 200 {
            return Err(AppError::msg(format!("O servidor de actualizações respondeu {} para {caminho}.", r.estado)));
        }
        Ok(r.corpo)
    } else {
        let c = caminho.strip_prefix("file://").unwrap_or(caminho);
        std::fs::read(c).map_err(|e| AppError::msg(format!("Não foi possível ler {c}: {e}")))
    }
}

#[derive(Debug, Deserialize)]
struct Pacote {
    ficheiro: String,
    sha256: String,
    #[serde(default)]
    assinatura: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Manifesto {
    versao: String,
    #[serde(default)]
    data: Option<String>,
    #[serde(default)]
    notas: Option<String>,
    #[serde(default)]
    pacotes: std::collections::HashMap<String, Pacote>,
    /// O pacote do ecrã, sem instalador (src/interface.rs): só serve ao programa com o mesmo código nativo.
    #[serde(default)]
    interface: Option<PacoteDoEcra>,
}

/// O pacote do ecrã no manifesto (scripts/pacote-interface.mjs e o «publicar o ecrã» do kangest-livraria.yml).
#[derive(Debug, Deserialize)]
struct PacoteDoEcra {
    numero: i64,
    nativo: String,
    ficheiro: String,
    sha256: String,
    assinatura: String,
}

/// As origens a tentar, por ordem: a efectiva e, quando é a oficial, a de recurso.
pub fn origens(fonte: &str) -> Vec<String> {
    let f = fonte_efectiva(fonte);
    if f == ORIGEM_OFICIAL {
        vec![f, ORIGEM_DE_RECURSO.to_string()]
    } else {
        vec![f]
    }
}

/// O manifesto da primeira origem que responde, e a base dos pacotes dessa origem (descarregam-se do mesmo sítio).
fn obter_manifesto(fonte: &str) -> AppResult<(Manifesto, String)> {
    let mut erro = None;
    for o in origens(fonte) {
        let (url, base) = localizar(&o);
        let lido = ler_origem(&url).and_then(|b| serde_json::from_slice::<Manifesto>(&b).map_err(|e| AppError::msg(format!("O ficheiro {MANIFESTO} é inválido: {e}"))));
        match lido {
            Ok(m) => return Ok((m, base)),
            Err(e) => erro = Some(e),
        }
    }
    Err(erro.unwrap_or_else(|| AppError::msg("Sem origem de actualizações.")))
}

fn juntar(base: &str, ficheiro: &str) -> String {
    if e_url(ficheiro) || Path::new(ficheiro).is_absolute() {
        ficheiro.to_string()
    } else if e_url(base) {
        format!("{base}/{ficheiro}")
    } else {
        Path::new(base).join(ficheiro).display().to_string()
    }
}

/// Texto minisign: aceita o formato do `tauri signer` (texto em base64) ou o texto directo.
fn texto_minisign(s: &str) -> String {
    use base64::Engine;
    let t = s.trim();
    if t.contains("untrusted comment") || t.starts_with("RW") {
        return t.to_string();
    }
    base64::engine::general_purpose::STANDARD.decode(t).ok().and_then(|b| String::from_utf8(b).ok()).unwrap_or_else(|| t.to_string())
}

pub fn verificar_assinatura(chave_publica: &str, assinatura: &str, dados: &[u8]) -> AppResult<()> {
    let ct = texto_minisign(chave_publica);
    let pk = if ct.contains("untrusted comment") {
        minisign_verify::PublicKey::decode(&ct)
    } else {
        minisign_verify::PublicKey::from_base64(ct.trim())
    }
    .map_err(|e| AppError::msg(format!("Chave pública de actualização inválida: {e}")))?;
    let sig = minisign_verify::Signature::decode(&texto_minisign(assinatura)).map_err(|e| AppError::msg(format!("Assinatura do pacote inválida: {e}")))?;
    pk.verify(dados, &sig, false).map_err(|_| AppError::msg("A assinatura do pacote não confere com a chave pública: actualização recusada."))
}

pub fn sha256_hex(dados: &[u8]) -> String {
    Sha256::digest(dados).iter().map(|b| format!("{b:02x}")).collect()
}

/// Ficheiro ao lado de um pacote descarregado (`.sha256`: o SHA-256 conferido; `.versao`: a versão que ele instala).
fn ao_lado(pacote: &Path, extensao: &str) -> PathBuf {
    let mut n = pacote.as_os_str().to_owned();
    n.push(extensao);
    PathBuf::from(n)
}

fn conferido(pacote: &Path) -> PathBuf {
    ao_lado(pacote, ".sha256")
}

fn pasta(st: &AppState) -> PathBuf {
    st.pasta_dados.join("atualizacoes")
}

// ------------------------------------------------------------------ RPC

/// Chave pública que confirma os pacotes: a que vem com o programa (compilação oficial) ou, em
/// desenvolvimento, a configurada nesta instalação. Com a chave do programa, a assinatura é obrigatória
/// e não pode ser trocada no ecrã (uma origem adulterada não instala nada).
fn chave_efectiva(c: &Config) -> Option<String> {
    crate::produtor::chave_actualizacoes().or_else(|| Some(c.chave_publica.trim().to_string()).filter(|k| !k.is_empty()))
}

pub async fn estado(st: &AppState) -> AppResult<Value> {
    st.sessao()?;
    let c = ler_cfg(&st.pasta_dados);
    let nova = c.disponivel.clone().filter(|v| mais_recente(v, env!("CARGO_PKG_VERSION")));
    // a versão nova já descarregada e conferida pela procura sozinha: pronta a instalar
    let descarregada = nova.as_deref().and_then(|v| ja_descarregado(&pasta(st), v).map(|f| json!({ "ficheiro": f.display().to_string(), "versao": v })));
    Ok(json!({
        "versao_atual": env!("CARGO_PKG_VERSION"),
        "plataforma": plataforma(),
        "fonte": c.fonte,
        // a que se usa de facto (vazia ou a antiga do GitHub: a oficial) e a oficial, para «Usar a origem oficial»
        "fonte_efectiva": fonte_efectiva(&c.fonte),
        "origem_oficial": ORIGEM_OFICIAL,
        "chave_publica": chave_efectiva(&c).is_some(),
        "chave_embutida": crate::produtor::chave_actualizacoes().is_some(),
        "ultima_verificacao": c.ultima_verificacao,
        "automatica": c.procura_sozinho(),
        "descarregar": c.descarrega_sozinho(),
        "instalar": c.instala_sozinho(),
        // a versão nova que a última procura encontrou (deixa de contar depois de instalada)
        "disponivel": nova,
        "descarregada": descarregada,
        "origem_de_recurso": ORIGEM_DE_RECURSO,
        // a procura sozinha corre no computador que guarda a base, não nos postos em rede
        "posto_cliente": crate::rede::config().cliente(),
    }))
}

#[derive(Deserialize)]
pub struct AutomaticaIn {
    #[serde(default)]
    ligada: Option<bool>,
    /// Descarregar sozinho a versão nova (sem valor: fica como está).
    #[serde(default)]
    descarregar: Option<bool>,
    /// Instalar sozinho a versão nova descarregada, quando não pára ninguém (sem valor: fica como está).
    #[serde(default)]
    instalar: Option<bool>,
}

/// Liga ou desliga a procura sozinha de actualizações neste computador, o descarregar e o instalar sozinhos (a manual
/// fica sempre).
pub async fn automatica(st: &AppState, a: AutomaticaIn) -> AppResult<Value> {
    st.exigir_perm("sistema.atualizacoes")?;
    let mut c = ler_cfg(&st.pasta_dados);
    if let Some(l) = a.ligada {
        c.automatica = Some(l);
    }
    if let Some(d) = a.descarregar {
        c.descarregar = Some(d);
    }
    if let Some(i) = a.instalar {
        c.instalar = Some(i);
    }
    gravar_cfg(&st.pasta_dados, &c)?;
    Ok(json!({ "automatica": c.procura_sozinho(), "descarregar": c.descarrega_sozinho(), "instalar": c.instala_sozinho() }))
}

#[derive(Deserialize)]
pub struct GuardarIn {
    fonte: String,
    /// `None` mantém a chave; texto vazio apaga-a.
    #[serde(default)]
    chave_publica: Option<String>,
}

pub async fn guardar(st: &AppState, g: GuardarIn) -> AppResult<Value> {
    st.exigir_perm("sistema.atualizacoes")?;
    let mut c = ler_cfg(&st.pasta_dados);
    c.fonte = g.fonte.trim().to_string();
    if let Some(k) = g.chave_publica.filter(|_| crate::produtor::chave_actualizacoes().is_none()) {
        let k = k.trim().to_string();
        if !k.is_empty() {
            // valida já a chave
            let ct = texto_minisign(&k);
            let ok = if ct.contains("untrusted comment") { minisign_verify::PublicKey::decode(&ct).is_ok() } else { minisign_verify::PublicKey::from_base64(ct.trim()).is_ok() };
            if !ok {
                return Err(AppError::msg("A chave pública não é uma chave minisign válida."));
            }
        }
        c.chave_publica = k;
    }
    gravar_cfg(&st.pasta_dados, &c)?;
    Ok(Value::Null)
}

pub async fn verificar(st: &AppState) -> AppResult<Value> {
    st.sessao()?;
    let mut c = ler_cfg(&st.pasta_dados);
    let fonte = c.fonte.clone();
    let (m, base) = tokio::task::spawn_blocking(move || obter_manifesto(&fonte)).await.map_err(|e| AppError::msg(e.to_string()))??;
    let plat = plataforma();
    let pacote = m.pacotes.get(&plat);
    c.ultima_verificacao = Some(crate::db::agora());
    c.disponivel = (mais_recente(&m.versao, env!("CARGO_PKG_VERSION")) && pacote.is_some()).then(|| m.versao.clone());
    c.notas = c.disponivel.as_ref().and(m.notas.clone());
    gravar_cfg(&st.pasta_dados, &c).ok();
    Ok(json!({
        "versao_atual": env!("CARGO_PKG_VERSION"),
        "versao": m.versao,
        "data": m.data,
        "notas": m.notas,
        "disponivel": mais_recente(&m.versao, env!("CARGO_PKG_VERSION")),
        "pacote": pacote.map(|p| juntar(&base, &p.ficheiro)),
        "plataforma": plat,
    }))
}

pub async fn descarregar(st: &AppState) -> AppResult<Value> {
    st.exigir_perm("sistema.atualizacoes")?;
    let c = ler_cfg(&st.pasta_dados);
    let destino_dir = pasta(st);
    let (ficheiro, versao) = tokio::task::spawn_blocking(move || descarregar_pacote(&c, &destino_dir)).await.map_err(|e| AppError::msg(e.to_string()))??;
    // cópia de segurança logo ao descarregar (e outra, mais recente, ao instalar)
    let copia = copia_antes(st, &versao).await?;
    Ok(json!({ "ficheiro": ficheiro.display().to_string(), "versao": versao, "copia": copia }))
}

/// Descarrega e confere o pacote da versão nova para este sistema (o SHA-256 do manifesto e, com chave, a assinatura),
/// para a pasta das actualizações. Devolve o ficheiro e a versão.
fn descarregar_pacote(c: &Config, destino_dir: &Path) -> AppResult<(PathBuf, String)> {
    let (m, base) = obter_manifesto(&c.fonte)?;
    if !mais_recente(&m.versao, env!("CARGO_PKG_VERSION")) {
        return Err(AppError::msg(format!("Já tem a versão mais recente ({}).", env!("CARGO_PKG_VERSION"))));
    }
    let p = m.pacotes.get(&plataforma()).ok_or_else(|| AppError::msg(format!("A versão {} não tem pacote para este sistema ({}).", m.versao, plataforma())))?;
    let dados = ler_origem(&juntar(&base, &p.ficheiro))?;
    if sha256_hex(&dados) != p.sha256.trim().to_ascii_lowercase() {
        return Err(AppError::msg("O pacote descarregado não confere com o SHA-256 do manifesto: actualização recusada."));
    }
    if let Some(chave) = chave_efectiva(c) {
        let a = p.assinatura.as_deref().filter(|a| !a.trim().is_empty()).ok_or_else(|| AppError::msg("O pacote não está assinado e esta instalação exige assinatura."))?;
        verificar_assinatura(&chave, a, &dados)?;
    }
    std::fs::create_dir_all(destino_dir).map_err(|e| AppError::msg(e.to_string()))?;
    let nome = Path::new(&p.ficheiro).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "kangest-instalador".into());
    let destino = destino_dir.join(nome);
    std::fs::write(&destino, &dados).map_err(|e| AppError::msg(format!("Não foi possível gravar {}: {e}", destino.display())))?;
    // o SHA-256 conferido fica ao lado: antes de abrir o instalador volta a conferir-se; e a versão, para o nome da
    // cópia de antes de instalar
    std::fs::write(conferido(&destino), sha256_hex(&dados)).map_err(|e| AppError::msg(e.to_string()))?;
    std::fs::write(ao_lado(&destino, ".versao"), &m.versao).map_err(|e| AppError::msg(e.to_string()))?;
    Ok((destino, m.versao))
}

/// O pacote já descarregado e conferido da versão `versao`, se houver (o `.versao` e o `.sha256` ao lado, e o SHA-256
/// ainda igual).
pub(crate) fn ja_descarregado(destino_dir: &Path, versao: &str) -> Option<PathBuf> {
    std::fs::read_dir(destino_dir).ok()?.filter_map(|e| e.ok().map(|e| e.path())).find(|f| {
        let ext = f.extension().and_then(|x| x.to_str()).unwrap_or_default();
        ext != "versao"
            && ext != "sha256"
            && std::fs::read_to_string(ao_lado(f, ".versao")).is_ok_and(|v| v.trim() == versao)
            && std::fs::read_to_string(conferido(f)).is_ok_and(|h| std::fs::read(f).is_ok_and(|d| sha256_hex(&d) == h.trim()))
    })
}

/// A cópia de antes da actualização, verificada como as automáticas, em `copias/kangest-antes-de-<versão>.db`. Num
/// posto cliente não se faz: os dados estão no servidor.
async fn copia_antes(st: &AppState, versao: &str) -> AppResult<Option<String>> {
    if crate::rede::config().cliente() {
        return Ok(None);
    }
    let f = super::sistema::copia_antes_de(&st.pasta_dados, versao);
    // com o espaço do disco conferido; ficam as das últimas actualizações (podar_antes)
    super::sistema::copia_com_espaco(&st.pool, &st.pasta_dados, &f)
        .await
        .map_err(|e| AppError::msg(format!("Não foi possível fazer a cópia de segurança de antes da actualização: {e}")))?;
    Ok(Some(f.display().to_string()))
}

#[derive(Deserialize)]
pub struct InstalarIn {
    ficheiro: String,
}

/// O instalador descarregado, conferido outra vez: tem de estar na pasta das actualizações e de ser o mesmo que foi
/// descarregado e conferido (não trocado entretanto). Devolve o caminho e a versão.
fn conferir_instalador(st: &AppState, ficheiro: &str) -> AppResult<(PathBuf, String)> {
    let dir = pasta(st).canonicalize().map_err(|_| AppError::msg("Descarregue primeiro a actualização."))?;
    let f = Path::new(ficheiro).canonicalize().map_err(|_| AppError::msg("O instalador já não existe."))?;
    if !f.starts_with(&dir) {
        return Err(AppError::msg("Instalador inválido."));
    }
    let esperado = std::fs::read_to_string(conferido(&f)).map_err(|_| AppError::msg("Descarregue de novo a actualização."))?;
    let dados = std::fs::read(&f).map_err(|e| AppError::msg(format!("Não foi possível ler o instalador: {e}")))?;
    if sha256_hex(&dados) != esperado.trim() {
        return Err(AppError::msg("O instalador foi alterado depois de descarregado: actualização recusada. Descarregue-a de novo."));
    }
    let versao = std::fs::read_to_string(ao_lado(&f, ".versao"))
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| f.file_stem().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "nova".into()));
    Ok((f, versao))
}

/// Abre o instalador descarregado (só ficheiros da pasta de actualizações), como um duplo clique: a pessoa segue os
/// passos e fecha o KanGest.
pub async fn instalar(st: &AppState, i: InstalarIn) -> AppResult<Value> {
    st.exigir_perm("sistema.atualizacoes")?;
    let (f, versao) = conferir_instalador(st, &i.ficheiro)?;
    // a cópia de antes, já com o que se vendeu desde o descarregar; sem ela, o instalador não se abre
    let copia = copia_antes(st, &versao).await?;
    abrir_instalador(&f)?;
    Ok(json!({ "versao": versao, "copia": copia }))
}

/// Abre o instalador como um duplo clique. O «start» do Windows passa pelo ShellExecute, que pede elevação (UAC) quando
/// o instalador a exige; sem o prefixo «\\?\» do canonicalize, que o cmd não aceita.
fn abrir_instalador(f: &Path) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    let r = {
        let mut c = std::process::Command::new("cmd");
        super::impressao::sem_consola(&mut c);
        c.args(["/C", "start", ""]).arg(caminho_windows(&f.to_string_lossy())).spawn()
    };
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(f).spawn();
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let r = std::process::Command::new("xdg-open").arg(f).spawn();
    r.map(|_| ()).map_err(|e| AppError::msg(format!("Não foi possível abrir o instalador: {e}")))
}

/// O pacote da versão `versao` já descarregado e conferido (o `.versao` e o `.sha256` ao lado), sem o voltar a ler: a
/// faixa do topo pergunta muitas vezes, e o `agora` confere o SHA-256 antes de instalar.
fn preparado(destino_dir: &Path, versao: &str) -> bool {
    std::fs::read_dir(destino_dir).is_ok_and(|d| {
        d.filter_map(|e| e.ok().map(|e| e.path())).any(|f| {
            let ext = f.extension().and_then(|x| x.to_str()).unwrap_or_default();
            ext != "versao"
                && ext != "sha256"
                && f.is_file()
                && std::fs::read_to_string(ao_lado(&f, ".versao")).is_ok_and(|v| v.trim() == versao)
                && conferido(&f).is_file()
        })
    })
}

/// A faixa no topo do programa (components/AvisoActualizacao.tsx): a versão nova, se já está descarregada e conferida,
/// as notas, se quem tem a sessão a pode instalar, e se o KanGest volta a abrir sozinho depois de instalar.
pub async fn aviso(st: &AppState) -> AppResult<Value> {
    let s = st.sessao()?;
    let c = ler_cfg(&st.pasta_dados);
    let nova = c.disponivel.clone().filter(|v| mais_recente(v, env!("CARGO_PKG_VERSION")));
    let pronta = nova.as_deref().is_some_and(|v| preparado(&pasta(st), v));
    let notas = nova.as_ref().and(c.notas.clone());
    Ok(json!({
        "versao_atual": env!("CARGO_PKG_VERSION"),
        "disponivel": nova,
        "pronta": pronta,
        "notas": notas,
        "pode_instalar": s.tem("sistema.atualizacoes"),
        "reabre_sozinho": cfg!(any(target_os = "windows", target_os = "macos")),
        // instala-se sozinha quando não parar ninguém (ao abrir, sem ninguém a usar o KanGest, de madrugada)
        "instala_sozinho": c.instala_sozinho() && !crate::rede::config().cliente() && cfg!(any(target_os = "windows", target_os = "macos")),
    }))
}

#[derive(Deserialize)]
pub struct AgoraIn {
    /// O instalador já descarregado; sem ele, o da versão nova que a procura sozinha deixou pronto.
    #[serde(default)]
    ficheiro: Option<String>,
}

/// «Actualizar agora» (a faixa no topo e Sobre o KanGest), um clique de quem tem a permissão:
/// 1. confere outra vez o pacote descarregado;
/// 2. faz a cópia de antes, já com o que se vendeu até agora;
/// 3. deixa a correr um ajudante que espera o KanGest fechar, instala a versão nova e volta a abri-lo;
/// 4. fecha o KanGest daqui a um instante.
///
/// No Windows, o instalador corre sem perguntas (/P, só a barra) e reabre o programa (/R). No Mac, a aplicação troca-se
/// a partir do .dmg; sem permissão para a trocar, abre-se o .dmg, como na instalação à mão. Noutros sistemas, só se
/// abre o instalador.
pub async fn agora(st: &AppState, i: AgoraIn) -> AppResult<Value> {
    st.exigir_perm("sistema.atualizacoes")?;
    let ficheiro = match i.ficheiro.filter(|f| !f.trim().is_empty()) {
        Some(f) => f,
        None => {
            let nova = ler_cfg(&st.pasta_dados)
                .disponivel
                .filter(|v| mais_recente(v, env!("CARGO_PKG_VERSION")))
                .ok_or_else(|| AppError::msg("Não há versão nova para instalar."))?;
            ja_descarregado(&pasta(st), &nova).ok_or_else(|| AppError::msg("Descarregue primeiro a actualização."))?.display().to_string()
        }
    };
    let (f, versao) = conferir_instalador(st, &ficheiro)?;
    let copia = copia_antes(st, &versao).await?;
    let detalhe = format!("Actualização do KanGest da {} para a {versao}", env!("CARGO_PKG_VERSION"));
    let depois = json!({ "de": env!("CARGO_PKG_VERSION"), "para": versao, "copia": copia });
    if let Err(e) = super::auditoria::registar_evento(st, "ACTUALIZAR_PROGRAMA", "config", 0, &detalhe, Some(&depois)).await {
        eprintln!("Auditoria da actualização: {e}");
    }
    let reabre = lancar_actualizacao(&f, false)?;
    // a resposta chega primeiro ao ecrã; o ajudante espera que o KanGest feche para instalar
    fechar_em(std::time::Duration::from_millis(1500));
    Ok(json!({ "versao": versao, "copia": copia, "reabre": reabre }))
}

/// Fecha o KanGest daqui a `espera`. Sem a aplicação (testes), não faz nada.
fn fechar_em(espera: std::time::Duration) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(espera).await;
        crate::nativo::sair();
    });
}

/// Windows: o instalador do Tauri (NSIS, por utilizador, sem UAC) corre sem perguntas depois de o KanGest fechar.
/// - O «ping» espera uns 3 segundos: o «timeout» não corre sem consola.
/// - /P mostra só a barra e, se o KanGest ainda estiver aberto, fecha-o.
/// - /R volta a abrir o programa no fim.
/// - O «start» passa pelo ShellExecute, que pede a elevação se um instalador a exigir.
///
/// Devolve se o KanGest volta a abrir sozinho.
#[cfg(target_os = "windows")]
fn lancar_actualizacao(f: &Path, _sozinho: bool) -> AppResult<bool> {
    use std::os::windows::process::CommandExt;
    let exe = caminho_windows(&f.to_string_lossy());
    if !exe.to_ascii_lowercase().ends_with(".exe") || exe.contains('"') {
        abrir_instalador(f)?;
        return Ok(false);
    }
    let mut c = std::process::Command::new("cmd");
    super::impressao::sem_consola(&mut c);
    c.raw_arg(format!("/S /C \"ping -n 4 127.0.0.1 >nul & start \"\" \"{exe}\" /P /R\""));
    c.spawn().map_err(|e| AppError::msg(format!("Não foi possível abrir o instalador: {e}")))?;
    Ok(true)
}

/// Mac: o ajudante (`SCRIPT_MAC`) troca a aplicação a partir do .dmg depois de o KanGest fechar. Sem um .dmg ou fora de
/// uma aplicação .app (desenvolvimento), abre-se o instalador. Devolve se o KanGest volta a abrir sozinho.
#[cfg(target_os = "macos")]
fn lancar_actualizacao(f: &Path, sozinho: bool) -> AppResult<bool> {
    use std::os::unix::process::CommandExt;
    let dmg = f.extension().is_some_and(|e| e.eq_ignore_ascii_case("dmg"));
    let (true, Some(app)) = (dmg, aplicacao_actual()) else {
        abrir_instalador(f)?;
        return Ok(false);
    };
    std::process::Command::new("/bin/sh")
        .arg("-c")
        .arg(SCRIPT_MAC)
        .arg("kangest-actualizar")
        .arg(std::process::id().to_string())
        .arg(f)
        .arg(&app)
        .arg(if sozinho { "auto" } else { "manual" })
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .process_group(0)
        .spawn()
        .map_err(|e| AppError::msg(format!("Não foi possível preparar a actualização: {e}")))?;
    Ok(true)
}

/// Noutros sistemas: o instalador, como um duplo clique.
#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn lancar_actualizacao(f: &Path, _sozinho: bool) -> AppResult<bool> {
    abrir_instalador(f)?;
    Ok(false)
}

/// A aplicação (`…/KanGest Livraria.app`) de onde corre este KanGest; `None` fora de uma aplicação (desenvolvimento).
#[cfg(target_os = "macos")]
fn aplicacao_actual() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?.canonicalize().ok()?;
    let app = exe.ancestors().nth(3)?.to_path_buf();
    app.extension().is_some_and(|e| e == "app").then_some(app)
}

/// O ajudante da actualização no Mac (`sh -c`; $1 é o processo do KanGest, $2 o .dmg e $3 a aplicação a trocar):
/// 1. espera que o KanGest feche (no máximo um minuto);
/// 2. monta o .dmg sem o mostrar;
/// 3. copia a aplicação nova para o lado da actual e troca-as;
/// 4. desmonta o .dmg e abre a nova.
///
/// Se algum passo falhar, a aplicação antiga fica (ou volta) no lugar, e abre-se o .dmg, como na instalação à mão.
/// Ensaiado com um .dmg feito pelo `hdiutil` (scripts de ensaio no PR).
#[cfg(target_os = "macos")]
const SCRIPT_MAC: &str = r#"pid="$1"; dmg="$2"; app="$3"; modo="$4"; ok=0
i=0; while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 120 ]; do sleep 0.5; i=$((i+1)); done
ponto=$(mktemp -d "${TMPDIR:-/tmp}/kangest-actualizacao.XXXXXX") || { open "$dmg"; exit 1; }
if hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$ponto" "$dmg" >/dev/null 2>&1; then
  novo=$(find "$ponto" -maxdepth 1 -name '*.app' -print | head -n 1)
  if [ -n "$novo" ] && rm -rf "$app.novo" && ditto "$novo" "$app.novo"; then
    if mv "$app" "$app.velho"; then
      if mv "$app.novo" "$app"; then ok=1; else mv "$app.velho" "$app"; fi
    fi
  fi
  hdiutil detach "$ponto" -quiet >/dev/null 2>&1 || hdiutil detach "$ponto" -force -quiet >/dev/null 2>&1
fi
rmdir "$ponto" 2>/dev/null
if [ "$ok" = 1 ]; then
  rm -rf "$app.velho"
  open "$app"
else
  rm -rf "$app.novo"
  if [ ! -e "$app" ] && [ -e "$app.velho" ]; then mv "$app.velho" "$app"; fi
  if [ -e "$app" ]; then open "$app"; fi
  if [ "$modo" != auto ]; then open "$dmg"; fi
fi
"#;

// ------------------------------------------------------------------ o ecrã sem instalador (src/interface.rs)

/// Descarrega e confere o pacote do ecrã do manifesto quando é para este código nativo e mais novo do que o que está em
/// uso ou à espera. Fica à espera de se aplicar: ao abrir o KanGest, ou com «Aplicar agora». Devolve o número do pacote
/// novo, se houver.
fn descarregar_ecra(dados: &Path, i: Option<&PacoteDoEcra>, base: &str) -> AppResult<Option<i64>> {
    let Some(i) = i.filter(|i| i.nativo == crate::interface::NATIVO && i.numero > crate::interface::numero_mais_recente()) else {
        return Ok(None);
    };
    let bytes = ler_origem(&juntar(base, &i.ficheiro))?;
    if sha256_hex(&bytes) != i.sha256.trim().to_ascii_lowercase() {
        return Err(AppError::msg("O pacote do ecrã não confere com o SHA-256 do manifesto: recusado."));
    }
    crate::interface::guardar(dados, &bytes, &i.assinatura).map_err(AppError::msg)?;
    Ok(Some(i.numero))
}

/// O estado do ecrã (a faixa do topo e Sobre o KanGest): o da instalação, o pacote em uso e o que está à espera.
pub async fn ecra(st: &AppState) -> AppResult<Value> {
    let s = st.sessao()?;
    Ok(json!({
        "versao_atual": env!("CARGO_PKG_VERSION"),
        "nativo": &crate::interface::NATIVO[..12.min(crate::interface::NATIVO.len())],
        "activo": crate::interface::activo().map(|p| p.resumo()),
        "pendente": crate::interface::pendente().map(|p| p.resumo()),
        "pode_aplicar": s.tem("sistema.atualizacoes"),
    }))
}

/// «Procurar melhorias do ecrã» (Sobre o KanGest): lê o manifesto e descarrega o pacote do ecrã, se houver um novo.
pub async fn ecra_procurar(st: &AppState) -> AppResult<Value> {
    st.exigir_perm("sistema.atualizacoes")?;
    let (fonte, dados) = (ler_cfg(&st.pasta_dados).fonte, st.pasta_dados.clone());
    let novo = tokio::task::spawn_blocking(move || -> AppResult<Option<i64>> {
        let (m, base) = obter_manifesto(&fonte)?;
        descarregar_ecra(&dados, m.interface.as_ref(), &base)
    })
    .await
    .map_err(|e| AppError::msg(e.to_string()))??;
    let mut v = ecra(st).await?;
    v["novo"] = json!(novo);
    Ok(v)
}

/// «Aplicar agora»: o pacote à espera passa a ser o do ecrã. O ecrã recarrega-se a seguir (não reinicia o programa).
pub async fn ecra_aplicar(st: &AppState) -> AppResult<Value> {
    st.exigir_perm("sistema.atualizacoes")?;
    let antes = crate::interface::activo().map(|p| p.versao.clone());
    let p = crate::interface::aplicar_pendente().ok_or_else(|| AppError::msg("Não há melhorias do ecrã à espera."))?;
    let detalhe = format!("Ecrã do KanGest actualizado sem instalador: {} (n.º {})", p.versao, p.numero);
    let depois = json!({ "de": antes, "para": p.versao, "numero": p.numero, "nativo": crate::interface::NATIVO });
    if let Err(e) = super::auditoria::registar_evento(st, "ACTUALIZAR_ECRA", "config", 0, &detalhe, Some(&depois)).await {
        eprintln!("Auditoria do ecrã: {e}");
    }
    Ok(json!({ "recarregar": true, "versao": p.versao, "numero": p.numero }))
}

/// «Voltar ao ecrã da instalação»: apaga o pacote e volta ao ecrã que veio com o programa.
pub async fn ecra_original(st: &AppState) -> AppResult<Value> {
    st.exigir_perm("sistema.atualizacoes")?;
    let antes = crate::interface::activo().map(|p| p.versao.clone());
    crate::interface::voltar_ao_embutido(&st.pasta_dados).map_err(AppError::msg)?;
    let detalhe = format!("Ecrã do KanGest de volta ao da instalação ({})", env!("CARGO_PKG_VERSION"));
    if let Err(e) = super::auditoria::registar_evento(st, "ACTUALIZAR_ECRA", "config", 0, &detalhe, Some(&json!({ "de": antes, "para": null }))).await {
        eprintln!("Auditoria do ecrã: {e}");
    }
    Ok(json!({ "recarregar": true }))
}

// ------------------------------------------------------------------ a procura sozinha

/// Já passou o intervalo desde a última procura (ou nunca se procurou)?
fn vencida(ultima: Option<&str>, agora: chrono::NaiveDateTime, horas: i64) -> bool {
    match ultima.and_then(|u| chrono::NaiveDateTime::parse_from_str(u.trim(), "%Y-%m-%dT%H:%M:%S").ok()) {
        Some(u) => agora - u >= chrono::Duration::hours(horas),
        None => true,
    }
}

/// Uma procura sozinha: com a procura ligada e o intervalo passado, lê o manifesto e, se há versão nova para este
/// sistema, avisa no computador (uma vez por versão). Devolve a versão nova, se houver. Só para os testes: o programa
/// usa o `procurar` do `iniciar`, que ao abrir não espera pelo intervalo.
#[cfg(test)]
pub(crate) async fn procurar_sozinho(dir: &Path) -> AppResult<Option<String>> {
    procurar(dir, false).await
}

/// A procura sozinha. Com `forcar` (ao abrir o KanGest), não espera pelo intervalo: uma versão publicada com o KanGest
/// fechado aparece logo. A faixa do topo é avisada sempre que há versão nova, e a notificação, uma vez por versão.
async fn procurar(dir: &Path, forcar: bool) -> AppResult<Option<String>> {
    let mut c = ler_cfg(dir);
    if !c.procura_sozinho() || (!forcar && !vencida(c.ultima_verificacao.as_deref(), chrono::Local::now().naive_local(), INTERVALO_HORAS)) {
        return Ok(None);
    }
    let fonte = c.fonte.clone();
    let (m, base) = tokio::task::spawn_blocking(move || obter_manifesto(&fonte)).await.map_err(|e| AppError::msg(e.to_string()))??;
    c.ultima_verificacao = Some(crate::db::agora());
    // o ecrã sem instalador: descarrega-se e confere-se sozinho, e fica à espera de se aplicar
    if c.descarrega_sozinho() {
        let (pasta_dados, i) = (dir.to_path_buf(), m.interface);
        match tokio::task::spawn_blocking(move || descarregar_ecra(&pasta_dados, i.as_ref(), &base)).await.map_err(|e| AppError::msg(e.to_string()))? {
            Ok(Some(n)) => {
                crate::nativo::avisar_ecra("interface-nova");
                crate::nativo::notificar(
                    &format!("interface-{n}"),
                    "Há melhorias no ecrã do KanGest",
                    "Aplicam-se ao abrir o KanGest da próxima vez, ou já, com «Aplicar agora» no topo. Não é preciso instalar nada.",
                );
            }
            Ok(None) => {}
            Err(e) => eprintln!("Descarregar o ecrã sozinho: {e}"),
        }
    }
    c.disponivel = (mais_recente(&m.versao, env!("CARGO_PKG_VERSION")) && m.pacotes.contains_key(&plataforma())).then(|| m.versao.clone());
    c.notas = c.disponivel.as_ref().and(m.notas.clone());
    let avisar = c.disponivel.is_some() && c.avisada != c.disponivel;
    if avisar {
        c.avisada = c.disponivel.clone();
    }
    gravar_cfg(dir, &c)?;
    // descarrega-se e confere-se já, para ficar pronta a instalar com um clique; se falhar (sem rede, sem espaço), fica
    // o botão de descarregar à mão, e tenta-se na volta seguinte
    let pasta_pacotes = dir.join("atualizacoes");
    let mut pronta = c.disponivel.as_deref().and_then(|v| ja_descarregado(&pasta_pacotes, v)).is_some();
    if c.disponivel.is_some() && !pronta && c.descarrega_sozinho() {
        let (cfg, destino) = (c.clone(), pasta_pacotes);
        match tokio::task::spawn_blocking(move || descarregar_pacote(&cfg, &destino)).await.map_err(|e| AppError::msg(e.to_string()))? {
            Ok(_) => pronta = true,
            Err(e) => eprintln!("Descarregar a actualização sozinho: {e}"),
        }
    }
    if c.disponivel.is_some() {
        // a faixa no topo do programa aparece (ou passa a «pronta») sem esperar pela sua volta seguinte
        crate::nativo::avisar_ecra("actualizacao-nova");
    }
    if avisar {
        let texto = if pronta && c.instala_sozinho() && !crate::rede::config().cliente() {
            format!(
                "A versão {} já está descarregada e conferida. Instala-se sozinha quando ninguém estiver a usar o KanGest, ou já com «Actualizar agora», no topo.",
                m.versao
            )
        } else if pronta {
            format!("A versão {} já está descarregada e conferida. Carregue em «Actualizar agora», no topo do KanGest.", m.versao)
        } else {
            format!("A versão {} está publicada. Carregue em «Actualizar agora», no topo do KanGest.", m.versao)
        };
        crate::nativo::notificar("actualizacao-nova", &format!("Há uma versão nova do {}", crate::edicao::NOME), &texto);
    }
    Ok(c.disponivel)
}

// ------------------------------------------------------------------ a instalação sozinha

/// É altura de instalar sozinho a versão nova (já descarregada)? Quando não pára ninguém:
/// - ao abrir o KanGest (`ao_abrir`), antes de alguém entrar;
/// - quando ninguém o usa há `MINUTOS_LIVRE` minutos (`livre_ha`: sem sessão, ou com ela bloqueada), num computador de
///   que nenhum outro depende (`servem_se_dele`: os postos em rede, o acesso pela Internet);
/// - de madrugada (`MADRUGADA`, pela `hora` deste computador), com a loja fechada, mesmo com uma sessão aberta: quem a
///   tinha retoma com o PIN, e a venda a meio fica guardada no posto.
fn altura_de_instalar(ao_abrir: bool, livre_ha: Option<std::time::Duration>, servem_se_dele: bool, hora: u32) -> bool {
    let livre = livre_ha.is_some();
    (ao_abrir && livre && !servem_se_dele)
        || (livre_ha.is_some_and(|d| d >= std::time::Duration::from_secs(MINUTOS_LIVRE * 60)) && !servem_se_dele)
        || MADRUGADA.contains(&hora)
}

/// O KanGest instala-se e volta a abrir sozinho com este pacote? No Windows, o instalador .exe sem perguntas.
#[cfg(target_os = "windows")]
fn reabre_sozinho(f: &Path) -> bool {
    f.extension().is_some_and(|x| x.eq_ignore_ascii_case("exe")) && !f.to_string_lossy().contains('"')
}

/// No Mac, o .dmg, a trocar numa aplicação .app (não em desenvolvimento).
#[cfg(target_os = "macos")]
fn reabre_sozinho(f: &Path) -> bool {
    f.extension().is_some_and(|x| x.eq_ignore_ascii_case("dmg")) && aplicacao_actual().is_some()
}

/// Noutros sistemas, a instalação é à mão.
#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn reabre_sozinho(_f: &Path) -> bool {
    false
}

/// Instala sozinho a versão nova já descarregada, com os passos do «Actualizar agora» (sem pedir a permissão: ninguém
/// está ao computador): confere o pacote, faz a cópia da base, regista-o, avisa o ecrã e fecha o KanGest, que volta a
/// abrir na versão nova. Devolve se ficou a instalar (o KanGest vai fechar).
async fn instalar_sozinho(st: &AppState, nova: &str) -> AppResult<bool> {
    let dir = pasta(st);
    let Some(ficheiro) = ja_descarregado(&dir, nova) else {
        return Ok(false);
    };
    let (f, versao) = conferir_instalador(st, &ficheiro.display().to_string())?;
    if !reabre_sozinho(&f) {
        return Ok(false);
    }
    // a tentativa fica marcada antes de fechar: se não pegar, não se repete já na volta seguinte
    let mut c = ler_cfg(&st.pasta_dados);
    c.tentativas = if c.tentada.as_deref() == Some(versao.as_str()) { c.tentativas + 1 } else { 1 };
    c.tentada = Some(versao.clone());
    c.tentada_em = Some(crate::db::agora());
    gravar_cfg(&st.pasta_dados, &c)?;
    let copia = copia_antes(st, &versao).await?;
    let detalhe = format!("Actualização automática do KanGest da {} para a {versao} (sem ninguém a usá-lo)", env!("CARGO_PKG_VERSION"));
    let depois = json!({ "de": env!("CARGO_PKG_VERSION"), "para": versao, "copia": copia, "sozinha": true });
    if let Err(e) = super::auditoria::registar_evento(st, "ACTUALIZAR_PROGRAMA", "config", 0, &detalhe, Some(&depois)).await {
        eprintln!("Auditoria da actualização: {e}");
    }
    crate::nativo::avisar_ecra("actualizacao-a-instalar");
    crate::nativo::notificar(
        "actualizacao-a-instalar",
        "O KanGest está a actualizar-se",
        &format!("A versão {versao} instala-se agora. O KanGest volta a abrir sozinho dentro de um minuto."),
    );
    lancar_actualizacao(&f, true)?;
    // o ecrã mostra o aviso «a actualizar» antes de fechar; fecha antes de o instalador do Windows arrancar (3 s)
    fechar_em(std::time::Duration::from_secs(2));
    Ok(true)
}

/// Procura actualizações sozinho ao abrir o KanGest e depois de `INTERVALO_HORAS` em `INTERVALO_HORAS` horas, só no
/// computador que guarda a base (num posto em rede, procura-se à mão). Uma falha (sem Internet) só fica no registo:
/// tenta-se na volta seguinte. Em cada volta (de 5 em 5 minutos), a versão nova já descarregada instala-se sozinha se for
/// altura (`altura_de_instalar`).
pub fn iniciar(st: Arc<AppState>) {
    tauri::async_runtime::spawn(async move {
        // deixa o arranque acabar primeiro
        tokio::time::sleep(std::time::Duration::from_secs(60)).await;
        let mut forcar = true;
        // desde quando ninguém usa este KanGest (sem sessão, ou com ela bloqueada)
        let mut livre_desde: Option<std::time::Instant> = None;
        loop {
            if !crate::rede::config().cliente() {
                if let Err(e) = procurar(&st.pasta_dados, forcar).await {
                    eprintln!("Procura de actualizações: {e}");
                }
                let livre = st.sessao_opcional().is_none_or(|s| s.bloqueada);
                livre_desde = if livre { livre_desde.or_else(|| Some(std::time::Instant::now())) } else { None };
                let c = ler_cfg(&st.pasta_dados);
                let agora = chrono::Local::now();
                let nova = c.disponivel.clone().filter(|v| mais_recente(v, env!("CARGO_PKG_VERSION")));
                if let Some(nova) = nova.filter(|v| c.instala_sozinho() && c.pode_tentar(v, agora.naive_local())) {
                    use chrono::Timelike;
                    let livre_ha = livre_desde.map(|d| d.elapsed());
                    if altura_de_instalar(forcar, livre_ha, crate::servico::servem_se_dele(), agora.hour()) {
                        match instalar_sozinho(&st, &nova).await {
                            Ok(true) => return,
                            Ok(false) => {}
                            Err(e) => eprintln!("Instalar a actualização sozinho: {e}"),
                        }
                    }
                }
            }
            forcar = false;
            tokio::time::sleep(std::time::Duration::from_secs(5 * 60)).await;
        }
    });
}

/// `\\?\C:\x` → `C:\x` e `\\?\UNC\srv\x` → `\\srv\x` (caminhos «verbatim» do canonicalize no Windows).
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn caminho_windows(p: &str) -> String {
    if let Some(r) = p.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{r}")
    } else if let Some(r) = p.strip_prefix(r"\\?\") {
        r.to_string()
    } else {
        p.to_string()
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn a_origem_oficial_tem_a_de_recurso_e_uma_escrita_nao() {
        assert_eq!(origens(""), vec![ORIGEM_OFICIAL.to_string(), ORIGEM_DE_RECURSO.to_string()]);
        assert_eq!(origens("https://github.com/fernandotunas6-bot/KanGest/releases"), vec![ORIGEM_OFICIAL.to_string(), ORIGEM_DE_RECURSO.to_string()]);
        assert_eq!(origens(r"\\SERVIDOR\KanGest"), vec![r"\\SERVIDOR\KanGest".to_string()]);
        assert!(ORIGEM_DE_RECURSO.starts_with("https://") && !ORIGEM_DE_RECURSO.contains("livrariaadventista.ao"));
    }

    #[test]
    fn so_conta_como_descarregado_o_pacote_conferido_da_mesma_versao() {
        let d = std::env::temp_dir().join(format!("kangest-ja-descarregado-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        let f = d.join("KanGest_9.9.9.bin");
        std::fs::write(&f, b"pacote").unwrap();
        std::fs::write(ao_lado(&f, ".versao"), "9.9.9").unwrap();
        assert!(ja_descarregado(&d, "9.9.9").is_none(), "sem o SHA-256 conferido, não");
        std::fs::write(conferido(&f), sha256_hex(b"pacote")).unwrap();
        assert_eq!(ja_descarregado(&d, "9.9.9").as_deref(), Some(f.as_path()));
        assert!(ja_descarregado(&d, "9.9.8").is_none(), "outra versão, não");
        std::fs::write(&f, b"trocado").unwrap();
        assert!(ja_descarregado(&d, "9.9.9").is_none(), "alterado depois de conferido, não");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn caminhos_verbatim_do_windows() {
        assert_eq!(caminho_windows(r"\\?\C:\Users\Caixa\AppData\KanGest_1.0.1_x64-setup.exe"), r"C:\Users\Caixa\AppData\KanGest_1.0.1_x64-setup.exe");
        assert_eq!(caminho_windows(r"\\?\UNC\SERVIDOR\KanGest\setup.exe"), r"\\SERVIDOR\KanGest\setup.exe");
        assert_eq!(caminho_windows("/Users/x/setup.dmg"), "/Users/x/setup.dmg");
    }

    #[test]
    fn procura_sozinha_de_6_em_6_horas() {
        let agora = chrono::NaiveDateTime::parse_from_str("2026-11-25T18:00:00", "%Y-%m-%dT%H:%M:%S").unwrap();
        assert!(vencida(None, agora, 6), "nunca se procurou");
        assert!(vencida(Some("lixo"), agora, 6));
        assert!(!vencida(Some("2026-11-25T13:00:00"), agora, 6), "há 5 horas");
        assert!(vencida(Some("2026-11-25T12:00:00"), agora, 6), "há 6 horas");
        // por omissão procura sozinha; desligada à mão, não
        assert!(Config::default().procura_sozinho());
        let c: Config = serde_json::from_str(r#"{"fonte": "", "automatica": false}"#).unwrap();
        assert!(!c.procura_sozinho());
        // a configuração das versões anteriores (sem os campos novos) continua a ler-se
        let antiga: Config = serde_json::from_str(r#"{"fonte": "https://x.ao/k", "chave_publica": "", "ultima_verificacao": null}"#).unwrap();
        assert!(antiga.procura_sozinho() && antiga.disponivel.is_none());
    }

    #[test]
    fn instala_sozinha_so_quando_nao_para_ninguem() {
        use std::time::Duration;
        let min = |m: u64| Some(Duration::from_secs(m * 60));
        // ao abrir, antes de alguém entrar
        assert!(altura_de_instalar(true, min(0), false, 9));
        assert!(!altura_de_instalar(true, None, false, 9), "ao abrir, mas já alguém entrou");
        assert!(!altura_de_instalar(true, min(0), true, 9), "os postos em rede dependem dele");
        // sem ninguém há 10 minutos
        assert!(!altura_de_instalar(false, min(9), false, 15));
        assert!(altura_de_instalar(false, min(10), false, 15));
        assert!(!altura_de_instalar(false, min(60), true, 15), "de dia, com os postos a depender dele");
        assert!(!altura_de_instalar(false, None, false, 15), "alguém a vender");
        // de madrugada, mesmo com uma sessão aberta e com os postos
        assert!(altura_de_instalar(false, None, true, 2));
        assert!(altura_de_instalar(false, None, false, 4));
        assert!(!altura_de_instalar(false, None, false, 5));
        assert!(!altura_de_instalar(false, None, false, 1));
    }

    #[test]
    fn a_instalacao_sozinha_que_nao_pegou_nao_se_repete_logo() {
        let agora = chrono::NaiveDateTime::parse_from_str("2026-12-02T03:00:00", "%Y-%m-%dT%H:%M:%S").unwrap();
        // por omissão instala sozinha; desliga-se à parte, ou com a procura ou o descarregar
        assert!(Config::default().instala_sozinho());
        let c: Config = serde_json::from_str(r#"{"instalar": false}"#).unwrap();
        assert!(!c.instala_sozinho() && c.descarrega_sozinho());
        let c: Config = serde_json::from_str(r#"{"descarregar": false}"#).unwrap();
        assert!(!c.instala_sozinho());
        // a configuração da 1.4.12 (sem os campos novos) instala sozinha
        let antiga: Config = serde_json::from_str(r#"{"fonte": "", "automatica": true, "descarregar": true, "disponivel": "1.4.13"}"#).unwrap();
        assert!(antiga.instala_sozinho() && antiga.pode_tentar("1.4.13", agora));
        // tentada há 2 horas: espera; há 6 horas: tenta outra vez; ao fim de 3, fica o botão
        let mut c = Config { tentada: Some("1.4.14".into()), tentativas: 1, tentada_em: Some("2026-12-02T01:00:00".into()), ..Config::default() };
        assert!(!c.pode_tentar("1.4.14", agora));
        assert!(c.pode_tentar("1.4.15", agora), "outra versão conta de novo");
        c.tentada_em = Some("2026-12-01T21:00:00".into());
        assert!(c.pode_tentar("1.4.14", agora));
        c.tentativas = 3;
        assert!(!c.pode_tentar("1.4.14", agora));
    }

    #[test]
    fn versoes_e_origens() {
        assert!(mais_recente("0.2.0", "0.1.9"));
        assert!(mais_recente("1.0", "0.9.9"));
        assert!(!mais_recente("0.1.0", "0.1.0"));
        assert!(!mais_recente("v0.1.0-beta", "0.1.0"));
        assert_eq!(localizar("https://x.ao/kigest/").0, "https://x.ao/kigest/kangest-atualizacao.json");
        assert_eq!(localizar("https://x.ao/k/m.json"), ("https://x.ao/k/m.json".into(), "https://x.ao/k".into()));
        assert_eq!(juntar("https://x.ao/k", "a.exe"), "https://x.ao/k/a.exe");
        // as origens do KanGest oficial (GitHub e o site dele) passam à da edição; as outras ficam como estão
        assert_eq!(fonte_efectiva("https://github.com/fernandotunas6-bot/KanGest/releases/latest/download/"), ORIGEM_OFICIAL);
        assert_eq!(fonte_efectiva("https://github.com/fernandotunas6-bot/KanGest/releases/latest/download/kangest-atualizacao.json"), ORIGEM_OFICIAL);
        assert_eq!(fonte_efectiva("https://kangest.pages.dev/actualizacoes"), ORIGEM_OFICIAL);
        assert_eq!(fonte_efectiva("HTTPS://KANGEST.PAGES.DEV/actualizacoes/kangest-atualizacao.json"), ORIGEM_OFICIAL);
        assert_eq!(fonte_efectiva(r"\\SERVIDOR\KanGest\"), r"\\SERVIDOR\KanGest");
        assert_eq!(fonte_efectiva("https://x.ao/k"), "https://x.ao/k");
        // sem origem escrita, a oficial da edição
        assert_eq!(fonte_efectiva(""), ORIGEM_OFICIAL);
        assert_eq!(fonte_efectiva("  "), ORIGEM_OFICIAL);
        assert_eq!(localizar(&fonte_efectiva(ORIGEM_OFICIAL)).0, format!("{ORIGEM_OFICIAL}/kangest-atualizacao.json"));
        // a origem da outra edição (livraria ↔ escolas) dá a desta: nunca se instala o programa da outra
        for o in crate::edicao::ORIGENS_DA_OUTRA {
            assert_eq!(fonte_efectiva(o), ORIGEM_OFICIAL);
            assert_eq!(fonte_efectiva(&format!("{o}/kangest-atualizacao.json")), ORIGEM_OFICIAL);
        }
        assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    /// Assinatura minisign real (exemplo do próprio minisign-verify).
    #[test]
    fn assinatura_minisign() {
        let pk = "RWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3";
        let sig = "untrusted comment: signature from minisign secret key\nRUQf6LRCGA9i559r3g7V1qNyJDApGip8MfqcadIgT9CuhV3EMhHoN1mGTkUidF/z7SrlQgXdy8ofjb7bNJJylDOocrCo8KLzZwo=\ntrusted comment: timestamp:1633700835\tfile:test\tprehashed\nwLMDjy9FLAuxZ3q4NlEvkgtyhrr0gtTu6KC4KBJdITbbOeAi1zBIYo0v4iTgt8jJpIidRJnp94ABQkJAgAooBQ==";
        verificar_assinatura(pk, sig, b"test").expect("assinatura válida");
        assert!(verificar_assinatura(pk, sig, b"outro").is_err());
    }

    /// Actualização a partir de uma pasta partilhada: SHA-256 conferido.
    #[test]
    fn manifesto_em_pasta() {
        let dir = std::env::temp_dir().join(format!("kigest-upd-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("pacote.bin"), b"instalador").unwrap();
        let m = json!({ "versao": "9.9.9", "pacotes": { plataforma(): { "ficheiro": "pacote.bin", "sha256": sha256_hex(b"instalador") } } });
        std::fs::write(dir.join(MANIFESTO), m.to_string()).unwrap();
        let (m, base) = obter_manifesto(dir.to_str().unwrap()).unwrap();
        assert_eq!(m.versao, "9.9.9");
        let p = &m.pacotes[&plataforma()];
        assert_eq!(sha256_hex(&ler_origem(&juntar(&base, &p.ficheiro)).unwrap()), p.sha256);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// O pacote do ecrã do manifesto (src/interface.rs): o de outro código nativo nem se descarrega; o deste confere-se
    /// pelo SHA-256 e pela assinatura (sem a chave das actualizações embutida, como nos testes, é recusado).
    #[test]
    fn o_ecra_do_manifesto() {
        let pasta = std::env::temp_dir().join(format!("kangest-ecra-{}", std::process::id()));
        std::fs::create_dir_all(&pasta).unwrap();
        let kgi = crate::interface::testes::pacote(crate::interface::NATIVO, 9, &[("/index.html", b"<html></html>")]);
        std::fs::write(pasta.join("kangest-interface-9.kgi"), &kgi).unwrap();
        let base = pasta.display().to_string();
        let i = |nativo: &str, sha: &str| PacoteDoEcra {
            numero: 9,
            nativo: nativo.into(),
            ficheiro: "kangest-interface-9.kgi".into(),
            sha256: sha.into(),
            assinatura: "x".into(),
        };
        assert_eq!(descarregar_ecra(&pasta, Some(&i("outro", "0")), &base).unwrap(), None, "de outro nativo: nem se descarrega");
        assert_eq!(descarregar_ecra(&pasta, None, &base).unwrap(), None, "sem pacote no manifesto");
        assert!(descarregar_ecra(&pasta, Some(&i(crate::interface::NATIVO, "0")), &base).unwrap_err().to_string().contains("SHA-256"));
        if crate::produtor::chave_actualizacoes().is_none() {
            let certo = sha256_hex(&kgi);
            assert!(descarregar_ecra(&pasta, Some(&i(crate::interface::NATIVO, &certo)), &base).unwrap_err().to_string().contains("instalador"));
        }
        assert!(crate::interface::pendente().is_none(), "nada ficou à espera");
        let _ = std::fs::remove_dir_all(&pasta);
    }
}
