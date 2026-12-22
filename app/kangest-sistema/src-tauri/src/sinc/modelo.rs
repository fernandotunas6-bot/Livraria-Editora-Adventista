// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! Um KanGest novo configurado como os das outras lojas (pedido do dono a 28/11: criar outras lojas «sem riscos» e com
//! os módulos bem organizados). O site guarda a fotografia das configurações de cada posto (`configuracoes.rs`), e um
//! KanGest novo traz a de outro posto: o escolhido no painel ou, sem escolha, o que manda no catálogo.
//!
//! **Só entra o que falta, e nada se apaga nem se muda:**
//! - pelo código: os modos de pagamento, as moedas, os prazos, as isenções, os tipos de custo e as retenções;
//! - pelo nome: as unidades, as famílias e as subfamílias, e os centros de custo;
//! - pela taxa e pelo código: as taxas de IVA;
//! - as opções (`config`) que ainda não existem, sem as que são de cada loja (a facturação electrónica, o email, a
//!   rede, a licença, as cópias, a ligação ao site, a impressão, o posto e a balança).
//!
//! Os segredos não vêm: a fotografia já não os tem (`configuracoes::chave_fora`).
//!
//! **Quando:**
//! - **automático:** num KanGest ainda sem documentos feitos nele, pede-se uma vez, na primeira volta;
//! - **manual:** a qualquer altura, com «Trazer as configurações» em *Ligação à livraria*.
//!
//! Depois de uma resposta, não se pede outra vez sozinho. Fica na auditoria (`CONFIG_MODELO`).

use serde_json::{json, Map, Value};
use sqlx::{Sqlite, Transaction};

use crate::error::AppResult;
use crate::state::AppState;

/// As chaves da `config` que são de cada loja e nunca vêm de outra.
const CHAVES_DA_LOJA: [&str; 13] = ["autorizacao", "fe.", "email", "web.", "rede.", "licenca", "copias.", "sinc.", "agt.", "impressao", "posto", "loja", "balanca"];

/// Uma opção que é desta loja (ou um segredo): não vem do modelo.
pub fn chave_da_loja(chave: &str) -> bool {
    let c = chave.to_ascii_lowercase();
    CHAVES_DA_LOJA.iter().any(|p| c.starts_with(p)) || super::configuracoes::chave_fora(&c)
}

/// As tabelas que se juntam pelo código, com as colunas que vêm (as outras ficam com o valor de omissão; o modo de
/// pagamento fica na conta de omissão, porque as contas são de cada loja).
const POR_CODIGO: [(&str, &[&str]); 6] = [
    ("modos_pagamento", &["codigo", "descricao", "ativo", "ordem"]),
    ("moedas", &["codigo", "descricao", "simbolo", "cambio", "ativo", "pos"]),
    ("prazos_pagamento", &["codigo", "descricao", "dias"]),
    ("motivos_isencao", &["codigo", "descricao"]),
    ("tipos_custo", &["codigo", "descricao"]),
    ("retencoes", &["codigo", "descricao", "percentagem", "base", "ativo"]),
];

/// Pede-se o modelo nesta volta: a pedido, ou uma vez num KanGest sem documentos feitos nele.
pub async fn deve_pedir(st: &AppState) -> AppResult<bool> {
    let r: Option<(i64, Option<String>)> =
        sqlx::query_as("SELECT modelo_pedido, modelo_em FROM sinc_ligacao WHERE id = 1 AND ativa = 1").fetch_optional(&st.pool).await?;
    let Some((pedido, em)) = r else {
        return Ok(false);
    };
    if pedido == 1 {
        return Ok(true);
    }
    if em.is_some() {
        return Ok(false);
    }
    let feitos: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM documentos WHERE importado = 0").fetch_one(&st.pool).await?;
    Ok(feitos == 0)
}

/// A resposta do site a um pedido: aplica o modelo (só o que falta) ou guarda porque não veio.
pub async fn concluir(st: &AppState, resposta: &Value) -> AppResult<Value> {
    let (resultado, origem) = if resposta["dados"].is_object() {
        let r = aplicar(st, &resposta["dados"]).await?;
        (r, resposta["posto"].as_str().unwrap_or("outro posto").to_string())
    } else {
        let erro = resposta["erro"].as_str().unwrap_or("O site não mandou as configurações (versão antiga do site?).");
        (json!({ "erro": erro }), String::new())
    };
    sqlx::query("UPDATE sinc_ligacao SET modelo_pedido = 0, modelo_em = ?, modelo_origem = ?, modelo_resultado = ? WHERE id = 1")
        .bind(crate::db::agora())
        .bind(&origem)
        .bind(resultado.to_string())
        .execute(&st.pool)
        .await?;
    let total: i64 = resultado.as_object().map(|o| o.values().filter_map(Value::as_i64).sum()).unwrap_or(0);
    if total > 0 {
        let detalhe = format!("Configurações trazidas de «{origem}»: {total} em falta (nada se apagou nem se mudou).");
        crate::services::auditoria::registar_evento(st, "CONFIG_MODELO", "config", 0, &detalhe, Some(&resultado)).await?;
    }
    Ok(resultado)
}

/// Junta o modelo ao que já está, numa só transacção: só o que falta. Devolve quantos entraram em cada tabela.
pub async fn aplicar(st: &AppState, dados: &Value) -> AppResult<Value> {
    let tabelas = &dados["tabelas"];
    let lista = |t: &str| tabelas[t].as_array().cloned().unwrap_or_default();
    let mut conta = Map::new();
    let mut tx = st.pool.begin().await?;

    for (tabela, colunas) in POR_CODIGO {
        let mut n = 0;
        for linha in lista(tabela) {
            let Some(codigo) = linha["codigo"].as_str().map(str::trim).filter(|c| !c.is_empty()) else {
                continue;
            };
            let existe: Option<i64> = sqlx::query_scalar(&format!("SELECT 1 FROM {tabela} WHERE codigo = ?")).bind(codigo).fetch_optional(&mut *tx).await?;
            if existe.is_none() && inserir(&mut tx, tabela, colunas, &linha).await? {
                n += 1;
            }
        }
        conta.insert(tabela.to_string(), json!(n));
    }

    // as unidades pela abreviatura; os centros de custo pelo nome
    for (tabela, chave, colunas) in [("unidades", "abreviatura", &["descricao", "abreviatura"][..]), ("centros_custo", "descricao", &["descricao", "tipo", "ativo"][..])] {
        let mut n = 0;
        for linha in lista(tabela) {
            let Some(valor) = linha[chave].as_str().map(str::trim).filter(|c| !c.is_empty()) else {
                continue;
            };
            let existe: Option<i64> =
                sqlx::query_scalar(&format!("SELECT 1 FROM {tabela} WHERE lower(trim({chave})) = lower(?)")).bind(valor).fetch_optional(&mut *tx).await?;
            if existe.is_none() && inserir(&mut tx, tabela, colunas, &linha).await? {
                n += 1;
            }
        }
        conta.insert(tabela.to_string(), json!(n));
    }

    // as taxas de IVA pelo código e pela taxa
    let mut n = 0;
    for linha in lista("taxas_iva") {
        let (Some(codigo), Some(pct)) = (linha["codigo"].as_str(), linha["percentagem"].as_f64()) else {
            continue;
        };
        let existe: Option<i64> =
            sqlx::query_scalar("SELECT 1 FROM taxas_iva WHERE codigo = ? AND percentagem = ?").bind(codigo).bind(pct).fetch_optional(&mut *tx).await?;
        if existe.is_none() && inserir(&mut tx, "taxas_iva", &["codigo", "descricao", "percentagem", "ativo"], &linha).await? {
            n += 1;
        }
    }
    conta.insert("taxas_iva".into(), json!(n));

    // as famílias pelo nome, e as subfamílias pelo nome dentro da família (os ids do modelo não valem aqui)
    let mut familias_do_modelo = std::collections::HashMap::new();
    let mut n = 0;
    for linha in lista("familias") {
        let Some(nome) = linha["descricao"].as_str().map(str::trim).filter(|c| !c.is_empty()) else {
            continue;
        };
        if let Some(id) = linha["id"].as_i64() {
            familias_do_modelo.insert(id, nome.to_string());
        }
        let existe: Option<i64> = sqlx::query_scalar("SELECT 1 FROM familias WHERE lower(trim(descricao)) = lower(?)").bind(nome).fetch_optional(&mut *tx).await?;
        if existe.is_none() {
            sqlx::query("INSERT INTO familias (descricao) VALUES (?)").bind(nome).execute(&mut *tx).await?;
            n += 1;
        }
    }
    conta.insert("familias".into(), json!(n));
    let mut n = 0;
    for linha in lista("subfamilias") {
        let (Some(nome), Some(familia)) = (
            linha["descricao"].as_str().map(str::trim).filter(|c| !c.is_empty()),
            linha["familia_id"].as_i64().and_then(|f| familias_do_modelo.get(&f)),
        ) else {
            continue;
        };
        let Some(local): Option<i64> =
            sqlx::query_scalar("SELECT id FROM familias WHERE lower(trim(descricao)) = lower(?) ORDER BY id LIMIT 1").bind(familia).fetch_optional(&mut *tx).await?
        else {
            continue;
        };
        let existe: Option<i64> = sqlx::query_scalar("SELECT 1 FROM subfamilias WHERE familia_id = ? AND lower(trim(descricao)) = lower(?)")
            .bind(local)
            .bind(nome)
            .fetch_optional(&mut *tx)
            .await?;
        if existe.is_none() {
            sqlx::query("INSERT INTO subfamilias (familia_id, descricao) VALUES (?, ?)").bind(local).bind(nome).execute(&mut *tx).await?;
            n += 1;
        }
    }
    conta.insert("subfamilias".into(), json!(n));

    // as opções que ainda não existem (um ficheiro grande veio só como marca: fica de fora)
    let mut n = 0;
    for (chave, valor) in dados["config"].as_object().into_iter().flatten() {
        let Some(valor) = valor.as_str() else {
            continue;
        };
        if chave_da_loja(chave) || valor.starts_with("(ficheiro com ") {
            continue;
        }
        n += sqlx::query("INSERT OR IGNORE INTO config (chave, valor) VALUES (?, ?)").bind(chave).bind(valor).execute(&mut *tx).await?.rows_affected() as i64;
    }
    conta.insert("config".into(), json!(n));

    tx.commit().await?;
    Ok(Value::Object(conta))
}

/// Uma linha do modelo numa tabela, só com as colunas dadas que vierem preenchidas. Devolve se entrou.
async fn inserir(tx: &mut Transaction<'_, Sqlite>, tabela: &str, colunas: &[&str], linha: &Value) -> AppResult<bool> {
    let presentes: Vec<&str> = colunas.iter().copied().filter(|c| !linha[*c].is_null()).collect();
    if presentes.is_empty() {
        return Ok(false);
    }
    let sql = format!("INSERT INTO {tabela} ({}) VALUES ({})", presentes.join(", "), vec!["?"; presentes.len()].join(", "));
    let mut q = sqlx::query(&sql);
    for c in &presentes {
        q = match &linha[*c] {
            Value::Bool(b) => q.bind(i64::from(*b)),
            Value::Number(n) if n.is_i64() => q.bind(n.as_i64()),
            Value::Number(n) => q.bind(n.as_f64()),
            Value::String(s) => q.bind(s.clone()),
            outro => q.bind(outro.to_string()),
        };
    }
    q.execute(&mut **tx).await?;
    Ok(true)
}

/// Para o ecrã: se está pedido, quando se trouxe, de onde e o que entrou (ou porque não veio).
pub async fn estado(st: &AppState) -> AppResult<Value> {
    st.sessao()?;
    let r: Option<(i64, Option<String>, String, String)> =
        sqlx::query_as("SELECT modelo_pedido, modelo_em, modelo_origem, modelo_resultado FROM sinc_ligacao WHERE id = 1 AND ativa = 1").fetch_optional(&st.pool).await?;
    Ok(match r {
        Some((pedido, em, origem, resultado)) => json!({
            "ligada": true, "pedido": pedido == 1, "em": em, "origem": origem,
            "resultado": serde_json::from_str::<Value>(&resultado).unwrap_or(Value::Null),
        }),
        None => json!({ "ligada": false }),
    })
}

/// «Trazer as configurações»: fica pedido e segue já na volta seguinte (que se faz logo).
pub async fn pedir(st: &AppState) -> AppResult<Value> {
    st.exigir_perm("sistema.configuracoes")?;
    let feito = sqlx::query("UPDATE sinc_ligacao SET modelo_pedido = 1 WHERE id = 1 AND ativa = 1").execute(&st.pool).await?.rows_affected();
    if feito == 0 {
        return Err(crate::error::AppError::msg("Este KanGest não está ligado ao site."));
    }
    if let Err(e) = super::ciclo(st).await {
        eprintln!("Configurações de outra loja: ficam para a volta seguinte ({e}).");
    }
    estado(st).await
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn as_opcoes_de_cada_loja_nao_vem_do_modelo() {
        for k in ["fe.ativo", "email.servidor", "web.token", "rede.chave", "licenca.chave", "copias.pasta", "sinc.x", "agt.certificado", "impressao.formato", "balanca.regras"] {
            assert!(chave_da_loja(k), "{k}");
        }
        for k in ["vendas.precos_com_iva", "stock.sem_stock", "empresa.ramo", "documentos.validade_proforma"] {
            assert!(!chave_da_loja(k), "{k}");
        }
    }
}
