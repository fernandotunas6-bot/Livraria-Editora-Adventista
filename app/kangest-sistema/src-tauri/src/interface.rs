// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! O ecrã do KanGest actualiza-se sem instalar uma versão nova (o dono, 1/12: «actualizar sem precisar de instalar uma
//! nova versão sempre que precisar»).
//!
//! O programa tem duas partes: o **nativo** (Rust: a base, as regras, a impressão, a AGT, as cópias) e o **ecrã** (a
//! interface em HTML e JavaScript, servida dentro da janela). Uma correcção só do ecrã chega num pacote assinado
//! (`.kgi`), sem instalador:
//! - **A chave do nativo.** Cada pacote diz para que código nativo foi feito (`NATIVO`: o SHA-256 das fontes Rust,
//!   calculado no build.rs e no scripts/pacote-interface.mjs). Um pacote de outro nativo nunca se usa: o ecrã pediria
//!   comandos que este programa não tem. Uma mudança no Rust precisa sempre de um instalador.
//! - **A assinatura.** É a mesma chave minisign dos instaladores (`produtor::chave_actualizacoes`). Sem a chave
//!   embutida (compilação de desenvolvimento), nunca se usa um pacote. Confere-se ao descarregar e outra vez em cada
//!   arranque, antes de se usar.
//! - **O recurso.** Os ficheiros que o pacote não tem vêm do pacote anterior (o ecrã aberto pode ainda pedi-los) e
//!   depois do ecrã embutido. Um pacote estragado ou recusado deixa o embutido, como se não houvesse pacote.
//! - **Quando se aplica.** Descarrega-se sozinho com a procura de versões (services/atualizacao.rs) e aplica-se ao
//!   abrir o KanGest; ou já, com «Aplicar agora», que recarrega a janela sem reiniciar. Voltar ao ecrã da instalação é
//!   um clique.
//!
//! O `.kgi` é JSON em gzip: `{ formato: 1, versao, numero, nativo, criado_em, notas, ficheiros: { "/index.html": base64,
//! … } }`.

use std::borrow::Cow;
use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};

use base64::Engine;
use serde::Deserialize;
use tauri::utils::assets::{AssetKey, AssetsIter, CspHash};
use tauri::{Assets, Runtime};

/// A chave do código nativo deste programa (build.rs, `chave_do_nativo`).
pub const NATIVO: &str = env!("KANGEST_NATIVO");
/// O pacote guardado, dentro da pasta dos dados (a assinatura fica ao lado, em `.minisig`).
const FICHEIRO: &str = "interface/pacote.kgi";
/// O maior pacote aceite, já descomprimido (o ecrã tem uns 5 MB).
const MAXIMO: u64 = 64 * 1024 * 1024;

/// Um pacote do ecrã, já conferido.
#[derive(Debug)]
pub struct Pacote {
    pub versao: String,
    /// Sobe em cada publicação (o número da corrida do GitHub Actions): um pacote só substitui outro mais antigo.
    pub numero: i64,
    pub notas: Option<String>,
    pub criado_em: Option<String>,
    ficheiros: HashMap<String, Vec<u8>>,
}

impl Pacote {
    pub fn resumo(&self) -> serde_json::Value {
        serde_json::json!({ "versao": self.versao, "numero": self.numero, "notas": self.notas, "criado_em": self.criado_em, "ficheiros": self.ficheiros.len() })
    }
}

#[derive(Deserialize)]
struct PacoteJson {
    formato: u32,
    versao: String,
    #[serde(default)]
    numero: i64,
    nativo: String,
    #[serde(default)]
    criado_em: Option<String>,
    #[serde(default)]
    notas: Option<String>,
    ficheiros: HashMap<String, String>,
}

/// O pacote em uso.
static ACTIVO: RwLock<Option<Arc<Pacote>>> = RwLock::new(None);
/// O que estava em uso antes de «Aplicar agora»: o ecrã aberto ainda pode pedir ficheiros dele até recarregar.
static ANTERIOR: RwLock<Option<Arc<Pacote>>> = RwLock::new(None);
/// O descarregado nesta sessão, à espera de se aplicar.
static PENDENTE: RwLock<Option<Arc<Pacote>>> = RwLock::new(None);

fn ler_lock(l: &RwLock<Option<Arc<Pacote>>>) -> Option<Arc<Pacote>> {
    l.read().unwrap_or_else(|e| e.into_inner()).clone()
}

fn escrever_lock(l: &RwLock<Option<Arc<Pacote>>>, v: Option<Arc<Pacote>>) -> Option<Arc<Pacote>> {
    std::mem::replace(&mut *l.write().unwrap_or_else(|e| e.into_inner()), v)
}

pub fn activo() -> Option<Arc<Pacote>> {
    ler_lock(&ACTIVO)
}

pub fn pendente() -> Option<Arc<Pacote>> {
    ler_lock(&PENDENTE)
}

/// O número mais alto em uso ou à espera (0 com o ecrã da instalação).
pub fn numero_mais_recente() -> i64 {
    [activo(), pendente()].into_iter().flatten().map(|p| p.numero).max().unwrap_or(0)
}

/// Lê um pacote: o gzip, o JSON e os ficheiros. Confere o formato, a chave do nativo e a página principal. A assinatura
/// confere-se antes (`conferir`).
pub fn ler(dados: &[u8]) -> Result<Pacote, String> {
    let mut json = Vec::new();
    flate2::read::GzDecoder::new(dados).take(MAXIMO + 1).read_to_end(&mut json).map_err(|e| format!("O pacote do ecrã está estragado ({e})."))?;
    if json.len() as u64 > MAXIMO {
        return Err("O pacote do ecrã é grande de mais.".into());
    }
    let p: PacoteJson = serde_json::from_slice(&json).map_err(|e| format!("O pacote do ecrã é inválido ({e})."))?;
    if p.formato != 1 {
        return Err(format!("O pacote do ecrã tem um formato que esta versão não lê ({}).", p.formato));
    }
    if p.nativo != NATIVO {
        return Err("O pacote do ecrã é para outra versão do programa: essa precisa do instalador.".into());
    }
    let mut ficheiros = HashMap::with_capacity(p.ficheiros.len());
    for (nome, b64) in p.ficheiros {
        let dados = base64::engine::general_purpose::STANDARD.decode(b64.as_bytes()).map_err(|_| format!("O ficheiro {nome} do pacote do ecrã está estragado."))?;
        ficheiros.insert(AssetKey::from(nome.as_str()).as_ref().to_string(), dados);
    }
    if !ficheiros.contains_key("/index.html") {
        return Err("O pacote do ecrã não tem a página principal (index.html).".into());
    }
    Ok(Pacote { versao: p.versao, numero: p.numero, notas: p.notas, criado_em: p.criado_em, ficheiros })
}

/// Confere a assinatura com a chave das actualizações embutida no programa e lê o pacote. Sem a chave (compilação de
/// desenvolvimento), nenhum pacote serve.
pub fn conferir(dados: &[u8], assinatura: &str) -> Result<Pacote, String> {
    let chave = crate::produtor::chave_actualizacoes().ok_or("Esta compilação não tem a chave das actualizações: o ecrã só muda com um instalador.")?;
    crate::services::atualizacao::verificar_assinatura(&chave, assinatura, dados).map_err(|e| e.to_string())?;
    ler(dados)
}

fn caminhos(dados: &Path) -> (PathBuf, PathBuf) {
    let p = dados.join(FICHEIRO);
    let s = p.with_extension("kgi.minisig");
    (p, s)
}

/// O pacote guardado nesta pasta dos dados, conferido; sem pacote, ou com um que não serve, nada (fica no registo porquê).
pub fn carregar_guardado(dados: &Path) -> Option<Pacote> {
    let (p, s) = caminhos(dados);
    let bytes = std::fs::read(&p).ok()?;
    let assinatura = std::fs::read_to_string(&s).ok()?;
    match conferir(&bytes, &assinatura) {
        Ok(pacote) => Some(pacote),
        Err(e) => {
            eprintln!("Ecrã: o pacote guardado não se usa ({e}).");
            None
        }
    }
}

/// Confere e guarda um pacote descarregado; fica à espera de se aplicar (ao abrir o KanGest, ou com «Aplicar agora»).
/// Escreve-se ao lado e troca-se no fim: um pacote a meio nunca fica no lugar do bom, e um par desencontrado (a
/// assinatura de um, o pacote de outro) não confere e deixa o ecrã da instalação.
pub fn guardar(dados: &Path, bytes: &[u8], assinatura: &str) -> Result<Arc<Pacote>, String> {
    let pacote = Arc::new(conferir(bytes, assinatura)?);
    let (p, s) = caminhos(dados);
    let pasta = p.parent().map(Path::to_path_buf).unwrap_or_else(|| dados.to_path_buf());
    std::fs::create_dir_all(&pasta).map_err(|e| format!("Não foi possível criar {}: {e}", pasta.display()))?;
    let (p_novo, s_novo) = (p.with_extension("kgi.novo"), s.with_extension("minisig.novo"));
    std::fs::write(&p_novo, bytes).map_err(|e| format!("Não foi possível gravar o pacote do ecrã: {e}"))?;
    std::fs::write(&s_novo, assinatura).map_err(|e| format!("Não foi possível gravar a assinatura do pacote do ecrã: {e}"))?;
    std::fs::rename(&s_novo, &s).map_err(|e| format!("Não foi possível trocar a assinatura do pacote do ecrã: {e}"))?;
    std::fs::rename(&p_novo, &p).map_err(|e| format!("Não foi possível trocar o pacote do ecrã: {e}"))?;
    escrever_lock(&PENDENTE, Some(pacote.clone()));
    Ok(pacote)
}

/// Passa a servir o pacote; o que estava em uso fica como recurso até a janela recarregar.
pub fn activar(p: Arc<Pacote>) {
    let antes = escrever_lock(&ACTIVO, Some(p));
    escrever_lock(&ANTERIOR, antes);
}

/// «Aplicar agora»: o pacote à espera passa a ser o do ecrã. Devolve-o, se havia.
pub fn aplicar_pendente() -> Option<Arc<Pacote>> {
    let p = escrever_lock(&PENDENTE, None)?;
    activar(p.clone());
    Some(p)
}

/// Voltar ao ecrã da instalação: apaga o pacote guardado e deixa de o servir (o anterior fica como recurso até a janela
/// recarregar).
pub fn voltar_ao_embutido(dados: &Path) -> Result<(), String> {
    let (p, s) = caminhos(dados);
    for f in [&p, &s] {
        if f.exists() {
            std::fs::remove_file(f).map_err(|e| format!("Não foi possível apagar {}: {e}", f.display()))?;
        }
    }
    escrever_lock(&PENDENTE, None);
    let antes = escrever_lock(&ACTIVO, None);
    escrever_lock(&ANTERIOR, antes);
    Ok(())
}

/// O fornecedor dos ficheiros do ecrã: os do pacote em uso, depois os do anterior, depois os embutidos no programa. É o
/// mesmo que o servidor de rede entrega ao browser no modo web (lib.rs, `asset_resolver`).
struct ComPacote<R: Runtime> {
    embutidos: Box<dyn Assets<R>>,
}

impl<R: Runtime> Assets<R> for ComPacote<R> {
    fn setup(&self, app: &tauri::App<R>) {
        self.embutidos.setup(app);
    }

    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        for p in [activo(), ler_lock(&ANTERIOR)].into_iter().flatten() {
            if let Some(b) = p.ficheiros.get(key.as_ref()) {
                return Some(Cow::Owned(b.clone()));
            }
        }
        self.embutidos.get(key)
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        let do_pacote: Vec<(Cow<'_, str>, Cow<'_, [u8]>)> =
            activo().map(|p| p.ficheiros.iter().map(|(k, v)| (Cow::Owned(k.clone()), Cow::Owned(v.clone()))).collect()).unwrap_or_default();
        Box::new(do_pacote.into_iter().chain(self.embutidos.iter()))
    }

    /// As do ecrã embutido: o index.html do KanGest não tem scripts em linha, por isso o de um pacote também não precisa
    /// de outras.
    fn csp_hashes(&self, html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        self.embutidos.csp_hashes(html_path)
    }
}

/// Só para trocar os fornecedores no contexto (o `set_assets` devolve o anterior).
struct Nenhum;

impl<R: Runtime> Assets<R> for Nenhum {
    fn get(&self, _key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        None
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        Box::new(std::iter::empty())
    }

    fn csp_hashes(&self, _html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        Box::new(std::iter::empty())
    }
}

/// A pasta dos dados antes de a aplicação existir: a mesma do `app_data_dir` do Tauri (a pasta de dados do sistema e o
/// identificador). O `setup` confirma-a com a do Tauri (`confirmar_pasta`).
fn pasta_dos_dados(identificador: &str) -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    let base = std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library").join("Application Support"));
    #[cfg(windows)]
    let base = std::env::var_os("APPDATA").map(PathBuf::from);
    #[cfg(all(unix, not(target_os = "macos")))]
    let base = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local").join("share")));
    base.map(|b| b.join(identificador))
}

/// Põe o fornecedor do ecrã no contexto do Tauri e carrega o pacote guardado, antes de as janelas abrirem.
pub fn preparar<R: Runtime>(contexto: &mut tauri::Context<R>) {
    let embutidos = contexto.set_assets(Box::new(Nenhum));
    contexto.set_assets(Box::new(ComPacote { embutidos }));
    if let Some(p) = pasta_dos_dados(&contexto.config().identifier).and_then(|d| carregar_guardado(&d)) {
        activar(Arc::new(p));
    }
}

/// No `setup`, com a pasta dos dados do Tauri: se a calculada antes do arranque era outra e não trouxe pacote, carrega-se
/// o desta (o ecrã já aberto continua com os ficheiros embutidos, que ficam como recurso).
pub fn confirmar_pasta(dados: &Path) {
    if activo().is_none() {
        if let Some(p) = carregar_guardado(dados) {
            activar(Arc::new(p));
        }
    }
}

#[cfg(test)]
pub(crate) mod testes {
    use super::*;
    use std::io::Write;

    /// Um pacote em gzip, como o scripts/pacote-interface.mjs o faz.
    pub(crate) fn pacote(nativo: &str, numero: i64, ficheiros: &[(&str, &[u8])]) -> Vec<u8> {
        let f: serde_json::Map<String, serde_json::Value> =
            ficheiros.iter().map(|(n, d)| (n.to_string(), serde_json::Value::String(base64::engine::general_purpose::STANDARD.encode(d)))).collect();
        let json = serde_json::json!({ "formato": 1, "versao": format!("1.4.12+e{numero}"), "numero": numero, "nativo": nativo, "ficheiros": f });
        let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
        gz.write_all(json.to_string().as_bytes()).unwrap();
        gz.finish().unwrap()
    }

    #[test]
    fn le_um_pacote_deste_nativo() {
        let p = ler(&pacote(NATIVO, 7, &[("/index.html", b"<html></html>"), ("assets/app-1.js", b"console.log(1)")])).unwrap();
        assert_eq!((p.numero, p.versao.as_str()), (7, "1.4.12+e7"));
        assert_eq!(p.ficheiros.get("/assets/app-1.js").map(Vec::as_slice), Some(&b"console.log(1)"[..]), "os nomes ficam como os do Tauri (com / à frente)");
    }

    #[test]
    fn recusa_outro_nativo_sem_pagina_e_estragado() {
        assert!(ler(&pacote("outro", 7, &[("/index.html", b"x")])).unwrap_err().contains("outra versão"));
        assert!(ler(&pacote(NATIVO, 7, &[("/app.js", b"x")])).unwrap_err().contains("página principal"));
        assert!(ler(b"isto nao e gzip").unwrap_err().contains("estragado"));
    }

    #[test]
    fn sem_a_chave_das_actualizacoes_nao_serve() {
        // nos testes não há chave embutida (produtor::chave_actualizacoes): nenhum pacote serve, mesmo bem feito
        if crate::produtor::chave_actualizacoes().is_none() {
            assert!(conferir(&pacote(NATIVO, 1, &[("/index.html", b"x")]), "sem assinatura").unwrap_err().contains("instalador"));
        }
    }

    /// A chave do nativo do build.rs é a do scripts/pacote-interface.mjs: sem isso, nenhum pacote publicado servia.
    #[test]
    fn a_chave_do_nativo_e_a_do_script() {
        let raiz = Path::new(env!("CARGO_MANIFEST_DIR"));
        let script = raiz.join("..").join("scripts").join("pacote-interface.mjs");
        match std::process::Command::new("node").arg(&script).arg("nativo").arg(raiz).output() {
            Ok(o) if o.status.success() => assert_eq!(String::from_utf8_lossy(&o.stdout).trim(), NATIVO),
            Ok(o) => panic!("o script da chave do nativo falhou: {}", String::from_utf8_lossy(&o.stderr)),
            Err(e) => eprintln!("Sem o node ({e}): a chave do nativo não se compara com a do script."),
        }
    }
}
