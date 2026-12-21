// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! A edição deste programa, escolhida na compilação pela variável `KANGEST_EDICAO` (docs/KANGEST.md, «A edição das
//! escolas»): sem ela, o **KanGest Livraria**; com `escolas`, o **KanGest Escolas**, a gestão escolar para qualquer
//! escola. O código é o mesmo; muda o nome, a pasta dos documentos e a origem das actualizações. O identificador e o
//! título da janela vêm de `tauri.escolas.conf.json` (`tauri build --config`), e o ecrã lê a mesma escolha em
//! `VITE_KANGEST_EDICAO` (src/lib/edicao.ts).

/// `a == b` em tempo de compilação (o `==` das strings ainda não é `const`).
const fn igual(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if a.len() != b.len() {
        return false;
    }
    let mut i = 0;
    while i < a.len() {
        if a[i] != b[i] {
            return false;
        }
        i += 1;
    }
    true
}

/// Compilado como KanGest Escolas.
pub const ESCOLAS: bool = match option_env!("KANGEST_EDICAO") {
    Some(e) => igual(e, "escolas"),
    None => false,
};

/// O nome do programa (janelas, avisos, pasta dos documentos).
pub const NOME: &str = if ESCOLAS { "KanGest Escolas" } else { "KanGest Livraria" };

/// O identificador do programa (o `identifier` do tauri.conf.json, ou do tauri.escolas.conf.json): a pasta dos dados e
/// o cofre do sistema são dele, e as duas edições no mesmo computador não partilham nem a base nem a chave mestra.
pub const IDENTIFICADOR: &str = if ESCOLAS { "ao.kangest.escolas" } else { "ao.livrariaadventista.kangest" };

/// O esquema das ligações que abrem o programa (ligacoes.rs): cada edição tem o seu, para as duas poderem estar
/// instaladas no mesmo computador sem uma abrir as ligações da outra. Tem de ser igual ao de `plugins.deep-link`.
pub const ESQUEMA: &str = if ESCOLAS { "kangest-escolas" } else { "kangest" };

const LIVRARIA: [&str; 2] = ["https://livrariaadventista.ao/kangest/actualizacoes", "https://livraria-editora-adventista-ben.pages.dev/kangest/actualizacoes"];
const DAS_ESCOLAS: [&str; 2] = ["https://livrariaadventista.ao/kangest/escolas/actualizacoes", "https://livraria-editora-adventista-ben.pages.dev/kangest/escolas/actualizacoes"];

/// De onde vêm as versões novas desta edição: cada edição tem a sua pasta no site, e uma nunca se actualiza com o
/// instalador da outra.
pub const ORIGEM_ACTUALIZACOES: &str = if ESCOLAS { DAS_ESCOLAS[0] } else { LIVRARIA[0] };
/// A mesma pasta no endereço da Cloudflare Pages, para quando o domínio .ao não responde.
pub const ORIGEM_DE_RECURSO: &str = if ESCOLAS { DAS_ESCOLAS[1] } else { LIVRARIA[1] };
/// As origens da outra edição: uma configuração (ou uma cópia de segurança) trazida dela passa a usar a desta.
pub const ORIGENS_DA_OUTRA: [&str; 2] = if ESCOLAS { LIVRARIA } else { DAS_ESCOLAS };

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn compara_em_tempo_de_compilacao() {
        assert!(igual("escolas", "escolas"));
        assert!(!igual("escolas", "escola"));
        assert!(!igual("", "escolas"));
        assert!(igual("", ""));
    }

    #[test]
    fn nome_e_origem_andam_juntos() {
        if ESCOLAS {
            assert_eq!(NOME, "KanGest Escolas");
            assert!(ORIGEM_ACTUALIZACOES.ends_with("/kangest/escolas/actualizacoes"));
            assert!(ORIGEM_DE_RECURSO.ends_with("/kangest/escolas/actualizacoes"));
        } else {
            assert_eq!(NOME, "KanGest Livraria");
            assert!(ORIGEM_ACTUALIZACOES.ends_with("/kangest/actualizacoes") && !ORIGEM_ACTUALIZACOES.contains("escolas"));
            assert!(ORIGEM_DE_RECURSO.ends_with("/kangest/actualizacoes") && !ORIGEM_DE_RECURSO.contains("escolas"));
        }
        // o nome, o identificador e o esquema são os da configuração do Tauri desta edição
        let base: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let escolas: serde_json::Value = serde_json::from_str(include_str!("../tauri.escolas.conf.json")).unwrap();
        let conf = if ESCOLAS { &escolas } else { &base };
        assert_eq!(conf["productName"], NOME);
        assert_eq!(conf["identifier"], IDENTIFICADOR);
        assert_eq!(conf["app"]["windows"][0]["title"], NOME);
        assert_eq!(conf["plugins"]["deep-link"]["desktop"]["schemes"][0], ESQUEMA);
        // a janela das escolas é a mesma, só com outro título (o tauri.escolas.conf.json troca a lista inteira)
        let mut janela = escolas["app"]["windows"][0].clone();
        janela["title"] = base["app"]["windows"][0]["title"].clone();
        assert_eq!(janela, base["app"]["windows"][0]);
        // a outra edição nunca é esta
        assert!(!ORIGENS_DA_OUTRA.contains(&ORIGEM_ACTUALIZACOES));
        assert!(!ORIGENS_DA_OUTRA.contains(&ORIGEM_DE_RECURSO));
    }
}
