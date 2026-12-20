// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! Cliente HTTP/1.1 mínimo (HTTP e HTTPS com o TLS do sistema) para as actualizações e para a
//! Facturação Electrónica da AGT. Síncrono: chamar dentro de `spawn_blocking`.
//!
//! Vai por um proxy HTTP quando `crate::internet` o indica: túnel CONNECT para os endereços https e pedido em forma
//! absoluta para os http.
//!
//! Sem proxy, a ligação fica aberta para o pedido seguinte ao mesmo destino (keep-alive). De Angola, abrir uma ligação
//! segura ao Supabase custa cerca de 1,5 s (TCP e TLS; medido a 28/11), e o KanGest faz pedidos seguidos ao mesmo
//! servidor: a sincronização de 30 em 30 s, os avisos, o atendimento, os produtos e as capas.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use crate::error::{AppError, AppResult};

const LIMITE: usize = 600 * 1024 * 1024;

pub struct Resposta {
    pub estado: u16,
    pub corpo: Vec<u8>,
}

impl Resposta {
    pub fn texto(&self) -> String {
        String::from_utf8_lossy(&self.corpo).into_owned()
    }
}

struct Url {
    https: bool,
    host: String,
    porta: u16,
    caminho: String,
}

fn partir(url: &str) -> AppResult<Url> {
    let (https, resto) = if let Some(r) = url.strip_prefix("https://") {
        (true, r)
    } else if let Some(r) = url.strip_prefix("http://") {
        (false, r)
    } else {
        return Err(AppError::msg(format!("Endereço inválido: {url}")));
    };
    let (autoridade, caminho) = match resto.find('/') {
        Some(i) => (&resto[..i], &resto[i..]),
        None => (resto, "/"),
    };
    let (host, porta) = match autoridade.rsplit_once(':') {
        Some((h, p)) if p.chars().all(|c| c.is_ascii_digit()) && !p.is_empty() => (h, p.parse().unwrap_or(if https { 443 } else { 80 })),
        _ => (autoridade, if https { 443 } else { 80 }),
    };
    if host.is_empty() {
        return Err(AppError::msg(format!("Endereço inválido: {url}")));
    }
    Ok(Url { https, host: host.to_string(), porta, caminho: caminho.to_string() })
}

trait Fluxo: Read + Write + Send {}
impl<T: Read + Write + Send> Fluxo for T {}

/// Uma ligação aberta: o fluxo (TCP, ou TLS por cima dele) e uma cópia do socket, para mudar o tempo de espera e ver se
/// o servidor a fechou enquanto estava parada. Sem a cópia (pelo proxy), não se guarda.
struct Ligacao {
    fluxo: Box<dyn Fluxo>,
    tcp: Option<TcpStream>,
    parada_desde: Instant,
}

/// O destino de uma ligação guardada.
#[derive(Clone, PartialEq, Eq, Hash)]
struct Destino {
    https: bool,
    host: String,
    porta: u16,
}

/// Quanto tempo uma ligação parada ainda serve. Cobre a volta seguinte da sincronização (30 s) e fica abaixo do que os
/// servidores e as redes costumam aguentar (o curl guarda 118 s, o Go 90 s); um servidor que feche antes é apanhado
/// por `ainda_aberta`.
const PARADA_MAX: Duration = Duration::from_secs(55);
/// Ligações paradas por destino (pedidos ao mesmo tempo abrem mais; só estas ficam).
const POR_DESTINO: usize = 4;

fn reserva() -> &'static Mutex<HashMap<Destino, Vec<Ligacao>>> {
    static R: OnceLock<Mutex<HashMap<Destino, Vec<Ligacao>>>> = OnceLock::new();
    R.get_or_init(|| Mutex::new(HashMap::new()))
}

/// O servidor não fechou a ligação nem mandou nada fora de um pedido. Espreita o socket sem ler (o TLS não perde nada),
/// sem bloquear: em modo não bloqueante e, se o sistema não o respeitar na cópia, com 1 ms de espera.
fn ainda_aberta(t: &TcpStream) -> bool {
    let antes = t.read_timeout().ok().flatten();
    let _ = t.set_nonblocking(true);
    let _ = t.set_read_timeout(Some(Duration::from_millis(1)));
    let mut b = [0u8; 1];
    let r = t.peek(&mut b);
    let _ = t.set_nonblocking(false);
    let _ = t.set_read_timeout(antes);
    matches!(r, Err(ref e) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut))
}

/// Uma ligação guardada para o destino que ainda sirva. As que já não servem fecham-se aqui.
fn guardada(d: &Destino) -> Option<Ligacao> {
    let mut r = reserva().lock().ok()?;
    let lista = r.get_mut(d)?;
    while let Some(l) = lista.pop() {
        if l.parada_desde.elapsed() < PARADA_MAX && l.tcp.as_ref().is_some_and(ainda_aberta) {
            return Some(l);
        }
    }
    None
}

/// Guarda a ligação para o pedido seguinte ao mesmo destino.
fn guardar(d: Destino, mut l: Ligacao) {
    if l.tcp.is_none() {
        return;
    }
    l.parada_desde = Instant::now();
    if let Ok(mut r) = reserva().lock() {
        let lista = r.entry(d).or_default();
        lista.retain(|x| x.parada_desde.elapsed() < PARADA_MAX);
        if lista.len() < POR_DESTINO {
            lista.push(l);
        }
    }
}

fn tcp(host: &str, porta: u16, espera: Duration, proxy: bool) -> AppResult<TcpStream> {
    let quem = if proxy { format!("ao proxy {host}:{porta}") } else { format!("a {host}") };
    let addr = (host, porta)
        .to_socket_addrs()
        .map_err(|e| AppError::msg(format!("Não foi possível resolver {host}: {e}")))?
        .next()
        .ok_or_else(|| AppError::msg(format!("Não foi possível resolver {host}")))?;
    let t = TcpStream::connect_timeout(&addr, Duration::from_secs(15)).map_err(|e| AppError::msg(format!("Sem ligação {quem}: {e}")))?;
    t.set_read_timeout(Some(espera)).ok();
    t.set_write_timeout(Some(Duration::from_secs(60))).ok();
    Ok(t)
}

/// Pede ao proxy um túnel para o destino (CONNECT). Lê a resposta byte a byte: o que vem depois já é do destino.
fn tunel(t: &mut TcpStream, u: &Url, p: &crate::internet::Proxy) -> AppResult<()> {
    let mut req = format!("CONNECT {h}:{po} HTTP/1.1\r\nHost: {h}:{po}\r\nUser-Agent: KanGest/{v}\r\n", h = u.host, po = u.porta, v = env!("CARGO_PKG_VERSION"));
    if let Some(a) = &p.autorizacao {
        req.push_str(&format!("Proxy-Authorization: {a}\r\n"));
    }
    req.push_str("\r\n");
    t.write_all(req.as_bytes()).map_err(|e| AppError::msg(format!("Envio ao proxy falhou: {e}")))?;
    let mut resp = Vec::with_capacity(256);
    let mut b = [0u8; 1];
    while !resp.ends_with(b"\r\n\r\n") {
        match t.read(&mut b) {
            Ok(1) => resp.push(b[0]),
            Ok(_) => return Err(AppError::msg(format!("O proxy {}:{} fechou a ligação.", p.host, p.porta))),
            Err(e) => return Err(AppError::msg(format!("Resposta do proxy interrompida: {e}"))),
        }
        if resp.len() > 16 * 1024 {
            return Err(AppError::msg("Resposta do proxy inválida."));
        }
    }
    let linha = String::from_utf8_lossy(&resp).lines().next().unwrap_or("").to_string();
    match linha.split_whitespace().nth(1).and_then(|c| c.parse::<u16>().ok()) {
        Some(200) => Ok(()),
        Some(407) => Err(AppError::msg(format!(
            "O proxy {}:{} pede utilizador e senha (407): indique-os em Configurações → Rede → Ligação à Internet.",
            p.host, p.porta
        ))),
        _ => Err(AppError::msg(format!("O proxy {}:{} recusou a ligação a {}: {linha}", p.host, p.porta, u.host))),
    }
}

/// Liga ao destino (directamente ou pelo proxy). Devolve também o proxy quando o pedido tem de ir em forma absoluta
/// (http por proxy), com a autorização a pôr nesse pedido. Só a ligação directa leva a cópia do socket (e se guarda).
fn ligar(u: &Url, espera: Duration, proxy: Option<crate::internet::Proxy>) -> AppResult<(Ligacao, Option<crate::internet::Proxy>)> {
    let mut t = match &proxy {
        Some(p) => tcp(&p.host, p.porta, espera, true)?,
        None => tcp(&u.host, u.porta, espera, false)?,
    };
    let copia = if proxy.is_none() { t.try_clone().ok() } else { None };
    let nova = |fluxo: Box<dyn Fluxo>| Ligacao { fluxo, tcp: copia, parada_desde: Instant::now() };
    if u.https {
        if let Some(p) = &proxy {
            tunel(&mut t, u, p)?;
        }
        let tls = native_tls::TlsConnector::new().map_err(|e| AppError::msg(format!("TLS: {e}")))?;
        let s = tls.connect(&u.host, t).map_err(|e| AppError::msg(format!("Ligação segura a {} falhou: {e}", u.host)))?;
        Ok((nova(Box::new(s)), None))
    } else {
        Ok((nova(Box::new(t)), proxy))
    }
}

/// Como falhou uma troca: o que decide se se pode repetir o pedido numa ligação nova.
enum Falha {
    /// O pedido não saiu todo: o servidor não o pode ter executado.
    Envio(String),
    /// Saiu, e não chegou um byte de resposta: a ligação fechou, ou acabou o tempo de espera (uma ligação guardada que
    /// morreu em silêncio, quando a rede mudou).
    SemResposta(String),
    Outra(AppError),
}

impl Falha {
    fn erro(self) -> AppError {
        match self {
            Falha::Envio(m) | Falha::SemResposta(m) => AppError::msg(m),
            Falha::Outra(e) => e,
        }
    }
}

/// Envia o pedido e lê a resposta. Devolve os bytes e se a resposta acabou pelo que ela própria diz (Content-Length ou
/// o fim do «chunked»), e não por a ligação fechar.
fn trocar(f: &mut dyn Fluxo, pedido: &[u8], corpo: Option<&[u8]>, head: bool) -> Result<(Vec<u8>, bool), Falha> {
    f.write_all(pedido).map_err(|e| Falha::Envio(format!("Envio falhou: {e}")))?;
    if let Some(c) = corpo {
        f.write_all(c).map_err(|e| Falha::Envio(format!("Envio falhou: {e}")))?;
    }
    f.flush().ok();
    let mut bruto = Vec::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        match f.read(&mut buf) {
            Ok(0) if bruto.is_empty() => return Err(Falha::SemResposta("Resposta HTTP inválida.".into())),
            Ok(0) => return Ok((bruto, false)),
            Ok(n) => {
                bruto.extend_from_slice(&buf[..n]);
                if bruto.len() > LIMITE {
                    return Err(Falha::Outra(AppError::msg("Resposta demasiado grande.")));
                }
                if completa(&bruto, head) {
                    return Ok((bruto, true)); // não depende de o servidor fechar a ligação
                }
            }
            // Alguns servidores TLS fecham sem close_notify: aceita o que já chegou.
            Err(e) if !bruto.is_empty() && matches!(e.kind(), std::io::ErrorKind::UnexpectedEof | std::io::ErrorKind::ConnectionAborted) => {
                return Ok((bruto, false))
            }
            Err(e)
                if bruto.is_empty()
                    && matches!(
                        e.kind(),
                        std::io::ErrorKind::UnexpectedEof
                            | std::io::ErrorKind::ConnectionAborted
                            | std::io::ErrorKind::ConnectionReset
                            | std::io::ErrorKind::BrokenPipe
                            | std::io::ErrorKind::TimedOut
                            | std::io::ErrorKind::WouldBlock
                    ) =>
            {
                return Err(Falha::SemResposta(format!("Leitura falhou: {e}")))
            }
            Err(e) => return Err(Falha::Outra(AppError::msg(format!("Leitura falhou: {e}")))),
        }
    }
}

/// Pedidos que se podem repetir sem efeito a mais (RFC 9110, 9.2.2).
fn repetivel(metodo: &str) -> bool {
    matches!(metodo, "GET" | "HEAD" | "OPTIONS")
}

/// Pedido HTTP. Segue até 5 redireccionamentos (só em GET). `cabecalhos` sem Host/Content-Length.
pub fn pedido(metodo: &str, url: &str, cabecalhos: &[(&str, String)], corpo: Option<&[u8]>, espera: Duration) -> AppResult<Resposta> {
    executar(metodo, url, cabecalhos, corpo, espera, true).map(|(r, _)| r)
}

/// Um GET que não segue o redireccionamento: o estado e o destino (`Location`) que o servidor deu. Serve para saber para
/// onde um servidor mandaria o navegador, sem lá ir (sinc/entrada.rs, o retorno da entrada com o Google).
pub fn destino_do_redireccionamento(url: &str, cabecalhos: &[(&str, String)], espera: Duration) -> AppResult<(u16, Option<String>)> {
    executar("GET", url, cabecalhos, None, espera, false).map(|(r, local)| (r.estado, local))
}

fn executar(metodo: &str, url: &str, cabecalhos: &[(&str, String)], corpo: Option<&[u8]>, espera: Duration, seguir: bool) -> AppResult<(Resposta, Option<String>)> {
    let mut atual = url.to_string();
    for _ in 0..6 {
        let u = partir(&atual)?;
        let destino = Destino { https: u.https, host: u.host.clone(), porta: u.porta };
        let proxy = crate::internet::proxy_para(&u.host, u.https);
        let directo = proxy.is_none();
        let porta_normal = u.porta == if u.https { 443 } else { 80 };
        let host = if porta_normal { u.host.clone() } else { format!("{}:{}", u.host, u.porta) };

        // Uma ligação guardada para este destino, ou uma nova. Numa guardada, se o pedido não saiu todo, ou se um GET
        // não teve resposta (o servidor fechou-a entretanto), repete-se uma vez numa nova. Um POST que saiu não se
        // repete: podia já ter sido feito.
        let mut so_nova = false;
        let (bruto, delimitada, lig) = loop {
            let (mut lig, proxy_http, reaproveitada) = match (directo && !so_nova).then(|| guardada(&destino)).flatten() {
                Some(l) => (l, None, true),
                None => {
                    let (l, p) = ligar(&u, espera, proxy.clone())?;
                    (l, p, false)
                }
            };
            if let Some(t) = &lig.tcp {
                t.set_read_timeout(Some(espera)).ok();
            }
            // por um proxy, os pedidos http levam o endereço completo, e a ligação não se guarda
            let alvo = if proxy_http.is_some() { format!("http://{host}{}", u.caminho) } else { u.caminho.clone() };
            let mut req = format!("{metodo} {alvo} HTTP/1.1\r\nHost: {host}\r\nUser-Agent: KanGest/{}\r\n", env!("CARGO_PKG_VERSION"));
            if !directo {
                req.push_str("Connection: close\r\n");
            }
            req.push_str("Accept-Encoding: identity\r\n");
            if let Some(a) = proxy_http.as_ref().and_then(|p| p.autorizacao.as_ref()) {
                req.push_str(&format!("Proxy-Authorization: {a}\r\n"));
            }
            for (k, v) in cabecalhos {
                req.push_str(&format!("{k}: {v}\r\n"));
            }
            if let Some(c) = corpo {
                req.push_str(&format!("Content-Length: {}\r\n", c.len()));
            }
            req.push_str("\r\n");
            match trocar(lig.fluxo.as_mut(), req.as_bytes(), corpo, metodo == "HEAD") {
                Ok((bruto, delimitada)) => break (bruto, delimitada, lig),
                Err(Falha::Envio(_)) if reaproveitada => so_nova = true,
                Err(Falha::SemResposta(_)) if reaproveitada && repetivel(metodo) => so_nova = true,
                Err(f) => return Err(f.erro()),
            }
        };

        let fim = bruto.windows(4).position(|w| w == b"\r\n\r\n").ok_or_else(|| AppError::msg("Resposta HTTP inválida."))?;
        let cab = String::from_utf8_lossy(&bruto[..fim]).into_owned();
        let mut corpo_r = bruto[fim + 4..].to_vec();
        let mut linhas = cab.split("\r\n");
        let primeira = linhas.next().unwrap_or("");
        let estado: u16 = primeira.split_whitespace().nth(1).and_then(|c| c.parse().ok()).ok_or_else(|| AppError::msg("Resposta HTTP inválida."))?;
        let mut chunked = false;
        let mut tamanho: Option<usize> = None;
        let mut local: Option<String> = None;
        let mut fecha = !primeira.starts_with("HTTP/1.1");
        for l in linhas {
            if let Some((k, v)) = l.split_once(':') {
                let (k, v) = (k.trim().to_ascii_lowercase(), v.trim());
                match k.as_str() {
                    "transfer-encoding" if v.to_ascii_lowercase().contains("chunked") => chunked = true,
                    "content-length" => tamanho = v.parse().ok(),
                    "location" => local = Some(v.to_string()),
                    "connection" if v.to_ascii_lowercase().contains("close") => fecha = true,
                    _ => {}
                }
            }
        }
        // A ligação volta a servir se a resposta acabou onde ela própria diz, sem bytes a mais, e o servidor não a fecha.
        let sem_corpo = metodo == "HEAD" || estado == 204 || estado == 304;
        let exacta = if sem_corpo {
            corpo_r.is_empty()
        } else if chunked {
            true // `completa` só a deu por acabada no bloco final, que é o fim do que chegou
        } else {
            tamanho == Some(corpo_r.len())
        };
        let reaproveitar = directo && delimitada && exacta && !fecha && estado >= 200;
        if seguir && matches!(estado, 301 | 302 | 303 | 307 | 308) && metodo == "GET" {
            if let Some(l) = &local {
                if reaproveitar {
                    guardar(destino, lig);
                }
                atual = if l.starts_with("http") { l.clone() } else { format!("{}://{}:{}{}", if u.https { "https" } else { "http" }, u.host, u.porta, l) };
                continue;
            }
        }
        if chunked {
            corpo_r = desfazer_chunked(&corpo_r)?;
        } else if let Some(t) = tamanho {
            corpo_r.truncate(t);
        }
        if reaproveitar {
            guardar(destino, lig);
        }
        return Ok((Resposta { estado, corpo: corpo_r }, local));
    }
    Err(AppError::msg("Demasiados redireccionamentos."))
}

/// A resposta já chegou toda? (cabeçalhos + Content-Length, ou o bloco final de "chunked").
fn completa(b: &[u8], head: bool) -> bool {
    let Some(fim) = b.windows(4).position(|w| w == b"\r\n\r\n") else { return false };
    let cab = String::from_utf8_lossy(&b[..fim]).to_ascii_lowercase();
    let corpo = &b[fim + 4..];
    let estado: u16 = cab.split_whitespace().nth(1).and_then(|c| c.parse().ok()).unwrap_or(0);
    if head || estado == 204 || estado == 304 || (100..200).contains(&estado) {
        return true;
    }
    for l in cab.split("\r\n") {
        if let Some(v) = l.strip_prefix("content-length:") {
            return v.trim().parse::<usize>().map(|n| corpo.len() >= n).unwrap_or(false);
        }
        if l.starts_with("transfer-encoding:") && l.contains("chunked") {
            return corpo.ends_with(b"0\r\n\r\n");
        }
    }
    false
}

/// Junta os blocos de um corpo «chunked». Nunca indexa fora do corpo: também lê os pedidos que chegam à API
/// de integração, vindos de quem quer que seja (e um pânico fecharia a aplicação, que corre com `panic = "abort"`).
pub(crate) fn desfazer_chunked(b: &[u8]) -> AppResult<Vec<u8>> {
    let truncada = || AppError::msg("Resposta HTTP truncada.");
    let mut out = Vec::new();
    let mut i = 0;
    loop {
        let resto = b.get(i..).ok_or_else(truncada)?;
        let fim = resto.windows(2).position(|w| w == b"\r\n").ok_or_else(truncada)? + i;
        let linha = String::from_utf8_lossy(&b[i..fim]);
        let n = usize::from_str_radix(linha.split(';').next().unwrap_or("").trim(), 16).map_err(|_| AppError::msg("Resposta HTTP inválida."))?;
        i = fim + 2;
        if n == 0 {
            return Ok(out);
        }
        let fim_dados = i.checked_add(n).filter(|f| *f <= b.len()).ok_or_else(truncada)?;
        out.extend_from_slice(&b[i..fim_dados]);
        i = fim_dados + 2;
    }
}

pub fn get(url: &str) -> AppResult<Resposta> {
    pedido("GET", url, &[], None, Duration::from_secs(120))
}

#[cfg(test)]
mod testes {
    use super::*;

    /// Proxy falso: guarda o que recebe e responde com `resposta(pedido)`.
    fn proxy_falso(resposta: fn(&str) -> String) -> (u16, std::sync::Arc<std::sync::Mutex<Vec<String>>>) {
        let escuta = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let porta = escuta.local_addr().unwrap().port();
        let vistos = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let v = vistos.clone();
        std::thread::spawn(move || {
            for c in escuta.incoming().flatten() {
                let mut c = c;
                let mut dados = Vec::new();
                let mut b = [0u8; 1];
                while !dados.ends_with(b"\r\n\r\n") && c.read(&mut b).map(|n| n == 1).unwrap_or(false) {
                    dados.push(b[0]);
                }
                let pedido = String::from_utf8_lossy(&dados).to_string();
                v.lock().unwrap().push(pedido.clone());
                let _ = c.write_all(resposta(&pedido).as_bytes());
            }
        });
        (porta, vistos)
    }

    /// O pedido que não segue o redireccionamento: o estado e o destino, mesmo com um esquema que não é http (o retorno
    /// do KanGest, sinc/entrada.rs), e um pedido só.
    #[test]
    fn o_destino_do_redireccionamento_sem_la_ir() {
        let (porta, vistos) = proxy_falso(|_| "HTTP/1.1 303 See Other\r\nLocation: kangest://auth?e=abc#error=x\r\nContent-Length: 0\r\n\r\n".into());
        let (estado, destino) = destino_do_redireccionamento(&format!("http://127.0.0.1:{porta}/auth/v1/verify"), &[("apikey", "k".into())], Duration::from_secs(5)).unwrap();
        assert_eq!((estado, destino.as_deref()), (303, Some("kangest://auth?e=abc#error=x")));
        assert_eq!(vistos.lock().unwrap().len(), 1, "um pedido só: não foi atrás do destino");
        assert!(vistos.lock().unwrap()[0].contains("apikey: k\r\n"));
    }

    /// Pedidos pelo proxy: http em forma absoluta com a autorização; https por CONNECT; 407 explicado.
    /// Um só teste porque a configuração do proxy é global.
    #[test]
    fn pedidos_pelo_proxy() {
        let (porta, vistos) = proxy_falso(|p| {
            if p.starts_with("CONNECT") {
                if p.contains("Proxy-Authorization: Basic ") {
                    // túnel aceite e fechado logo: o TLS falha, mas o pedido já passou pelo proxy
                    "HTTP/1.1 200 Connection established\r\n\r\n".into()
                } else {
                    "HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic\r\nContent-Length: 0\r\n\r\n".into()
                }
            } else {
                let linha = p.lines().next().unwrap_or("").to_string();
                format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n{linha}", linha.len())
            }
        });
        let proxy = format!("http://127.0.0.1:{porta}");
        crate::internet::definir(crate::internet::Config { proxy: proxy.clone(), utilizador: "ana".into(), do_sistema: false, ..Default::default() });
        // http: o pedido vai ao proxy com o endereço completo e a autorização
        let r = pedido("GET", "http://alvo.exemplo.ao:8080/caminho?x=1", &[], None, Duration::from_secs(5)).unwrap();
        assert_eq!(r.texto(), "GET http://alvo.exemplo.ao:8080/caminho?x=1 HTTP/1.1");
        assert!(vistos.lock().unwrap()[0].contains("Host: alvo.exemplo.ao:8080\r\n") && vistos.lock().unwrap()[0].contains("Proxy-Authorization: Basic YW5hOg=="));
        // https: túnel CONNECT para o destino (o TLS falha porque o proxy falso não liga a lado nenhum)
        let e = pedido("GET", "https://alvo.exemplo.ao/x", &[], None, Duration::from_secs(5)).err().expect("sem TLS do outro lado").to_string();
        assert!(e.contains("Ligação segura a alvo.exemplo.ao"), "{e}");
        assert!(vistos.lock().unwrap()[1].starts_with("CONNECT alvo.exemplo.ao:443 HTTP/1.1"), "{:?}", vistos.lock().unwrap());
        // sem utilizador, o proxy pede autenticação: a mensagem diz onde a pôr
        crate::internet::definir(crate::internet::Config { proxy, do_sistema: false, ..Default::default() });
        let e = pedido("GET", "https://alvo.exemplo.ao/x", &[], None, Duration::from_secs(5)).err().expect("407").to_string();
        assert!(e.contains("407") && e.contains("Ligação à Internet"), "{e}");
        // a rede local nunca vai pelo proxy
        assert!(crate::internet::proxy_para("127.0.0.1", false).is_none());
        crate::internet::definir(crate::internet::Config::default());
    }

    /// Internet verdadeira pelo proxy do sistema (HTTPS_PROXY), como num escritório com proxy. Corre-se à mão:
    ///   KANGEST_URL_TESTE=https://… cargo test --lib internet_pelo_proxy_do_sistema -- --ignored --nocapture
    #[test]
    #[ignore]
    fn internet_pelo_proxy_do_sistema() {
        let url = std::env::var("KANGEST_URL_TESTE").unwrap_or_else(|_| "https://kangest.pages.dev/".into());
        let host = partir(&url).unwrap().host;
        eprintln!("proxy para {host}: {:?}", crate::internet::proxy_para(&host, true));
        let r = pedido("GET", &url, &[], None, Duration::from_secs(20)).unwrap();
        eprintln!("HTTP {} · {} bytes", r.estado, r.corpo.len());
        assert!(r.estado < 500, "o destino respondeu");
    }

    #[test]
    fn url_e_chunked() {
        let u = partir("https://sifphml.minfin.gov.ao/sigt/fe/v1/registarFactura").unwrap();
        assert!(u.https && u.porta == 443 && u.host == "sifphml.minfin.gov.ao" && u.caminho == "/sigt/fe/v1/registarFactura");
        let u = partir("http://192.168.1.5:8080").unwrap();
        assert!(!u.https && u.porta == 8080 && u.caminho == "/");
        assert!(partir("ftp://x").is_err());
        assert_eq!(desfazer_chunked(b"4\r\nWiki\r\n5;x=1\r\npedia\r\n0\r\n\r\n").unwrap(), b"Wikipedia");
        // corpos malformados dão erro, nunca pânico
        for mau in [&b"5\r\n0\r\n\r\n"[..], b"3\r\nabc", b"ffffffffffffffff\r\nx\r\n0\r\n\r\n", b"zz\r\n0\r\n\r\n", b"", b"\r\n", b"2\r\nab"] {
            assert!(desfazer_chunked(mau).is_err(), "{:?}", String::from_utf8_lossy(mau));
        }
    }

    /// Servidor que não fecha a ligação (keep-alive): a leitura termina pelo Content-Length.
    #[test]
    fn sem_fechar_ligacao() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let porta = l.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let (mut s, _) = l.accept().unwrap();
            let mut buf = [0u8; 4096];
            let _ = s.read(&mut buf).unwrap();
            s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: keep-alive\r\n\r\nok").unwrap();
            std::thread::sleep(Duration::from_secs(30)); // mantém a ligação aberta
        });
        let t = std::time::Instant::now();
        let r = pedido("GET", &format!("http://127.0.0.1:{porta}/"), &[], None, Duration::from_secs(20)).unwrap();
        assert_eq!(r.texto(), "ok");
        assert!(t.elapsed() < Duration::from_secs(5), "não espera pelo fecho da ligação");
        assert!(completa(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n0\r\n\r\n", false));
        assert!(!completa(b"HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nab", false));
    }

    /// Servidor HTTP local: GET com redireccionamento e corpo chunked; POST com corpo. Fecha a ligação depois de cada
    /// resposta, e di-lo (`Connection: close`): o cliente abre uma nova para cada pedido.
    #[test]
    fn pedido_local() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let porta = l.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for (k, s) in l.incoming().enumerate().take(3) {
                let mut s = s.unwrap();
                let mut buf = [0u8; 4096];
                let mut req = String::new();
                // lê até ao fim dos cabeçalhos e, no POST, até ao corpo
                while !(req.contains("\r\n\r\n") && (k < 2 || req.ends_with('}'))) {
                    let n = s.read(&mut buf).unwrap();
                    req.push_str(&String::from_utf8_lossy(&buf[..n]));
                }
                let resp = match k {
                    0 => "HTTP/1.1 302 Found\r\nLocation: /novo\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_string(),
                    1 => "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n3\r\nabc\r\n0\r\n\r\n".to_string(),
                    _ => format!("HTTP/1.1 400 Bad\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", req.lines().last().unwrap().len(), req.lines().last().unwrap()),
                };
                s.write_all(resp.as_bytes()).unwrap();
            }
        });
        let r = get(&format!("http://127.0.0.1:{porta}/velho")).unwrap();
        assert_eq!((r.estado, r.texto().as_str()), (200, "abc"));
        let r = pedido("POST", &format!("http://127.0.0.1:{porta}/x"), &[("Content-Type", "application/json".into())], Some(b"{\"a\":1}"), Duration::from_secs(5)).unwrap();
        assert_eq!((r.estado, r.texto().as_str()), (400, "{\"a\":1}"));
    }

    /// Servidor de teste com ligações que ficam abertas: `atender(ligação, pedido, texto)` dá a resposta e se fecha
    /// depois dela (uma resposta vazia: não responde e deixa a ligação aberta), ou `None` para fechar sem responder.
    /// Guarda (ligação, primeira linha) de cada pedido.
    type Atender = fn(usize, usize, &str) -> Option<(String, bool)>;
    type Vistos = std::sync::Arc<std::sync::Mutex<Vec<(usize, String)>>>;
    fn servidor(atender: Atender) -> (u16, Vistos) {
        let escuta = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let porta = escuta.local_addr().unwrap().port();
        let vistos = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let v = vistos.clone();
        std::thread::spawn(move || {
            for (i, c) in escuta.incoming().enumerate() {
                let Ok(mut c) = c else { continue };
                let v = v.clone();
                std::thread::spawn(move || {
                    for j in 0.. {
                        // os cabeçalhos, byte a byte, e o corpo pelo Content-Length
                        let mut dados = Vec::new();
                        let mut b = [0u8; 1];
                        while !dados.ends_with(b"\r\n\r\n") {
                            match c.read(&mut b) {
                                Ok(1) => dados.push(b[0]),
                                _ => return,
                            }
                        }
                        let cab = String::from_utf8_lossy(&dados).to_string();
                        let n = cab.lines().find_map(|l| l.strip_prefix("Content-Length: ")).and_then(|x| x.trim().parse::<usize>().ok()).unwrap_or(0);
                        let mut corpo = vec![0u8; n];
                        if c.read_exact(&mut corpo).is_err() {
                            return;
                        }
                        let texto = format!("{cab}{}", String::from_utf8_lossy(&corpo));
                        v.lock().unwrap().push((i, cab.lines().next().unwrap_or("").to_string()));
                        match atender(i, j, &texto) {
                            Some((resposta, fechar)) => {
                                if c.write_all(resposta.as_bytes()).is_err() || fechar {
                                    return;
                                }
                            }
                            None => return,
                        }
                    }
                });
            }
        });
        (porta, vistos)
    }

    fn ok(texto: &str) -> String {
        format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\n\r\n{texto}", texto.len())
    }

    /// Pedidos seguidos ao mesmo destino vão pela mesma ligação, GET e POST, com e sem corpo «chunked».
    #[test]
    fn a_ligacao_volta_a_servir() {
        let (porta, vistos) = servidor(|_, j, _| {
            Some((if j == 1 { "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n1\r\n2\r\n0\r\n\r\n".to_string() } else { ok(&(j + 1).to_string()) }, false))
        });
        let base = format!("http://127.0.0.1:{porta}");
        let mut respostas = Vec::new();
        for _ in 0..3 {
            respostas.push(get(&format!("{base}/a")).unwrap().texto());
        }
        respostas.push(pedido("POST", &format!("{base}/b"), &[], Some(b"{}"), Duration::from_secs(5)).unwrap().texto());
        assert_eq!(respostas, ["1", "2", "3", "4"]);
        let vistos = vistos.lock().unwrap();
        assert!(vistos.iter().all(|(i, _)| *i == 0), "uma ligação só: {vistos:?}");
        assert_eq!(vistos.len(), 4);
    }

    /// O servidor fechou a ligação enquanto estava parada: o cliente vê-o e abre outra, sem erro, também num POST.
    #[test]
    fn o_servidor_fechou_a_ligacao_parada() {
        let (porta, vistos) = servidor(|_, _, _| Some((ok("x"), true)));
        let base = format!("http://127.0.0.1:{porta}");
        assert_eq!(get(&format!("{base}/a")).unwrap().texto(), "x");
        std::thread::sleep(Duration::from_millis(150));
        assert_eq!(get(&format!("{base}/b")).unwrap().texto(), "x");
        std::thread::sleep(Duration::from_millis(150));
        assert_eq!(pedido("POST", &format!("{base}/c"), &[], Some(b"1"), Duration::from_secs(5)).unwrap().texto(), "x");
        let ligacoes: Vec<usize> = vistos.lock().unwrap().iter().map(|(i, _)| *i).collect();
        assert_eq!(ligacoes, [0, 1, 2], "uma ligação nova para cada pedido, sem repetir nenhum");
    }

    /// A ligação guardada fecha-se depois de o pedido sair, sem resposta: um GET repete-se numa ligação nova; um POST
    /// não (podia já ter sido feito), e o erro chega a quem pediu.
    #[test]
    fn so_o_get_se_repete() {
        // em cada ligação, o primeiro pedido tem resposta; o segundo, não
        let (porta, vistos) = servidor(|_, j, _| if j == 0 { Some((ok("x"), false)) } else { None });
        let base = format!("http://127.0.0.1:{porta}");
        assert_eq!(get(&format!("{base}/primeiro")).unwrap().texto(), "x");
        assert_eq!(get(&format!("{base}/repetido")).unwrap().texto(), "x", "o GET repetiu-se numa ligação nova");
        let e = pedido("POST", &format!("{base}/pagar"), &[], Some(b"1"), Duration::from_secs(5)).err().expect("sem resposta");
        assert!(e.to_string().contains("Resposta HTTP inválida") || e.to_string().contains("Leitura falhou"), "{e}");
        let vistos = vistos.lock().unwrap();
        let get_repetido = vistos.iter().filter(|(_, l)| l.starts_with("GET /repetido")).count();
        let posts = vistos.iter().filter(|(_, l)| l.starts_with("POST /pagar")).count();
        assert_eq!((get_repetido, posts), (2, 1), "{vistos:?}");
    }

    /// A ligação guardada morreu em silêncio (a rede mudou: não fecha, só deixa de responder). O GET espera o seu tempo
    /// e repete-se numa ligação nova; o POST dá o erro, sem se repetir.
    #[test]
    fn ligacao_morta_em_silencio() {
        let (porta, vistos) = servidor(|_, j, _| Some((if j == 0 { ok("x") } else { String::new() }, false)));
        let base = format!("http://127.0.0.1:{porta}");
        let um_segundo = Duration::from_secs(1);
        assert_eq!(pedido("GET", &format!("{base}/a"), &[], None, um_segundo).unwrap().texto(), "x");
        assert_eq!(pedido("GET", &format!("{base}/b"), &[], None, um_segundo).unwrap().texto(), "x", "repetido numa ligação nova");
        assert!(pedido("POST", &format!("{base}/c"), &[], Some(b"1"), um_segundo).is_err());
        let vistos = vistos.lock().unwrap();
        let contar = |l: &str| vistos.iter().filter(|(_, x)| x.starts_with(l)).count();
        assert_eq!((contar("GET /b"), contar("POST /c")), (2, 1), "{vistos:?}");
    }

    /// `Connection: close` (ou HTTP/1.0): a ligação não se guarda, mesmo que o servidor a deixe aberta.
    #[test]
    fn connection_close_nao_se_guarda() {
        // a primeira ligação responde com «Connection: close»; as outras em HTTP/1.0; nenhuma fecha
        let (porta, vistos) = servidor(|i, _, _| {
            Some((
                if i == 0 { "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: 1\r\n\r\nx".into() } else { "HTTP/1.0 200 OK\r\nContent-Length: 1\r\n\r\ny".into() },
                false,
            ))
        });
        let base = format!("http://127.0.0.1:{porta}");
        let textos: Vec<String> = ["a", "b", "c"].iter().map(|c| get(&format!("{base}/{c}")).unwrap().texto()).collect();
        assert_eq!(textos, ["x", "y", "y"]);
        let ligacoes: Vec<usize> = vistos.lock().unwrap().iter().map(|(i, _)| *i).collect();
        assert_eq!(ligacoes, [0, 1, 2]);
    }

    /// A verificação de uma ligação parada: aberta e calada serve; fechada, ou com bytes fora de um pedido, não.
    #[test]
    fn ainda_aberta_ve_o_que_o_servidor_fez() {
        let escuta = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let cliente = TcpStream::connect(escuta.local_addr().unwrap()).unwrap();
        let (mut do_servidor, _) = escuta.accept().unwrap();
        cliente.set_read_timeout(Some(Duration::from_secs(7))).unwrap();
        let t = Instant::now();
        assert!(ainda_aberta(&cliente), "aberta e calada");
        assert!(t.elapsed() < Duration::from_secs(1), "não bloqueia");
        assert_eq!(cliente.read_timeout().unwrap(), Some(Duration::from_secs(7)), "devolve o tempo de espera");
        do_servidor.write_all(b"x").unwrap();
        std::thread::sleep(Duration::from_millis(100));
        assert!(!ainda_aberta(&cliente), "bytes fora de um pedido");
        // fechada pelo servidor
        let outro = TcpStream::connect(escuta.local_addr().unwrap()).unwrap();
        drop(escuta.accept().unwrap().0);
        std::thread::sleep(Duration::from_millis(100));
        assert!(!ainda_aberta(&outro), "fechada pelo servidor");
    }
}
