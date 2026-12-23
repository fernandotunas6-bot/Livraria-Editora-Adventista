// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! A pesquisa das listas (artigos, stock, clientes e fornecedores). Quem está ao balcão escreve depressa e sem acentos:
//! «educacao» encontra «Educação», «conflito grande» encontra «O Grande Conflito», e «923456789» ou «9788534517843»
//! encontram o mesmo número escrito com espaços ou traços. O LIKE do SQLite não faz nada disto, por isso os textos
//! comparam-se aqui e a lista pede-se à base pelos ids.

use serde_json::Value;

use super::assistente::normalizar;
use crate::error::AppResult;

/// As palavras de uma pesquisa, prontas a comparar.
pub(crate) struct Pesquisa {
    palavras: Vec<String>,
    frase: String,
}

impl Pesquisa {
    /// `None` quando não há nada para procurar (vazia ou só pontuação): a lista vem inteira.
    pub(crate) fn nova(q: &str) -> Option<Self> {
        let palavras: Vec<String> = q.split_whitespace().map(normalizar).filter(|p| !p.is_empty()).collect();
        (!palavras.is_empty()).then(|| Pesquisa { frase: palavras.join(" "), palavras })
    }

    /// Quão bem os campos respondem: `None` se faltar alguma palavra; senão, quanto menor, melhor (o primeiro campo é o
    /// nome: começar por ele vem antes de o ter a meio, e isso antes das palavras soltas).
    pub(crate) fn ordem(&self, campos: &[&str]) -> Option<u8> {
        let textos: Vec<String> = campos.iter().map(|c| normalizar(c)).collect();
        let juntos: Vec<String> = textos.iter().map(|t| t.replace(' ', "")).collect();
        let tem = |p: &String| {
            textos.iter().any(|t| t.contains(p.as_str()))
                // números e códigos: com ou sem os espaços e os traços
                || (p.chars().any(|c| c.is_ascii_digit()) && p.len() >= 4 && juntos.iter().any(|t| t.contains(&p.replace(' ', ""))))
        };
        if !self.palavras.iter().all(tem) {
            return None;
        }
        let nome = textos.first().map(String::as_str).unwrap_or_default();
        Some(if nome.starts_with(&self.frase) {
            0
        } else if textos.contains(&self.frase) {
            1
        } else if nome.contains(&self.frase) {
            2
        } else {
            3
        })
    }
}

/// Os ids (em JSON, para o `json_each`) que respondem à pesquisa, pela ordem: os melhores primeiro e, entre iguais, a da
/// base. `linhas` são (id, campos), com o nome no primeiro campo.
fn ids(p: &Pesquisa, linhas: Vec<(i64, Vec<String>)>) -> String {
    let mut achados: Vec<(u8, i64)> = linhas
        .iter()
        .filter_map(|(id, campos)| p.ordem(&campos.iter().map(String::as_str).collect::<Vec<_>>()).map(|o| (o, *id)))
        .collect();
    achados.sort_by_key(|(o, _)| *o); // estável: mantém a ordem alfabética da base
    Value::from(achados.into_iter().map(|(_, id)| id).collect::<Vec<_>>()).to_string()
}

type LinhaArtigo = (i64, String, String, Option<String>, Option<String>);
type LinhaEntidade = (i64, String, Option<String>, Option<String>, Option<String>);

/// Os artigos da pesquisa: descrição, referência, código de barras e os atributos em texto (autor, editora, ISBN…).
pub(crate) async fn artigos(pool: &sqlx::SqlitePool, q: &str) -> AppResult<Option<String>> {
    let Some(p) = Pesquisa::nova(q) else { return Ok(None) };
    let linhas: Vec<LinhaArtigo> =
        sqlx::query_as("SELECT id, descricao, referencia, codigo_barras, atributos FROM artigos ORDER BY descricao").fetch_all(pool).await?;
    let linhas = linhas
        .into_iter()
        .map(|(id, descricao, referencia, codigo, atributos)| {
            let mut campos = vec![descricao, referencia, codigo.unwrap_or_default()];
            if let Some(Value::Object(o)) = atributos.and_then(|a| serde_json::from_str(&a).ok()) {
                campos.extend(o.values().filter_map(|v| v.as_str().map(String::from)));
            }
            (id, campos)
        })
        .collect();
    Ok(Some(ids(&p, linhas)))
}

/// Os clientes e fornecedores da pesquisa: nome, NIF, telefone e email.
pub(crate) async fn entidades(pool: &sqlx::SqlitePool, q: &str) -> AppResult<Option<String>> {
    let Some(p) = Pesquisa::nova(q) else { return Ok(None) };
    let linhas: Vec<LinhaEntidade> =
        sqlx::query_as("SELECT id, nome, nif, telefone, email FROM entidades ORDER BY nome").fetch_all(pool).await?;
    let linhas = linhas
        .into_iter()
        .map(|(id, nome, nif, telefone, email)| (id, vec![nome, nif.unwrap_or_default(), telefone.unwrap_or_default(), email.unwrap_or_default()]))
        .collect();
    Ok(Some(ids(&p, linhas)))
}

#[cfg(test)]
mod testes {
    use super::Pesquisa;

    fn acha(q: &str, campos: &[&str]) -> Option<u8> {
        Pesquisa::nova(q).unwrap().ordem(campos)
    }

    #[test]
    fn sem_acentos_por_qualquer_ordem_e_os_numeros_sem_tracos() {
        let livro = ["O Grande Conflito", "LIV-001", "9788534517843", "Ellen G. White", "978-85-345-1784-3"];
        assert_eq!(acha("o grande", &livro), Some(0));
        assert_eq!(acha("GRANDE CONFLITO", &livro), Some(2));
        assert_eq!(acha("conflito grande", &livro), Some(3));
        assert_eq!(acha("white conflito", &livro), Some(3));
        assert_eq!(acha("liv-001", &livro), Some(1));
        assert_eq!(acha("liv001", &livro), Some(3));
        assert_eq!(acha("978-8534517843", &livro), Some(3));
        assert_eq!(acha("conflito pequeno", &livro), None);
        assert_eq!(acha("educacao", &["Educação"]), Some(0));
        assert_eq!(acha("EDUCAÇÃO", &["Educacao"]), Some(0));
        assert_eq!(acha("923456789", &["Ana", "", "+244 923 456 789"]), Some(3));
        // poucos algarismos não se juntam: «1 2» não é «12»
        assert_eq!(acha("12", &["Vol. 1 2"]), None);
    }

    #[test]
    fn vazia_ou_so_pontuacao_nao_filtra() {
        assert!(Pesquisa::nova("  ").is_none());
        assert!(Pesquisa::nova("%").is_none());
    }
}
