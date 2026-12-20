//! Os dados da livraria num KanGest novo (pedido do dono a 1/12: «todas as versões ligadas com a livraria não podem
//! precisar de importar dados ao instalar: devem importar os dados automaticamente do banco de dados, todos os dados»).
//!
//! Ligado ao site e ainda sem documentos feitos nele, o KanGest traz da base central, sozinho, nas primeiras voltas:
//! - **os artigos** com todos os campos. As famílias, as subfamílias e as unidades que faltem criam-se; a taxa de IVA
//!   procura-se pela percentagem (as taxas vêm antes, com as configurações: `modelo.rs`). O **stock** entra como saldo
//!   inicial quando a origem é da mesma loja;
//! - **os clientes e os fornecedores**, com os dados pessoais (o site decifra-os e mandam-se na resposta selada).
//!
//! **De onde (o site escolhe):** outro posto da mesma loja (um computador novo na loja); sem esse, o modelo ou o posto
//! que manda no catálogo (uma loja nova: o catálogo e as entidades, sem o stock de outra loja). Uma página de cada vez,
//! pela ordem das chaves da origem; a origem da primeira página mantém-se até ao fim.
//!
//! **Só entra o que falta, e nada se apaga nem se muda:** pelo `id_origem` («livraria:<origem>:<chave>»), pela
//! referência ou pelo código de barras (artigos), e pelo NIF ou pelo nome (entidades).
//!
//! **Quando:** automático, uma vez, num KanGest ligado sem documentos feitos nele; manual, a qualquer altura, com
//! «Trazer os dados da livraria» em *Ligação à livraria* (volta a percorrer tudo, só entra o que falta). Fica na
//! auditoria (`ARRANQUE_LIVRARIA`).

use std::collections::HashMap;

use serde_json::{json, Value};
use sqlx::{Row, Sqlite, Transaction};

use crate::error::{AppError, AppResult};
use crate::state::AppState;

/// A permissão para pedir à mão (a mesma das configurações de outra loja).
const PERMISSAO: &str = "sistema.configuracoes";

fn txt(v: &Value, k: &str) -> Option<String> {
    match &v[k] {
        Value::String(s) => Some(s.trim().to_string()).filter(|s| !s.is_empty()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn num(v: &Value, k: &str) -> Option<f64> {
    match &v[k] {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.trim().replace(',', ".").parse().ok(),
        Value::Bool(b) => Some(f64::from(u8::from(*b))),
        _ => None,
    }
}

/// O preço com IVA a partir do preço sem IVA, em cêntimos (a mesma conta de `services::documentos::com_iva`).
fn com_iva(sem: i64, taxa: f64) -> i64 {
    (sem as f64 * (100.0 + taxa) / 100.0).round() as i64
}

/// Cêntimos (os preços e os custos já vêm em cêntimos, como na base do KanGest).
fn centimos(v: &Value, k: &str) -> i64 {
    num(v, k).filter(|x| x.is_finite()).map_or(0, |x| x.round() as i64)
}

fn sim(v: &Value, k: &str, omissao: bool) -> i64 {
    i64::from(num(v, k).map_or(omissao, |x| x != 0.0))
}

/// Um NIF que identifica alguém (não o do consumidor final).
fn nif_valido(nif: &str) -> bool {
    nif.len() >= 5 && nif != "999999999"
}

/// O pedido desta volta, se houver: `{tipo, depois, origem}` do primeiro tipo por acabar. Num KanGest com documentos
/// feitos nele nunca começa sozinho (fica marcado como visto, para não perguntar outra vez); à mão, sempre.
pub async fn proximo_pedido(st: &AppState) -> AppResult<Option<Value>> {
    let l: Option<(i64, Option<String>)> =
        sqlx::query_as("SELECT arranque_pedido, arranque_em FROM sinc_ligacao WHERE id = 1 AND ativa = 1").fetch_optional(&st.pool).await?;
    let Some((pedido, em)) = l else {
        return Ok(None);
    };
    if pedido == 0 {
        if em.is_some() {
            return Ok(None);
        }
        let feitos: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM documentos WHERE importado = 0").fetch_one(&st.pool).await?;
        if feitos > 0 {
            sqlx::query("UPDATE sinc_ligacao SET arranque_em = ?, arranque_resultado = ? WHERE id = 1")
                .bind(crate::db::agora())
                .bind(json!({ "saltado": "Este KanGest já tem documentos: os dados da livraria trazem-se à mão, com «Trazer os dados da livraria»." }).to_string())
                .execute(&st.pool)
                .await?;
            return Ok(None);
        }
    }
    let r: Option<(String, i64, String)> =
        sqlx::query_as("SELECT tipo, depois, origem_id FROM sinc_arranque WHERE feito_em IS NULL ORDER BY ordem LIMIT 1").fetch_optional(&st.pool).await?;
    match r {
        Some((tipo, depois, origem)) => Ok(Some(json!({ "tipo": tipo, "depois": depois, "origem": Some(origem).filter(|o| !o.is_empty()) }))),
        None => {
            terminar(st).await?;
            Ok(None)
        }
    }
}

/// Acabou (ou não havia de onde trazer): fica registado, com o resumo, e na auditoria se entrou alguma coisa.
async fn terminar(st: &AppState) -> AppResult<()> {
    let linhas = sqlx::query("SELECT tipo, origem, mesma_loja, novos, existentes, com_stock, erro FROM sinc_arranque ORDER BY ordem").fetch_all(&st.pool).await?;
    let mut resumo = serde_json::Map::new();
    let (mut novos, mut origem) = (0_i64, String::new());
    for l in &linhas {
        let tipo: String = l.get("tipo");
        let n: i64 = l.get("novos");
        novos += n;
        let o: String = l.get("origem");
        if !o.is_empty() {
            origem = o;
        }
        resumo.insert(
            tipo,
            json!({
                "novos": n, "existentes": l.get::<i64, _>("existentes"), "com_stock": l.get::<i64, _>("com_stock"),
                "mesma_loja": l.get::<i64, _>("mesma_loja") == 1, "erro": l.get::<String, _>("erro"),
            }),
        );
    }
    let resultado = json!({ "origem": origem, "tipos": resumo });
    sqlx::query("UPDATE sinc_ligacao SET arranque_pedido = 0, arranque_em = ?, arranque_resultado = ? WHERE id = 1")
        .bind(crate::db::agora())
        .bind(resultado.to_string())
        .execute(&st.pool)
        .await?;
    if novos > 0 {
        let detalhe = format!("Dados da livraria trazidos de «{origem}»: {novos} ficha(s) em falta (nada se apagou nem se mudou).");
        crate::services::auditoria::registar_evento(st, "ARRANQUE_LIVRARIA", "config", 0, &detalhe, Some(&resultado)).await?;
    }
    Ok(())
}

/// A resposta do site a uma página: grava o que falta e avança o cursor. Devolve se ainda há mais para trazer (a volta
/// seguinte faz-se logo).
pub async fn concluir(st: &AppState, pedido: &Value, resposta: &Value) -> AppResult<bool> {
    let tipo = pedido["tipo"].as_str().unwrap_or_default().to_string();
    if !resposta.is_object() {
        // um site sem o arranque: não se pergunta outra vez sozinho
        sqlx::query("UPDATE sinc_arranque SET feito_em = ?, erro = 'O site ainda não manda os dados da livraria.' WHERE feito_em IS NULL")
            .bind(crate::db::agora())
            .execute(&st.pool)
            .await?;
        terminar(st).await?;
        return Ok(false);
    }
    if let Some(erro) = resposta["erro"].as_str() {
        if resposta["repetir"].as_bool() == Some(true) {
            sqlx::query("UPDATE sinc_arranque SET erro = ? WHERE tipo = ?").bind(erro).bind(&tipo).execute(&st.pool).await?;
            return Ok(false);
        }
        // sem origem no site: este KanGest começa só com o que tem
        sqlx::query("UPDATE sinc_arranque SET feito_em = ?, erro = ? WHERE feito_em IS NULL").bind(crate::db::agora()).bind(erro).execute(&st.pool).await?;
        terminar(st).await?;
        return Ok(false);
    }
    let itens = resposta["itens"].as_array().cloned().unwrap_or_default();
    let origem = resposta["origem"].as_str().unwrap_or_default().to_string();
    let origem_id = resposta["origem_id"].as_str().unwrap_or_default().to_string();
    let mesma_loja = resposta["mesma_loja"].as_bool() == Some(true);
    let prefixo = format!("livraria:{}:", origem_id.chars().take(8).collect::<String>());
    let (novos, existentes, com_stock) = match tipo.as_str() {
        "artigo" => artigos(st, &itens, &prefixo, mesma_loja, &origem).await?,
        "entidade" => entidades(st, &itens, &prefixo).await?,
        _ => return Err(AppError::msg(format!("Tipo desconhecido no arranque: {tipo}"))),
    };
    let ultima = itens.iter().filter_map(|i| i["chave"].as_i64()).max();
    let seguinte = resposta["seguinte"].as_i64();
    sqlx::query(
        "UPDATE sinc_arranque SET depois = MAX(depois, ?), feito_em = ?, origem = ?, origem_id = ?, mesma_loja = ?,
            novos = novos + ?, existentes = existentes + ?, com_stock = com_stock + ?, erro = '' WHERE tipo = ?",
    )
    .bind(seguinte.or(ultima).unwrap_or(0))
    .bind(if seguinte.is_some() { None } else { Some(crate::db::agora()) })
    .bind(&origem)
    .bind(&origem_id)
    .bind(i64::from(mesma_loja))
    .bind(novos)
    .bind(existentes)
    .bind(com_stock)
    .bind(&tipo)
    .execute(&st.pool)
    .await?;
    if novos > 0 {
        crate::nativo::avisar_ecra("dados-da-livraria");
    }
    let falta: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sinc_arranque WHERE feito_em IS NULL").fetch_one(&st.pool).await?;
    if falta == 0 {
        terminar(st).await?;
    }
    Ok(falta > 0)
}

/// Uma família, uma subfamília ou uma unidade pelo nome (sem distinguir maiúsculas), criada se faltar.
async fn por_nome(tx: &mut Transaction<'_, Sqlite>, cache: &mut HashMap<String, i64>, tabela: &str, nome: &str, familia: Option<i64>) -> AppResult<i64> {
    let chave = format!("{tabela}:{}:{}", familia.unwrap_or(0), nome.to_lowercase());
    if let Some(id) = cache.get(&chave) {
        return Ok(*id);
    }
    let existe: Option<i64> = match tabela {
        "subfamilias" => {
            sqlx::query_scalar("SELECT id FROM subfamilias WHERE familia_id = ? AND descricao = ? COLLATE NOCASE ORDER BY id LIMIT 1")
                .bind(familia)
                .bind(nome)
                .fetch_optional(&mut **tx)
                .await?
        }
        "unidades" => {
            sqlx::query_scalar("SELECT id FROM unidades WHERE abreviatura = ?1 COLLATE NOCASE OR descricao = ?1 COLLATE NOCASE ORDER BY id LIMIT 1")
                .bind(nome)
                .fetch_optional(&mut **tx)
                .await?
        }
        _ => sqlx::query_scalar("SELECT id FROM familias WHERE descricao = ? COLLATE NOCASE ORDER BY id LIMIT 1").bind(nome).fetch_optional(&mut **tx).await?,
    };
    let id = match existe {
        Some(id) => id,
        None => match tabela {
            "subfamilias" => sqlx::query("INSERT INTO subfamilias (familia_id, descricao) VALUES (?, ?)").bind(familia).bind(nome).execute(&mut **tx).await?.last_insert_rowid(),
            "unidades" => sqlx::query("INSERT INTO unidades (descricao, abreviatura) VALUES (?1, ?1)").bind(nome).execute(&mut **tx).await?.last_insert_rowid(),
            _ => sqlx::query("INSERT INTO familias (descricao) VALUES (?)").bind(nome).execute(&mut **tx).await?.last_insert_rowid(),
        },
    };
    cache.insert(chave, id);
    Ok(id)
}

/// Os artigos que faltam, com o stock da loja como saldo inicial (só da mesma loja). Devolve (novos, existentes, com stock).
async fn artigos(st: &AppState, itens: &[Value], prefixo: &str, mesma_loja: bool, origem: &str) -> AppResult<(i64, i64, i64)> {
    let mut tx = st.pool.begin().await?;
    let armazem: i64 = sqlx::query_scalar("SELECT id FROM armazens WHERE ativo = 1 ORDER BY id LIMIT 1").fetch_optional(&mut *tx).await?.unwrap_or(1);
    let agora = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    let mut cache: HashMap<String, i64> = HashMap::new();
    let (mut novos, mut existentes, mut com_stock) = (0, 0, 0);
    for item in itens {
        let (Some(chave), d) = (item["chave"].as_i64(), &item["dados"]) else {
            continue;
        };
        let id_origem = format!("{prefixo}{chave}");
        let (Some(referencia), Some(descricao)) = (txt(d, "referencia"), txt(d, "descricao")) else {
            continue;
        };
        let barras = txt(d, "codigo_barras");
        let existe: Option<i64> = sqlx::query_scalar("SELECT id FROM artigos WHERE id_origem = ?1 OR referencia = ?2 OR (?3 IS NOT NULL AND codigo_barras = ?3) LIMIT 1")
            .bind(&id_origem)
            .bind(&referencia)
            .bind(&barras)
            .fetch_optional(&mut *tx)
            .await?;
        if existe.is_some() {
            existentes += 1;
            continue;
        }
        // a taxa de IVA pela percentagem; sem ela, o artigo fica para depois (uma taxa errada é pior do que um artigo a menos)
        let percentagem = num(d, "taxa_iva").unwrap_or(14.0);
        let Some(taxa) = sqlx::query_scalar::<_, i64>("SELECT id FROM taxas_iva WHERE ativo = 1 AND ABS(percentagem - ?) < 0.001 ORDER BY id LIMIT 1")
            .bind(percentagem)
            .fetch_optional(&mut *tx)
            .await?
        else {
            continue;
        };
        let familia = match txt(d, "familia") {
            Some(f) => Some(por_nome(&mut tx, &mut cache, "familias", &f, None).await?),
            None => None,
        };
        let subfamilia = match (txt(d, "subfamilia"), familia) {
            (Some(s), Some(f)) => Some(por_nome(&mut tx, &mut cache, "subfamilias", &s, Some(f)).await?),
            _ => None,
        };
        let unidade = match txt(d, "unidade") {
            Some(u) => Some(por_nome(&mut tx, &mut cache, "unidades", &u, None).await?),
            None => None,
        };
        let precos = [centimos(d, "preco1"), centimos(d, "preco2"), centimos(d, "preco3"), centimos(d, "preco4")];
        let pvp = precos.map(|p| (p > 0).then(|| com_iva(p, percentagem)));
        let atributos = match &d["atributos"] {
            Value::String(s) if !s.trim().is_empty() => Some(s.clone()),
            v @ (Value::Object(_) | Value::Array(_)) => Some(v.to_string()),
            _ => None,
        };
        let controla_stock = sim(d, "controla_stock", true);
        let id = sqlx::query(
            "INSERT INTO artigos (referencia, codigo_barras, codigo_balanca, descricao, descricao_curta, tipo, familia_id, subfamilia_id, unidade_id,
                taxa_iva_id, custo, custo_medio, preco1, preco2, preco3, preco4, pvp1, pvp2, pvp3, pvp4, qtd_minima, qtd_maxima, controla_stock,
                permite_negativo, controla_lote, ativo, atributos, promo_desconto, promo_inicio, promo_fim, id_origem, alterado_em)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now','localtime'))",
        )
        .bind(&referencia)
        .bind(&barras)
        .bind(txt(d, "codigo_balanca"))
        .bind(&descricao)
        .bind(txt(d, "descricao_curta"))
        .bind(txt(d, "tipo").filter(|t| t.len() == 1).unwrap_or_else(|| "P".into()))
        .bind(familia)
        .bind(subfamilia)
        .bind(unidade)
        .bind(taxa)
        .bind(centimos(d, "custo"))
        .bind(centimos(d, "custo_medio"))
        .bind(precos[0])
        .bind(precos[1])
        .bind(precos[2])
        .bind(precos[3])
        .bind(pvp[0])
        .bind(pvp[1])
        .bind(pvp[2])
        .bind(pvp[3])
        .bind(num(d, "qtd_minima").unwrap_or(0.0))
        .bind(num(d, "qtd_maxima").unwrap_or(0.0))
        .bind(controla_stock)
        .bind(sim(d, "permite_negativo", false))
        .bind(sim(d, "controla_lote", false))
        .bind(sim(d, "ativo", true))
        .bind(atributos)
        .bind(num(d, "promo_desconto").unwrap_or(0.0))
        .bind(txt(d, "promo_inicio"))
        .bind(txt(d, "promo_fim"))
        .bind(&id_origem)
        .execute(&mut *tx)
        .await?
        .last_insert_rowid();
        novos += 1;
        // o stock da loja, como saldo inicial: só da mesma loja, e só nos artigos que controlam o stock
        let stock = num(d, "stock_total").filter(|q| q.is_finite() && *q != 0.0);
        if let Some(q) = stock.filter(|_| mesma_loja && controla_stock == 1) {
            sqlx::query("INSERT INTO stock (artigo_id, armazem_id, quantidade, ultima_entrada) VALUES (?, ?, ?, ?)")
                .bind(id)
                .bind(armazem)
                .bind(q)
                .bind(&agora)
                .execute(&mut *tx)
                .await?;
            sqlx::query("INSERT INTO movimentos_stock (data_hora, artigo_id, armazem_id, quantidade, saldo, custo, descricao) VALUES (?, ?, ?, ?, ?, ?, ?)")
                .bind(&agora)
                .bind(id)
                .bind(armazem)
                .bind(q)
                .bind(q)
                .bind(centimos(d, "custo"))
                .bind(format!("Saldo inicial da livraria ({origem})"))
                .execute(&mut *tx)
                .await?;
            com_stock += 1;
        }
    }
    tx.commit().await?;
    Ok((novos, existentes, com_stock))
}

/// Os clientes e os fornecedores que faltam. Devolve (novos, existentes, 0).
async fn entidades(st: &AppState, itens: &[Value], prefixo: &str) -> AppResult<(i64, i64, i64)> {
    let mut tx = st.pool.begin().await?;
    let (mut novos, mut existentes) = (0, 0);
    for item in itens {
        let (Some(chave), d) = (item["chave"].as_i64(), &item["dados"]) else {
            continue;
        };
        let Some(nome) = txt(d, "nome") else {
            continue;
        };
        let id_origem = format!("{prefixo}{chave}");
        let nif = txt(d, "nif").map(|n| n.chars().filter(|c| !c.is_whitespace()).collect::<String>().to_uppercase()).filter(|n| nif_valido(n));
        let existe: Option<i64> = sqlx::query_scalar(
            "SELECT id FROM entidades WHERE id <> 1 AND (id_origem = ?1 OR (?2 IS NOT NULL AND nif = ?2) OR (?2 IS NULL AND nome = ?3 COLLATE NOCASE)) LIMIT 1",
        )
        .bind(&id_origem)
        .bind(&nif)
        .bind(&nome)
        .fetch_optional(&mut *tx)
        .await?;
        if existe.is_some() {
            existentes += 1;
            continue;
        }
        let tipo = txt(d, "tipo").filter(|t| ["C", "F", "A"].contains(&t.as_str())).unwrap_or_else(|| "C".into());
        sqlx::query(
            "INSERT INTO entidades (tipo, nome, nif, endereco, localidade, provincia, pais, telefone, telefone2, email, pessoa_contacto, limite_credito,
                desconto, nivel_preco, ativo, observacoes, id_origem, alterado_em)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now','localtime'))",
        )
        .bind(&tipo)
        .bind(&nome)
        .bind(nif.unwrap_or_else(|| "999999999".into()))
        .bind(txt(d, "endereco"))
        .bind(txt(d, "localidade"))
        .bind(txt(d, "provincia"))
        .bind(txt(d, "pais").unwrap_or_else(|| "AO".into()))
        .bind(txt(d, "telefone"))
        .bind(txt(d, "telefone2"))
        .bind(txt(d, "email"))
        .bind(txt(d, "pessoa_contacto"))
        .bind(centimos(d, "limite_credito"))
        .bind(num(d, "desconto").unwrap_or(0.0))
        .bind(num(d, "nivel_preco").map_or(1, |n| n.round() as i64).clamp(1, 4))
        .bind(sim(d, "ativo", true))
        .bind(txt(d, "observacoes"))
        .bind(&id_origem)
        .execute(&mut *tx)
        .await?;
        novos += 1;
    }
    tx.commit().await?;
    Ok((novos, existentes, 0))
}

/// Ainda há uma página por pedir (o ciclo não espera pela sondagem seguinte).
pub async fn devido(st: &AppState) -> AppResult<bool> {
    let l: Option<(i64, Option<String>)> =
        sqlx::query_as("SELECT arranque_pedido, arranque_em FROM sinc_ligacao WHERE id = 1 AND ativa = 1").fetch_optional(&st.pool).await?;
    Ok(matches!(l, Some((1, _)) | Some((_, None))))
}

/// Para o ecrã: se está pedido, quando acabou, de onde, e o que entrou em cada tipo.
pub async fn estado(st: &AppState) -> AppResult<Value> {
    st.sessao()?;
    let l: Option<(i64, Option<String>, String)> =
        sqlx::query_as("SELECT arranque_pedido, arranque_em, arranque_resultado FROM sinc_ligacao WHERE id = 1 AND ativa = 1").fetch_optional(&st.pool).await?;
    let Some((pedido, em, resultado)) = l else {
        return Ok(json!({ "ligada": false }));
    };
    let linhas = sqlx::query("SELECT tipo, depois, feito_em, origem, mesma_loja, novos, existentes, com_stock, erro FROM sinc_arranque ORDER BY ordem")
        .fetch_all(&st.pool)
        .await?;
    let tipos: Vec<Value> = linhas
        .iter()
        .map(|l| {
            json!({
                "tipo": l.get::<String, _>("tipo"), "feito_em": l.get::<Option<String>, _>("feito_em"), "origem": l.get::<String, _>("origem"),
                "mesma_loja": l.get::<i64, _>("mesma_loja") == 1, "novos": l.get::<i64, _>("novos"), "existentes": l.get::<i64, _>("existentes"),
                "com_stock": l.get::<i64, _>("com_stock"), "erro": l.get::<String, _>("erro"),
            })
        })
        .collect();
    Ok(json!({
        "ligada": true, "pedido": pedido == 1, "em": em, "a_trazer": pedido == 1 || em.is_none(),
        "resultado": serde_json::from_str::<Value>(&resultado).unwrap_or(Value::Null), "tipos": tipos,
    }))
}

/// «Trazer os dados da livraria»: percorre tudo outra vez (só entra o que falta) e começa já.
pub async fn pedir(st: &AppState) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let feito = sqlx::query("UPDATE sinc_ligacao SET arranque_pedido = 1 WHERE id = 1 AND ativa = 1").execute(&st.pool).await?.rows_affected();
    if feito == 0 {
        return Err(AppError::msg("Este KanGest não está ligado ao site."));
    }
    sqlx::query("UPDATE sinc_arranque SET depois = 0, feito_em = NULL, origem = '', origem_id = '', mesma_loja = 0, novos = 0, existentes = 0, com_stock = 0, erro = ''")
        .execute(&st.pool)
        .await?;
    if let Err(e) = super::ciclo(st).await {
        eprintln!("Dados da livraria: ficam para a volta seguinte ({e}).");
    }
    estado(st).await
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn valores_das_fichas() {
        let d = json!({ "referencia": " L001 ", "preco1": 150000, "custo": "1200.4", "ativo": 0, "controla_stock": true, "nif": 5000123456_i64, "vazio": "  " });
        assert_eq!(txt(&d, "referencia").as_deref(), Some("L001"));
        assert_eq!(txt(&d, "nif").as_deref(), Some("5000123456"), "um NIF que veio como número");
        assert_eq!(txt(&d, "vazio"), None);
        assert_eq!(centimos(&d, "preco1"), 150000);
        assert_eq!(centimos(&d, "custo"), 1200);
        assert_eq!(centimos(&d, "falta"), 0);
        assert_eq!(sim(&d, "ativo", true), 0);
        assert_eq!(sim(&d, "controla_stock", false), 1);
        assert_eq!(sim(&d, "falta", true), 1);
        assert!(nif_valido("5000123456") && !nif_valido("999999999") && !nif_valido("123"));
        assert_eq!(com_iva(10000, 14.0), 11400);
        assert_eq!(com_iva(10000, 0.0), 10000);
    }
}
