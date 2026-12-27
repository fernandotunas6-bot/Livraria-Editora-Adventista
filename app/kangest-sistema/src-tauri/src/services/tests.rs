// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! Teste de integração do núcleo comercial: corre o fluxo completo numa base SQLite temporária.

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use rsa::pkcs1v15::{Signature, VerifyingKey};
use rsa::signature::Verifier;
use serde_json::{json, Value};
use sha1::Sha1;

use super::dispatch;
use crate::state::AppState;
use crate::{agt, db};

async fn rpc(st: &AppState, m: &str, p: Value) -> Value {
    match dispatch(st, m, p).await {
        Ok(v) => v,
        Err(e) => panic!("{m} falhou: {e}"),
    }
}

async fn rpc_err(st: &AppState, m: &str, p: Value) -> String {
    match dispatch(st, m, p).await {
        Ok(v) => panic!("{m} devia falhar, devolveu {v}"),
        Err(e) => e.to_string(),
    }
}

/// Valida um ficheiro SAF-T contra o XSD oficial da AGT quando `KIGEST_SAFT_XSD` aponta para ele (usa o xmllint).
fn validar_xsd(ficheiro: &str) {
    let Ok(xsd) = std::env::var("KIGEST_SAFT_XSD") else { return };
    let out = std::process::Command::new("xmllint").args(["--noout", "--schema", &xsd, ficheiro]).output().expect("xmllint");
    assert!(out.status.success(), "{ficheiro} não respeita o XSD:\n{}", String::from_utf8_lossy(&out.stderr));
}

async fn stock(st: &AppState, artigo: i64) -> f64 {
    let a = rpc(st, "artigos.obter", json!({ "id": artigo })).await;
    a["stock"].as_f64().unwrap()
}

#[tokio::test]
async fn fluxo_completo() {
    let pasta = std::env::temp_dir().join(format!("kigest-teste-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let caminho = pasta.join("kigest.db");
    let pool = db::abrir(&caminho).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.expect("posto 1");

    // ---- configuração inicial e login ----
    assert_eq!(rpc(&st, "setup.estado", Value::Null).await["inicializado"], false);
    rpc(
        &st,
        "setup.inicializar",
        json!({ "empresa": { "nome": "Loja Teste, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } }),
    )
    .await;
    assert!(rpc_err(&st, "artigos.listar", json!({})).await.contains("Sessão"));
    assert!(rpc_err(&st, "auth.login", json!({ "login": "admin", "senha": "errada" })).await.contains("incorrectos"));
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;

    // ---- artigo: 1 000,00 Kz s/ IVA, IVA 14% ----
    let art = rpc(
        &st,
        "artigos.guardar",
        json!({ "descricao": "Arroz 5kg", "codigo_barras": "560123", "taxa_iva_id": 1, "preco1": 100000, "custo": 50000 }),
    )
    .await;
    let artigo = art["id"].as_i64().unwrap();
    assert_eq!(rpc(&st, "artigos.codigo", json!({ "codigo": "560123" })).await["id"], artigo);
    // isento sem motivo é recusado
    assert!(rpc_err(&st, "artigos.guardar", json!({ "descricao": "X", "taxa_iva_id": 2, "preco1": 1 })).await.contains("motivo"));

    // ---- entrada de stock: 10 un. a 500,00 ----
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": artigo, "quantidade": 10, "preco_unitario": 50000 }] })).await;
    assert_eq!(stock(&st, artigo).await, 10.0);

    // ---- caixa + venda a pronto (FR) com troco ----
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 1000000 })).await;
    let fr1 = rpc(
        &st,
        "documentos.emitir",
        json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 2 }], "pagamentos": [{ "modo": "NU", "valor": 300000 }] }),
    )
    .await;
    let d1 = &fr1["documento"];
    let ano = &db::hoje()[..4];
    assert_eq!(d1["numero_doc"], format!("FR {ano}/1"));
    assert_eq!(d1["total_liquido"], 200000);
    assert_eq!(d1["total_iva"], 28000);
    assert_eq!(d1["total"], 228000);
    assert_eq!(d1["troco"], 72000);
    assert_eq!(fr1["pagamentos"][0]["valor"], 228000); // numerário líquido do troco
    assert_eq!(d1["hash"].as_str().unwrap().len(), 172);
    assert_eq!(d1["hash_controlo"].as_str().unwrap().len(), 4);
    assert_eq!(stock(&st, artigo).await, 8.0);

    // ---- segunda FR: verifica a cadeia de assinaturas com a chave pública ----
    let fr2 = rpc(
        &st,
        "documentos.emitir",
        json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }], "pagamentos": [{ "modo": "MB", "valor": 114000 }] }),
    )
    .await;
    let d2 = &fr2["documento"];
    let chave = agt::chave(&st.pool).await.unwrap();
    let vk = VerifyingKey::<Sha1>::new(chave.to_public_key());
    let msg = agt::mensagem(
        d2["data_emissao"].as_str().unwrap(),
        d2["data_hora"].as_str().unwrap(),
        d2["numero_doc"].as_str().unwrap(),
        d2["total"].as_i64().unwrap(),
        d1["hash"].as_str().unwrap(),
    );
    let sig = Signature::try_from(B64.decode(d2["hash"].as_str().unwrap()).unwrap().as_slice()).unwrap();
    assert!(vk.verify(msg.as_bytes(), &sig).is_ok(), "a FR 2 deve assinar com o hash da FR 1");

    // troco só em numerário; pagamento insuficiente; stock insuficiente
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }], "pagamentos": [{ "modo": "MB", "valor": 200000 }] }))
        .await
        .contains("troco"));
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 100 }] }))
        .await
        .contains("insuficiente"));
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 100 }], "pagamentos": [{ "modo": "NU", "valor": 99999999 }] }))
        .await
        .contains("Stock insuficiente"));
    // a numeração não salta quando a emissão falha
    let fr3 = rpc(
        &st,
        "documentos.emitir",
        json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] }),
    )
    .await;
    assert_eq!(fr3["documento"]["numero_doc"], format!("FR {ano}/3"));
    assert_eq!(stock(&st, artigo).await, 6.0);

    // ---- factura a crédito: exige cliente identificado ----
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FT", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] })).await.contains("cliente identificado"));
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Cliente Crédito", "nif": "5417000000" })).await["id"].as_i64().unwrap();
    let ft = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] })).await;
    let ft_id = ft["documento"]["id"].as_i64().unwrap();
    assert_eq!(ft["documento"]["valor_pendente"], 114000);
    assert_eq!(rpc(&st, "entidades.pendentes", json!({ "id": cli })).await.as_array().unwrap().len(), 1);

    // ---- recibo parcial + total ----
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": cli, "liquidar": [{ "documento_id": ft_id, "valor": 999999 }], "pagamentos": [{ "modo": "NU", "valor": 999999 }] }))
        .await
        .contains("superior"));
    let rc = rpc(
        &st,
        "documentos.emitir",
        json!({ "tipo": "RC", "entidade_id": cli, "liquidar": [{ "documento_id": ft_id, "valor": 114000 }], "pagamentos": [{ "modo": "TB", "valor": 114000 }] }),
    )
    .await;
    assert_eq!(rc["documento"]["total"], 114000);
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": ft_id })).await["documento"]["valor_pendente"], 0);
    // a ficha da FT mostra o recibo que a liquidou (documentos ligados)
    let ligados = rpc(&st, "documentos.obter", json!({ "id": ft_id })).await;
    assert_eq!(ligados["recibos"].as_array().unwrap().len(), 1);
    assert_eq!(ligados["recibos"][0]["id"], rc["documento"]["id"]);
    assert_eq!(ligados["recibos"][0]["valor"], 114000);

    // FT com recibo não pode ser anulada; anula-se o recibo primeiro
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": ft_id, "motivo": "erro de digitação" })).await.contains("recibos"));
    rpc(&st, "documentos.anular", json!({ "id": rc["documento"]["id"], "motivo": "recibo errado" })).await;
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": ft_id })).await["documento"]["valor_pendente"], 114000);
    rpc(&st, "documentos.anular", json!({ "id": ft_id, "motivo": "erro de digitação" })).await;
    assert_eq!(stock(&st, artigo).await, 6.0); // a FT tinha tirado 1 → reposto

    // ---- nota de crédito de uma FR (devolução) ----
    let fr1_id = d1["id"].as_i64().unwrap();
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "NC", "motivo": "Devolução", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] })).await.contains("origem"));
    let nc = rpc(
        &st,
        "documentos.emitir",
        json!({ "tipo": "NC", "entidade_id": 1, "doc_origem_id": fr1_id, "motivo": "Devolução de 1 unidade", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] }),
    )
    .await;
    assert_eq!(nc["documento"]["total"], 114000);
    assert_eq!(nc["documento"]["doc_origem"], format!("FR {ano}/1"));
    assert_eq!(stock(&st, artigo).await, 7.0);

    // ---- proforma convertida em factura ----
    let pp = rpc(&st, "documentos.emitir", json!({ "tipo": "PP", "entidade_id": cli, "linhas": [{ "artigo_id": artigo, "quantidade": 3 }] })).await;
    assert_eq!(stock(&st, artigo).await, 7.0); // proforma não mexe em stock
    let pp_id = pp["documento"]["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "doc_origem_id": pp_id, "linhas": [{ "artigo_id": artigo, "quantidade": 3 }] })).await;
    let quadro = rpc(&st, "documentos.quadro", json!({ "grupo": "VENDAS" })).await;
    let no_quadro = quadro.as_array().unwrap().iter().find(|d| d["id"] == pp_id).cloned().unwrap();
    assert_eq!((no_quadro["estado"].as_str(), no_quadro["convertido_em"].as_str().map(|s| s.starts_with("FT "))), (Some("F"), Some(true)), "{no_quadro}");
    assert!(rpc(&st, "documentos.quadro", json!({ "grupo": "COMPRAS" })).await.as_array().unwrap().is_empty());
    let pp_ligados = rpc(&st, "documentos.obter", json!({ "id": pp_id })).await;
    assert_eq!(pp_ligados["documento"]["estado"], "F");
    assert_eq!(pp_ligados["derivados"][0]["tipo_codigo"], "FT", "a proforma mostra a factura emitida a partir dela");
    let fr1_ligados = rpc(&st, "documentos.obter", json!({ "id": fr1_id })).await;
    assert_eq!(fr1_ligados["derivados"][0]["tipo_codigo"], "NC", "a FR mostra a nota de crédito");
    assert_eq!(stock(&st, artigo).await, 4.0);

    // ---- transferência entre armazéns ----
    let arm2 = rpc(&st, "tabela.guardar", json!({ "tabela": "armazens", "descricao": "Loja 2" })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "TS", "armazem_destino_id": arm2, "linhas": [{ "artigo_id": artigo, "quantidade": 2 }] })).await;
    assert_eq!(stock(&st, artigo).await, 2.0);
    let s2 = rpc(&st, "stock.listar", json!({ "armazem_id": arm2 })).await;
    assert_eq!(s2[0]["quantidade"].as_f64().unwrap(), 2.0);

    // ---- compra a fornecedor actualiza custo médio ----
    let forn = rpc(&st, "entidades.guardar", json!({ "tipo": "F", "nome": "Fornecedor SA", "nif": "5410000000" })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "FC", "entidade_id": forn, "doc_externo": "FT A/123", "linhas": [{ "artigo_id": artigo, "quantidade": 4, "preco_unitario": 80000 }] })).await;
    // a mesma V/Factura do fornecedor não se regista duas vezes (nem com espaços ou minúsculas diferentes)
    let rep = rpc_err(&st, "documentos.emitir", json!({ "tipo": "FC", "entidade_id": forn, "doc_externo": "ft a/ 123", "linhas": [{ "artigo_id": artigo, "quantidade": 4, "preco_unitario": 80000 }] })).await;
    assert!(rep.contains("já foi registado"), "{rep}");
    // o vencimento não pode ser anterior à data do documento
    let venc = rpc_err(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "data_vencimento": "2000-01-01", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] })).await;
    assert!(venc.contains("vencimento"), "{venc}");
    let a = rpc(&st, "artigos.obter", json!({ "id": artigo })).await;
    // existências globais antes: 2 (principal) + 2 (loja 2) = 4 a 500,00; entram 4 a 800,00 → 650,00
    assert_eq!(a["custo_medio"], 65000);
    assert_eq!(a["stock"].as_f64().unwrap(), 6.0);

    // ---- caixa: esperado = inicial + numerário ----
    let cx = rpc(&st, "caixa.estado", Value::Null).await;
    let nu = cx["por_modo"].as_array().unwrap().iter().find(|m| m["codigo"] == "NU").unwrap()["total"].as_i64().unwrap();
    assert_eq!(nu, 228000 + 114000);
    // NC da FR gerou saída de caixa (devolução)
    assert_eq!(cx["saidas"], 114000);
    assert_eq!(cx["numerario_esperado"], 1000000 + 342000 - 114000);
    let fecho = rpc(&st, "caixa.fechar", json!({ "valor_contado": 1228000 })).await;
    assert_eq!(fecho["sessao"]["estado"], "FECHADA");
    // o relatório completo do Z: por tipo (a nota de crédito abate), por hora e o resumo das vendas, no arquivo e no A4
    let analise = &fecho["analise"];
    assert!(
        analise["por_tipo"].as_array().is_some_and(|l| l.iter().any(|x| x["codigo"] == "NC" && x["total"].as_i64().is_some_and(|v| v < 0))),
        "{analise}"
    );
    assert!(analise["por_hora"].as_array().is_some_and(|l| !l.is_empty()), "{analise}");
    assert!(analise["resumo"]["vendas"].as_i64().is_some_and(|n| n >= 1), "{analise}");
    let a4 = rpc(&st, "caixa.fechoFicheiro", json!({ "id": fecho["sessao"]["id"] })).await;
    assert!(a4["conteudo"].as_str().is_some_and(|h| h.contains("Por tipo de documento") && h.contains("Resumo das vendas")));
    assert!(rpc(&st, "caixa.estado", Value::Null).await.is_null());

    // ---- painel e todos os relatórios executam ----
    let dash = rpc(&st, "dashboard", Value::Null).await;
    // FR1 228000 + FR2 114000 + FR3 114000 + FT(proforma) 342000 − NC 114000 (FT anulada não conta)
    assert_eq!(dash["vendas_hoje"], 228000 + 114000 + 114000 + 342000 - 114000);
    assert_eq!(dash["vendas_mes_anterior"], 0);
    let ant = &dash["antiguidade"];
    let soma_faixas: i64 = ["por_vencer", "d1_30", "d31_60", "d61_90", "mais_90"].iter().map(|k| ant[*k].as_i64().unwrap()).sum();
    assert_eq!(soma_faixas, dash["a_receber"].as_i64().unwrap(), "as faixas de antiguidade somam o «A receber»");
    assert!(dash["alertas"]["proformas_a_expirar"].is_i64() && dash["alertas"]["fe_rejeitadas"].is_i64());
    assert!(!dash["por_modo"].as_array().unwrap().is_empty(), "recebimentos do mês por meio de pagamento");
    for g in ["dia", "artigo", "familia", "operador", "cliente", "pagamento", "iva"] {
        let r = rpc(&st, "relatorios.vendas", json!({ "de": "2000-01-01", "ate": "2100-01-01", "agrupar": g })).await;
        assert!(r.as_array().map(|x| !x.is_empty()).unwrap_or(false), "relatório {g} vazio");
    }
    let docs = rpc(&st, "documentos.listar", json!({})).await;
    assert!(docs.as_array().unwrap().len() >= 10);

    // ---- SAF-T (AO) ----
    let saft = rpc(&st, "saft.exportar", json!({ "de": "2000-01-01", "ate": "2100-12-31" })).await;
    validar_xsd(saft["ficheiro"].as_str().unwrap());
    let xml = std::fs::read_to_string(saft["ficheiro"].as_str().unwrap()).unwrap();
    assert!(xml.contains(&format!("<InvoiceNo>FR {ano}/1</InvoiceNo>")));
    assert!(xml.contains("<InvoiceStatus>A</InvoiceStatus>"), "a FT anulada aparece com estado A");
    assert!(xml.contains("<WorkType>PP</WorkType>"));
    assert!(xml.contains("<PaymentType>RC</PaymentType>"));
    assert!(xml.contains("<CustomerTaxID>999999999</CustomerTaxID>"));
    assert!(xml.contains(&format!("<Reference>FR {ano}/1</Reference>")), "a NC referencia a FR de origem");
    // TotalCredit = soma NetTotal das facturas válidas (FR1 2000 + FR2 1000 + FR3 1000 + FT 3000)
    assert!(xml.contains("<TotalCredit>7000.00</TotalCredit>"));
    assert!(xml.contains("<TotalDebit>1000.00</TotalDebit>")); // NC
    let _ = std::fs::remove_file(saft["ficheiro"].as_str().unwrap());

    // ---- histórico de fechos de caixa ----
    let sessoes = rpc(&st, "caixa.sessoes", Value::Null).await;
    let sid = sessoes[0]["id"].as_i64().unwrap();
    let r = rpc(&st, "caixa.obter", json!({ "id": sid })).await;
    assert!(!r["artigos"].as_array().unwrap().is_empty(), "o fecho lista os artigos vendidos");

    // ---- cópias de segurança ----
    let bk = rpc(&st, "sistema.backup", Value::Null).await;
    assert!(std::path::Path::new(bk["ficheiro"].as_str().unwrap()).exists());
    // o fecho de caixa já fez uma cópia (verificada); ao abrir no mesmo dia não se repete
    let copias = rpc(&st, "sistema.copias", Value::Null).await;
    assert_eq!(copias["copias"].as_array().unwrap().len(), 1, "{copias}");
    assert_eq!(copias["copias"][0]["verificada"], true);
    assert!(super::sistema::backup_automatico(&st.pool, &pasta).await.unwrap().is_none(), "uma cópia automática por dia");

    // ---- posto 2 com série própria ----
    let p2 = rpc(&st, "posto.guardar", json!({ "descricao": "Posto#2", "armazem_id": 1, "serie_prefixo": "p2" })).await["id"].as_i64().unwrap();
    rpc(&st, "posto.selecionar", json!({ "id": p2 })).await;
    assert_eq!(st.posto().id, p2);
    assert!(pasta.join("posto.json").exists());
    let frp2 = rpc(
        &st,
        "documentos.emitir",
        json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] }),
    )
    .await;
    assert_eq!(frp2["documento"]["numero_doc"], format!("FR P2{ano}/1"));
    assert!(rpc_err(&st, "posto.guardar", json!({ "descricao": "X", "armazem_id": 1, "serie_prefixo": "A/B" })).await.contains("prefixo"));
    rpc(&st, "posto.selecionar", json!({ "id": 1 })).await;

    // ---- utilizadores: PIN de supervisor e permissões ----
    rpc(&st, "utilizadores.guardar", json!({ "id": 1, "nome": "Admin", "login": "admin", "perfil": "ADMIN", "pin": "432100" })).await;
    assert!(rpc_err(&st, "utilizadores.guardar", json!({ "id": 1, "nome": "Admin", "login": "admin", "perfil": "ADMIN", "pin": "12a" })).await.contains("PIN"));
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Operador", "login": "caixa1", "perfil": "CAIXA", "senha": "caixa123", "mudar_senha": false })).await;
    rpc(
        &st,
        "utilizadores.guardar",
        json!({ "nome": "Operador 2", "login": "caixa2", "perfil": "CAIXA", "senha": "caixa234", "mudar_senha": false, "limite_desconto": 5,
                "permissoes": ["vendas.fatura_recibo", "pos.desconto", "pos.suspenso", "clientes"] }),
    )
    .await;
    let users = rpc(&st, "utilizadores.listar", Value::Null).await;
    let admin = users.as_array().unwrap().iter().find(|u| u["login"] == "admin").unwrap();
    assert_eq!(admin["tem_pin"], true);

    // ---- perfil CAIXA: não pode criar artigos, anular, nem alterar preço sem PIN ----
    let sessao = rpc(&st, "auth.login", json!({ "login": "caixa1", "senha": "caixa123" })).await;
    assert!(sessao["permissoes"].as_array().unwrap().iter().any(|p| p == "pos.suspenso"));
    assert!(rpc_err(&st, "artigos.guardar", json!({ "descricao": "Y", "taxa_iva_id": 1, "preco1": 1 })).await.contains("permissão"));
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": fr1_id, "motivo": "teste teste" })).await.contains("permissão"));
    let venda_preco = |pin: Option<&str>| {
        json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 1, "preco_unitario": 90000 }],
                "pagamentos": [{ "modo": "NU", "valor": 200000 }], "autorizacao_pin": pin })
    };
    assert!(rpc_err(&st, "documentos.emitir", venda_preco(None)).await.contains("supervisor"));
    assert!(rpc_err(&st, "documentos.emitir", venda_preco(Some("0000"))).await.contains("inválido"));
    let autorizada = rpc(&st, "documentos.emitir", venda_preco(Some("432100"))).await;
    assert_eq!(autorizada["documento"]["autorizado_por_nome"], "Admin");
    assert_eq!(autorizada["documento"]["total"], 102600); // 900,00 + 14%
    assert_eq!(rpc(&st, "auth.autorizar", json!({ "pin": "432100", "permissao": "pos.desconto" })).await["nome"], "Admin");

    // ---- limite de desconto (5%) e desconto global em valor ----
    rpc(&st, "auth.login", json!({ "login": "caixa2", "senha": "caixa234" })).await;
    let com_desc = |pct: f64| {
        json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 1, "desconto_pct": pct }], "pagamentos": [{ "modo": "NU", "valor": 200000 }] })
    };
    assert!(rpc_err(&st, "documentos.emitir", com_desc(10.0)).await.contains("excede"));
    let ok5 = rpc(&st, "documentos.emitir", com_desc(5.0)).await;
    assert_eq!(ok5["documento"]["total_liquido"], 95000);
    let global = |pin: Option<&str>| {
        json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }], "desconto_global_valor": 10000,
                "pagamentos": [{ "modo": "NU", "valor": 200000 }], "autorizacao_pin": pin })
    };
    assert!(rpc_err(&st, "documentos.emitir", global(None)).await.contains("excede"));
    let g = rpc(&st, "documentos.emitir", global(Some("432100"))).await;
    assert_eq!(g["documento"]["total_desconto"], 10000);
    assert_eq!(g["documento"]["total_liquido"], 90000);
    assert_eq!(g["documento"]["total"], 102600);

    // ---- documentos suspensos ----
    let susp = rpc(
        &st,
        "suspensos.guardar",
        json!({ "entidade_id": 1, "entidade_nome": "Consumidor Final", "descricao": "Mesa 4", "total": 114000,
                "dados": { "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] } }),
    )
    .await["id"]
        .as_i64()
        .unwrap();
    assert_eq!(rpc(&st, "suspensos.listar", Value::Null).await.as_array().unwrap().len(), 1);
    let aberto = rpc(&st, "suspensos.abrir", json!({ "id": susp })).await;
    assert_eq!(aberto["dados"]["linhas"][0]["artigo_id"], artigo);
    assert_eq!(rpc(&st, "suspensos.listar", Value::Null).await.as_array().unwrap().len(), 0);
    assert!(rpc_err(&st, "suspensos.abrir", json!({ "id": susp })).await.contains("não encontrado"));
    let ids = rpc(&st, "artigos.porIds", json!({ "ids": [artigo] })).await;
    assert_eq!(ids.as_array().unwrap().len(), 1);

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

// =====================================================================================
// Paridade com o KIGEST GC (compras, retenções, inventário, tesouraria) e importação
// =====================================================================================

use super::importar::{analisar_fonte, importar_dados, Memoria, Opcoes, Registo, Val};

fn reg(campos: &[(&str, Val)]) -> Registo {
    campos.iter().map(|(k, v)| (k.to_lowercase(), v.clone())).collect()
}
fn s(x: &str) -> Val {
    Val::S(x.into())
}

#[tokio::test]
async fn gc_paridade_e_importacao() {
    let pasta = std::env::temp_dir().join(format!("kigest-teste-gc-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja Teste", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let ano = &db::hoje()[..4];

    let artigo = rpc(&st, "artigos.guardar", json!({ "descricao": "Cimento 50kg", "taxa_iva_id": 1, "preco1": 100000, "custo": 50000 })).await["id"].as_i64().unwrap();
    let forn = rpc(&st, "entidades.guardar", json!({ "tipo": "F", "nome": "Fornecedor SA", "nif": "5410000000" })).await["id"].as_i64().unwrap();
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Construtora Lda", "nif": "5417000000" })).await["id"].as_i64().unwrap();

    // ---- compras: V/Factura exige o n.º do documento do fornecedor ----
    let vft = |ext: Option<&str>| json!({ "tipo": "FC", "entidade_id": forn, "doc_externo": ext, "linhas": [{ "artigo_id": artigo, "quantidade": 10, "preco_unitario": 60000 }] });
    assert!(rpc_err(&st, "documentos.emitir", vft(None)).await.contains("fornecedor"));
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FC", "entidade_id": cli, "doc_externo": "X", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] })).await.contains("não é um fornecedor"));
    let fc = rpc(&st, "documentos.emitir", vft(Some("FT 2026/88"))).await;
    let fc_id = fc["documento"]["id"].as_i64().unwrap();
    assert_eq!(fc["documento"]["valor_pendente"], 684000);
    assert_eq!(fc["documento"]["doc_externo"], "FT 2026/88");
    assert_eq!(stock(&st, artigo).await, 10.0);
    let pend = rpc(&st, "contas.pendentes", json!({ "tipo": "F" })).await;
    assert_eq!(pend["documentos"].as_array().unwrap().len(), 1);

    // ---- pagamento a fornecedor (parcial, por transferência → conta Banco) ----
    let vrc = rpc(&st, "documentos.emitir", json!({ "tipo": "VRC", "entidade_id": forn, "liquidar": [{ "documento_id": fc_id, "valor": 300000 }], "pagamentos": [{ "modo": "TB", "valor": 300000 }] })).await;
    assert_eq!(vrc["documento"]["total"], 300000);
    // ---- V/Nota de crédito: devolve 2 unidades ao fornecedor ----
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "VNC", "entidade_id": forn, "doc_externo": "NC 1", "doc_origem_id": fc_id, "linhas": [{ "artigo_id": artigo, "quantidade": 2, "preco_unitario": 60000 }] })).await.contains("motivo"));
    rpc(&st, "documentos.emitir", json!({ "tipo": "VNC", "entidade_id": forn, "doc_externo": "NC 1", "motivo": "Devolução de material danificado", "doc_origem_id": fc_id, "linhas": [{ "artigo_id": artigo, "quantidade": 2, "preco_unitario": 60000 }] })).await;
    assert_eq!(stock(&st, artigo).await, 8.0);
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": fc_id })).await["documento"]["valor_pendente"], 684000 - 300000 - 136800);

    // ---- venda com retenção na fonte (Imposto Industrial 6,5%) ----
    let ft = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "prazo": "30", "referencia": "Obra 12", "retencoes": [{ "codigo": "II" }], "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] })).await;
    assert_eq!(ft["documento"]["total"], 114000);
    assert_eq!(ft["documento"]["total_retencao"], 6500);
    assert_eq!(ft["documento"]["valor_pendente"], 107500);
    assert_eq!(ft["documento"]["prazo_desc"], "30 dias");
    assert_eq!(ft["retencoes"][0]["codigo"], "II");
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "NC", "entidade_id": cli, "doc_origem_id": ft["documento"]["id"], "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] })).await.contains("motivo"));
    assert_eq!(stock(&st, artigo).await, 7.0);

    // ---- inventário (acerta para a quantidade contada) e consumo interno ----
    rpc(&st, "documentos.emitir", json!({ "tipo": "IN", "linhas": [{ "artigo_id": artigo, "quantidade": 5 }] })).await;
    assert_eq!(stock(&st, artigo).await, 5.0);
    rpc(&st, "documentos.emitir", json!({ "tipo": "CI", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] })).await;
    assert_eq!(stock(&st, artigo).await, 4.0);

    // ---- nota de encomenda facturada; guia de transporte ----
    let ne = rpc(&st, "documentos.emitir", json!({ "tipo": "NE", "entidade_id": cli, "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] })).await;
    let ne_id = ne["documento"]["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "doc_origem_id": ne_id, "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] })).await;
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": ne_id })).await["documento"]["estado"], "F");
    let gt = rpc(&st, "documentos.emitir", json!({ "tipo": "GT", "entidade_id": cli, "transporte": { "carga_local": "Armazém Viana", "descarga_local": "Obra Talatona", "matricula": "LD-12-34-AB", "motorista": "João" }, "linhas": [{ "artigo_id": artigo, "quantidade": 1 }] })).await;
    assert_eq!(gt["documento"]["transporte"]["matricula"], "LD-12-34-AB");

    // ---- tesouraria ----
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    let centros = rpc(&st, "tesouraria.centros", Value::Null).await;
    let combustivel = centros.as_array().unwrap().iter().find(|c| c["descricao"] == "Combustível").unwrap()["id"].as_i64().unwrap();
    rpc(&st, "tesouraria.movimento", json!({ "tipo": "SAIDA", "conta_id": 1, "valor": 20000, "descricao": "Gasóleo gerador", "centro_custo_id": combustivel })).await;
    let tr = rpc(&st, "tesouraria.transferencia", json!({ "de_conta": 1, "para_conta": 2, "valor": 50000 })).await["id"].as_i64().unwrap();
    let saldo = |v: &Value, id: i64| v.as_array().unwrap().iter().find(|c| c["id"] == id).unwrap()["saldo"].as_i64().unwrap();
    let contas = rpc(&st, "tesouraria.contas", Value::Null).await;
    assert_eq!(saldo(&contas, 1), 114000 - 20000 - 50000);
    assert_eq!(saldo(&contas, 2), -300000 + 50000);
    rpc(&st, "tesouraria.anular", json!({ "id": tr, "motivo": "lançado por engano" })).await;
    let contas = rpc(&st, "tesouraria.contas", Value::Null).await;
    assert_eq!(saldo(&contas, 1), 114000 - 20000);
    assert_eq!(saldo(&contas, 2), -300000);
    let fluxo = rpc(&st, "tesouraria.fluxo", json!({ "de": "2000-01-01", "ate": "2100-01-01" })).await;
    assert_eq!(fluxo["entradas"], 114000);
    assert_eq!(fluxo["saidas"], 300000 + 20000);
    assert_eq!(fluxo["a_receber"], 107500 + 114000);
    let pc = rpc(&st, "tesouraria.porCentro", json!({ "de": "2000-01-01", "ate": "2100-01-01" })).await;
    assert!(pc["centros"].as_array().unwrap().iter().any(|c| c["rubrica"] == "Combustível"));
    let ext = rpc(&st, "contas.extrato", json!({ "entidade_id": cli })).await;
    assert_eq!(ext["saldo"], 107500 + 114000);

    // ---- SAF-T com os novos tipos ----
    let saft = rpc(&st, "saft.exportar", json!({ "de": "2000-01-01", "ate": "2100-12-31" })).await;
    validar_xsd(saft["ficheiro"].as_str().unwrap());
    let xml = std::fs::read_to_string(saft["ficheiro"].as_str().unwrap()).unwrap();
    assert!(xml.contains("<WorkType>NE</WorkType>"));
    let guias = &xml[xml.find("<MovementOfGoods>").unwrap()..xml.find("</MovementOfGoods>").unwrap()];
    assert!(!guias.contains("TaxPointDate"), "as linhas das guias não levam TaxPointDate");
    assert!(xml.contains("<MovementType>GT</MovementType>"));
    assert!(xml.contains("<WithholdingTaxType>II</WithholdingTaxType>"));
    assert!(!xml.contains("FT 2026/88"), "documentos de compra não entram no SAF-T de facturação");

    // ---- importação de um KIGEST (tabelas e colunas reais) ----
    let mut t: std::collections::HashMap<String, Vec<Registo>> = std::collections::HashMap::new();
    t.insert("tbzconfigCompany".into(), vec![reg(&[("NomeCompany", s("Loja KIGEST")), ("NIF", s("5001112223")), ("Endereco", s("Rua 1")), ("NumCertificado", s("123/AGT/2019"))])]);
    t.insert("tbzconfigTaxasIva".into(), vec![reg(&[("Id", Val::I(1)), ("Taxa", Val::F(14.0)), ("Descricao", s("IVA 14%"))]), reg(&[("Id", Val::I(2)), ("Taxa", Val::F(0.0)), ("Descricao", s("Isento"))])]);
    t.insert("tbArtigosFamilia".into(), vec![reg(&[("IdFamilia", Val::I(1)), ("Descricao", s("Mercadorias"))]), reg(&[("IdFamilia", Val::I(2)), ("Descricao", s("Serviços"))])]);
    t.insert("tbArtigosSubFamilia".into(), vec![reg(&[("Id", Val::I(1)), ("IdFamilia", Val::I(1)), ("Descricao", s("Bebidas"))])]);
    t.insert("tbArtigosUnidade".into(), vec![reg(&[("IdUnidade", Val::I(1)), ("Descricao", s("Unidade")), ("Abreviatura", s("UN"))])]);
    t.insert("tbzconfigArmazem".into(), vec![reg(&[("IdArmazem", Val::I(1)), ("NomeArmazem", s("Principal"))]), reg(&[("IdArmazem", Val::I(2)), ("NomeArmazem", s("Loja 2"))])]);
    t.insert(
        "tbArtigos".into(),
        vec![
            reg(&[("IdArtigo", Val::I(10)), ("Referencia", s("COCA")), ("Descricao", s("Coca-Cola 33cl")), ("CoBar", s("5449000000996")), ("IdFamilia", Val::I(1)), ("IdSubFamilia", Val::I(1)), ("IdUnidade", Val::I(1)), ("IdTaxa", Val::I(1)), ("Custo", Val::F(150.0)), ("Preco1", Val::F(250.0))]),
            reg(&[("IdArtigo", Val::I(11)), ("Referencia", s("SERV1")), ("Descricao", s("Montagem")), ("IdFamilia", Val::I(2)), ("IdTaxa", Val::I(2)), ("CodigoIsencao", s("M10")), ("Preco1", Val::F(1000.0))]),
        ],
    );
    t.insert(
        "tbArtigosStock".into(),
        vec![
            reg(&[("IdArtigo", Val::I(10)), ("IdArmazem", Val::I(1)), ("QtdExistente", Val::F(24.0)), ("CustoMedio", Val::F(150.0))]),
            reg(&[("IdArtigo", Val::I(10)), ("IdArmazem", Val::I(2)), ("QtdExistente", Val::F(6.0))]),
        ],
    );
    t.insert("tbClientes".into(), vec![reg(&[("IdCliente", Val::I(1)), ("Nome", s("Consumidor Final")), ("NIF", s("999999999"))]), reg(&[("IdCliente", Val::I(2)), ("Nome", s("Empresa X")), ("NIF", s("5000000001")), ("Endereco", s("Luanda"))])]);
    t.insert("tbFornecedores".into(), vec![reg(&[("IdFornecedor", Val::I(1)), ("Nome", s("Distribuidora Y")), ("NIF", s("5000000002"))])]);
    t.insert("tbUsuario".into(), vec![reg(&[("IdUsuario", Val::I(1)), ("Nome", s("Operador K")), ("Usuario", s("opk")), ("CodPin", s("1234"))])]);
    t.insert("tbzconfigTiposDocumentos".into(), vec![reg(&[("Id", Val::I(1)), ("Descricao", s("Fatura")), ("Abreviatura", s("FT"))]), reg(&[("Id", Val::I(2)), ("Descricao", s("Venda a Dinheiro")), ("Abreviatura", s("VD"))]), reg(&[("Id", Val::I(12)), ("Descricao", s("V/Fatura")), ("Abreviatura", s("FT"))])]);
    t.insert(
        "tbDocumentosCabessalho".into(),
        vec![
            reg(&[("RefDocumento", s("FT 2025/7")), ("IdTipoDocumento", Val::I(1)), ("DataEmissao", s("2025-12-01 00:00:00")), ("DataHoraEmissao", s("2025-12-01 10:00:00")), ("IdEntidade", Val::I(2)), ("Nome", s("Empresa X")), ("NIF", s("5000000001")), ("ValTotal", Val::F(570.0)), ("ValTaxa", Val::F(70.0)), ("ValLiquido", Val::F(500.0)), ("Hash", s("HASHORIGINAL")), ("AssinaturaCurta", s("HSIO"))]),
            reg(&[("RefDocumento", s("VD 1/4")), ("IdTipoDocumento", Val::I(2)), ("DataEmissao", s("2025-12-02 00:00:00")), ("IdEntidade", Val::I(1)), ("Nome", s("Consumidor Final")), ("ValTotal", Val::F(285.0)), ("ValTaxa", Val::F(35.0))]),
            reg(&[("RefDocumento", s("VFT 2025/3")), ("IdTipoDocumento", Val::I(12)), ("DataEmissao", s("2025-11-10 00:00:00")), ("IdEntidade", Val::I(1)), ("Nome", s("Distribuidora Y")), ("ValTotal", Val::F(1140.0)), ("ValTaxa", Val::F(140.0)), ("ValLiquido", Val::F(1000.0))]),
        ],
    );
    t.insert("tbDocumentosDetalhe".into(), vec![reg(&[("RefDocumento", s("FT 2025/7")), ("IdArtigo", Val::I(10)), ("Referencia", s("COCA")), ("ArtigoDescricao", s("Coca-Cola 33cl")), ("Qtd", Val::F(2.0)), ("ValorUnit", Val::F(250.0)), ("Taxaporcento", Val::F(14.0)), ("ValorLiquido", Val::F(500.0)), ("ValorTaxa", Val::F(70.0)), ("ValorTotal", Val::F(570.0))])]);
    t.insert("tbContasCorrente".into(), vec![reg(&[("Documento", s("FT 2025/7")), ("ValorFalta", Val::F(570.0))])]);
    t.insert("tbDocsModoPagamentos".into(), vec![reg(&[("RefDocumento", s("VD 1/4")), ("IdModopagamento", Val::I(1)), ("Valor", Val::F(285.0))])]);
    // RH, lotes e oficina
    t.insert("tbZconfigRhDepartamento".into(), vec![reg(&[("Id", Val::I(1)), ("Descritivo", s("Vendas"))])]);
    t.insert("tbZconfigRhFuncao".into(), vec![reg(&[("Id", Val::I(3)), ("Descritivo", s("Caixa"))])]);
    t.insert("tbZconfigRhCategoria".into(), vec![reg(&[("Id", Val::I(2)), ("Descritivo", s("Técnico Médio"))])]);
    t.insert(
        "tbRhFuncionarios".into(),
        vec![
            reg(&[("Id", s("F001")), ("Nome", s("Maria Kiala")), ("Id_Departamento", Val::I(1)), ("Id_Funcao", Val::I(3)), ("Id_categoria", Val::I(2)), ("Salario_Base", Val::F(150000.0)),
                  ("Subsidio_Alimentacao", Val::F(20000.0)), ("Desconto_INSS", s("S")), ("Desconto_IRT", s("S")), ("Contrato", s("Tempo indeterminado")),
                  ("Inicio_Funcoes", s("2022-03-01 00:00:00")), ("Func_pagto_IBAN", s("AO06000600000100037131174")), ("NumeroINSS", s("123456"))]),
            reg(&[("Id", s("F002")), ("Nome", s("João Diarista")), ("TipoProcessamento", s("Trab. por conta própria")), ("Termino_Funcoes", s("2024-01-31 00:00:00"))]),
        ],
    );
    t.insert("tbRhAgregadoFamiliar".into(), vec![reg(&[("IdFuncionario", s("F001")), ("NomeAgregado", s("Pedro Kiala")), ("DataNascimento", s("2015-05-01 00:00:00"))])]);
    t.insert(
        "tbRhMapaFerias".into(),
        vec![
            reg(&[("IdFuncionario", s("F001")), ("Ano", Val::I(2025)), ("Mes", s("Agosto")), ("DataInicial", s("2025-08-01 00:00:00")), ("DataFinal", s("2025-08-22 00:00:00")), ("Dias", Val::I(22))]),
            reg(&[("IdFuncionario", s("F001")), ("Ano", Val::I(2025)), ("Mes", s("Setembro")), ("DataInicial", s("2025-08-01 00:00:00")), ("DataFinal", s("2025-08-22 00:00:00")), ("Dias", Val::I(22))]),
        ],
    );
    t.insert(
        "tbArtigosLotes".into(),
        vec![
            reg(&[("IdArtigo", Val::I(10)), ("IdArmazem", Val::I(1)), ("Lote", s("L1")), ("Qtd", Val::F(20.0)), ("DataValidade", s("2027-01-31 00:00:00")), ("PrecoCusto", Val::F(150.0)), ("DiasAviso", Val::I(45))]),
            reg(&[("IdArtigo", Val::I(10)), ("IdArmazem", Val::I(1)), ("Lote", s("L2")), ("Qtd", Val::F(4.0)), ("DataValidade", s("2026-12-31 00:00:00"))]),
            reg(&[("IdArtigo", Val::I(10)), ("IdArmazem", Val::I(2)), ("Lote", s("L3")), ("Qtd", Val::F(6.0))]),
            reg(&[("IdArtigo", Val::I(99)), ("Lote", s("SEM-ARTIGO")), ("Qtd", Val::F(1.0))]),
        ],
    );
    t.insert(
        "vsOficinaFichaAutomovel".into(),
        vec![reg(&[("IdViatura", Val::I(7)), ("IdCliente", Val::I(2)), ("Marca", s("Toyota")), ("Modelo", s("Hilux")), ("Matricula", s("LD-12-34-AB")), ("NumeroChassi", s("JT123")),
                   ("DescritivoCombustivel", s("Gasóleo")), ("KilometragenIncial", Val::I(120000))])],
    );
    t.insert(
        "vsOrdemServicoCabessalho".into(),
        vec![
            reg(&[("IdOrdemServico", Val::I(1)), ("RefDocumento", s("OS 2025/1")), ("DataEmissao", s("2025-11-03 00:00:00")), ("IdViatura", Val::I(7)), ("IdCliente", Val::I(2)),
                  ("Diagnostico", s("Travões gastos")), ("Estado", s("Concluída")), ("DocVenvaAssociado", s("FT 2025/7")), ("KilometragenIncial", Val::I(120500)), ("NomeUsuario", s("Mecânico A"))]),
            reg(&[("IdOrdemServico", Val::I(2)), ("RefDocumento", s("OS 2025/2")), ("IdViatura", Val::I(99))]),
        ],
    );
    t.insert("vsOrdemServicoDetalhes".into(), vec![reg(&[("RefDocumento", s("OS 2025/1")), ("Descricao", s("Pastilhas de travão")), ("Qtd", Val::F(2.0))])]);
    // recibos, retenções, proformas, tesouraria, caixa, moedas, prazos e histórico salarial
    t.insert("vsSAFT_REC_Cabecalho".into(), vec![reg(&[("NumeroRecibo", s("RC 2025/3")), ("Data", s("2025-12-05 00:00:00")), ("Data_Hora_Emissao", s("2025-12-05 09:30:00")), ("EntidadeId", Val::I(2)), ("TipoCliente", s("Cliente")), ("Total", Val::F(200.0)), ("CanceladoStatus", Val::I(0))])]);
    t.insert("vsSAFT_ReciboLinha".into(), vec![reg(&[("DocumentoReferencia", s("RC 2025/3")), ("DocumentoOrigem", s("FT 2025/7")), ("DataDocsOrigem", s("2025-12-01 00:00:00")), ("ValorLiquido", Val::F(200.0))])]);
    t.insert("vsTotalporPagtoRecibos".into(), vec![reg(&[("RefDocumento", s("RC 2025/3")), ("ModoPagto", s("Multicaixa")), ("Valor", Val::F(200.0))])]);
    t.insert("tbDocsRetencaoFonte".into(), vec![reg(&[("RefDocumento", s("FT 2025/7")), ("Codigo", s("II")), ("Percentagem", Val::F(6.5)), ("Valor", Val::F(32.5)), ("Motivo", s("Imposto Industrial"))])]);
    t.insert("tbzconfigTiposCustosMercadorias".into(), vec![reg(&[("Codigo", s("01")), ("Designacao", s("Frete marítimo"))]), reg(&[("Codigo", s("02")), ("Designacao", s("Despachante"))])]);
    t.insert(
        "tbDocsDetalhesCustoMecadorias".into(),
        vec![
            reg(&[("RefDocumento", s("VFT 2025/3")), ("Cod_TipoCusto", s("01")), ("Valor", Val::F(100.0)), ("Id_Moeda", Val::I(2)), ("Contravalor", Val::F(95050.0))]),
            reg(&[("RefDocumento", s("VFT 2025/3")), ("Cod_TipoCusto", s("02")), ("Valor", Val::F(15000.0)), ("Id_Moeda", Val::I(1))]),
            reg(&[("RefDocumento", s("VFT 1999/1")), ("Cod_TipoCusto", s("01")), ("Valor", Val::F(10.0))]),
        ],
    );
    t.insert("vsDocsProformaCabessalho".into(), vec![reg(&[("RefDocumento", s("PP 2025/2")), ("DataEmissao", s("2025-11-20 00:00:00")), ("IdCliente", Val::I(2)), ("Validade", s("2025-12-20 00:00:00"))])]);
    t.insert("vsDocsProformaDetalhes".into(), vec![reg(&[("RefDocumento", s("PP 2025/2")), ("IdArtigo", Val::I(10)), ("Referencia", s("COCA")), ("ArtigoDescricao", s("Coca-Cola 33cl")), ("Qtd", Val::F(10.0)), ("ValorUnit", Val::F(250.0)), ("Taxaporcento", Val::F(14.0)), ("ValorLiquido", Val::F(2500.0)), ("ValorTaxa", Val::F(350.0)), ("ValorTotal", Val::F(2850.0))])]);
    t.insert("tbzconfigCentroCusto".into(), vec![reg(&[("Id", Val::I(4)), ("Descritivo", s("Renda"))]), reg(&[("Id", Val::I(9)), ("Descritivo", s("Segurança"))])]);
    t.insert("tbFluxoCaixaContas".into(), vec![reg(&[("ID", Val::I(1)), ("Descricao", s("Caixa Principal")), ("Tipo", s("Caixa"))]), reg(&[("ID", Val::I(2)), ("Descricao", s("BAI Empresa")), ("Tipo", s("Banco")), ("Conta_Iban", s("AO06004000001234567890123"))])]);
    t.insert(
        "tbFlulxoaixaCabessalho".into(),
        vec![
            reg(&[("Id", Val::I(1)), ("IdConta", Val::I(2)), ("Data", s("2024-06-01 00:00:00")), ("ValorCredito", Val::F(100000.0)), ("ValorDebito", Val::F(0.0)), ("Desc_Geral", s("Depósito inicial"))]),
            reg(&[("Id", Val::I(2)), ("IdConta", Val::I(2)), ("Data", s("2024-06-05 00:00:00")), ("ValorCredito", Val::F(0.0)), ("ValorDebito", Val::F(30000.0)), ("Desc_Geral", s("Renda de Junho")), ("Id_CentroCusto", Val::I(4))]),
            reg(&[("Id", Val::I(3)), ("IdConta", Val::I(77)), ("Data", s("2024-06-06 00:00:00")), ("ValorCredito", Val::F(5.0))]),
        ],
    );
    t.insert("tbCaixaDiaria".into(), vec![reg(&[("Referencia", s("CX-2025-1")), ("DataAbertura", s("2025-12-02 08:00:00")), ("DataFecho", s("2025-12-02 18:00:00")), ("Saldo_Inicial", Val::F(5000.0)), ("SaldoFinal", Val::F(5285.0)), ("IdUsusario", Val::I(1))])]);
    t.insert("tbzconfigMoeda".into(), vec![reg(&[("Id", Val::I(1)), ("Descricao", s("Kwanza")), ("Simbolo", s("Kz")), ("Cambio", Val::F(1.0))]), reg(&[("Id", Val::I(2)), ("Descricao", s("Dólar")), ("Simbolo", s("USD")), ("Cambio", Val::F(950.5))])]);
    t.insert("tbzconfigTiposPagamento".into(), vec![reg(&[("IdPagto", Val::I(1)), ("Descricao", s("30 dias")), ("Dias", Val::I(30))]), reg(&[("IdPagto", Val::I(2)), ("Descricao", s("120 dias")), ("Dias", Val::I(120))])]);
    t.insert("tbRhProcessamentoCabessalho".into(), vec![reg(&[("IdFuncionario", s("F001")), ("Ano", Val::I(2025)), ("Mes", Val::I(12)), ("MesExtenso", s("Dezembro")), ("Nome", s("Maria Kiala")), ("SalarioBase", Val::F(150000.0)), ("Iliquido", Val::F(170000.0)), ("BaseTributavelINSS", Val::F(170000.0)), ("ContribuicaoINSS", Val::F(5100.0)), ("BaseTributavelIRT", Val::F(154900.0)), ("IRT", Val::F(4900.0)), ("Liquido", Val::F(160000.0))])]);
    t.insert(
        "tbRhProcessamentoRecibo".into(),
        vec![
            reg(&[("IdFuncionario", s("F001")), ("Ano", Val::I(2025)), ("Mes", Val::I(12)), ("CodDescritivo", s("001")), ("Descritivo", s("Salário base")), ("Valor", Val::F(150000.0))]),
            reg(&[("IdFuncionario", s("F001")), ("Ano", Val::I(2025)), ("Mes", Val::I(12)), ("CodDescritivo", s("002")), ("Descritivo", s("Subsídio de alimentação")), ("Valor", Val::F(20000.0))]),
        ],
    );
    t.insert("vsRhProcesamentoHonorarios".into(), vec![reg(&[("IdDiarista", s("F002")), ("Ano", Val::I(2025)), ("Mes", Val::I(11)), ("ValorIliquido", Val::F(50000.0)), ("IRTPorcento", Val::F(6.5)), ("IRT", Val::F(3250.0)), ("TotalLiquido", Val::F(46750.0)), ("TipoProcessamento", s("Mensal"))])]);
    t.insert(
        "tbRhAlteracoesMensais".into(),
        vec![
            reg(&[("IdFuncionario", s("F001")), ("AnoProcessamento", Val::I(2026)), ("MesProcessamento", Val::I(1)), ("CodDescritivo", s("006")), ("Quantidade", Val::F(4.0)), ("StatusProcessamento", s("Não processado"))]),
            reg(&[("IdFuncionario", s("F001")), ("AnoProcessamento", Val::I(2025)), ("MesProcessamento", Val::I(12)), ("CodDescritivo", s("006")), ("Quantidade", Val::F(2.0)), ("StatusProcessamento", s("Processado"))]),
            reg(&[("IdFuncionario", s("F001")), ("AnoProcessamento", Val::I(2026)), ("MesProcessamento", Val::I(1)), ("CodDescritivo", s("999")), ("Valor", Val::F(1.0)), ("StatusProcessamento", s("Pendente"))]),
        ],
    );
    t.insert("tbRhAdiantamentoSalario".into(), vec![reg(&[("IdFuncionario", s("F001")), ("AnoProcessamento", Val::I(2026)), ("MesProcessamento", Val::I(1)), ("Parcela", Val::I(1)), ("ValorParcela", Val::F(10000.0)), ("StatusProcessamento", s("Pendente"))])]);
    t.insert("tbTabelaSemUso".into(), vec![reg(&[("Campo", s("x"))])]);
    let opcoes = Opcoes { empresa: true, artigos: true, stock: true, clientes: true, fornecedores: true, utilizadores: true, documentos: true, rh: true, lotes: true, oficina: true, tesouraria: true, simular: false };
    let mut fonte = Memoria(t);
    let analise = analisar_fonte(&mut fonte).await.unwrap();
    assert!(analise["nao_importadas"].as_array().unwrap().iter().any(|x| x["tabela"] == "tbTabelaSemUso" && x["colunas"][0] == "campo"), "{analise}");
    assert!(analise["reconhecidas"].as_array().unwrap().iter().any(|x| x["conjunto"] == "recibos" && x["tabela"] == "vsSAFT_REC_Cabecalho"));
    // simulação: mostra o que seria importado e não grava nada
    let ensaio = importar_dados(&st, &mut fonte, &Opcoes { simular: true, ..opcoes.clone() }, "teste/KigestGC").await.expect("simulação");
    assert_eq!(ensaio["simulacao"], true);
    assert!(ensaio["contagens"].as_array().unwrap().iter().any(|c| c["conjunto"] == "Artigos" && c["registos"] == 2));
    assert!(ensaio["senhas"].as_array().unwrap().is_empty());
    assert_eq!(rpc(&st, "artigos.listar", json!({ "q": "Coca" })).await.as_array().unwrap().len(), 0, "a simulação não grava");
    assert!(rpc(&st, "rh.funcionarios", json!({ "q": "", "inativos": true })).await.as_array().unwrap().is_empty());
    let n_imp: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM importacoes").fetch_one(&st.pool).await.unwrap();
    assert_eq!(n_imp, 0);
    let r = importar_dados(&st, &mut fonte, &opcoes, "teste/KigestGC").await.expect("importação");
    assert!(r["senhas"].as_array().unwrap().iter().any(|x| x["login"] == "opk"));
    // conferência KIGEST × KanGest
    let conf = |nome: &str| r["conferencia"].as_array().unwrap().iter().find(|c| c["item"] == nome).cloned().unwrap_or_else(|| panic!("{nome}: {}", r["conferencia"]));
    assert_eq!((conf("Documentos")["kigest"].as_i64(), conf("Documentos")["kigest_novo"].as_i64()), (Some(3), Some(3)));
    assert_eq!((conf("Valores em dívida (conta corrente)")["kigest"].as_i64(), conf("Valores em dívida (conta corrente)")["kigest_novo"].as_i64()), (Some(57000), Some(57000)));
    // as conciliações: a conta corrente fatura a fatura e os documentos um a um
    let cc = conf("Facturas da conta corrente que batem certo");
    assert_eq!((cc["kigest"].as_i64(), cc["kigest_novo"].as_i64()), (Some(1), Some(1)), "{cc}");
    assert_eq!(conf("Documentos iguais, um a um")["kigest"].as_i64(), Some(3));
    let saldo = conf("Saldo das contas de tesouraria");
    assert_eq!((saldo["kigest"].as_i64(), saldo["kigest_novo"].as_i64()), (Some(7000500), Some(7000000)), "o movimento sem conta fica de fora e a diferença aparece");
    assert_eq!(conf("Funcionários")["kigest"], conf("Funcionários")["kigest_novo"]);
    let emp = rpc(&st, "empresa.obter", Value::Null).await;
    assert_eq!(emp["nome"], "Loja KIGEST");
    let agt_info = rpc(&st, "agt.info", Value::Null).await;
    assert_eq!(agt_info["certificado_anterior"], "123/AGT/2019");
    // o certificado do KIGEST não é activado: fica o desta versão (vazio numa compilação de desenvolvimento)
    assert_eq!(agt_info["certificado"], crate::produtor::certificado().unwrap_or_default(), "o certificado do KIGEST não é activado automaticamente");
    let coca = rpc(&st, "artigos.codigo", json!({ "codigo": "5449000000996" })).await;
    assert_eq!(coca["preco1"], 25000);
    assert_eq!(coca["stock"].as_f64().unwrap(), 24.0);
    let loja2 = rpc(&st, "tabelas", Value::Null).await["armazens"].as_array().unwrap().iter().find(|a| a["nome"] == "Loja 2").unwrap()["id"].as_i64().unwrap();
    let s2 = rpc(&st, "stock.listar", json!({ "armazem_id": loja2, "q": "Coca" })).await;
    assert_eq!(s2[0]["quantidade"].as_f64().unwrap(), 6.0);
    let serv = rpc(&st, "artigos.codigo", json!({ "codigo": "SERV1" })).await;
    assert_eq!(serv["tipo"], "S");
    assert_eq!(serv["motivo_isencao"], "M10");
    let x = rpc(&st, "entidades.listar", json!({ "tipo": "C", "q": "Empresa X" })).await[0].clone();
    assert_eq!(x["saldo"], 57000, "o valor em dívida do KIGEST passa para a conta corrente");
    let hist = rpc(&st, "documentos.listar", json!({ "q": "FT 2025/7" })).await[0].clone();
    assert_eq!(hist["hash_controlo"], "HSIO");
    // o histórico do KIGEST nos relatórios: marcado «KIGEST», com o filtro próprio, fora do «balcão»; e nos lançamentos
    // para a contabilidade só a pedido
    let rel = |canal: Value| rpc(&st, "relatorios.vendas", json!({ "de": "2025-01-01", "ate": "2025-12-31", "agrupar": "documento", "canal": canal }));
    let kigest = rel(json!("kigest")).await;
    assert!(kigest.as_array().unwrap().iter().any(|l| l["chave"].as_str().unwrap().contains("FT 2025/7") && l["chave"].as_str().unwrap().contains("· KIGEST ·")), "{kigest}");
    assert!(rel(json!("balcao")).await.as_array().unwrap().iter().all(|l| !l["chave"].as_str().unwrap().contains("FT 2025/7")));
    assert!(rpc_err(&st, "relatorios.vendas", json!({ "de": "2025-01-01", "ate": "2025-12-31", "agrupar": "dia", "canal": "outro" })).await.contains("kigest"));
    let sem = rpc(&st, "contabilidade.lancamentos", json!({ "de": "2025-01-01", "ate": "2025-12-31" })).await;
    assert!(sem["linhas"].as_array().unwrap().iter().all(|l| l["documento"] != "FT 2025/7"), "por omissão, o KIGEST fica de fora");
    let com = rpc(&st, "contabilidade.lancamentos", json!({ "de": "2025-01-01", "ate": "2025-12-31", "incluir_kigest": true })).await;
    assert!(com["linhas"].as_array().unwrap().iter().any(|l| l["documento"] == "FT 2025/7" && l["diario"] == "Vendas (KIGEST)"), "{com}");
    assert_eq!(com["equilibrado"], true);
    // recibo no sistema novo sobre a factura antiga
    let rc = rpc(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": x["id"], "liquidar": [{ "documento_id": hist["id"], "valor": 57000 }], "pagamentos": [{ "modo": "NU", "valor": 57000 }] })).await;
    assert!(rc["documento"]["numero_doc"].as_str().unwrap().starts_with(&format!("RC N{ano}/")), "séries novas com prefixo N");
    // os pagamentos históricos não mexem no fluxo de caixa
    let fluxo2 = rpc(&st, "tesouraria.fluxo", json!({ "de": "2025-01-01", "ate": "2025-12-31" })).await;
    assert_eq!(fluxo2["entradas"], 0);
    // documentos importados não se anulam no sistema novo, mas aceitam nota de crédito
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": hist["id"], "motivo": "teste de anulação" })).await.contains("importados"));
    let nc_hist = rpc(
        &st,
        "documentos.emitir",
        json!({ "tipo": "NC", "entidade_id": x["id"], "doc_origem_id": hist["id"], "motivo": "Devolução de mercadoria vendida no KIGEST",
                "linhas": [{ "artigo_id": coca["id"], "quantidade": 1, "preco_unitario": 25000, "lote": "L1" }] }),
    )
    .await;
    assert_eq!(nc_hist["documento"]["doc_origem"], "FT 2025/7");
    // ---- RH, lotes e oficina importados ----
    let funcs = rpc(&st, "rh.funcionarios", json!({ "q": "", "inativos": true })).await;
    let maria_id = funcs.as_array().unwrap().iter().find(|f| f["nome"] == "Maria Kiala").unwrap()["id"].as_i64().unwrap();
    let maria = rpc(&st, "rh.funcionario", json!({ "id": maria_id })).await;
    assert_eq!(maria["salario_base"], 15000000);
    assert_eq!(maria["sub_alimentacao"], 2000000);
    assert_eq!(maria["tipo_contrato"], "Indeterminado");
    assert_eq!(maria["data_admissao"], "2022-03-01");
    assert_eq!(maria["dependentes"], 1);
    assert_eq!(maria["ativo"], 1);
    let (dep, fun, cat): (String, String, String) = sqlx::query_as(
        "SELECT d.descricao, fu.descricao, c.descricao FROM funcionarios f JOIN rh_departamentos d ON d.id = f.departamento_id
         JOIN rh_funcoes fu ON fu.id = f.funcao_id JOIN rh_categorias c ON c.id = f.categoria_id WHERE f.id = ?",
    )
    .bind(maria_id)
    .fetch_one(&st.pool)
    .await
    .unwrap();
    assert_eq!((dep.as_str(), fun.as_str(), cat.as_str()), ("Vendas", "Caixa", "Técnico Médio"));
    assert_eq!(maria["agregado"][0]["nome"], "Pedro Kiala");
    let joao = funcs.as_array().unwrap().iter().find(|f| f["nome"] == "João Diarista").unwrap();
    let joao = rpc(&st, "rh.funcionario", json!({ "id": joao["id"] })).await;
    assert_eq!((joao["independente"].as_i64(), joao["ativo"].as_i64()), (Some(1), Some(0)), "conta própria e já saiu");
    let ferias = rpc(&st, "rh.ferias", json!({ "ano": 2025 })).await;
    assert_eq!(ferias.as_array().unwrap().len(), 1, "o mapa mensal do KIGEST dá um só período");
    assert_eq!(ferias[0]["dias"], 22);
    assert_eq!(ferias[0]["estado"], "GOZADA");
    let lotes = rpc(&st, "lotes.listar", json!({ "artigo_id": coca["id"], "com_stock": false })).await;
    assert_eq!(lotes.as_array().unwrap().len(), 3);
    assert_eq!(lotes[0]["lote"], "L2", "ordenados pela validade");
    assert_eq!(rpc(&st, "artigos.obter", json!({ "id": coca["id"] })).await["controla_lote"], 1, "lotes = stock em todos os armazéns");
    let rec = rpc(&st, "stock.recalcular", json!({})).await;
    assert_eq!(rec["lotes"].as_array().unwrap().len(), 0, "o saldo inicial dos lotes conta no recálculo");
    let viats = rpc(&st, "oficina.viaturas", json!({})).await;
    assert_eq!(viats.as_array().unwrap().len(), 1);
    assert_eq!(viats[0]["cliente"], "Empresa X");
    assert_eq!(viats[0]["km"], 120000);
    let ordens = rpc(&st, "oficina.ordens", json!({})).await;
    assert_eq!(ordens.as_array().unwrap().len(), 1, "a OS sem viatura não entra");
    let os = rpc(&st, "oficina.ordem", json!({ "id": ordens[0]["id"] })).await;
    assert_eq!(os["estado"], "FACTURADA");
    assert_eq!(os["documento_id"], hist["id"], "ligada à factura histórica");
    assert_eq!(os["linhas"][0]["descricao"], "Pastilhas de travão");
    assert!(r["avisos"].as_array().unwrap().iter().any(|a| a.as_str().unwrap().contains("ordem(ns) de serviço sem viatura")));

    // ---- recibos, retenções, proformas ----
    let rc_h = rpc(&st, "documentos.listar", json!({ "q": "RC 2025/3" })).await[0].clone();
    let rc_d = rpc(&st, "documentos.obter", json!({ "id": rc_h["id"] })).await;
    assert_eq!(rc_d["documento"]["total"], 20000);
    assert_eq!(rc_d["documento"]["importado"], 1);
    assert_eq!(rc_d["liquidacoes"][0]["numero_doc"], "FT 2025/7");
    assert_eq!(rc_d["pagamentos"][0]["modo_codigo"], "MB");
    let ft_d = rpc(&st, "documentos.obter", json!({ "id": hist["id"] })).await;
    assert_eq!(ft_d["retencoes"][0]["codigo"], "II");
    assert_eq!(ft_d["documento"]["total_retencao"], 3250);
    // custos de importação da compra (em Kz)
    let vft = rpc(&st, "documentos.listar", json!({ "q": "VFT 2025/3" })).await[0].clone();
    assert_eq!(vft["tipo_codigo"], "FC");
    let vft_d = rpc(&st, "documentos.obter", json!({ "id": vft["id"] })).await;
    let custos: Vec<(String, i64)> = vft_d["custos"].as_array().unwrap().iter().map(|c| (c["tipo"].as_str().unwrap().to_string(), c["valor"].as_i64().unwrap())).collect();
    assert_eq!(custos, vec![("FRETE".to_string(), 9505000), ("DESPACHO".to_string(), 1500000)]);
    assert!(r["avisos"].as_array().unwrap().iter().any(|a| a.as_str().unwrap().contains("custo(s) adicional(is)")));
    let pp = rpc(&st, "documentos.listar", json!({ "q": "PP 2025/2" })).await[0].clone();
    let pp_d = rpc(&st, "documentos.obter", json!({ "id": pp["id"] })).await;
    assert_eq!((pp_d["documento"]["tipo_codigo"].as_str(), pp_d["documento"]["total"].as_i64()), (Some("PP"), Some(285000)));
    assert_eq!(pp_d["linhas"].as_array().unwrap().len(), 1);
    assert_eq!(pp_d["documento"]["data_vencimento"], "2025-12-20");
    // ---- tesouraria: o saldo da conta fica igual ao do KIGEST ----
    let contas = rpc(&st, "tesouraria.contas", Value::Null).await;
    let bai = contas.as_array().unwrap().iter().find(|c| c["descricao"] == "BAI Empresa").unwrap().clone();
    assert_eq!(bai["tipo"], "BANCO");
    assert_eq!(bai["saldo"], 7000000, "100 000 − 30 000");
    assert_eq!(contas.as_array().unwrap().iter().filter(|c| c["descricao"] == "Caixa Principal").count(), 1, "aproveita a conta existente");
    let renda: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM movimentos_tesouraria m JOIN centros_custo c ON c.id = m.centro_custo_id WHERE c.descricao = 'Renda' AND m.id_origem IS NOT NULL").fetch_one(&st.pool).await.unwrap();
    assert_eq!(renda, 1);
    assert!(r["avisos"].as_array().unwrap().iter().any(|a| a.as_str().unwrap().contains("sem conta conhecida")));
    let fechos: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM caixa_sessoes WHERE id_origem = 'CX-2025-1' AND estado = 'FECHADA' AND valor_contado = 528500").fetch_one(&st.pool).await.unwrap();
    assert_eq!(fechos, 1);
    assert_eq!(rpc(&st, "moedas.listar", Value::Null).await.as_array().unwrap().iter().find(|m| m["codigo"] == "USD").unwrap()["cambio"], 950.5);
    let prazos120: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM prazos_pagamento WHERE dias = 120").fetch_one(&st.pool).await.unwrap();
    assert_eq!(prazos120, 1);
    // ---- histórico salarial ----
    let procs = rpc(&st, "rh.processamentos", Value::Null).await;
    let dez = procs.as_array().unwrap().iter().find(|p| p["ano"] == 2025 && p["mes"] == 12).unwrap().clone();
    assert_eq!(dez["total_liquido"], 16000000);
    let recs = rpc(&st, "rh.recibos", json!({ "id": dez["id"] })).await;
    assert_eq!(recs["recibos"][0]["irt"], 490000);
    assert_eq!(recs["recibos"][0]["linhas"].as_array().unwrap().len(), 2);
    let hon: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM rh_honorarios WHERE importado = 1 AND liquido = 4675000 AND pago = 1").fetch_one(&st.pool).await.unwrap();
    assert_eq!(hon, 1);
    let alts = rpc(&st, "rh.alteracoes", json!({ "ano": 2026, "mes": 1 })).await;
    let alts = alts.as_array().unwrap();
    assert_eq!(alts.len(), 2, "horas extra por processar + parcela do adiantamento: {alts:?}");
    assert!(alts.iter().any(|a| a["rubrica"] == "102" && a["valor"] == 1000000));
    assert!(r["avisos"].as_array().unwrap().iter().any(|a| a.as_str().unwrap().contains("rubricas que não existem")));

    // reimportar não duplica
    let r2 = importar_dados(&st, &mut fonte, &opcoes, "teste/KigestGC").await.expect("reimportação");
    assert!(r2["senhas"].as_array().unwrap().is_empty());
    assert_eq!(rpc(&st, "documentos.listar", json!({ "q": "FT 2025/7" })).await.as_array().unwrap().len(), 1);
    assert_eq!(rpc(&st, "artigos.listar", json!({ "q": "Coca" })).await.as_array().unwrap().len(), 1);
    assert_eq!(rpc(&st, "rh.funcionarios", json!({ "q": "", "inativos": true })).await.as_array().unwrap().len(), 2);
    assert_eq!(rpc(&st, "rh.funcionario", json!({ "id": maria_id })).await["agregado"].as_array().unwrap().len(), 1);
    let agregados = rpc(&st, "rh.agregados", Value::Null).await;
    assert_eq!(agregados.as_array().unwrap().len(), 1);
    assert_eq!(agregados[0]["funcionario"], "Maria Kiala");
    assert_eq!(rpc(&st, "rh.ferias", json!({ "ano": 2025 })).await.as_array().unwrap().len(), 1);
    assert_eq!(rpc(&st, "oficina.viaturas", json!({})).await.as_array().unwrap().len(), 1);
    assert_eq!(rpc(&st, "oficina.ordens", json!({})).await.as_array().unwrap().len(), 1);
    assert_eq!(rpc(&st, "lotes.listar", json!({ "artigo_id": coca["id"], "com_stock": false })).await.as_array().unwrap().len(), 3);
    assert_eq!(rpc(&st, "documentos.listar", json!({ "q": "RC 2025/3" })).await.as_array().unwrap().len(), 1);
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": hist["id"] })).await["retencoes"].as_array().unwrap().len(), 1);
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": vft["id"] })).await["custos"].as_array().unwrap().len(), 2);
    let n_mov: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM movimentos_tesouraria WHERE id_origem IS NOT NULL").fetch_one(&st.pool).await.unwrap();
    assert_eq!(n_mov, 2);
    let n_fx: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM caixa_sessoes WHERE id_origem IS NOT NULL").fetch_one(&st.pool).await.unwrap();
    assert_eq!(n_fx, 1);
    assert_eq!(rpc(&st, "rh.alteracoes", json!({ "ano": 2026, "mes": 1 })).await.as_array().unwrap().len(), 2);
    let n_rec: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM rh_recibos").fetch_one(&st.pool).await.unwrap();
    let n_hon: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM rh_honorarios WHERE importado = 1").fetch_one(&st.pool).await.unwrap();
    assert_eq!((n_rec, n_hon), (1, 1));

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn rh_oficina_lotes_moedas() {
    let pasta = std::env::temp_dir().join(format!("kigest-teste-rh-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Oficina Teste", "nif": "5000000000", "endereco": "Rua 2", "localidade": "Luanda" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let hoje = db::hoje();
    let (ano, mes): (i64, i64) = (hoje[..4].parse().unwrap(), hoje[5..7].parse().unwrap());
    let dias = |n: i64| (chrono::Local::now().date_naive() + chrono::Duration::days(n)).format("%Y-%m-%d").to_string();
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Transportes Lda", "nif": "5417000001" })).await["id"].as_i64().unwrap();
    let forn = rpc(&st, "entidades.guardar", json!({ "tipo": "F", "nome": "Import Export SA", "nif": "5410000009", "pais": "PT" })).await["id"].as_i64().unwrap();

    // =========================== RH ===========================
    let tab = rpc(&st, "rh.tabelas", Value::Null).await;
    assert!(tab["rubricas"].as_array().unwrap().iter().any(|r| r["codigo"] == "002"));
    assert!(rpc_err(&st, "rh.funcionarioGuardar", json!({ "nome": " " })).await.contains("nome"));
    let func = rpc(
        &st,
        "rh.funcionarioGuardar",
        json!({ "nome": "Ana Domingos", "nif": "001234567LA041", "salario_base": 30000000, "sub_alimentacao": 4000000, "sub_transporte": 2000000,
                "desconta_inss": true, "desconta_irt": true, "data_admissao": "2020-01-06", "banco": "BAI", "iban": "AO06004000000000000000000",
                "agregado": [{ "nome": "Filho 1", "parentesco": "Filho" }] }),
    )
    .await["id"]
        .as_i64()
        .unwrap();
    assert_eq!(rpc(&st, "rh.funcionario", json!({ "id": func })).await["dependentes"], 1);
    rpc(&st, "rh.alteracaoGuardar", json!({ "funcionario_id": func, "ano": ano, "mes": mes, "rubrica": "101", "quantidade": 2 })).await;
    rpc(&st, "rh.adiantamento", json!({ "funcionario_id": func, "valor": 5000000, "parcelas": 2, "ano": ano, "mes": mes, "conta_id": 1 })).await;
    let sim = rpc(&st, "rh.simular", json!({ "ano": ano, "mes": mes })).await;
    let r = &sim[0];
    let liquido = r["liquido"].as_i64().unwrap();
    assert_eq!(r["total_remuneracoes"], 36000000);
    assert_eq!(liquido, r["total_remuneracoes"].as_i64().unwrap() - r["total_descontos"].as_i64().unwrap());
    assert!(r["irt"].as_i64().unwrap() > 0 && r["inss_trabalhador"].as_i64().unwrap() > 0);
    assert!(r["linhas"].as_array().unwrap().iter().any(|l| l["rubrica"] == "102" && l["valor"] == 2500000), "1.ª parcela do adiantamento");
    let proc = rpc(&st, "rh.processar", json!({ "ano": ano, "mes": mes })).await;
    let pid = proc["id"].as_i64().unwrap();
    assert_eq!(proc["total_liquido"], liquido);
    assert!(rpc_err(&st, "rh.processar", json!({ "ano": ano, "mes": mes })).await.contains("processado"));
    let recs = rpc(&st, "rh.recibos", json!({ "id": pid })).await;
    assert_eq!(recs["recibos"][0]["nome"], "Ana Domingos");
    let mapa = rpc(&st, "rh.mapa", json!({ "id": pid })).await;
    assert_eq!(mapa["linhas"][0]["excesso_subsidios"], 1000000, "alimentação acima de 30 000 Kz é tributável");
    let saldo1 = |c: &Value| c.as_array().unwrap().iter().find(|c| c["id"] == 1).unwrap()["saldo"].as_i64().unwrap();
    let antes = saldo1(&rpc(&st, "tesouraria.contas", Value::Null).await);
    assert_eq!(antes, -5000000, "o adiantamento sai da tesouraria");
    rpc(&st, "rh.pagar", json!({ "id": pid, "conta_id": 1 })).await;
    assert_eq!(saldo1(&rpc(&st, "tesouraria.contas", Value::Null).await), antes - liquido);
    assert!(rpc_err(&st, "rh.anular", json!({ "id": pid, "motivo": "erro nas faltas" })).await.contains("pagos"));
    let mov: i64 = sqlx::query_scalar("SELECT id FROM movimentos_tesouraria WHERE documento = ?").bind(format!("RH-{pid}")).fetch_one(&st.pool).await.unwrap();
    rpc(&st, "tesouraria.anular", json!({ "id": mov, "motivo": "pagamento lançado na conta errada" })).await;
    rpc(&st, "rh.anular", json!({ "id": pid, "motivo": "erro nas faltas" })).await;
    let proc2 = rpc(&st, "rh.processar", json!({ "ano": ano, "mes": mes })).await;
    assert_eq!(proc2["total_liquido"], liquido, "as alterações voltam a entrar no reprocessamento");
    rpc(&st, "rh.feriasGuardar", json!({ "funcionario_id": func, "data_inicio": format!("{ano}-12-01"), "data_fim": format!("{ano}-12-22"), "dias": 22 })).await;
    assert_eq!(rpc(&st, "rh.ferias", json!({ "ano": ano })).await.as_array().unwrap().len(), 1);

    // =========================== lotes (FEFO) ===========================
    let med = rpc(&st, "artigos.guardar", json!({ "descricao": "Paracetamol 500mg", "taxa_iva_id": 1, "preco1": 50000, "controla_lote": true })).await["id"].as_i64().unwrap();
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": med, "quantidade": 5, "preco_unitario": 20000 }] })).await.contains("lote"));
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": med, "quantidade": 5, "preco_unitario": 20000, "lote": "L2", "validade": dias(200) }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": med, "quantidade": 5, "preco_unitario": 20000, "lote": "L1", "validade": dias(10) }] })).await;
    assert_eq!(stock(&st, med).await, 10.0);
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": med, "quantidade": 6, "lote": "L1" }] })).await.contains("só tem"));
    let ft = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": med, "quantidade": 7 }] })).await;
    let lote_txt = ft["linhas"][0]["lote"].as_str().unwrap().to_string();
    assert!(lote_txt.contains("L1") && lote_txt.contains("L2"), "FEFO: primeiro o lote que expira mais cedo ({lote_txt})");
    let lotes = rpc(&st, "lotes.listar", json!({ "artigo_id": med })).await;
    assert_eq!(lotes.as_array().unwrap().len(), 1);
    assert_eq!(lotes[0]["lote"], "L2");
    assert_eq!(lotes[0]["quantidade"].as_f64().unwrap(), 3.0);
    let aviso = rpc(&st, "lotes.listar", json!({ "dias": 30, "com_stock": false })).await;
    assert_eq!(aviso.as_array().unwrap().len(), 1, "aviso de validade: só o L1 expira em 30 dias");
    // devolução sem lote (como no POS): volta ao lote da factura de origem
    let nc = rpc(&st, "documentos.emitir", json!({ "tipo": "NC", "entidade_id": cli, "doc_origem_id": ft["documento"]["id"], "motivo": "Devolução de 1 caixa",
        "linhas": [{ "artigo_id": med, "quantidade": 1, "preco_unitario": 50000 }] })).await;
    let l1 = |v: &Value| v.as_array().unwrap().iter().find(|l| l["lote"] == "L1").unwrap()["quantidade"].as_f64().unwrap();
    assert_eq!(l1(&rpc(&st, "lotes.listar", json!({ "artigo_id": med, "com_stock": false })).await), 1.0);
    assert_eq!(nc["linhas"][0]["lote"], "L1");
    rpc(&st, "documentos.anular", json!({ "id": nc["documento"]["id"], "motivo": "Nota de crédito de teste" })).await;
    assert_eq!(l1(&rpc(&st, "lotes.listar", json!({ "artigo_id": med, "com_stock": false })).await), 0.0);
    rpc(&st, "documentos.anular", json!({ "id": ft["documento"]["id"], "motivo": "Factura emitida por engano" })).await;
    let lotes = rpc(&st, "lotes.listar", json!({ "artigo_id": med })).await;
    assert_eq!(lotes.as_array().unwrap().iter().map(|l| l["quantidade"].as_f64().unwrap()).sum::<f64>(), 10.0, "a anulação repõe os lotes");
    // inventário de um só lote: acerta esse lote e o stock do artigo pela diferença
    rpc(&st, "documentos.emitir", json!({ "tipo": "IN", "linhas": [{ "artigo_id": med, "quantidade": 4, "lote": "L2" }] })).await;
    assert_eq!(stock(&st, med).await, 9.0);
    let lotes = rpc(&st, "lotes.listar", json!({ "artigo_id": med })).await;
    let q_lote = |n: &str| lotes.as_array().unwrap().iter().find(|l| l["lote"] == n).unwrap()["quantidade"].as_f64().unwrap();
    assert_eq!((q_lote("L1"), q_lote("L2")), (5.0, 4.0));

    // =========================== artigos compostos ===========================
    let pneu = rpc(&st, "artigos.guardar", json!({ "descricao": "Pneu 195/65", "taxa_iva_id": 1, "preco1": 4000000 })).await["id"].as_i64().unwrap();
    let valvula = rpc(&st, "artigos.guardar", json!({ "descricao": "Válvula", "taxa_iva_id": 1, "preco1": 50000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": pneu, "quantidade": 10, "preco_unitario": 2500000 }, { "artigo_id": valvula, "quantidade": 10, "preco_unitario": 10000 }] })).await;
    let kit = rpc(&st, "artigos.guardar", json!({ "descricao": "Kit 4 pneus montados", "taxa_iva_id": 1, "preco1": 17000000, "composto": true,
        "componentes": [{ "componente_id": pneu, "quantidade": 4 }, { "componente_id": valvula, "quantidade": 4 }] })).await["id"].as_i64().unwrap();
    let e = rpc_err(&st, "artigos.guardar", json!({ "id": kit, "descricao": "Kit", "taxa_iva_id": 1, "preco1": 1, "composto": true, "componentes": [{ "componente_id": kit, "quantidade": 1 }] })).await;
    assert!(e.contains("kit"), "{e}");
    // logo a seguir a uma gravação recusada (a transacção ainda pode estar a desfazer-se noutra ligação)
    let e = rpc_err(&st, "artigos.guardar", json!({ "descricao": "Kit de kits", "taxa_iva_id": 1, "preco1": 1, "composto": true, "componentes": [{ "componente_id": kit, "quantidade": 1 }] })).await;
    assert!(e.contains("composto"), "{e}");
    assert_eq!(rpc(&st, "artigos.componentes", json!({ "id": kit })).await.as_array().unwrap().len(), 2);
    rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": kit, "quantidade": 2 }] })).await;
    assert_eq!(stock(&st, pneu).await, 2.0, "a venda do kit baixa os componentes");
    assert_eq!(stock(&st, valvula).await, 2.0);

    // =========================== oficina ===========================
    let mao = rpc(&st, "artigos.guardar", json!({ "descricao": "Mão de obra (hora)", "tipo": "S", "taxa_iva_id": 1, "preco1": 1500000 })).await["id"].as_i64().unwrap();
    let viat = rpc(&st, "oficina.viaturaGuardar", json!({ "entidade_id": cli, "matricula": "ld-11-22-aa", "marca": "Toyota", "modelo": "Hilux", "km": 1000 })).await["id"].as_i64().unwrap();
    assert!(rpc_err(&st, "oficina.viaturaGuardar", json!({ "matricula": "LD-11-22-AA", "marca": "Nissan" })).await.contains("matrícula"));
    assert!(rpc_err(&st, "oficina.ordemGuardar", json!({ "viatura_id": viat, "km_entrada": 1500, "km_saida": 1400 })).await.contains("quilometragem"));
    let os = rpc(&st, "oficina.ordemGuardar", json!({ "viatura_id": viat, "km_entrada": 1500, "avaria": "Ruído nos travões", "tecnico": "Mário",
        "linhas": [{ "artigo_id": mao, "descricao": "Mão de obra (hora)", "quantidade": 2 }, { "artigo_id": pneu, "descricao": "Pneu 195/65", "quantidade": 1 }] })).await["id"].as_i64().unwrap();
    let o = rpc(&st, "oficina.ordem", json!({ "id": os })).await;
    assert_eq!(o["numero"], format!("OS {ano}/1"));
    assert_eq!(o["cliente"], "Transportes Lda");
    assert_eq!(o["linhas"].as_array().unwrap().len(), 2);
    assert_eq!(rpc(&st, "oficina.viaturas", json!({ "q": "hilux" })).await[0]["km"], 1500);
    let pp = rpc(&st, "documentos.emitir", json!({ "tipo": "PP", "entidade_id": cli, "linhas": [{ "artigo_id": mao, "quantidade": 2 }] })).await;
    assert!(rpc_err(&st, "oficina.associar", json!({ "ordem_id": os, "documento_id": pp["documento"]["id"] })).await.contains("factura"));
    let fos = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "referencia": "OS", "linhas": [{ "artigo_id": mao, "quantidade": 2 }, { "artigo_id": pneu, "quantidade": 1 }] })).await;
    rpc(&st, "oficina.associar", json!({ "ordem_id": os, "documento_id": fos["documento"]["id"] })).await;
    assert_eq!(rpc(&st, "oficina.ordem", json!({ "id": os })).await["estado"], "FACTURADA");
    assert!(rpc_err(&st, "oficina.associar", json!({ "ordem_id": os, "documento_id": fos["documento"]["id"] })).await.contains("facturada"));
    assert!(rpc_err(&st, "oficina.ordemGuardar", json!({ "id": os, "viatura_id": viat })).await.contains("facturada"));
    let os2 = rpc(&st, "oficina.ordemGuardar", json!({ "viatura_id": viat })).await["id"].as_i64().unwrap();
    assert_eq!(rpc(&st, "oficina.ordem", json!({ "id": os2 })).await["numero"], format!("OS {ano}/2"));
    // quadro kanban: muda só o estado; concluir regista a data; facturada só pela factura e depois não muda
    rpc(&st, "oficina.ordemEstado", json!({ "id": os2, "estado": "EM_CURSO" })).await;
    let o2 = rpc(&st, "oficina.ordemEstado", json!({ "id": os2, "estado": "CONCLUIDA" })).await;
    assert_eq!(o2["estado"], "CONCLUIDA");
    assert!(rpc(&st, "oficina.ordem", json!({ "id": os2 })).await["data_conclusao"].is_string());
    assert!(rpc_err(&st, "oficina.ordemEstado", json!({ "id": os2, "estado": "FACTURADA" })).await.contains("inválido"));
    assert!(rpc_err(&st, "oficina.ordemEstado", json!({ "id": os, "estado": "ABERTA" })).await.contains("facturada"));

    // =========================== moedas e custos de importação ===========================
    assert!(rpc_err(&st, "moedas.guardar", json!({ "codigo": "AOA", "descricao": "Kwanza", "simbolo": "Kz", "cambio": 2.0 })).await.contains("Kwanza"));
    rpc(&st, "moedas.guardar", json!({ "codigo": "usd", "descricao": "Dólar americano", "simbolo": "US$", "cambio": 900.0 })).await;
    let oleo = rpc(&st, "artigos.guardar", json!({ "descricao": "Óleo 5W30 (lata)", "taxa_iva_id": 1, "preco1": 2000000 })).await["id"].as_i64().unwrap();
    let compra = |moeda: &str, hash: &str| json!({ "tipo": "FC", "entidade_id": forn, "doc_externo": "INV-77", "doc_externo_hash": hash, "doc_externo_data": dias(-3),
        "moeda": moeda, "linhas": [{ "artigo_id": oleo, "quantidade": 10, "preco_unitario": 1000 }], "custos": [{ "tipo": "FRETE", "valor": 900000 }] });
    assert!(rpc_err(&st, "documentos.emitir", compra("EUR", "AbCd")).await.contains("âmbio"));
    assert!(rpc_err(&st, "documentos.emitir", compra("USD", "ABC")).await.contains("4 caracteres"));
    let fc = rpc(&st, "documentos.emitir", compra("USD", "AbCd")).await;
    // 10 × 10,00 USD × 900 = 90 000 Kz + IVA 14%
    assert_eq!(fc["documento"]["total_liquido"], 9000000);
    assert_eq!(fc["documento"]["total"], 10260000);
    assert_eq!(fc["documento"]["total_moeda"], 11400);
    assert_eq!(fc["custos"].as_array().unwrap().len(), 1);
    let a_oleo = rpc(&st, "artigos.obter", json!({ "id": oleo })).await;
    assert_eq!(a_oleo["custo"], 990000, "o frete entra no custo de aquisição (9 000 + 900 Kz)");
    let fc_id = fc["documento"]["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "VNC", "entidade_id": forn, "doc_externo": "NC-5", "doc_externo_hash": "WxYz", "doc_origem_id": fc_id,
        "motivo": "Latas amolgadas", "linhas": [{ "artigo_id": oleo, "quantidade": 1, "preco_unitario": 900000 }] })).await;

    // =========================== SAF-T de aquisição ===========================
    let sc = rpc(&st, "saft.exportarCompras", json!({ "de": format!("{ano}-01-01"), "ate": format!("{ano}-12-31") })).await;
    assert_eq!(sc["documentos"], 2);
    validar_xsd(sc["ficheiro"].as_str().unwrap());
    let xml = std::fs::read_to_string(sc["ficheiro"].as_str().unwrap()).unwrap();
    for frag in [
        "<TaxAccountingBasis>A</TaxAccountingBasis>",
        "<InvoiceNo>INV-77</InvoiceNo>",
        "<Hash>AbCd</Hash>",
        "<PurchaseType>FT</PurchaseType>",
        "<PurchaseType>NC</PurchaseType>",
        "<Reference>INV-77</Reference>",
        "<DeductibleTaxType>IMPT</DeductibleTaxType>",
        "<CurrencyCode>USD</CurrencyCode>",
        "<ExchangeRate>900.000000</ExchangeRate>",
        "<Country>PT</Country>",
        &format!("<InvoiceDate>{}</InvoiceDate>", dias(-3)),
    ] {
        assert!(xml.contains(frag), "falta {frag} no SAF-T de aquisição");
    }
    // e o SAF-T de facturação do mesmo período também é válido
    let sv = rpc(&st, "saft.exportar", json!({ "de": format!("{ano}-01-01"), "ate": format!("{ano}-12-31") })).await;
    validar_xsd(sv["ficheiro"].as_str().unwrap());

    // =========================== relatórios novos ===========================
    let periodo = json!({ "de": format!("{ano}-01-01"), "ate": format!("{ano}-12-31") });
    let vendas = |agrupar: &str, ent: Value| {
        let mut v = periodo.clone();
        v["agrupar"] = json!(agrupar);
        v["entidade_id"] = ent;
        v
    };
    // por posto: tudo foi vendido no posto desta máquina
    let por_posto = rpc(&st, "relatorios.vendas", vendas("posto", Value::Null)).await;
    assert_eq!(por_posto.as_array().unwrap().len(), 1);
    assert_eq!(por_posto[0]["chave"], "Posto#1");
    // detalhe de documentos: uma linha por documento de venda
    let por_doc = rpc(&st, "relatorios.vendas", vendas("documento", Value::Null)).await;
    assert!(por_doc.as_array().unwrap().len() >= 2, "um registo por documento: {por_doc}");
    assert!(por_doc[0]["chave"].as_str().unwrap().contains("FT "));
    // artigos por entidade, com e sem filtro de cliente
    let ae = rpc(&st, "relatorios.vendas", vendas("artigo_entidade", Value::Null)).await;
    assert!(ae.as_array().unwrap().iter().any(|l| l["chave"].as_str().unwrap().contains("Transportes Lda · Pneu 195/65")), "{ae}");
    let ae_cli = rpc(&st, "relatorios.vendas", vendas("artigo_entidade", json!(cli))).await;
    assert!(ae_cli.as_array().unwrap().iter().all(|l| l["chave"].as_str().unwrap().starts_with("Transportes Lda")));
    assert!(ae_cli.as_array().unwrap().len() <= ae.as_array().unwrap().len());

    // relatórios de stock: ruptura, mínimo, excesso, validade e parados
    let rel_stock = |situacao: &str, dias: i64| json!({ "situacao": situacao, "armazem_id": 1, "dias": dias });
    let nomes = |v: &Value| v.as_array().unwrap().iter().map(|l| l["descricao"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    rpc(&st, "artigos.guardar", json!({ "descricao": "Artigo esgotado", "taxa_iva_id": 1, "preco1": 1000, "qtd_minima": 5 })).await;
    let r = rpc(&st, "relatorios.stock", rel_stock("ruptura", 0)).await;
    assert!(nomes(&r).contains(&"Artigo esgotado".to_string()), "{r}");
    let excessivo = rpc(&st, "artigos.guardar", json!({ "descricao": "Artigo em excesso", "taxa_iva_id": 1, "preco1": 1000, "qtd_maxima": 3 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": excessivo, "quantidade": 10, "preco_unitario": 100 }] })).await;
    assert!(nomes(&rpc(&st, "relatorios.stock", rel_stock("excesso", 0)).await).contains(&"Artigo em excesso".to_string()));
    assert!(!nomes(&rpc(&st, "relatorios.stock", rel_stock("ruptura", 0)).await).contains(&"Artigo em excesso".to_string()));
    // o lote L1 expira em 10 dias → aparece a 30 dias e não a 5
    let val30 = rpc(&st, "relatorios.stock", rel_stock("validade", 30)).await;
    assert!(val30.as_array().unwrap().iter().any(|l| l["lote"] == "L1"), "{val30}");
    assert!(!rpc(&st, "relatorios.stock", rel_stock("validade", 5)).await.as_array().unwrap().iter().any(|l| l["lote"] == "L1"));
    // sem saída há 0 dias: entrou agora e nunca saiu
    assert!(nomes(&rpc(&st, "relatorios.stock", rel_stock("parado", 0)).await).contains(&"Artigo em excesso".to_string()));
    assert!(rpc_err(&st, "relatorios.stock", rel_stock("inventado", 0)).await.contains("inválida"));

    // rastreio do lote L1: entrada pelo documento de stock e saída pela factura
    // (uma venda nova, já que a anterior foi anulada e a anulação repõe o lote)
    assert!(rpc_err(&st, "relatorios.rastreio", json!({})).await.contains("lote ou o artigo"));
    rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": med, "quantidade": 2, "lote": "L1" }] })).await;
    let rast = rpc(&st, "relatorios.rastreio", json!({ "lote": "L1" })).await;
    assert_eq!(rast.as_array().unwrap().len(), 1, "{rast}");
    assert_eq!(rast[0]["descricao"], "Paracetamol 500mg");
    let movs = rast[0]["movimentos"].as_array().unwrap();
    assert!(movs.iter().any(|m| m["quantidade"].as_f64().unwrap() > 0.0 && m["tipo"].as_str().unwrap().contains("Entrada")), "{movs:?}");
    assert!(
        movs.iter().any(|m| m["quantidade"].as_f64().unwrap() < 0.0 && m["entidade_nome"] == "Transportes Lda"),
        "falta a saída para o cliente: {movs:?}"
    );
    // pelo artigo saem os dois lotes
    assert_eq!(rpc(&st, "relatorios.rastreio", json!({ "artigo_id": med })).await.as_array().unwrap().len(), 2);

    // mapa de fornecedor: compra em USD menos a nota de crédito, e a dívida
    let mapa = rpc(&st, "relatorios.fornecedores", periodo.clone()).await;
    let f = &mapa["resumo"][0];
    assert_eq!(f["nome"], "Import Export SA");
    assert_eq!(f["compras"], 10260000 - 1026000, "compras líquidas da V/Nota de crédito");
    assert_eq!(f["docs"], 2);
    assert_eq!(mapa["documentos"].as_array().unwrap().len(), 0, "sem fornecedor escolhido não vêm documentos");
    let mut so_forn = periodo.clone();
    so_forn["entidade_id"] = json!(forn);
    let mapa1 = rpc(&st, "relatorios.fornecedores", so_forn).await;
    assert_eq!(mapa1["resumo"].as_array().unwrap().len(), 1);
    assert_eq!(mapa1["documentos"].as_array().unwrap().len(), 2);
    assert_eq!(mapa1["documentos"][0]["doc_externo"], "INV-77");
    assert_eq!(mapa1["pendentes"][0]["pendente"], 10260000 - 1026000, "a dívida é a V/Factura menos a V/Nota de crédito");

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn series_manuais_creditos_estado() {
    let pasta = std::env::temp_dir().join(format!("kigest-teste-series-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja Séries", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let hoje = db::hoje();
    let ano = &hoje[..4];
    let dias = |n: i64| (chrono::Local::now().date_naive() + chrono::Duration::days(n)).format("%Y-%m-%d").to_string();
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Serviço técnico", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Cliente Limite", "nif": "5417000002", "limite_credito": 150000 })).await["id"].as_i64().unwrap();
    let estado = rpc(&st, "entidades.guardar", json!({ "nome": "Ministério X", "nif": "7401000001", "estado": true })).await["id"].as_i64().unwrap();
    let ft = |ent: i64, extra: Value| {
        let mut v = json!({ "tipo": "FT", "entidade_id": ent, "linhas": [{ "artigo_id": art, "quantidade": 1 }] });
        for (k, x) in extra.as_object().unwrap() {
            v[k] = x.clone();
        }
        v
    };

    // ---------------- séries ----------------
    assert!(rpc_err(&st, "series.guardar", json!({ "tipo_codigo": "FT", "serie": "M 1", "manual": true })).await.contains("letras"));
    assert!(rpc_err(&st, "series.guardar", json!({ "tipo_codigo": "FT", "serie": "M1", "manual": true, "padrao": true })).await.contains("manuais"));
    rpc(&st, "series.guardar", json!({ "tipo_codigo": "FT", "serie": "a26", "descricao": "Facturas loja", "padrao": true, "data_inicio": format!("{ano}-01-01"), "data_fim": format!("{ano}-12-31") })).await;
    let manual_id = rpc(&st, "series.guardar", json!({ "tipo_codigo": "FT", "serie": "M26", "descricao": "Livro de facturas manuais", "manual": true })).await["id"].as_i64().unwrap();
    let f1 = rpc(&st, "documentos.emitir", ft(estado, json!({}))).await;
    assert_eq!(f1["documento"]["numero_doc"], "FT A26/1", "usa a série por defeito");
    assert!(rpc_err(&st, "documentos.emitir", ft(estado, json!({ "serie": "M26" }))).await.contains("manuais"));
    rpc(&st, "series.estado", json!({ "id": manual_id, "ativa": false })).await;
    assert!(rpc_err(&st, "documentos.emitir", ft(estado, json!({ "serie": "M26", "manual": { "numero": "FT 0001", "data": dias(-5) } }))).await.contains("bloqueada"));
    rpc(&st, "series.estado", json!({ "id": manual_id, "ativa": true })).await;
    assert!(rpc_err(&st, "series.eliminar", json!({ "id": rpc(&st, "series.listar", json!({ "tipo": "FT" })).await.as_array().unwrap().iter().find(|s| s["serie"] == "A26").unwrap()["id"] })).await.contains("documentos"));

    // ---------------- documento manual (recuperação) ----------------
    let m1 = rpc(&st, "documentos.emitir", ft(cli, json!({ "serie": "M26", "manual": { "numero": "FT 0001", "data": dias(-5) } }))).await;
    assert_eq!(m1["documento"]["numero_doc"], "FT M26/1");
    assert_eq!(m1["documento"]["data_emissao"], dias(-5));
    assert_eq!(m1["documento"]["origem"], "M");
    assert_eq!(m1["documento"]["doc_manual"], "FT 0001");
    assert!(rpc_err(&st, "documentos.emitir", ft(cli, json!({ "serie": "M26", "manual": { "numero": "FT 0001", "data": dias(-4) } }))).await.contains("já foi recuperado"));
    assert!(rpc_err(&st, "documentos.emitir", ft(cli, json!({ "serie": "M26", "manual": { "numero": "FT 0002", "data": dias(-6) } }))).await.contains("anterior"));
    assert!(rpc_err(&st, "documentos.emitir", ft(cli, json!({ "serie": "M26", "manual": { "numero": "FT 0003", "data": dias(1) } }))).await.contains("inválida"));

    // ---------------- limite de crédito ----------------
    // o cliente já deve 1 140 Kz (manual); limite 1 500 Kz → nova FT de 1 140 Kz excede
    rpc(&st, "utilizadores.guardar", json!({ "id": 1, "nome": "Admin", "login": "admin", "perfil": "ADMIN", "pin": "432100" })).await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Operador", "login": "caixa1", "perfil": "CAIXA", "senha": "caixa123", "mudar_senha": false })).await;
    rpc(&st, "auth.login", json!({ "login": "caixa1", "senha": "caixa123" })).await;
    assert!(rpc_err(&st, "documentos.emitir", ft(cli, json!({}))).await.contains("Limite de crédito"));
    assert!(rpc_err(&st, "documentos.emitir", ft(cli, json!({ "autorizacao_pin": "000000" }))).await.contains("PIN"));
    let f2 = rpc(&st, "documentos.emitir", ft(cli, json!({ "autorizacao_pin": "432100" }))).await;
    assert_eq!(f2["documento"]["autorizado_por"], 1);
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;

    // ---------------- adiantamento + compensação ----------------
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "RA", "entidade_id": 1, "valor": 50000, "pagamentos": [{ "modo": "NU", "valor": 50000 }] })).await.contains("cliente"));
    let ra = rpc(&st, "documentos.emitir", json!({ "tipo": "RA", "entidade_id": cli, "valor": 50000, "pagamentos": [{ "modo": "TB", "valor": 50000 }] })).await;
    let ra_id = ra["documento"]["id"].as_i64().unwrap();
    assert_eq!(ra["documento"]["credito_disponivel"], 50000);
    let saldo_cli = |v: &Value| v.as_array().unwrap().iter().find(|e| e["id"] == cli).unwrap()["saldo"].as_i64().unwrap();
    assert_eq!(saldo_cli(&rpc(&st, "entidades.listar", json!({ "tipo": "C" })).await), 228000 - 50000);
    let m1_id = m1["documento"]["id"].as_i64().unwrap();
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": cli, "liquidar": [{ "documento_id": m1_id, "valor": 114000 }], "pagamentos": [{ "modo": "CS", "valor": 60000 }, { "modo": "NU", "valor": 54000 }] })).await.contains("insuficiente"));
    let rc = rpc(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": cli, "liquidar": [{ "documento_id": m1_id, "valor": 114000 }], "pagamentos": [{ "modo": "CS", "valor": 50000 }, { "modo": "NU", "valor": 64000 }] })).await;
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": ra_id })).await["documento"]["credito_disponivel"], 0);
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": ra_id, "motivo": "teste de anulação" })).await.contains("movimentado"));
    let fluxo = rpc(&st, "tesouraria.fluxo", json!({ "de": "2000-01-01", "ate": "2100-01-01" })).await;
    assert_eq!(fluxo["entradas"], 50000 + 64000, "a compensação não é dinheiro");
    rpc(&st, "documentos.anular", json!({ "id": rc["documento"]["id"], "motivo": "recibo emitido por engano" })).await;
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": ra_id })).await["documento"]["credito_disponivel"], 50000, "anular o recibo devolve o crédito");

    // ---------------- Factura/Recibo paga com o crédito do cliente (como o POS oferece) ----------------
    let fr_cs = |cs: i64, nu: i64, ent: i64| json!({ "tipo": "FR", "entidade_id": ent, "linhas": [{ "artigo_id": art, "quantidade": 1 }], "pagamentos": [{ "modo": "CS", "valor": cs }, { "modo": "NU", "valor": nu }] });
    assert!(rpc_err(&st, "documentos.emitir", fr_cs(50000, 64000, 1)).await.contains("Identifique o cliente"));
    assert!(rpc_err(&st, "documentos.emitir", fr_cs(60000, 54000, cli)).await.contains("insuficiente"));
    assert!(rpc_err(&st, "documentos.emitir", fr_cs(50000, 0, cli)).await.contains("insuficiente"), "o crédito não chega: falta pagar o resto");
    let fr_pago = rpc(&st, "documentos.emitir", fr_cs(50000, 70000, cli)).await;
    assert_eq!((fr_pago["documento"]["troco"].as_i64(), fr_pago["documento"]["valor_pendente"].as_i64()), (Some(6000), Some(0)), "troco só do numerário");
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": ra_id })).await["documento"]["credito_disponivel"], 0, "o adiantamento foi usado");
    rpc(&st, "documentos.anular", json!({ "id": fr_pago["documento"]["id"], "motivo": "venda registada por engano" })).await;
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": ra_id })).await["documento"]["credito_disponivel"], 50000, "anular a FR devolve o crédito");
    assert_eq!(rpc(&st, "entidades.obter", json!({ "id": cli })).await["credito"], 50000, "o POS vê o crédito do cliente");
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": art, "quantidade": 1 }], "pagamentos": [{ "modo": "CS", "valor": 10000 }] })).await.contains("compensação"));

    // ---------------- nota de crédito sobre factura paga → crédito → devolução ----------------
    let fr = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "entidade_id": cli, "linhas": [{ "artigo_id": art, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    let nc = rpc(&st, "documentos.emitir", json!({ "tipo": "NC", "entidade_id": cli, "doc_origem_id": fr["documento"]["id"], "motivo": "Serviço não prestado",
        "linhas": [{ "artigo_id": art, "quantidade": 1, "preco_unitario": 100000 }] })).await;
    let nc_id = nc["documento"]["id"].as_i64().unwrap();
    assert_eq!(nc["documento"]["credito_disponivel"], 114000);
    let creditos = rpc(&st, "contas.creditos", json!({ "entidade_id": cli })).await;
    assert_eq!(creditos.as_array().unwrap().len(), 2);
    assert!(rpc_err(&st, "contas.devolver", json!({ "credito_id": nc_id, "valor": 200000, "conta_id": 1 })).await.contains("disponível"));
    let dv = rpc(&st, "contas.devolver", json!({ "credito_id": nc_id, "valor": 100000, "conta_id": 1 })).await;
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": nc_id })).await["documento"]["credito_disponivel"], 14000);
    rpc(&st, "tesouraria.anular", json!({ "id": dv["movimento_id"], "motivo": "devolução lançada na conta errada" })).await;
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": nc_id })).await["documento"]["credito_disponivel"], 114000);
    rpc(&st, "contas.devolver", json!({ "credito_id": nc_id, "valor": 114000, "conta_id": 1 })).await;

    // ---------------- regularização ----------------
    let f2_id = f2["documento"]["id"].as_i64().unwrap();
    assert!(rpc_err(&st, "contas.regularizar", json!({ "entidade_id": cli, "tipo": "CREDITO", "valor": 1000, "justificacao": "x" })).await.contains("justificação"));
    let reg = rpc(&st, "contas.regularizar", json!({ "entidade_id": cli, "tipo": "CREDITO", "valor": 4000, "justificacao": "Arredondamento acordado com o cliente" })).await;
    let pend = |v: &Value| v["documento"]["valor_pendente"].as_i64().unwrap();
    assert_eq!(pend(&rpc(&st, "documentos.obter", json!({ "id": m1_id })).await), 110000, "abate o documento mais antigo");
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": m1_id, "motivo": "teste de anulação" })).await.contains("movimentado"));
    rpc(&st, "contas.regularizacaoAnular", json!({ "id": reg["id"], "motivo": "lançada por engano" })).await;
    assert_eq!(pend(&rpc(&st, "documentos.obter", json!({ "id": m1_id })).await), 114000);
    rpc(&st, "contas.regularizar", json!({ "entidade_id": cli, "tipo": "DEBITO", "valor": 10000, "justificacao": "Crédito do adiantamento perdido" })).await;
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": ra_id })).await["documento"]["credito_disponivel"], 40000);

    // ---------------- extracto = saldo da ficha ----------------
    let ext = rpc(&st, "contas.extrato", json!({ "entidade_id": cli })).await;
    let saldo = saldo_cli(&rpc(&st, "entidades.listar", json!({ "tipo": "C" })).await);
    assert_eq!(ext["saldo"].as_i64().unwrap(), saldo, "o extracto bate com o saldo da ficha");
    assert_eq!(saldo, 114000 + 114000 - 40000);
    assert!(ext["movimentos"].as_array().unwrap().iter().any(|m| m["origem"] == "DEVOLUCAO"));
    let _ = f2_id;

    // ---------------- aviso de vencimento ----------------
    let av = rpc(&st, "contas.vencidos", json!({ "tipo": "C" })).await;
    let e = av["entidades"].as_array().unwrap().iter().find(|e| e["entidade_id"] == cli).expect("cliente com documentos vencidos").clone();
    assert_eq!(e["documentos"][0]["numero_doc"], "FT M26/1");
    assert_eq!(e["documentos"][0]["dias_atraso"], 5);

    // ---------------- SAF-T: manual (M), HashControl 0 e SAF-T do Estado ----------------
    let sv = rpc(&st, "saft.exportar", json!({ "de": format!("{ano}-01-01"), "ate": format!("{ano}-12-31") })).await;
    validar_xsd(sv["ficheiro"].as_str().unwrap());
    let xml = std::fs::read_to_string(sv["ficheiro"].as_str().unwrap()).unwrap();
    assert!(xml.contains("<SourceBilling>M</SourceBilling>"));
    // sem certificado: HashControl 0; numa compilação com o certificado do produtor, a versão da chave
    let hc = if crate::produtor::certificado().is_some() { crate::produtor::versao_chave() } else { "0".to_string() };
    assert!(xml.contains(&format!("<HashControl>{hc}</HashControl>")), "HashControl {hc}");
    if hc == "0" {
        assert!(!xml.contains("<HashControl>1</HashControl>"), "sem certificado: HashControl 0");
    }
    assert!(!xml.contains("RA "), "o recibo de adiantamento não é documento fiscal");
    let se = rpc(&st, "saft.exportarEstado", json!({ "de": format!("{ano}-01-01"), "ate": format!("{ano}-12-31") })).await;
    validar_xsd(se["ficheiro"].as_str().unwrap());
    let xe = std::fs::read_to_string(se["ficheiro"].as_str().unwrap()).unwrap();
    assert!(xe.contains("<TaxAccountingBasis>E</TaxAccountingBasis>"));
    assert!(xe.contains("FT A26/1") && !xe.contains("FT M26/1"), "só documentos de entidades públicas");
    assert_eq!(se["facturas"], 1);

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Impressão térmica directa: bytes ESC/POS do talão, corte, acentos e regra da gaveta.
/// Usa a ligação "ficheiro", que escreve os mesmos bytes que iriam para a impressora.
#[tokio::test]
async fn talao_escpos() {
    let pasta = std::env::temp_dir().join(format!("kigest-escpos-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.expect("posto 1");

    rpc(
        &st,
        "setup.inicializar",
        json!({ "empresa": { "nome": "Loja Térmica, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } }),
    )
    .await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;

    // impressora "em ficheiro" no posto desta máquina
    let saida = pasta.join("talao.prn");
    rpc(
        &st,
        "posto.guardar",
        json!({
            "id": 1, "descricao": "Posto#1", "armazem_id": 1, "serie_prefixo": "",
            "opcoes": { "formato": "ticket", "vias": 1, "escpos": {
                "ativo": true, "ligacao": "ficheiro", "destino": saida.to_str().unwrap(),
                "colunas": 42, "cortar": true, "acentos": false, "gaveta": "numerario", "pino": 2
            }}
        }),
    )
    .await;

    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Café São Brás 500g", "taxa_iva_id": 1, "preco1": 100000 })).await;
    let artigo = art["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": artigo, "quantidade": 10, "preco_unitario": 50000 }] })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 1000000 })).await;

    // ---- venda em numerário: talão + gaveta ----
    let fr = rpc(
        &st,
        "documentos.emitir",
        json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 2 }], "pagamentos": [{ "modo": "NU", "valor": 300000 }] }),
    )
    .await;
    let id = fr["documento"]["id"].as_i64().unwrap();
    let r = rpc(&st, "impressao.talao", json!({ "id": id, "vias": 2 })).await;
    assert_eq!(r["vias"], 2);
    assert_eq!(r["gaveta"], true);

    let bytes = std::fs::read(&saida).unwrap();
    let texto = String::from_utf8_lossy(&bytes).to_string();
    if std::env::var("VER_TALAO").is_ok() {
        eprintln!("{texto}");
    }
    assert!(bytes.starts_with(&[0x1B, b'@']), "falta a inicialização ESC @");
    assert!(texto.contains("Loja Termica, Lda"), "sem cabeçalho da empresa (sem acentos): {texto}");
    assert!(texto.contains("Cafe Sao Bras 500g"), "sem a linha do artigo");
    assert!(texto.contains("2.280,00"), "sem o total formatado: {texto}");
    assert!(texto.contains("Troco"), "sem o troco");
    assert!(texto.contains("Processado por programa"), "sem o rodapé da AGT");
    assert_eq!(texto.matches("TOTAL (AOA)").count(), 2, "deviam sair 2 vias: {texto}");
    // talão curto: a linha diz quantidade × preço sem IVA e a taxa; uma só taxa dispensa o quadro do IVA
    assert!(texto.contains("2 un x 1.000,00 IVA 14%"), "sem o pormenor da linha: {texto}");
    assert!(texto.contains("IVA 14%") && texto.contains("Total sem IVA") && texto.contains("Numerario"), "sem os totais ou o pagamento: {texto}");
    assert!(!texto.contains("Resumo de Imposto") && !texto.contains("Qtd  Un"), "secções do talão antigo: {texto}");
    assert!(texto.contains("Obrigado e volte sempre!"), "sem o fecho do talão");
    assert_eq!(bytes.windows(3).filter(|w| *w == [0x1D, b'V', 1]).count(), 2, "cada via tem de cortar o papel");
    assert_eq!(bytes.windows(5).filter(|w| *w == [0x1B, b'p', 0, 25, 250]).count(), 1, "a gaveta abre uma vez");
    // nenhuma linha passa da largura do papel
    for l in texto.lines() {
        let visivel: String = l.chars().filter(|c| !c.is_control() && *c != '\u{1b}' && *c != '\u{1d}').collect();
        assert!(visivel.chars().count() <= 48, "linha larga demais ({}): {l}", visivel.chars().count());
    }

    // a via no canto superior direito de cada cópia, e quem emitiu e quando
    assert!(texto.contains("Original") && texto.contains("Duplicado"), "sem a via de cada cópia: {texto}");
    assert!(texto.contains("Emitido por"), "sem quem emitiu: {texto}");
    assert!(!texto.contains("2.a via"), "a primeira impressão é o original: {texto}");
    // a mesma venda outra vez: sai sozinha como 2.ª via (a AGT exige-o), com quem a imprimiu e quando
    std::fs::remove_file(&saida).unwrap();
    let r = rpc(&st, "impressao.talao", json!({ "id": id })).await;
    assert_eq!(r["segunda_via"], true);
    let outra = String::from_utf8_lossy(&std::fs::read(&saida).unwrap()).to_string();
    assert!(outra.contains("2.a via") && outra.contains("impressa por"), "a reimpressão tem de sair como 2.ª via: {outra}");
    let h = rpc(&st, "documentos.impressoes", json!({ "id": id })).await;
    assert_eq!(h["total"], 2, "{h}");
    assert_eq!((h["primeira"]["segunda_via"].as_i64(), h["ultima"]["segunda_via"].as_i64()), (Some(0), Some(1)), "{h}");
    // o diálogo de impressão também regista (impressão pelo sistema, em A4)
    let h = rpc(&st, "documentos.impressao", json!({ "id": id, "vias": ["2.ª Via — Original"], "segunda_via": true, "formato": "a4" })).await;
    assert_eq!(h["total"], 3);

    // ---- venda em Multicaixa: talão sem gaveta ----
    std::fs::remove_file(&saida).unwrap();
    let mb = rpc(
        &st,
        "documentos.emitir",
        json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }], "pagamentos": [{ "modo": "MB", "valor": 114000 }] }),
    )
    .await;
    let r = rpc(&st, "impressao.talao", json!({ "id": mb["documento"]["id"], "segunda_via": true })).await;
    assert_eq!(r["gaveta"], false);
    let bytes = std::fs::read(&saida).unwrap();
    assert!(!bytes.windows(5).any(|w| w == [0x1B, b'p', 0, 25, 250]), "a gaveta não devia abrir sem numerário");
    assert!(String::from_utf8_lossy(&bytes).contains("2.a via"), "reimpressão tem de sair marcada como 2.ª via");

    // ---- botão da gaveta e teste de impressão ----
    std::fs::remove_file(&saida).unwrap();
    rpc(&st, "impressao.gaveta", Value::Null).await;
    assert_eq!(std::fs::read(&saida).unwrap().windows(5).filter(|w| *w == [0x1B, b'p', 0, 25, 250]).count(), 1);
    std::fs::remove_file(&saida).unwrap();
    rpc(&st, "impressao.teste", Value::Null).await;
    assert!(String::from_utf8_lossy(&std::fs::read(&saida).unwrap()).contains("TESTE DE IMPRESSAO"));

    // ---- sem configuração não se imprime às escondidas ----
    rpc(&st, "posto.guardar", json!({ "id": 1, "descricao": "Posto#1", "armazem_id": 1, "serie_prefixo": "", "opcoes": { "escpos": { "ativo": false } } })).await;
    assert!(rpc_err(&st, "impressao.talao", json!({ "id": id })).await.contains("não está activada"));

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Postos em rede: o servidor serve o mesmo despachante por HTTP, cada posto tem a sua sessão
/// e os documentos saem com a série do posto que os emitiu.
/// Precisa de runtime multi-thread (o cliente faz I/O bloqueante).
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn rede_multiposto() {
    use std::io::{Read, Write};

    let pasta = std::env::temp_dir().join(format!("kigest-rede-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();

    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja Rede, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let artigo = rpc(&st, "artigos.guardar", json!({ "descricao": "Água 1,5L", "taxa_iva_id": 1, "preco1": 50000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": artigo, "quantidade": 100, "preco_unitario": 20000 }] })).await;
    // posto 2 (o que vai estar na outra máquina), com a sua própria série
    let posto2 = rpc(&st, "posto.guardar", json!({ "descricao": "Caixa 2", "armazem_id": 1, "serie_prefixo": "P2" })).await["id"].as_i64().unwrap();
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Joana", "login": "joana", "senha": "432100", "perfil": "CAIXA", "mudar_senha": false })).await;
    rpc(&st, "auth.logout", Value::Null).await;
    assert!(st.sessao_opcional().is_none());

    // ---- abre o servidor numa porta livre ----
    let porta = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let arc = std::sync::Arc::new(st);
    let cfg = crate::rede::Config { modo: "servidor".into(), porta, servidor: String::new(), chave: "segredo123".into(), sal: String::new(), web: true };
    crate::rede::registar_estado(arc.clone());
    assert!(crate::rede::iniciar_servidor(arc.clone(), &crate::rede::Config { chave: "curta".into(), ..cfg.clone() }).is_err(), "a chave tem de ter 6 caracteres");
    assert_eq!(crate::rede::iniciar_servidor(arc.clone(), &cfg).unwrap(), porta);
    let gravado: crate::rede::Config = serde_json::from_str(&std::fs::read_to_string(pasta.join("rede.json")).unwrap()).unwrap();
    assert!(!gravado.sal.is_empty(), "o servidor guarda o sal da derivação da chave");

    // posto cliente: fala com o servidor pelo protocolo cifrado
    let cliente = crate::rede::Config { modo: "cliente".into(), porta, servidor: format!("127.0.0.1:{porta}"), chave: "segredo123".into(), sal: String::new(), web: true };
    let pedir_v2 = |token: &str, metodo: &str, params: Value| -> Result<Value, String> {
        crate::rede::pedir_com_token(&cliente, token, metodo, params, posto2, "Caixa 2").map_err(|e| e.to_string())
    };
    let bruto = |corpo: &str| -> String {
        let mut s = std::net::TcpStream::connect(("127.0.0.1", porta)).expect("ligar ao servidor");
        s.write_all(format!("POST / HTTP/1.1\r\nHost: localhost\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{corpo}", corpo.len()).as_bytes()).unwrap();
        let mut r = String::new();
        s.read_to_string(&mut r).unwrap();
        r
    };

    // ---- a chave de rede é obrigatória (e nunca vai na rede) ----
    let errado = crate::rede::Config { chave: "outra-chave-qualquer".into(), ..cliente.clone() };
    let mau = crate::rede::pedir_com_token(&errado, "t1", "setup.estado", Value::Null, posto2, "Caixa 2").unwrap_err().to_string();
    assert!(mau.contains("Chave de rede"), "{mau}");
    // um posto com o protocolo antigo (chave em claro) não é atendido e é avisado
    let antigo = bruto(&json!({ "chave": "segredo123", "token": "t9", "posto": posto2, "metodo": "artigos.listar", "params": {} }).to_string());
    assert!(antigo.contains("vers") && antigo.contains("antiga") && !antigo.contains("\"dados\""), "{antigo}");

    // ---- sem sessão não se lê nada; cada posto tem a sua ----
    let sem = pedir_v2("t1", "artigos.listar", json!({})).unwrap_err();
    assert!(sem.contains("Sessão"), "{sem}");
    let entrada = pedir_v2("t1", "auth.login", json!({ "login": "joana", "senha": "432100" })).unwrap();
    assert_eq!(entrada["nome"], "Joana");
    assert_eq!(pedir_v2("t1", "artigos.listar", json!({})).unwrap().as_array().unwrap().len(), 1);
    assert!(pedir_v2("t2", "artigos.listar", json!({})).is_err(), "a sessão de um posto não serve outro posto");
    // e a máquina do servidor continua sem sessão
    assert!(arc.sessao_opcional().is_none(), "o login de um posto em rede não entra na máquina do servidor");

    // ---- o posto do pedido é o que manda: série e caixa são do posto 2 ----
    assert_eq!(pedir_v2("t1", "posto.obter", Value::Null).unwrap()["atual"]["descricao"], "Caixa 2");
    pedir_v2("t1", "caixa.abrir", json!({ "valor_inicial": 500000 })).unwrap();
    let venda = pedir_v2("t1", "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 2 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).unwrap();
    let numero = venda["documento"]["numero_doc"].as_str().unwrap().to_string();
    assert!(numero.contains("P2"), "o documento tem de sair na série do posto 2: {numero}");
    assert_eq!(venda["documento"]["posto_id"], posto2);
    assert_eq!(arc.posto().id, 1, "o posto desta máquina não muda por servir outro");

    // ---- o GET serve para confirmar que há um KanGest à escuta ----
    let mut s = std::net::TcpStream::connect(("127.0.0.1", porta)).unwrap();
    s.write_all(b"GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n").unwrap();
    let mut r = String::new();
    s.read_to_string(&mut r).unwrap();
    assert!(r.contains("\"app\":\"kigest\""), "{r}");

    // ---- os postos ligados aparecem no estado da rede ----
    rpc(&arc, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let estado = rpc(&arc, "rede.estado", Value::Null).await;
    assert_eq!(estado["modo"], "servidor");
    assert_eq!(estado["servidor_activo"], porta);
    let ligados = estado["ligados"].as_array().unwrap();
    assert!(ligados.iter().any(|l| l["utilizador"] == "Joana" && l["posto"] == "Caixa 2"), "{ligados:?}");
    assert!(rpc_err(&arc, "rede.testar", Value::Null).await.contains("posto cliente"));
    // a chave de rede só a vê quem pode mudar a configuração
    assert_eq!(estado["chave"], "segredo123");

    // ---- um pedido capturado na rede não pode ser repetido ----
    let (corpo, k) = crate::rede::teste_pedido_cifrado(&cliente, "t1", "artigos.listar", json!({}), posto2);
    assert!(!corpo.contains("artigos.listar") && !corpo.contains("segredo123"), "o pedido vai cifrado");
    assert_eq!(crate::rede::teste_abrir_resposta(&k, &bruto(&corpo))["ok"], true);
    let repetido = crate::rede::teste_abrir_resposta(&k, &bruto(&corpo));
    assert!(repetido["erro"].as_str().unwrap().contains("repetido"), "{repetido}");

    // ---- modo web: o mesmo servidor entrega a aplicação ao browser (telemóvel, tablet, terminal) ----
    let js = format!("console.log('{}');", "kangest ".repeat(400));
    let js_c = js.clone();
    crate::web::registar(Box::new(move |c: &str| match c {
        "index.html" => Some((b"<!doctype html><div id=\"root\"></div>".to_vec(), "text/html".into())),
        "assets/app-Ab12.js" => Some((js_c.clone().into_bytes(), "text/javascript".into())),
        // como o Tauri: um caminho desconhecido devolve a página inicial
        _ => Some((b"<!doctype html><div id=\"root\"></div>".to_vec(), "text/html".into())),
    }));
    let get = |caminho: &str, cabecalhos: &str| -> (String, Vec<u8>) {
        let mut s = std::net::TcpStream::connect(("127.0.0.1", porta)).unwrap();
        s.write_all(format!("GET {caminho} HTTP/1.1\r\nHost: localhost\r\n{cabecalhos}Connection: close\r\n\r\n").as_bytes()).unwrap();
        let mut r = Vec::new();
        s.read_to_end(&mut r).unwrap();
        let corte = r.windows(4).position(|w| w == b"\r\n\r\n").unwrap() + 4;
        (String::from_utf8_lossy(&r[..corte]).to_string(), r[corte..].to_vec())
    };
    let (cab, corpo) = get("/", "Accept: text/html,application/xhtml+xml\r\n");
    assert!(cab.starts_with("HTTP/1.1 200") && String::from_utf8_lossy(&corpo).contains("id=\"root\""), "{cab}");
    assert!(cab.contains("Content-Security-Policy: default-src 'self'") && cab.contains("Cache-Control: no-cache") && cab.contains("nosniff"), "{cab}");
    let (cab, corpo) = get("/assets/app-Ab12.js", "Accept-Encoding: gzip, deflate\r\n");
    assert!(cab.contains("Content-Encoding: gzip") && cab.contains("immutable") && cab.contains("text/javascript"), "{cab}");
    let mut aberto = String::new();
    flate2::read::GzDecoder::new(&corpo[..]).read_to_string(&mut aberto).unwrap();
    assert_eq!(aberto, js, "o ficheiro comprimido abre igual ao original");
    assert!(get("/assets/nao-existe.js", "").0.starts_with("HTTP/1.1 404"), "um .js que falta não pode vir como HTML");
    assert!(get("/../rede.json", "Accept: text/html\r\n").0.starts_with("HTTP/1.1 400"));
    let (cab, corpo) = get("/rede/info", "Accept: */*\r\n");
    let info: Value = serde_json::from_slice(&corpo).unwrap();
    assert!(cab.contains("application/json") && info["web"] == true && info["sal"].as_str().is_some_and(|s| !s.is_empty()), "{info}");
    // o que mexe na máquina onde corre não se faz a partir de outro posto ou do browser
    for m in ["rede.estado", "atualizacao.verificar", "sistema.exportar", "internet.estado", "partilha.abrir", "partilha.guardarPdf"] {
        let e = pedir_v2("t1", m, json!({})).unwrap_err();
        assert!(e.contains("só se usa no próprio computador"), "{m}: {e}");
    }
    // o browser leva o ficheiro que gerou no servidor (e só esse posto o pode levar)
    pedir_v2("t5", "auth.login", json!({ "login": "admin", "senha": "1234" })).unwrap();
    let copia = pedir_v2("t5", "sistema.backup", Value::Null).unwrap();
    let ficheiro = copia["ficheiro"].as_str().unwrap().to_string();
    let levado = pedir_v2("t5", "ficheiros.descarregar", json!({ "ficheiro": ficheiro })).unwrap();
    let bytes = B64.decode(levado["base64"].as_str().unwrap()).unwrap();
    assert_eq!(bytes, std::fs::read(&ficheiro).unwrap());
    assert!(pedir_v2("t1", "ficheiros.descarregar", json!({ "ficheiro": ficheiro })).unwrap_err().contains("indisponível"), "outro posto não leva o ficheiro");
    assert!(pedir_v2("t5", "ficheiros.descarregar", json!({ "ficheiro": "/etc/passwd" })).unwrap_err().contains("indisponível"));
    // escolher o posto a partir de outro aparelho não muda o posto da máquina do servidor
    let antes = std::fs::read_to_string(pasta.join("posto.json")).ok();
    assert_eq!(pedir_v2("t5", "posto.selecionar", json!({ "id": posto2 })).unwrap()["id"], posto2);
    assert_eq!(std::fs::read_to_string(pasta.join("posto.json")).ok(), antes, "o posto escolhido é do aparelho, não do servidor");
    assert_eq!(arc.posto().id, 1);

    // ---- quem erra a chave muitas vezes fica bloqueado uns minutos ----
    for _ in 0..6 {
        let _ = crate::rede::pedir_com_token(&errado, "t3", "setup.estado", Value::Null, posto2, "Caixa 3");
    }
    let bloqueado = pedir_v2("t1", "artigos.listar", json!({})).unwrap_err();
    assert!(bloqueado.contains("Demasiadas tentativas"), "{bloqueado}");

    arc.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn rh_honorarios_prestacoes() {
    let pasta = std::env::temp_dir().join(format!("kigest-teste-hon-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Consultoria", "nif": "5000000001", "endereco": "Rua 3", "localidade": "Luanda" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let (ano, mes) = (2026i64, 3i64);

    // Assalariado com prestação social que suspende o mês inteiro → fora do processamento.
    let ana = rpc(&st, "rh.funcionarioGuardar", json!({ "nome": "Ana", "salario_base": 20000000, "desconta_inss": true, "desconta_irt": true })).await["id"].as_i64().unwrap();
    let rui = rpc(&st, "rh.funcionarioGuardar", json!({ "nome": "Rui", "salario_base": 15000000, "desconta_inss": true, "desconta_irt": true })).await["id"].as_i64().unwrap();
    let ind = rpc(&st, "rh.funcionarioGuardar", json!({ "nome": "Carla (consultora)", "independente": true, "honorario": 10000000, "tipo_honorario": "MENSAL" })).await["id"].as_i64().unwrap();
    let hora = rpc(&st, "rh.funcionarioGuardar", json!({ "nome": "Pedro (formador)", "independente": 1, "honorario": 500000, "tipo_honorario": "HORA" })).await["id"].as_i64().unwrap();
    assert!(rpc_err(&st, "rh.prestacaoGuardar", json!({ "funcionario_id": ana, "tipo": "Maternidade", "data_inicio": "2026-03-31", "data_fim": "2026-03-01" })).await.contains("período"));
    let pr = rpc(&st, "rh.prestacaoGuardar", json!({ "funcionario_id": ana, "tipo": "Maternidade", "data_inicio": "2026-02-15", "data_fim": "2026-05-15", "meses": 3 })).await["id"].as_i64().unwrap();
    let sim = rpc(&st, "rh.simular", json!({ "ano": ano, "mes": mes })).await;
    let nomes: Vec<_> = sim.as_array().unwrap().iter().map(|r| r["nome"].as_str().unwrap().to_string()).collect();
    assert_eq!(nomes, vec!["Rui"], "independentes e funcionários suspensos não entram no salário");
    assert_eq!(rpc(&st, "rh.prestacoes", json!({ "ano": ano })).await.as_array().unwrap().len(), 1);
    rpc(&st, "rh.prestacaoGuardar", json!({ "id": pr, "funcionario_id": ana, "tipo": "Maternidade", "data_inicio": "2026-02-15", "data_fim": "2026-05-15", "suspensao": false })).await;
    assert_eq!(rpc(&st, "rh.simular", json!({ "ano": ano, "mes": mes })).await.as_array().unwrap().len(), 2);
    rpc(&st, "rh.prestacaoEliminar", json!({ "id": pr })).await;
    assert_eq!(rpc(&st, "rh.prestacoes", json!({ "ano": ano })).await.as_array().unwrap().len(), 0);
    let _ = rui;

    // Honorários: IRT Grupo B à taxa configurada (6,5%).
    assert!(rpc_err(&st, "rh.honorarioProcessar", json!({ "funcionario_id": ana, "ano": ano, "mes": mes, "quantidade": 1 })).await.contains("conta própria"));
    let h = rpc(&st, "rh.honorarioProcessar", json!({ "funcionario_id": ind, "ano": ano, "mes": mes, "quantidade": 0 })).await;
    assert_eq!(h["iliquido"], 10000000);
    assert_eq!(h["irt"], 650000);
    assert_eq!(h["liquido"], 9350000);
    assert!(rpc_err(&st, "rh.honorarioProcessar", json!({ "funcionario_id": ind, "ano": ano, "mes": mes, "quantidade": 1 })).await.contains("já foi processado"));
    assert!(rpc_err(&st, "rh.honorarioProcessar", json!({ "funcionario_id": hora, "ano": ano, "mes": mes, "quantidade": 0 })).await.contains("horas"));
    let h2 = rpc(&st, "rh.honorarioProcessar", json!({ "funcionario_id": hora, "ano": ano, "mes": mes, "quantidade": 12.5, "descricao": "Formação POS" })).await;
    assert_eq!(h2["iliquido"], 6250000);
    assert_eq!(h2["irt"], 406250);
    let lista = rpc(&st, "rh.honorarios", json!({ "ano": ano, "mes": mes })).await;
    assert_eq!(lista["honorarios"].as_array().unwrap().len(), 2);
    assert_eq!(lista["independentes"].as_array().unwrap().len(), 2);
    assert_eq!(lista["irt_pct"], 6.5);

    // Pagamento pela tesouraria, anulação do pagamento e anulação do honorário.
    let hid = h["id"].as_i64().unwrap();
    rpc(&st, "rh.honorarioPagar", json!({ "id": hid, "conta_id": 1 })).await;
    assert!(rpc_err(&st, "rh.honorarioPagar", json!({ "id": hid, "conta_id": 1 })).await.contains("já pago"));
    assert!(rpc_err(&st, "rh.honorarioAnular", json!({ "id": hid, "motivo": "erro" })).await.contains("Fluxo de Caixa"));
    let mov: i64 = sqlx::query_scalar("SELECT id FROM movimentos_tesouraria WHERE documento = ?").bind(format!("HON-{hid}")).fetch_one(&st.pool).await.unwrap();
    let valor: i64 = sqlx::query_scalar("SELECT valor FROM movimentos_tesouraria WHERE id = ?").bind(mov).fetch_one(&st.pool).await.unwrap();
    assert_eq!(valor, 9350000);
    rpc(&st, "tesouraria.anular", json!({ "id": mov, "motivo": "conta errada" })).await;
    rpc(&st, "rh.honorarioAnular", json!({ "id": hid, "motivo": "valor errado" })).await;
    rpc(&st, "rh.honorarioProcessar", json!({ "funcionario_id": ind, "ano": ano, "mes": mes, "quantidade": 1, "valor_base": 12000000 })).await;
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn recalculo_stock() {
    let pasta = std::env::temp_dir().join(format!("kigest-teste-recalc-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja", "nif": "5000000002" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Arroz 5kg", "taxa_iva_id": 1, "preco1": 500000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": art, "quantidade": 10, "preco_unitario": 300000 }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "SS", "linhas": [{ "artigo_id": art, "quantidade": 3, "preco_unitario": 300000 }] })).await;
    assert_eq!(stock(&st, art).await, 7.0);
    let r = rpc(&st, "stock.recalcular", json!({})).await;
    assert_eq!(r["diferencas"].as_array().unwrap().len(), 0, "sem diferenças depois de movimentos normais");

    // Estraga o stock gravado e o saldo de um movimento.
    sqlx::query("UPDATE stock SET quantidade = 99 WHERE artigo_id = ?").bind(art).execute(&st.pool).await.unwrap();
    sqlx::query("UPDATE movimentos_stock SET saldo = 0 WHERE artigo_id = ?").bind(art).execute(&st.pool).await.unwrap();
    let r = rpc(&st, "stock.recalcular", json!({ "aplicar": false })).await;
    assert_eq!(r["diferencas"][0]["gravado"], 99.0);
    assert_eq!(r["diferencas"][0]["calculado"], 7.0);
    assert_eq!(stock(&st, art).await, 99.0, "a análise não altera nada");
    let r = rpc(&st, "stock.recalcular", json!({ "aplicar": true })).await;
    assert_eq!(r["saldos_corrigidos"], 2);
    assert_eq!(stock(&st, art).await, 7.0);
    let saldos: Vec<f64> = sqlx::query_scalar("SELECT saldo FROM movimentos_stock WHERE artigo_id = ? ORDER BY id").bind(art).fetch_all(&st.pool).await.unwrap();
    assert_eq!(saldos, vec![10.0, 7.0]);
    let aud: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'RECALCULO_STOCK'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(aud, 1);

    // Mapas de imposto por dia e por família.
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 2 }], "pagamentos": [{ "modo": "NU", "valor": 1140000 }] })).await;
    let hoje = db::hoje();
    let dia = rpc(&st, "relatorios.vendas", json!({ "de": hoje, "ate": hoje, "agrupar": "iva_dia" })).await;
    assert_eq!(dia.as_array().unwrap().len(), 1);
    assert!(dia[0]["chave"].as_str().unwrap().starts_with(&hoje));
    assert_eq!(dia[0]["liquido"], 1000000);
    assert_eq!(dia[0]["iva"], 140000);
    let fam = rpc(&st, "relatorios.vendas", json!({ "de": hoje, "ate": hoje, "agrupar": "iva_familia" })).await;
    assert_eq!(fam[0]["iva"], 140000);
    assert!(fam[0]["chave"].as_str().unwrap().contains("IVA 14"));
    let vend = rpc(&st, "relatorios.vendas", json!({ "de": hoje, "ate": hoje, "agrupar": "vendedor" })).await;
    assert_eq!(vend[0]["chave"], "(sem vendedor)");
    assert_eq!(vend[0]["total"], 1140000);
    // IRT Grupo C: 6,5% do volume de vendas sem IVA (1 000 000,00 → 65 000,00), taxa editável
    let c = rpc(&st, "relatorios.vendas", json!({ "de": hoje, "ate": hoje, "agrupar": "irt_c" })).await;
    assert_eq!(c[0]["chave"], &hoje[..7]);
    assert_eq!(c[0]["liquido"], 1000000);
    assert_eq!(c[0]["irt"], 65000);
    assert_eq!(rpc(&st, "relatorios.irtC", Value::Null).await["taxa"], 6.5);
    assert!(rpc_err(&st, "relatorios.irtCGuardar", json!({ "taxa": 150 })).await.contains("Taxa"));
    rpc(&st, "relatorios.irtCGuardar", json!({ "taxa": 10 })).await;
    assert_eq!(rpc(&st, "relatorios.vendas", json!({ "de": hoje, "ate": hoje, "agrupar": "irt_c" })).await[0]["irt"], 100000);
    let info = rpc(&st, "sistema.info", Value::Null).await;
    assert_eq!(info["documentos"], 3);
    assert!(info["migracoes"].as_i64().unwrap() >= 8);
    let _ = std::fs::remove_dir_all(&pasta);
}

/// SAF-T de inventários: existências a 31/12 reconstituídas pelos movimentos (exercício fechado) ou as de hoje
/// (exercício a decorrer), valorizadas ao custo médio; sem existências, «sem operações».
#[tokio::test]
async fn saft_inventario() {
    let pasta = std::env::temp_dir().join(format!("kigest-teste-inventario-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Armazém Teste, Lda", "nif": "5417189230" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let ano: i32 = db::hoje()[..4].parse().unwrap();

    // sem artigos: entrega-se na mesma, «sem operações»
    let v = rpc(&st, "saft.inventario", json!({ "ano": ano })).await;
    assert_eq!((v["sem_operacoes"].as_bool(), v["empresa"]["nif"].as_str()), (Some(true), Some("5417189230")), "{v}");

    // 10 unidades entradas em Junho do ano passado a 3 000,00; este ano saem 4
    let a = rpc(&st, "artigos.guardar", json!({ "descricao": "Arroz 5kg", "taxa_iva_id": 1, "preco1": 450000 })).await["id"].as_i64().unwrap();
    let s = rpc(&st, "artigos.guardar", json!({ "descricao": "Montagem", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": a, "quantidade": 10, "preco_unitario": 300000 }] })).await;
    sqlx::query("UPDATE movimentos_stock SET data_hora = ? WHERE artigo_id = ?")
        .bind(format!("{}-06-01T10:00:00", ano - 1))
        .bind(a)
        .execute(&st.pool)
        .await
        .unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "SS", "linhas": [{ "artigo_id": a, "quantidade": 4 }] })).await;

    // exercício fechado: o que havia a 31/12, ao custo médio dessa data
    let ant = rpc(&st, "saft.inventario", json!({ "ano": ano - 1 })).await;
    assert_eq!(ant["provisorio"], false);
    assert_eq!(ant["total_artigos"], 1, "os serviços não entram no inventário: {ant}");
    assert_eq!(ant["linhas"][0]["quantidade"].as_f64(), Some(10.0));
    assert_eq!(ant["linhas"][0]["valor"], 3000000);
    assert_eq!(ant["data_referencia"], format!("{}-12-31", ano - 1));
    assert_eq!(ant["metodo_custeio"], "Custo médio ponderado");
    // exercício a decorrer: as existências de hoje
    let atual = rpc(&st, "saft.inventario", json!({ "ano": ano })).await;
    assert_eq!((atual["provisorio"].as_bool(), atual["linhas"][0]["quantidade"].as_f64()), (Some(true), Some(6.0)), "{atual}");
    // antes de haver movimentos: sem operações; um ano futuro é recusado
    assert_eq!(rpc(&st, "saft.inventario", json!({ "ano": ano - 2 })).await["sem_operacoes"], true);
    assert!(rpc_err(&st, "saft.inventario", json!({ "ano": ano + 1 })).await.contains("exercício"));
    let _ = s;
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn parametrizacao_documentos() {
    let pasta = std::env::temp_dir().join(format!("kigest-teste-param-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja", "nif": "5000000003" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Serviço", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();

    let par = rpc(&st, "parametros.obter", Value::Null).await;
    assert!(par["tipos"].as_array().unwrap().iter().any(|t| t["codigo"] == "FR" && t["repetir_linhas"] == 1));
    assert!(!par["modos"].as_array().unwrap().iter().any(|m| m["codigo"] == "CS"), "a compensação não aparece nas opções de venda");
    assert_eq!(par["opcoes"]["mostrar_bancos"], true);
    assert_eq!(par["opcoes"]["valor_extenso"], false);

    // Parametrização do tipo: validade, formato e textos.
    assert!(rpc_err(&st, "parametros.tipoGuardar", json!({ "codigo": "PP", "descricao": "Proforma", "vias": 0 })).await.contains("vias"));
    assert!(rpc_err(&st, "parametros.tipoGuardar", json!({ "codigo": "PP", "descricao": "Proforma", "vias": 1, "formato": "A3" })).await.contains("Formato"));
    rpc(&st, "parametros.tipoGuardar", json!({ "codigo": "PP", "descricao": "Factura Pró-forma", "vias": 2, "validade_dias": 15, "repetir_linhas": false,
                                              "prefixo_extenso": "São", "texto_rodape": "Preços válidos 15 dias.", "formato": "A5" })).await;
    let pp = rpc(&st, "documentos.emitir", json!({ "tipo": "PP", "entidade_id": 1, "linhas": [{ "artigo_id": art, "quantidade": 1 }] })).await;
    let hoje = db::hoje();
    let esperado = (chrono::NaiveDate::parse_from_str(&hoje, "%Y-%m-%d").unwrap() + chrono::Duration::days(15)).format("%Y-%m-%d").to_string();
    assert_eq!(pp["documento"]["data_vencimento"], esperado.as_str(), "a validade do tipo define o «válido até»");
    assert_eq!(pp["documento"]["tipo_desc"], "Factura Pró-forma");
    assert_eq!(pp["documento"]["formato"], "A5");
    assert_eq!(pp["documento"]["prefixo_extenso"], "São");
    assert_eq!(pp["documento"]["vias"], 2);
    let ft = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    assert_eq!(ft["documento"]["data_vencimento"], hoje.as_str(), "sem validade, vence no próprio dia");

    // Opções de venda: a transferência passa a entrar na conta Banco.
    assert!(rpc_err(&st, "parametros.modoGuardar", json!({ "codigo": "TB", "conta_id": 999 })).await.contains("Conta"));
    assert!(rpc_err(&st, "parametros.modoGuardar", json!({ "codigo": "NU", "conta_id": 1, "ativo": false })).await.contains("numerário"));
    rpc(&st, "parametros.modoGuardar", json!({ "codigo": "TB", "conta_id": 2 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 2 }], "pagamentos": [{ "modo": "TB", "valor": 228000 }] })).await;
    let contas = rpc(&st, "tesouraria.contas", Value::Null).await;
    let saldo = |id: i64| contas.as_array().unwrap().iter().find(|c| c["id"] == id).unwrap()["saldo"].as_i64().unwrap();
    assert_eq!(saldo(2), 228000);
    assert_eq!(saldo(1), 114000);

    // Definição de facturas e recibos.
    rpc(&st, "parametros.opcoesGuardar", json!({ "valor_extenso": true, "assinaturas": true, "mostrar_bancos": false })).await;
    let d = rpc(&st, "documentos.obter", json!({ "id": ft["documento"]["id"] })).await;
    assert_eq!(d["opcoes"]["valor_extenso"], true);
    assert_eq!(d["opcoes"]["assinaturas"], true);
    assert_eq!(d["opcoes"]["mostrar_bancos"], false);
    assert_eq!(d["opcoes"]["mostrar_operador"], true);
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Servidor local que imita os serviços `sigt/fe/v1` da AGT e guarda os pedidos recebidos.
type PedidosAgt = std::sync::Arc<std::sync::Mutex<Vec<(String, String, Value)>>>;

fn agt_simulada() -> (u16, PedidosAgt) {
    use std::io::{Read, Write};
    let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let porta = l.local_addr().unwrap().port();
    let pedidos = std::sync::Arc::new(std::sync::Mutex::new(Vec::<(String, String, Value)>::new()));
    let reg = pedidos.clone();
    std::thread::spawn(move || {
        let mut lotes: Vec<Value> = Vec::new();
        for s in l.incoming() {
            let Ok(mut s) = s else { continue };
            let mut b = Vec::new();
            let mut buf = [0u8; 16384];
            let (cab, corpo) = loop {
                let n = s.read(&mut buf).unwrap_or(0);
                if n == 0 {
                    break (String::new(), Vec::new());
                }
                b.extend_from_slice(&buf[..n]);
                if let Some(f) = b.windows(4).position(|w| w == b"\r\n\r\n") {
                    let cab = String::from_utf8_lossy(&b[..f]).to_string();
                    let tam: usize = cab.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse().unwrap_or(0))).unwrap_or(0);
                    while b.len() < f + 4 + tam {
                        let n = s.read(&mut buf).unwrap_or(0);
                        if n == 0 {
                            break;
                        }
                        b.extend_from_slice(&buf[..n]);
                    }
                    break (cab, b[f + 4..].to_vec());
                }
            };
            let caminho = cab.split_whitespace().nth(1).unwrap_or("").to_string();
            let auth = cab.lines().find_map(|l| l.strip_prefix("Authorization: ").map(String::from)).unwrap_or_default();
            let v: Value = serde_json::from_slice(&corpo).unwrap_or(Value::Null);
            reg.lock().unwrap().push((caminho.clone(), auth, v.clone()));
            let resp = if caminho.starts_with("/erro/") {
                // recusa com erro que não identifica nenhum documento enviado
                let t = json!({ "errorList": [{ "idError": "E10", "descriptionError": "Dados do cliente incorrectos", "documentNo": "NAO EXISTE/1" }] }).to_string();
                let _ = s.write_all(format!("HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}", t.len(), t).as_bytes());
                continue;
            } else if caminho.starts_with("/semid/") {
                json!({ "resultado": "ok" })
            } else if caminho.ends_with("/registarFactura") {
                lotes.push(v);
                json!({ "requestID": format!("2026{:011}", lotes.len()) })
            } else if caminho.ends_with("/obterEstado") {
                let req = v["requestID"].as_str().unwrap_or("");
                let k: usize = req[4..].parse().unwrap_or(0);
                let docs = lotes.get(k.wrapping_sub(1)).map(|l| l["documents"].as_array().cloned().unwrap_or_default()).unwrap_or_default();
                let lista: Vec<Value> = docs
                    .iter()
                    .map(|d| {
                        if d["customerTaxID"] == "5417000009" {
                            json!({ "documentNo": d["documentNo"], "documentStatus": "I", "errorList": [{ "errorCode": "E09", "errorDescription": "Factura já existe no sistema" }] })
                        } else if d["customerTaxID"] == "999999999" || d["documentStatus"] == "C" {
                            json!({ "documentNo": d["documentNo"], "documentStatus": "V" })
                        } else {
                            json!({ "documentNo": d["documentNo"], "documentStatus": "I", "errorList": [{ "errorCode": "E10", "errorDescription": "Dados fiscais do cliente incorrectos" }] })
                        }
                    })
                    .collect();
                json!({ "requestID": req, "resultCode": 1, "documentStatusList": lista })
            } else if caminho.ends_with("/solicitarSerie") {
                json!({ "resultCode": 1, "seriesFEResult": { "seriesCode": format!("{}{}AGT1N", v["documentType"].as_str().unwrap_or(""), v["seriesYear"]), "authorizedQuantity": "999999", "firstDocumentNo": "1", "lastDocumentNo": "999999" } })
            } else {
                json!({ "errorList": [{ "idError": "E96", "descriptionError": "Erro de estrutura" }] })
            };
            let t = resp.to_string();
            let _ = s.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}", t.len(), t).as_bytes());
        }
    });
    (porta, pedidos)
}

#[tokio::test(flavor = "multi_thread")]
async fn facturacao_electronica() {
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    use rsa::pkcs8::{EncodePrivateKey, LineEnding};
    use sha2::Sha256;
    let pasta = std::env::temp_dir().join(format!("kigest-teste-fe-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja FE, Lda", "nif": "5001636863" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Consultoria", "tipo": "S", "taxa_iva_id": 1, "preco1": 25000 })).await["id"].as_i64().unwrap();
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Cliente Exemplo Lda", "nif": "5417000001" })).await["id"].as_i64().unwrap();
    let (porta, pedidos) = agt_simulada();
    let ano: i64 = db::hoje()[..4].parse().unwrap();

    let mut rng = rand::thread_rng();
    let k_soft = rsa::RsaPrivateKey::new(&mut rng, 2048).unwrap();
    let k_contr = rsa::RsaPrivateKey::new(&mut rng, 2048).unwrap();
    let pem = |k: &rsa::RsaPrivateKey| k.to_pkcs8_pem(LineEnding::LF).unwrap().to_string();
    assert!(rpc_err(&st, "fe.guardar", json!({ "ativo": true, "ambiente": "HML", "utilizador": "", "numero_validacao": "", "estabelecimento": "SEDE" })).await.contains("utilizador"));
    sqlx::query("INSERT INTO config (chave, valor) VALUES ('fe.endereco', ?)").bind(format!("http://127.0.0.1:{porta}/sigt/fe/v1")).execute(&st.pool).await.unwrap();
    rpc(&st, "fe.guardar", json!({ "ativo": true, "ambiente": "HML", "utilizador": "kigest", "senha": "segredo", "numero_validacao": "C_999", "estabelecimento": "SEDE",
                                  "chave_software": pem(&k_soft), "chave_contribuinte": pem(&k_contr) })).await;
    let est = rpc(&st, "fe.estado", Value::Null).await;
    assert_eq!(est["ativo"], true);
    assert_eq!(est["senha"], true, "a senha nunca é devolvida, só se está definida");
    assert!(est.get("chave_contribuinte").unwrap().as_bool().unwrap());

    // sem série da AGT não se emite
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 2 }], "pagamentos": [{ "modo": "NU", "valor": 57000 }] })).await.contains("série da AGT"));
    let s = rpc(&st, "fe.solicitarSerie", json!({ "tipo": "FR", "ano": ano })).await;
    assert_eq!(s["serie"], format!("FR{ano}AGT1N"));
    rpc(&st, "fe.solicitarSerie", json!({ "tipo": "FT", "ano": ano })).await;
    let fr = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 2 }], "pagamentos": [{ "modo": "NU", "valor": 57000 }] })).await;
    assert_eq!(fr["documento"]["numero_doc"], format!("FR FR{ano}AGT1N/1"));
    let ft = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": art, "quantidade": 1 }] })).await;
    let ft_id = ft["documento"]["id"].as_i64().unwrap();
    // uma série que não é da AGT é recusada
    sqlx::query("INSERT INTO series (tipo_codigo, serie) VALUES ('FR', 'X2026')").execute(&st.pool).await.unwrap();
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FR", "serie": "X2026", "linhas": [{ "artigo_id": art, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 28500 }] })).await.contains("não foi atribuída pela AGT"));

    // envio em lote
    let r = rpc(&st, "fe.processar", Value::Null).await;
    assert_eq!(r["enviados"], 2);
    let (caminho, auth, corpo) = pedidos.lock().unwrap().iter().find(|p| p.0.ends_with("/registarFactura")).cloned().unwrap();
    assert_eq!(caminho, "/sigt/fe/v1/registarFactura");
    assert_eq!(auth, format!("Basic {}", base64::engine::general_purpose::STANDARD.encode("kigest:segredo")));
    assert_eq!(corpo["numberOfEntries"], 2);
    assert_eq!(corpo["taxRegistrationNumber"], "5001636863");
    assert_eq!(corpo["schemaVersion"], "2.0");
    let verifica = |k: &rsa::RsaPrivateKey, t: &str| -> String {
        use rsa::signature::Verifier;
        let p: Vec<&str> = t.split('.').collect();
        let sig = rsa::pkcs1v15::Signature::try_from(URL_SAFE_NO_PAD.decode(p[2]).unwrap().as_slice()).unwrap();
        rsa::pkcs1v15::VerifyingKey::<Sha256>::new(k.to_public_key()).verify(format!("{}.{}", p[0], p[1]).as_bytes(), &sig).expect("assinatura RS256");
        String::from_utf8(URL_SAFE_NO_PAD.decode(p[1]).unwrap()).unwrap()
    };
    assert_eq!(verifica(&k_soft, corpo["softwareInfo"]["jwsSoftwareSignature"].as_str().unwrap()), format!(r#"{{"productId":"KanGest","productVersion":"{}","softwareValidationNumber":"C_999"}}"#, env!("CARGO_PKG_VERSION")));
    let d0 = &corpo["documents"][0];
    assert_eq!(d0["documentNo"], format!("FR FR{ano}AGT1N/1"));
    assert_eq!(d0["documentType"], "FR");
    assert_eq!(d0["documentStatus"], "N");
    assert_eq!(d0["customerTaxID"], "999999999");
    assert_eq!(d0["documentTotals"], json!({ "taxPayable": 70, "netTotal": 500, "grossTotal": 570 }));
    assert_eq!(
        verifica(&k_contr, d0["jwsDocumentSignature"].as_str().unwrap()),
        super::fe::payload_documento(d0["documentNo"].as_str().unwrap(), "5001636863", "FR", d0["documentDate"].as_str().unwrap(), "999999999", "AO", "Consumidor Final", 7000, 50000, 57000)
    );
    let l0 = &d0["lines"][0];
    assert_eq!(l0["operationType"], "SG", "serviço");
    assert_eq!(l0["quantity"], 2);
    assert_eq!(l0["unitPriceBase"], 250);
    assert_eq!(l0["creditAmount"], 500);
    assert_eq!(l0["taxes"][0], json!({ "taxType": "IVA", "taxCountryRegion": "AO", "taxCode": "NOR", "taxPercentage": 14, "taxContribution": 70 }));
    assert_eq!(corpo["documents"][1]["customerTaxID"], "5417000001");

    // validação assíncrona: a FR fica válida, a FT rejeitada (E10)
    rpc(&st, "fe.processar", Value::Null).await;
    let env = rpc(&st, "fe.envios", json!({})).await;
    let estado_de = |id: i64| env.as_array().unwrap().iter().find(|e| e["documento_id"] == id).unwrap().clone();
    assert_eq!(estado_de(fr["documento"]["id"].as_i64().unwrap())["estado"], "VALIDO");
    let e_ft = estado_de(ft_id);
    assert_eq!(e_ft["estado"], "INVALIDO");
    assert!(e_ft["erros"].as_str().unwrap().contains("E10"));
    let impresso = rpc(&st, "documentos.obter", json!({ "id": fr["documento"]["id"] })).await;
    assert_eq!(impresso["fe"], json!({ "estado": "VALIDO", "nif": "5001636863" }));

    // anulação: o documento aceite pela AGT não se anula só no KanGest; o rejeitado sim (fica para o fim)
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": fr["documento"]["id"], "motivo": "Engano no artigo" })).await.contains("nota de crédito"));
    // correcção: documento novo com documentStatus C e o número rejeitado
    assert!(rpc_err(&st, "fe.reenviar", json!({ "documento_id": ft_id })).await.contains("Corrigir"));
    let ft2 = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": art, "quantidade": 1 }] })).await;
    rpc(&st, "fe.corrigir", json!({ "rejeitado_id": ft_id, "numero_novo": ft2["documento"]["numero_doc"] })).await;
    rpc(&st, "fe.processar", Value::Null).await;
    let ultimo = pedidos.lock().unwrap().iter().rfind(|p| p.0.ends_with("/registarFactura")).cloned().unwrap();
    let dc = &ultimo.2["documents"][0];
    assert_eq!(dc["documentStatus"], "C");
    assert_eq!(dc["rejectedDocumentNo"], ft["documento"]["numero_doc"]);
    rpc(&st, "fe.processar", Value::Null).await;
    assert_eq!(rpc(&st, "fe.envios", json!({ "estado": "VALIDO" })).await.as_array().unwrap().len(), 2);
    rpc(&st, "documentos.anular", json!({ "id": ft_id, "motivo": "Rejeitada pela AGT, substituída" })).await;

    // respostas anómalas da AGT não bloqueiam o ciclo nem perdem documentos
    let nova = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 28500 }] })).await;
    let nova_id = nova["documento"]["id"].as_i64().unwrap();
    let estado_fe = |id: i64| {
        let p = st.pool.clone();
        async move { sqlx::query_as::<_, (String, Option<String>)>("SELECT estado, erros FROM fe_envios WHERE documento_id = ?").bind(id).fetch_one(&p).await.unwrap() }
    };
    let endereco = |pfx: &str| format!("http://127.0.0.1:{porta}{pfx}/sigt/fe/v1");
    sqlx::query("UPDATE config SET valor = ? WHERE chave = 'fe.endereco'").bind(endereco("/erro")).execute(&st.pool).await.unwrap();
    let r = rpc(&st, "fe.processar", Value::Null).await;
    assert!(r["avisos"][0].as_str().unwrap().contains("E10"), "erro com n.º desconhecido: termina o ciclo e avisa");
    assert_eq!(estado_fe(nova_id).await.0, "PENDENTE");
    sqlx::query("UPDATE config SET valor = ? WHERE chave = 'fe.endereco'").bind(endereco("/semid")).execute(&st.pool).await.unwrap();
    let r = rpc(&st, "fe.processar", Value::Null).await;
    assert!(r["avisos"][0].as_str().unwrap().contains("sem n.º de pedido"));
    assert_eq!(estado_fe(nova_id).await.0, "PENDENTE", "sem requestID não fica «em validação» para sempre");
    sqlx::query("UPDATE config SET valor = ? WHERE chave = 'fe.endereco'").bind(endereco("")).execute(&st.pool).await.unwrap();
    // E09 (já existe na AGT) conta como válido
    let dup = rpc(&st, "entidades.guardar", json!({ "nome": "Cliente Duplicado", "nif": "5417000009" })).await["id"].as_i64().unwrap();
    let fd = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": dup, "linhas": [{ "artigo_id": art, "quantidade": 1 }] })).await;
    rpc(&st, "fe.processar", Value::Null).await;
    rpc(&st, "fe.processar", Value::Null).await;
    assert_eq!(estado_fe(nova_id).await.0, "VALIDO");
    assert_eq!(estado_fe(fd["documento"]["id"].as_i64().unwrap()).await, ("VALIDO".to_string(), None));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Volume realista (corre com `cargo test -- --ignored importacao_volume`): mede o tempo da importação.
#[tokio::test]
#[ignore]
async fn importacao_volume() {
    let pasta = std::env::temp_dir().join(format!("kigest-teste-volume-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Volume", "nif": "5000000009" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let (n_cli, n_art, n_doc, n_rec) = (2000i64, 2000i64, 10000i64, 3000i64);
    let mut t: std::collections::HashMap<String, Vec<Registo>> = std::collections::HashMap::new();
    t.insert("tbzconfigTaxasIva".into(), vec![reg(&[("Id", Val::I(1)), ("Taxa", Val::F(14.0)), ("Descricao", s("IVA 14%"))])]);
    t.insert("tbArtigos".into(), (1..=n_art).map(|k| reg(&[("IdArtigo", Val::I(k)), ("Referencia", s(&format!("A{k}"))), ("Descricao", s(&format!("Artigo {k}"))), ("IdTaxa", Val::I(1)), ("Preco1", Val::F(100.0))])).collect());
    t.insert("tbClientes".into(), (1..=n_cli).map(|k| reg(&[("IdCliente", Val::I(k + 1)), ("Nome", s(&format!("Cliente {k}"))), ("NIF", s(&format!("54{k:08}")))])).collect());
    t.insert("tbzconfigTiposDocumentos".into(), vec![reg(&[("Id", Val::I(1)), ("Descricao", s("Fatura")), ("Abreviatura", s("FT"))])]);
    t.insert(
        "tbDocumentosCabessalho".into(),
        (1..=n_doc).map(|k| reg(&[("RefDocumento", s(&format!("FT 2025/{k}"))), ("IdTipoDocumento", Val::I(1)), ("DataEmissao", s("2025-06-01 00:00:00")), ("IdEntidade", Val::I(k % n_cli + 2)), ("ValTotal", Val::F(342.0)), ("ValTaxa", Val::F(42.0))])).collect(),
    );
    t.insert(
        "tbDocumentosDetalhe".into(),
        (1..=n_doc).flat_map(|k| (0..3).map(move |j| reg(&[("RefDocumento", s(&format!("FT 2025/{k}"))), ("IdArtigo", Val::I((k * 3 + j) % n_art + 1)), ("Qtd", Val::F(1.0)), ("ValorUnit", Val::F(100.0)), ("Taxaporcento", Val::F(14.0)), ("ValorLiquido", Val::F(100.0)), ("ValorTaxa", Val::F(14.0)), ("ValorTotal", Val::F(114.0))]))).collect(),
    );
    t.insert("tbContasCorrente".into(), (1..=n_doc).step_by(4).map(|k| reg(&[("Documento", s(&format!("FT 2025/{k}"))), ("ValorFalta", Val::F(342.0))])).collect());
    t.insert("vsSAFT_REC_Cabecalho".into(), (1..=n_rec).map(|k| reg(&[("NumeroRecibo", s(&format!("RC 2025/{k}"))), ("Data", s("2025-07-01 00:00:00")), ("EntidadeId", Val::I(k % n_cli + 2)), ("Total", Val::F(342.0))])).collect());
    t.insert("vsSAFT_ReciboLinha".into(), (1..=n_rec).map(|k| reg(&[("DocumentoReferencia", s(&format!("RC 2025/{k}"))), ("DocumentoOrigem", s(&format!("FT 2025/{}", k * 3))), ("ValorLiquido", Val::F(342.0))])).collect());
    let opcoes = Opcoes { empresa: true, artigos: true, stock: true, clientes: true, fornecedores: true, utilizadores: true, documentos: true, rh: true, lotes: true, oficina: true, tesouraria: true, simular: false };
    let mut fonte = Memoria(t);
    let t0 = std::time::Instant::now();
    let r = importar_dados(&st, &mut fonte, &opcoes, "volume").await.expect("importação");
    let primeira = t0.elapsed();
    let t1 = std::time::Instant::now();
    importar_dados(&st, &mut fonte, &opcoes, "volume").await.expect("reimportação");
    let segunda = t1.elapsed();
    eprintln!("importação: {primeira:?} · reimportação: {segunda:?} · {}", r["contagens"]);
    let docs: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM documentos").fetch_one(&st.pool).await.unwrap();
    let linhas: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM documento_linhas").fetch_one(&st.pool).await.unwrap();
    assert_eq!((docs, linhas), (n_doc + n_rec, n_doc * 3));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Servidor de demonstração para a auditoria visual (corre com
/// `cargo test servidor_demo -- --ignored --nocapture`): base temporária com dados de exemplo,
/// servidor de rede na porta 7799 (chave `auditoria123`) e o posto com token `auditoria` já autenticado.
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn servidor_demo() {
    let pasta = std::env::temp_dir().join("kigest-auditoria");
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Comércio Kianda, Lda", "nif": "5417189230", "endereco": "Rua Rainha Ginga, 45", "localidade": "Luanda", "telefone": "923 456 789", "email": "geral@kianda.ao" },
                                          "admin": { "nome": "Administrador", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let hoje = db::hoje();
    let (ano, mes): (i64, i64) = (hoje[..4].parse().unwrap(), hoje[5..7].parse().unwrap());

    // cadastros
    let cli1 = rpc(&st, "entidades.guardar", json!({ "nome": "Sonangol Distribuidora", "nif": "5410003456", "endereco": "Av. 4 de Fevereiro", "localidade": "Luanda", "limite_credito": 500000000 })).await["id"].as_i64().unwrap();
    let cli2 = rpc(&st, "entidades.guardar", json!({ "nome": "Hotel Baía Azul", "nif": "5417002211", "localidade": "Benguela" })).await["id"].as_i64().unwrap();
    rpc(&st, "entidades.guardar", json!({ "nome": "Maria da Conceição", "nif": "004567812LA045" })).await;
    let forn = rpc(&st, "entidades.guardar", json!({ "tipo": "F", "nome": "Refriango, SA", "nif": "5401112223" })).await["id"].as_i64().unwrap();
    rpc(&st, "entidades.guardar", json!({ "tipo": "F", "nome": "Import Global Trading", "nif": "5409998887", "pais": "PT" })).await;
    let mut arts = Vec::new();
    for (d, p, c) in [("Água Pura 1,5L", 25000, 12000), ("Coca-Cola 33cl", 30000, 18000), ("Arroz Tio Lucas 5kg", 450000, 320000), ("Óleo Fula 1L", 180000, 120000), ("Açúcar Branco 1kg", 90000, 60000), ("Leite Nido 400g", 520000, 380000)] {
        arts.push(rpc(&st, "artigos.guardar", json!({ "descricao": d, "taxa_iva_id": 1, "preco1": p, "custo": c })).await["id"].as_i64().unwrap());
    }
    let serv = rpc(&st, "artigos.guardar", json!({ "descricao": "Instalação e montagem", "tipo": "S", "taxa_iva_id": 1, "preco1": 1500000 })).await["id"].as_i64().unwrap();
    let med = rpc(&st, "artigos.guardar", json!({ "descricao": "Paracetamol 500mg (cx 20)", "taxa_iva_id": 2, "motivo_isencao": "M11", "preco1": 80000, "controla_lote": true })).await["id"].as_i64().unwrap();

    // compras e stock
    rpc(&st, "documentos.emitir", json!({ "tipo": "FC", "entidade_id": forn, "doc_externo": "FT RF2026/1182", "linhas": arts.iter().map(|a| json!({ "artigo_id": a, "quantidade": 120, "preco_unitario": 10000 })).collect::<Vec<_>>() })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": med, "quantidade": 40, "preco_unitario": 50000, "lote": "PX2611", "validade": format!("{}-03-31", ano + 1) }, { "artigo_id": med, "quantidade": 10, "preco_unitario": 50000, "lote": "PX2604", "validade": format!("{ano}-12-15") }] })).await;

    // vendas
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 2000000 })).await;
    for k in 0..6 {
        let a = arts[k % arts.len()];
        let q = (k + 1) as i64;
        let v = rpc(&st, "artigos.obter", json!({ "id": a })).await["preco1"].as_i64().unwrap();
        let total = (v as f64 * q as f64 * 1.14).round() as i64;
        rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": q }], "pagamentos": [{ "modo": if k % 2 == 0 { "NU" } else { "MB" }, "valor": total }] })).await;
    }
    // vendas dos 29 dias anteriores como histórico importado (fora da cadeia de assinaturas, como o do KIGEST):
    // dão corpo ao gráfico do painel, às comparações com ontem e com o mês anterior e aos mais vendidos
    struct Ficha {
        id: i64,
        referencia: String,
        descricao: String,
        preco: i64,
        custo: i64,
    }
    let admin: i64 = sqlx::query_scalar("SELECT id FROM utilizadores WHERE login = 'admin'").fetch_one(&st.pool).await.unwrap();
    let mut fichas = Vec::new();
    for a in &arts {
        let (referencia, descricao, preco, custo): (String, String, i64, i64) =
            sqlx::query_as("SELECT referencia, descricao, preco1, custo_medio FROM artigos WHERE id = ?").bind(a).fetch_one(&st.pool).await.unwrap();
        fichas.push(Ficha { id: *a, referencia, descricao, preco, custo });
    }
    let mut n_hist = 0;
    for dias in (1..=29i64).rev() {
        let data_doc: String = sqlx::query_scalar("SELECT date('now', 'localtime', ?)").bind(format!("-{dias} day")).fetch_one(&st.pool).await.unwrap();
        for j in 0..(2 + (dias * 7) % 3) {
            n_hist += 1;
            // duas linhas por venda, com artigos e quantidades que variam de dia para dia
            let linhas: Vec<(&Ficha, f64)> = (0..2)
                .map(|l| (&fichas[((dias * 3 + j * 2 + l) % fichas.len() as i64) as usize], (2 + (dias * 5 + j * 3 + l * 7) % 9) as f64))
                .collect();
            let liquido: i64 = linhas.iter().map(|(f, q)| (f.preco as f64 * q).round() as i64).sum();
            let iva = (liquido as f64 * 0.14).round() as i64;
            let doc: i64 = sqlx::query_scalar(
                "INSERT INTO documentos (tipo_codigo, serie, numero, numero_doc, data_emissao, data_hora, entidade_nome, entidade_nif, utilizador_id,
                    estado, total_bruto, total_liquido, total_iva, total, valor_entregue, importado, origem)
                 VALUES ('FR', 'H', ?1, 'FR H/' || ?1, ?2, ?2 || 'T' || printf('%02d', 9 + ?3 * 3) || ':15:00', 'Consumidor Final', '999999999', ?4,
                    'N', ?5, ?5, ?6, ?5 + ?6, ?5 + ?6, 1, 'I') RETURNING id",
            )
            .bind(n_hist)
            .bind(&data_doc)
            .bind(j)
            .bind(admin)
            .bind(liquido)
            .bind(iva)
            .fetch_one(&st.pool)
            .await
            .unwrap();
            for (k, (f, q)) in linhas.iter().enumerate() {
                let base = (f.preco as f64 * q).round() as i64;
                let iva_l = (base as f64 * 0.14).round() as i64;
                sqlx::query(
                    "INSERT INTO documento_linhas (documento_id, linha, artigo_id, referencia, descricao, quantidade, unidade, preco_unitario, taxa_iva_id,
                        taxa_iva_pct, valor_liquido, valor_iva, total, custo)
                     VALUES (?, ?, ?, ?, ?, ?, 'UN', ?, 1, 14, ?, ?, ?, ?)",
                )
                .bind(doc)
                .bind(k as i64 + 1)
                .bind(f.id)
                .bind(&f.referencia)
                .bind(&f.descricao)
                .bind(q)
                .bind(f.preco)
                .bind(base)
                .bind(iva_l)
                .bind(base + iva_l)
                .bind(f.custo)
                .execute(&st.pool)
                .await
                .unwrap();
            }
        }
    }
    let ft = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli1, "linhas": [{ "artigo_id": arts[2], "quantidade": 20 }, { "artigo_id": serv, "quantidade": 1 }] })).await;
    // factura vencida há muito (para os avisos e a antiguidade de saldos): o vencimento passa para Janeiro na base,
    // porque ao emitir já não se aceita um vencimento anterior à data do documento
    let ft_vencida = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli2, "linhas": [{ "artigo_id": arts[5], "quantidade": 8 }] })).await["documento"]["id"].as_i64().unwrap();
    sqlx::query("UPDATE documentos SET data_vencimento = ? WHERE id = ?").bind(format!("{ano}-01-15")).bind(ft_vencida).execute(&st.pool).await.unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "PP", "entidade_id": cli2, "linhas": [{ "artigo_id": serv, "quantidade": 2 }] })).await;
    // quadro de propostas: uma proforma já facturada, um orçamento expirado, uma nota de encomenda e uma encomenda a fornecedor
    let pp2 = rpc(&st, "documentos.emitir", json!({ "tipo": "PP", "entidade_id": cli1, "linhas": [{ "artigo_id": arts[0], "quantidade": 40 }] })).await["documento"]["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli1, "doc_origem_id": pp2, "linhas": [{ "artigo_id": arts[0], "quantidade": 40 }] })).await;
    let orc = rpc(&st, "documentos.emitir", json!({ "tipo": "OR", "entidade_id": cli2, "linhas": [{ "artigo_id": serv, "quantidade": 3 }] })).await["documento"]["id"].as_i64().unwrap();
    sqlx::query("UPDATE documentos SET data_vencimento = date('now', 'localtime', '-5 day') WHERE id = ?").bind(orc).execute(&st.pool).await.unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "NE", "entidade_id": cli1, "linhas": [{ "artigo_id": arts[1], "quantidade": 24 }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "VNE", "entidade_id": forn, "linhas": [{ "artigo_id": arts[3], "quantidade": 60, "preco_unitario": 110000 }] })).await;
    let ft_id = ft["documento"]["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": cli1, "liquidar": [{ "documento_id": ft_id, "valor": 500000 }], "pagamentos": [{ "modo": "TB", "valor": 500000 }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "NC", "entidade_id": cli1, "doc_origem_id": ft_id, "motivo": "Devolução de 2 sacos danificados", "linhas": [{ "artigo_id": arts[2], "quantidade": 2 }] })).await;

    // RH
    let f1 = rpc(&st, "rh.funcionarioGuardar", json!({ "nome": "Ana Paula Domingos", "nif": "001234567LA041", "salario_base": 30000000, "sub_alimentacao": 4000000, "sub_transporte": 2000000, "desconta_inss": true, "desconta_irt": true, "data_admissao": "2021-02-01", "banco": "BAI", "iban": "AO06004000000000000000001" })).await["id"].as_i64().unwrap();
    rpc(&st, "rh.funcionarioGuardar", json!({ "nome": "João Manuel Kiala", "salario_base": 18000000, "sub_alimentacao": 3000000, "desconta_inss": true, "desconta_irt": true, "data_admissao": "2023-07-10" })).await;
    rpc(&st, "rh.funcionarioGuardar", json!({ "nome": "Carlos Tomás (consultor)", "independente": true, "honorario": 25000000, "tipo_honorario": "MENSAL" })).await;
    rpc(&st, "rh.alteracaoGuardar", json!({ "funcionario_id": f1, "ano": ano, "mes": mes, "rubrica": "006", "quantidade": 6 })).await;
    rpc(&st, "rh.processar", json!({ "ano": ano, "mes": mes })).await;

    // oficina e tesouraria
    let viat = rpc(&st, "oficina.viaturaGuardar", json!({ "entidade_id": cli2, "matricula": "LD-45-12-AB", "marca": "Toyota", "modelo": "Hilux", "cor": "Branco", "ano": 2019, "km": 84500 })).await["id"].as_i64().unwrap();
    rpc(&st, "oficina.ordemGuardar", json!({ "viatura_id": viat, "entidade_id": cli2, "avaria": "Ruído na travagem", "diagnostico": "Pastilhas gastas", "estado": "EM_CURSO", "tecnico": "Mário", "linhas": [{ "descricao": "Substituição de pastilhas", "quantidade": 1 }] })).await;
    // mais ordens para o quadro: uma aberta há 10 dias (parada), outra aberta hoje e uma concluída
    let viat2 = rpc(&st, "oficina.viaturaGuardar", json!({ "entidade_id": cli1, "matricula": "LD-12-34-CD", "marca": "Nissan", "modelo": "Navara", "cor": "Cinzento", "ano": 2021, "km": 61200 })).await["id"].as_i64().unwrap();
    let viat3 = rpc(&st, "oficina.viaturaGuardar", json!({ "entidade_id": cli2, "matricula": "LA-77-90-EF", "marca": "Hyundai", "modelo": "Tucson", "cor": "Preto", "ano": 2022, "km": 30400 })).await["id"].as_i64().unwrap();
    let parada = rpc(&st, "oficina.ordemGuardar", json!({ "viatura_id": viat2, "avaria": "Aguarda peça: bomba de água", "estado": "ABERTA" })).await["id"].as_i64().unwrap();
    sqlx::query("UPDATE of_ordens SET data_entrada = datetime('now', 'localtime', '-10 day') WHERE id = ?").bind(parada).execute(&st.pool).await.unwrap();
    rpc(&st, "oficina.ordemGuardar", json!({ "viatura_id": viat3, "avaria": "Revisão dos 30 000 km", "estado": "ABERTA" })).await;
    rpc(&st, "oficina.ordemGuardar", json!({ "viatura_id": viat3, "avaria": "Troca de óleo e filtros", "diagnostico": "Feito", "estado": "CONCLUIDA", "tecnico": "Domingos" })).await;
    rpc(&st, "tesouraria.movimento", json!({ "conta_id": 1, "tipo": "SAIDA", "valor": 15000000, "descricao": "Renda da loja", "centro_custo_id": 4 })).await;

    // utilizadores, perfis e registo de acessos
    rpc(&st, "seguranca.guardar", json!({ "senha_min": 6, "tentativas": 5, "bloqueio_min": 15, "inatividade_min": 10, "login_pin": true })).await;
    rpc(&st, "perfis.guardar", json!({ "descricao": "Armazém", "nivel": 2, "permissoes": ["artigos.criar", "artigos.editar", "stock.entrada", "stock.saida", "stock.transferencia", "stock.inventario", "fornecedores", "relatorios.ver"] })).await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Ana Paula Domingos", "login": "ana", "perfil": "CAIXA", "senha": "caixa123", "pin": "432100", "limite_desconto": 5, "mudar_senha": false })).await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Pedro Lukamba", "login": "pedro", "perfil": "GESTOR", "senha": "gestor123", "pin": "864200", "mudar_senha": false })).await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Rosa Ngola", "login": "rosa", "perfil": "ARMAZEM", "senha": "provisoria1", "pin": "135700" })).await;
    rpc(&st, "auth.login", json!({ "login": "ana", "senha": "caixa123" })).await;
    rpc(&st, "auth.bloquear", json!({})).await;
    rpc(&st, "auth.desbloquear", json!({ "pin": "432100" })).await;
    rpc(&st, "auth.logout", json!({})).await;
    rpc_err(&st, "auth.login", json!({ "login": "pedro", "senha": "errada1" })).await;
    rpc_err(&st, "auth.login", json!({ "login": "pedro", "senha": "errada2" })).await;
    rpc(&st, "auth.login", json!({ "login": "pedro", "senha": "gestor123" })).await;
    rpc(&st, "auth.logout", json!({})).await;
    rpc_err(&st, "auth.login", json!({ "login": "joao", "senha": "123456" })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;

    // servidor de rede + posto da auditoria já autenticado
    let arc = std::sync::Arc::new(st);
    crate::rede::registar_estado(arc.clone());
    let cfg = crate::rede::Config { modo: "servidor".into(), porta: 7799, servidor: String::new(), chave: "auditoria123".into(), sal: String::new(), web: true };
    crate::rede::iniciar_servidor(arc.clone(), &cfg).expect("servidor");
    let cliente = crate::rede::Config { modo: "cliente".into(), servidor: "127.0.0.1:7799".into(), ..cfg.clone() };
    crate::rede::pedir_com_token(&cliente, "auditoria", "auth.login", json!({ "login": "admin", "senha": "1234" }), 1, "Auditoria").expect("entrar");

    // API de integração (porta 7800, só nesta máquina): uma chave da loja online com alguns pedidos no registo
    let loja = rpc(&arc, "utilizadores.guardar", json!({ "nome": "Loja Online", "login": "loja", "perfil": "CAIXA", "senha": "loja12345", "mudar_senha": false })).await["id"].as_i64().unwrap();
    let posto_w = rpc(&arc, "posto.guardar", json!({ "descricao": "Loja online", "armazem_id": 1, "serie_prefixo": "W" })).await["id"].as_i64().unwrap();
    let k = rpc(&arc, "api.chaveCriar", json!({ "nome": "Loja online (WooCommerce)", "utilizador_id": loja, "posto_id": posto_w,
        "permissoes": ["api.artigos", "api.stock", "api.entidades", "api.documentos", "clientes", "vendas.fatura_recibo", "vendas.fatura", "vendas.proforma"] })).await["chave"].as_str().unwrap().to_string();
    rpc(&arc, "api.chaveCriar", json!({ "nome": "Contabilidade", "utilizador_id": loja, "permissoes": ["api.documentos", "sistema.saft"], "ips": "192.168.1.0/24", "expira_em": format!("{}-12-31", ano + 1) })).await;
    crate::api::registar_estado(arc.clone());
    rpc(&arc, "api.guardar", json!({ "ativo": true, "porta": 7800, "rede": false })).await;
    let ag = rpc(&arc, "artigos.obter", json!({ "id": arts[0] })).await;
    let venda = json!({ "tipo": "FR", "referencia": "WC-1001", "linhas": [{ "artigo_id": arts[0], "quantidade": 3 }], "pagamentos": [{ "modo": "TB", "valor": (ag["preco1"].as_i64().unwrap() as f64 * 3.0 * 1.14).round() as i64 }] });
    for (m, c, b) in [("GET", "/api/v1", None), ("GET", "/api/v1/artigos?alterado_desde=2026-01-01", None), ("POST", "/api/v1/documentos", Some(&venda)), ("GET", "/api/v1/artigos/codigo/000", None), ("POST", "/api/v1/documentos", Some(&json!({ "tipo": "NC" })))] {
        api_http(7800, m, c, Some(&k), b, &[]);
    }
    api_http(7800, "GET", "/api/v1/stock", Some("kg_chave_errada"), None, &[]);
    eprintln!("SERVIDOR-DEMO-PRONTO porta 7799 (API na porta 7800)");
    tokio::time::sleep(std::time::Duration::from_secs(3 * 3600)).await;
}

/// Servidor com a base vazia, para ver a instalação no browser (corre com
/// `cargo test servidor_instalacao -- --ignored --nocapture`): porta 7798, chave `auditoria123`.
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn servidor_instalacao() {
    let pasta = std::env::temp_dir().join("kigest-instalacao");
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let mut st = AppState::new(db::abrir(&pasta.join("kigest.db")).await.expect("abrir base"));
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    let arc = std::sync::Arc::new(st);
    crate::rede::registar_estado(arc.clone());
    let cfg = crate::rede::Config { modo: "servidor".into(), porta: 7798, servidor: String::new(), chave: "auditoria123".into(), sal: String::new(), web: true };
    crate::rede::iniciar_servidor(arc.clone(), &cfg).expect("servidor");
    eprintln!("SERVIDOR-INSTALACAO-PRONTO porta 7798");
    tokio::time::sleep(std::time::Duration::from_secs(3 * 3600)).await;
}

// =====================================================================================
// Importação a partir do ficheiro do ExportarKIGEST (.kigest = JSON por linhas em gzip)
// =====================================================================================

/// Escreve um ficheiro no formato do `ferramentas/exportar-kigest/ExportarKIGEST.ps1`.
fn escrever_kigest(caminho: &std::path::Path, gzip: bool, objectos: &[(&str, &str, &[&str], Vec<Value>)], erros: &[(&str, &str)], concluido: bool) {
    use std::io::Write;
    let mut txt = String::new();
    txt.push_str(&json!({ "formato": "kigest-exportacao", "versao": 1, "origem": "DESKTOP-G26LDJM/KigestGC", "data": "2026-11-12 09:30:00", "computador": "DESKTOP-G26LDJM", "objectos": objectos.len() }).to_string());
    txt.push('\n');
    let mut total = 0;
    for (nome, tipo, colunas, linhas) in objectos {
        txt.push_str(&json!({ "tabela": nome, "tipo": tipo, "colunas": colunas }).to_string());
        txt.push('\n');
        for l in linhas {
            txt.push_str(&l.to_string());
            txt.push('\n');
        }
        txt.push_str(&json!({ "fim": nome, "registos": linhas.len() }).to_string());
        txt.push('\n');
        total += linhas.len();
    }
    for (nome, erro) in erros {
        txt.push_str(&json!({ "fim": nome, "registos": 0, "erro": erro }).to_string());
        txt.push('\n');
    }
    if concluido {
        txt.push_str(&json!({ "concluido": true, "objectos": objectos.len() + erros.len(), "registos": total }).to_string());
        txt.push('\n');
    }
    let f = std::fs::File::create(caminho).unwrap();
    if gzip {
        let mut gz = flate2::write::GzEncoder::new(f, flate2::Compression::default());
        gz.write_all(txt.as_bytes()).unwrap();
        gz.finish().unwrap();
    } else {
        let mut f = f;
        f.write_all(txt.as_bytes()).unwrap();
    }
}

#[tokio::test]
async fn licencas_experiencia_e_assinatura() {
    use super::licenca::teste;
    use chrono::{Duration, Local};
    let pasta = std::env::temp_dir().join(format!("kigest-teste-licenca-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja Licenciada, Lda", "nif": "5417189230" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let artigo = rpc(&st, "artigos.guardar", json!({ "descricao": "Assistência", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    let venda = json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] });
    let dia = |d: i64| (Local::now().date_naive() + Duration::days(d)).format("%Y-%m-%d").to_string();
    let licenca = |nif: &str, inicio: i64, fim: i64, extra: Value| {
        let mut l = json!({ "v": 1, "id": "LIC-TESTE", "nif": nif, "empresa": "Loja Licenciada, Lda", "plano": "COMERCIO", "postos": 2,
                            "inicio": dia(inicio), "fim": dia(fim), "tolerancia": 15, "emitida": dia(0) });
        if let Value::Object(m) = extra {
            l.as_object_mut().unwrap().extend(m);
        }
        teste::emitir(&l)
    };
    let gravar = |chave: &'static str, valor: String| {
        let pool = st.pool.clone();
        async move {
            sqlx::query("INSERT INTO config (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").bind(chave).bind(valor).execute(&pool).await.unwrap();
        }
    };

    // período de experiência: 30 dias a contar da criação da empresa
    let e = rpc(&st, "licenca.estado", Value::Null).await;
    assert_eq!((e["modo"].as_str(), e["dias"].as_i64(), e["pode_emitir"].as_bool()), (Some("EXPERIENCIA"), Some(30), Some(true)), "{e}");
    assert!(e["pedido"].as_str().unwrap().starts_with("KG-5417189230-"), "{e}");
    rpc(&st, "documentos.emitir", venda.clone()).await;
    // sem registo no servidor, sincronizar não sai para a internet
    let r = rpc(&st, "licenca.sincronizar", Value::Null).await;
    assert_eq!((r["mudou"].as_bool(), r["estado"]["registada"].as_bool()), (Some(false), Some(false)), "{r}");
    assert_eq!(e["selo"], "SEM_SELO", "compilação de testes: sem selo do executável");

    // ---- selo dos dados da licença: mexer na tabela config à mão não dá mais dias ----
    let ler_cfg = |chave: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, String>("SELECT valor FROM config WHERE chave = ?").bind(chave).fetch_optional(&pool).await.unwrap() }
    };
    let contar = |detalhe: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM auditoria WHERE acao = 'LICENCA' AND detalhe LIKE ?").bind(detalhe).fetch_one(&pool).await.unwrap() }
    };
    assert!(ler_cfg("licenca.selo").await.unwrap().starts_with("S1."), "o selo é criado na primeira vez");
    assert_eq!(contar("Selo dos dados da licença criado.").await, 1);
    gravar("licenca.instalada_em", dia(100)).await; // «instalado daqui a 100 dias»
    let e = rpc(&st, "licenca.estado", Value::Null).await;
    assert_eq!((e["modo"].as_str(), e["dias"].as_i64()), (Some("EXPERIENCIA"), Some(30)), "vale o selo: {e}");
    assert_eq!(ler_cfg("licenca.instalada_em").await.unwrap(), dia(0), "e a data volta a ser a verdadeira");
    // apagar o selo e mudar a data: valem os registos da base (a empresa foi criada hoje)
    sqlx::query("DELETE FROM config WHERE chave = 'licenca.selo'").execute(&st.pool).await.unwrap();
    gravar("licenca.instalada_em", dia(100)).await;
    assert_eq!(rpc(&st, "licenca.estado", Value::Null).await["dias"].as_i64(), Some(30));
    assert_eq!(contar("%alterados fora do KanGest%").await, 1, "a alteração fica na auditoria");
    // um selo inventado também não serve
    let inventado = format!("S1.{}.AAAA", base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(format!("{}|{}T00:00:00", dia(100), dia(100))));
    gravar("licenca.selo", inventado).await;
    gravar("licenca.instalada_em", dia(100)).await;
    assert_eq!(rpc(&st, "licenca.estado", Value::Null).await["dias"].as_i64(), Some(30));
    // o selo lembra-se da última utilização: apagar o ultimo_visto não esconde um relógio atrasado
    gravar("licenca.selo", super::licenca::selo_teste(&dia(0), &format!("{}T10:00:00", dia(5)))).await;
    sqlx::query("DELETE FROM config WHERE chave = 'licenca.ultimo_visto'").execute(&st.pool).await.unwrap();
    let e = rpc(&st, "licenca.estado", Value::Null).await;
    assert_eq!(e["modo"], "RELOGIO", "{e}");
    assert!(rpc_err(&st, "documentos.emitir", venda.clone()).await.contains("data deste computador"));
    gravar("licenca.selo", super::licenca::selo_teste(&dia(0), &format!("{}T00:00:00", dia(0)))).await;
    assert_eq!(rpc(&st, "licenca.estado", Value::Null).await["modo"], "EXPERIENCIA");

    // fim da experiência: consulta-se, mas não se emite
    gravar("licenca.instalada_em", dia(-40)).await;
    let e = rpc(&st, "licenca.estado", Value::Null).await;
    assert_eq!((e["modo"].as_str(), e["pode_emitir"].as_bool()), (Some("EXPIRADA"), Some(false)), "{e}");
    assert!(rpc_err(&st, "documentos.emitir", venda.clone()).await.contains("experiência terminou"));
    assert_eq!(rpc(&st, "documentos.listar", json!({})).await.as_array().unwrap().len(), 1, "o histórico continua a ver-se");

    // licenças recusadas: outro NIF, alterada, outro computador, já terminada
    assert!(rpc_err(&st, "licenca.activar", json!({ "chave": licenca("5000000000", 0, 365, json!({})) })).await.contains("NIF"));
    let boa = licenca("5417189230", 0, 365, json!({}));
    let mut alterada: Vec<char> = boa.chars().collect();
    alterada[20] = if alterada[20] == 'A' { 'B' } else { 'A' };
    assert!(rpc_err(&st, "licenca.activar", json!({ "chave": alterada.into_iter().collect::<String>() })).await.contains("não é válida"));
    assert!(rpc_err(&st, "licenca.activar", json!({ "chave": "isto não é uma licença" })).await.contains("KG1"));
    assert!(rpc_err(&st, "licenca.activar", json!({ "chave": licenca("5417189230", 0, 365, json!({ "maquina": "0000-0000-0000" })) })).await.contains("computador"));
    assert!(rpc_err(&st, "licenca.activar", json!({ "chave": licenca("5417189230", -400, -30, json!({})) })).await.contains("terminou"));

    // licença boa (com espaços e quebras de linha, como chega por WhatsApp): volta a facturar
    let colada = format!("  {}\n{}  ", &boa[..40], &boa[40..]);
    let r = rpc(&st, "licenca.activar", json!({ "chave": colada })).await;
    assert_eq!((r["estado"]["modo"].as_str(), r["estado"]["plano"].as_str(), r["estado"]["postos"].as_i64()), (Some("ACTIVA"), Some("COMERCIO"), Some(2)), "{r}");
    rpc(&st, "documentos.emitir", venda.clone()).await;

    // a licença limita os postos (2): o segundo cria-se, o terceiro não
    rpc(&st, "posto.guardar", json!({ "descricao": "Posto#2", "armazem_id": 1, "serie_prefixo": "P2" })).await;
    assert!(rpc_err(&st, "posto.guardar", json!({ "descricao": "Posto#3", "armazem_id": 1, "serie_prefixo": "P3" })).await.contains("permite 2 postos"));

    // o aviso do fim (o dono, 1/12: «notificar faltando 90 dias»): lembrete até 90 dias, aviso até 30, urgente até 7
    let e = rpc(&st, "licenca.estado", Value::Null).await;
    assert_eq!((e["nivel"].as_str(), e["marco"].as_i64(), e["aviso"].as_bool()), (Some("NENHUM"), None, Some(false)), "com um ano pela frente: {e}");
    for (fim, nivel, marco, aviso) in [(79, "LEMBRETE", 90, false), (45, "LEMBRETE", 60, false), (24, "AVISO", 30, true), (4, "URGENTE", 7, true)] {
        gravar("licenca.chave", licenca("5417189230", -300, fim, json!({}))).await;
        let e = rpc(&st, "licenca.estado", Value::Null).await;
        assert_eq!((e["nivel"].as_str(), e["marco"].as_i64(), e["aviso"].as_bool()), (Some(nivel), Some(marco), Some(aviso)), "{e}");
        assert!(e["mensagem"].as_str().unwrap().contains("Renove a tempo"), "{e}");
    }
    // a notificação do sistema: uma vez por marco, e outra vez no marco seguinte
    assert!(super::licenca::avisar_marco(&st).await.unwrap(), "o marco dos 7 dias avisa");
    assert!(!super::licenca::avisar_marco(&st).await.unwrap(), "e não repete");
    gravar("licenca.chave", licenca("5417189230", -300, 2, json!({}))).await;
    assert!(super::licenca::avisar_marco(&st).await.unwrap(), "o dos 3 dias avisa outra vez");

    // terminada há 5 dias, com 15 de tolerância: ainda factura, com aviso
    gravar("licenca.chave", licenca("5417189230", -365, -5, json!({}))).await;
    let e = rpc(&st, "licenca.estado", Value::Null).await;
    assert_eq!((e["modo"].as_str(), e["pode_emitir"].as_bool(), e["aviso"].as_bool(), e["dias"].as_i64()), (Some("TOLERANCIA"), Some(true), Some(true), Some(11)), "{e}");
    assert_eq!((e["nivel"].as_str(), e["marco"].as_i64()), (Some("URGENTE"), Some(15)), "{e}");
    assert!(super::licenca::avisar_marco(&st).await.unwrap(), "a tolerância avisa outra vez, mesmo no marco dos 15 já passado");
    rpc(&st, "documentos.emitir", venda.clone()).await;

    // experiência emitida pelo servidor (plano EXPERIENCIA): mostra-se como experiência, sem limite de postos
    gravar("licenca.chave", licenca("5417189230", 0, 9, json!({ "plano": "EXPERIENCIA", "postos": 0, "tolerancia": 0 }))).await;
    let e = rpc(&st, "licenca.estado", Value::Null).await;
    assert_eq!((e["modo"].as_str(), e["dias"].as_i64(), e["pode_emitir"].as_bool()), (Some("EXPERIENCIA"), Some(10), Some(true)), "{e}");
    gravar("licenca.chave", licenca("5417189230", -30, -1, json!({ "plano": "EXPERIENCIA", "postos": 0, "tolerancia": 0 }))).await;
    assert!(rpc_err(&st, "documentos.emitir", venda.clone()).await.contains("experiência terminou"));

    // passada a tolerância: modo de consulta
    gravar("licenca.chave", licenca("5417189230", -365, -20, json!({}))).await;
    assert!(rpc_err(&st, "documentos.emitir", venda.clone()).await.contains("assinatura terminou"));

    // relógio atrasado (a última utilização foi «daqui a 5 dias»): não factura até acertar a data
    gravar("licenca.chave", boa.clone()).await;
    gravar("licenca.ultimo_visto", format!("{}T10:00:00", dia(5))).await;
    let e = rpc(&st, "licenca.estado", Value::Null).await;
    assert_eq!(e["modo"], "RELOGIO", "{e}");
    assert!(rpc_err(&st, "documentos.emitir", venda.clone()).await.contains("data deste computador"));
    gravar("licenca.ultimo_visto", format!("{}T00:00:00", dia(0))).await;
    assert_eq!(rpc(&st, "licenca.estado", Value::Null).await["modo"], "ACTIVA");
}

/// Serve uma base já existente (ex.: a criada por `importar_ficheiro_real`) na porta 7799, como o
/// `servidor_demo`, para ver e imprimir os dados reais no browser:
///   KANGEST_PASTA=/tmp/x cargo test --offline servidor_base -- --ignored --nocapture
#[tokio::test]
#[ignore]
async fn servidor_base() {
    let Ok(pasta) = std::env::var("KANGEST_PASTA") else { return };
    let pasta = std::path::PathBuf::from(pasta);
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    let arc = std::sync::Arc::new(st);
    crate::rede::registar_estado(arc.clone());
    let cfg = crate::rede::Config { modo: "servidor".into(), porta: 7799, servidor: String::new(), chave: "auditoria123".into(), sal: String::new(), web: true };
    crate::rede::iniciar_servidor(arc.clone(), &cfg).expect("servidor");
    let cliente = crate::rede::Config { modo: "cliente".into(), servidor: "127.0.0.1:7799".into(), ..cfg.clone() };
    crate::rede::pedir_com_token(&cliente, "auditoria", "auth.login", json!({ "login": "admin", "senha": "1234" }), 1, "Auditoria").expect("entrar");
    eprintln!("SERVIDOR-BASE-PRONTO porta 7799");
    tokio::time::sleep(std::time::Duration::from_secs(3 * 3600)).await;
}

/// Importa um ficheiro real do ExportarKIGEST para uma base à parte e grava o resultado em JSON:
///   KANGEST_FICHEIRO=…/KIGEST-exportacao-….kigest KANGEST_PASTA=/tmp/x cargo test --offline importar_ficheiro_real -- --ignored --nocapture
/// Na pasta ficam `kigest.db` (a base importada) e `resultado.json` (análise, importação, conferência, síntese).
#[tokio::test]
#[ignore]
async fn importar_ficheiro_real() {
    let Ok(ficheiro) = std::env::var("KANGEST_FICHEIRO") else { return };
    let pasta = std::path::PathBuf::from(std::env::var("KANGEST_PASTA").expect("KANGEST_PASTA"));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Empresa", "nif": "5000000000" }, "admin": { "nome": "Administrador", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;

    let analise = rpc(&st, "importar.analisarFicheiro", json!({ "caminho": ficheiro })).await;
    let simulacao = rpc(&st, "importar.executarFicheiro", json!({ "caminho": ficheiro, "opcoes": { "simular": true } })).await;
    let importacao = rpc(&st, "importar.executarFicheiro", json!({ "caminho": ficheiro, "opcoes": {} })).await;
    // segunda passagem: não pode duplicar nada
    let repeticao = rpc(&st, "importar.executarFicheiro", json!({ "caminho": ficheiro, "opcoes": {} })).await;

    let mut anos = serde_json::Map::new();
    let lista_anos = rpc(&st, "relatorios.sintese", json!({ "ano": db::hoje()[..4].parse::<i64>().unwrap() })).await["anos"].clone();
    for a in lista_anos.as_array().cloned().unwrap_or_default() {
        let ano = a.as_i64().unwrap();
        anos.insert(ano.to_string(), rpc(&st, "relatorios.sintese", json!({ "ano": ano })).await);
    }
    let resultado = json!({
        "analise": analise,
        "simulacao": simulacao,
        "importacao": importacao,
        "repeticao": repeticao,
        "sintese": anos,
        "empresa": rpc(&st, "empresa.obter", Value::Null).await,
        "utilizadores": rpc(&st, "utilizadores.listar", Value::Null).await,
    });
    std::fs::write(pasta.join("resultado.json"), serde_json::to_string_pretty(&resultado).unwrap()).unwrap();
    eprintln!("IMPORTACAO-REAL-CONCLUIDA {}", pasta.display());
}

#[tokio::test]
async fn importacao_por_ficheiro() {
    use super::importar::{Ficheiro, Fonte};
    let pasta = std::env::temp_dir().join(format!("kigest-teste-ficheiro-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja Nova", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;

    let logo: Vec<u8> = [&[0x89u8, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A][..], &[7u8; 40][..]].concat();
    let objectos: Vec<(&str, &str, &[&str], Vec<Value>)> = vec![
        ("tbzconfigCompany", "TABELA", &["NomeCompany", "NIF", "Endereco", "Logo", "SenhaEmail"], vec![json!(["Loja \"Kiala\" & Filhos\nLda", "5001112229", "Rua Ngola Kiluanje, n.º 5 — Luanda", { "b64": B64.encode(&logo) }, null])]),
        ("tbzconfigTaxasIva", "TABELA", &["Id", "Taxa", "Descricao"], vec![json!([1, 14.0, "IVA 14%"]), json!([2, 0.0, "Isento"])]),
        ("tbzconfigArmazem", "TABELA", &["IdArmazem", "NomeArmazem"], vec![json!([1, "Principal"])]),
        (
            "tbArtigos",
            "TABELA",
            &["IdArtigo", "Referencia", "Descricao", "CoBar", "IdTaxa", "Preco1", "Custo", "ControloStock"],
            vec![json!([10, "ARROZ", "Arroz Tio Lucas 5 kg", "6001234500012", 1, 4500.0, 3200.5, true]), json!([11, "FEIJAO", "Feijão manteiga 1 kg", null, 1, 1250, 900, false])],
        ),
        ("tbArtigosStock", "TABELA", &["IdArtigo", "IdArmazem", "QtdExistente", "CustoMedio"], vec![json!([10, 1, 12.5, 3200.5]), json!([11, 1, 40, 900])]),
        // há bases do KIGEST com códigos de cliente em texto
        (
            "tbClientes",
            "TABELA",
            &["IdCliente", "Nome", "NIF", "DataRegisto"],
            vec![
                json!([1, "Consumidor Final", "999999999", "2019-07-29 00:00:00"]),
                json!([7, "Mercado do Kinaxixi", "5401234567", "2024-01-31 10:15:00"]),
                json!(["Filial centro", "Associação do Centro", "999999999", "2025-03-01 09:00:00"]),
                json!(["000001234", "Cooperativa Leste", "5000001234", "2025-03-02 09:00:00"]),
                // só zeros, com comprimentos diferentes: são dois clientes
                json!(["0000000", "Cliente A", "999999999", "2025-03-03 09:00:00"]),
                json!(["0000000000", "Cliente B", "999999999", "2025-03-04 09:00:00"]),
            ],
        ),
        ("vsFornecedores", "VISTA", &["IdFornecedor", "Nome", "NIF"], vec![json!([3, "Grossista Huambo", "5409876543"])]),
        ("tbzconfigTiposDocumentos", "TABELA", &["Id", "Descricao", "Abreviatura"], vec![json!([1, "Fatura", "FT"])]),
        (
            "tbDocumentosCabessalho",
            "TABELA",
            &["RefDocumento", "IdTipoDocumento", "DataEmissao", "IdEntidade", "Nome", "NIF", "ValTotal", "ValTaxa", "ValLiquido", "Hash", "AssinaturaCurta", "EstadoDocumento", "EstadoDocsTotal"],
            // EstadoDocumento vale «A» em todos (como na base real); anulado é EstadoDocsTotal ≠ 0
            vec![
                json!(["FT 2026/31", 1, "2026-10-02", 7, "Mercado do Kinaxixi", "5401234567", 51300.0, 6300.0, 45000.0, "HASHFICHEIRO", "AbCd", "A", 0]),
                json!(["FT fatura/1", 1, "2025-09-15", "Filial centro", "Associação do Centro", "999999999", 196000.0, 0.0, 196000.0, "H2", "Ef", "A", 0]),
                json!(["FT fatura/2", 1, "2025-09-16", "000001234", "Cooperativa Leste", "5000001234", 1000.0, 0.0, 1000.0, "H3", "Gh", "A", 1]),
            ],
        ),
        (
            "tbDocumentosDetalhe",
            "TABELA",
            &["RefDocumento", "IdArtigo", "Referencia", "ArtigoDescricao", "Qtd", "ValorUnit", "Taxaporcento", "ValorLiquido", "ValorTaxa", "ValorTotal"],
            vec![json!(["FT 2026/31", 10, "ARROZ", "Arroz Tio Lucas 5 kg", 10, 4500.0, 14, 45000.0, 6300.0, 51300.0])],
        ),
        ("tbContasCorrente", "TABELA", &["Documento", "ValorFalta"], vec![json!(["FT 2026/31", 21300.0]), json!(["FT fatura/1", 196000.0])]),
        ("tbLogAcessos", "TABELA", &["Id", "Utilizador", "Data"], vec![json!([1, "sa", "2026-11-01 08:00:00"])]),
    ];
    let erros = [("vsSAFT_REC_Cabecalho", "Invalid object name 'tbReciboCabessalho'.")];
    let ficheiro = pasta.join("KIGEST-exportacao-20261112-0930.kigest");
    escrever_kigest(&ficheiro, true, &objectos, &erros, true);

    // leitura directa: tipos de valores, nomes sem distinção de maiúsculas, vistas e erros de exportação
    let mut f = Ficheiro::abrir(&ficheiro).expect("abrir .kigest");
    assert!(f.completo);
    assert_eq!((f.origem.as_str(), f.computador.as_str()), ("DESKTOP-G26LDJM/KigestGC", "DESKTOP-G26LDJM"));
    assert_eq!(f.erros.len(), 1);
    assert_eq!(f.tabelas().await.unwrap().iter().find(|(n, _)| n == "tbArtigos").unwrap().1, 2);
    let artigos = f.ler("TBARTIGOS").await.unwrap();
    assert_eq!(artigos.len(), 2);
    assert!(matches!(artigos[0]["idartigo"], Val::I(10)));
    assert!(matches!(artigos[0]["preco1"], Val::F(p) if p == 4500.0));
    assert!(matches!(artigos[0]["controlostock"], Val::I(1)));
    assert!(matches!(artigos[1]["cobar"], Val::Null));
    let emp = f.ler("tbzconfigCompany").await.unwrap();
    assert!(matches!(&emp[0]["logo"], Val::B(b) if *b == logo));
    assert!(matches!(&emp[0]["nomecompany"], Val::S(n) if n == "Loja \"Kiala\" & Filhos\nLda"));
    assert!(f.ler("tbQueNaoExiste").await.unwrap().is_empty());
    drop(f);

    // a lista de ficheiros encontra-o na pasta de exportação
    let lista = rpc(&st, "importar.ficheiros", Value::Null).await;
    assert!(lista.as_array().unwrap().iter().any(|x| x["nome"] == "KIGEST-exportacao-20261112-0930.kigest"), "{lista}");

    // análise
    let caminho = ficheiro.display().to_string();
    let a = rpc(&st, "importar.analisarFicheiro", json!({ "caminho": caminho })).await;
    assert_eq!(a["ficheiro"]["completo"], true);
    assert_eq!(a["ficheiro"]["erros"].as_array().unwrap().len(), 1);
    assert!(a["reconhecidas"].as_array().unwrap().iter().any(|x| x["conjunto"] == "fornecedores" && x["tabela"] == "vsFornecedores" && x["registos"] == 1));
    assert!(a["nao_importadas"].as_array().unwrap().iter().any(|x| x["tabela"] == "tbLogAcessos"), "{a}");

    // simulação e importação
    let sim = rpc(&st, "importar.executarFicheiro", json!({ "caminho": caminho, "opcoes": { "simular": true } })).await;
    assert_eq!(sim["simulacao"], true);
    assert_eq!(rpc(&st, "artigos.listar", json!({ "q": "Arroz" })).await.as_array().unwrap().len(), 0, "a simulação não grava");
    let r = rpc(&st, "importar.executarFicheiro", json!({ "caminho": caminho, "opcoes": {} })).await;
    assert!(r["origem"].as_str().unwrap().contains("DESKTOP-G26LDJM/KigestGC (ficheiro KIGEST-exportacao-20261112-0930.kigest)"));
    assert!(r["avisos"].as_array().unwrap().iter().any(|x| x.as_str().unwrap().contains("Tabela não exportada pelo KIGEST: vsSAFT_REC_Cabecalho")));
    let emp = rpc(&st, "empresa.obter", Value::Null).await;
    assert!(emp["nome"].as_str().unwrap().starts_with("Loja \"Kiala\" & Filhos"));
    assert!(emp["logo"].as_str().unwrap_or("").starts_with("data:image/png;base64,"));
    let arroz = rpc(&st, "artigos.codigo", json!({ "codigo": "6001234500012" })).await;
    assert_eq!(arroz["preco1"], 450000);
    assert_eq!(arroz["stock"].as_f64().unwrap(), 12.5);
    let mercado = rpc(&st, "entidades.listar", json!({ "tipo": "C", "q": "Kinaxixi" })).await[0].clone();
    assert_eq!(mercado["saldo"], 2130000);
    assert_eq!(rpc(&st, "entidades.listar", json!({ "tipo": "F", "q": "Grossista" })).await.as_array().unwrap().len(), 1);
    let ft = rpc(&st, "documentos.listar", json!({ "q": "FT 2026/31" })).await[0].clone();
    assert_eq!(ft["hash_controlo"], "AbCd");
    // o histórico entra nos relatórios: por mês e no relatório síntese (ano e ano anterior)
    let por_mes = rpc(&st, "relatorios.vendas", json!({ "de": "2026-01-01", "ate": "2026-12-31", "agrupar": "mes" })).await;
    assert!(por_mes.as_array().unwrap().iter().any(|l| l["chave"] == "2026-10" && l["total"] == 5130000), "{por_mes}");
    let sintese = rpc(&st, "relatorios.sintese", json!({ "ano": 2026 })).await;
    assert_eq!(sintese["meses"][9]["atual"], 5130000);
    assert_eq!(sintese["meses"][9]["anterior"], Value::Null);
    // todo o histórico importado (FT 2026/31 + FT fatura/1 de 2025); a FT fatura/2 anulada não conta
    assert_eq!(sintese["historico_kigest"], 24730000);
    assert!(sintese["anos"].as_array().unwrap().contains(&json!(2026)));
    assert_eq!(rpc(&st, "relatorios.sintese", json!({ "ano": 2027 })).await["meses"][9]["anterior"], 5130000);
    let conf = r["conferencia"].as_array().unwrap();
    let item = |n: &str| conf.iter().find(|c| c["item"] == n).cloned().unwrap();
    assert_eq!((item("Documentos")["kigest"].as_i64(), item("Documentos")["kigest_novo"].as_i64()), (Some(3), Some(3)));
    assert_eq!((item("Clientes")["kigest"].as_i64(), item("Clientes")["kigest_novo"].as_i64()), (Some(6), Some(6)));
    let divida = item("Valores em dívida (conta corrente)");
    assert_eq!((divida["kigest"].as_i64(), divida["kigest_novo"].as_i64()), (Some(21730000), Some(21730000)), "{divida}");
    // código de cliente em texto: o documento fica no cliente certo, não normal, com a dívida
    let centro = rpc(&st, "documentos.listar", json!({ "q": "FT fatura/1" })).await[0].clone();
    assert_eq!((centro["entidade_nome"].as_str(), centro["estado"].as_str(), centro["valor_pendente"].as_i64()), (Some("Associação do Centro"), Some("N"), Some(19600000)), "{centro}");
    let leste = rpc(&st, "documentos.listar", json!({ "q": "FT fatura/2" })).await[0].clone();
    assert_eq!((leste["entidade_nome"].as_str(), leste["estado"].as_str()), (Some("Cooperativa Leste"), Some("A")), "{leste}");
    assert_eq!(item("Quantidade total em stock")["kigest"].as_f64(), Some(52.5));
    assert_eq!(item("Quantidade total em stock")["kigest_novo"].as_f64(), Some(52.5));

    // ControloStock = falso no KIGEST: as vendas abatem na mesma o stock, só se deixa vender sem stock
    let feijao: (i64, i64) = sqlx::query_as("SELECT controla_stock, permite_negativo FROM artigos WHERE referencia = 'FEIJAO'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(feijao, (1, 1));
    let arroz: (i64, i64) = sqlx::query_as("SELECT controla_stock, permite_negativo FROM artigos WHERE referencia = 'ARROZ'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(arroz, (1, 0));

    // importação feita com uma versão antiga (tudo anulado, sem descontos, stock não controlado): repetir corrige
    sqlx::query("UPDATE documentos SET estado = 'A', valor_pendente = 0, entidade_id = 1 WHERE importado = 1").execute(&st.pool).await.unwrap();
    sqlx::query("UPDATE artigos SET controla_stock = 0, permite_negativo = 0 WHERE id_origem IS NOT NULL").execute(&st.pool).await.unwrap();
    let r2 = rpc(&st, "importar.executarFicheiro", json!({ "caminho": caminho, "opcoes": {} })).await;
    let corrigidos = r2["contagens"].as_array().unwrap().iter().find(|c| c["conjunto"] == "Documentos já importados corrigidos").cloned();
    // as 3 voltam ao cliente certo; a FT 2026/31 e a FT fatura/1 deixam de estar anuladas (a FT fatura/2 é mesmo anulada)
    assert_eq!(corrigidos.map(|c| c["registos"].clone()), Some(json!(3)), "{r2}");
    let centro = rpc(&st, "documentos.listar", json!({ "q": "FT fatura/1" })).await[0].clone();
    assert_eq!((centro["entidade_nome"].as_str(), centro["estado"].as_str(), centro["valor_pendente"].as_i64()), (Some("Associação do Centro"), Some("N"), Some(19600000)), "{centro}");
    let feijao: (i64, i64) = sqlx::query_as("SELECT controla_stock, permite_negativo FROM artigos WHERE referencia = 'FEIJAO'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(feijao, (1, 1));

    // sem gzip também serve
    let simples = pasta.join("simples.kigest");
    escrever_kigest(&simples, false, &objectos, &[], true);
    assert_eq!(Ficheiro::abrir(&simples).unwrap().registos_total(), 23);

    // exportação interrompida: lê-se para análise mas não se importa
    let parcial = pasta.join("parcial.kigest");
    escrever_kigest(&parcial, true, &objectos[..3], &[], false);
    let a = rpc(&st, "importar.analisarFicheiro", json!({ "caminho": parcial.display().to_string() })).await;
    assert_eq!(a["ficheiro"]["completo"], false);
    assert!(rpc_err(&st, "importar.executarFicheiro", json!({ "caminho": parcial.display().to_string(), "opcoes": {} })).await.contains("incompleto"));

    // outro ficheiro qualquer
    let outro = pasta.join("notas.kigest");
    std::fs::write(&outro, "isto não é uma exportação\n").unwrap();
    assert!(rpc_err(&st, "importar.analisarFicheiro", json!({ "caminho": outro.display().to_string() })).await.contains("não é uma exportação"));
    assert!(rpc_err(&st, "importar.analisarFicheiro", json!({ "caminho": pasta.join("nao-existe.kigest").display().to_string() })).await.contains("não encontrado"));

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

// =====================================================================================
// Paridade com o KIGEST: promoções, reservas de encomendas, lista de preços e previsão de venda
// =====================================================================================
#[tokio::test]
async fn promocoes_reservas_e_listas() {
    let pasta = std::env::temp_dir().join(format!("kigest-teste-promo-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Livraria Teste", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let hoje = db::hoje();
    let ano: i32 = hoje[..4].parse().unwrap();

    // ---- promoção: desconto automático só dentro do período ----
    let livro = rpc(
        &st,
        "artigos.guardar",
        json!({ "descricao": "O Desejado de Todas as Nações", "taxa_iva_id": 1, "preco1": 1000000, "custo": 600000,
                "promo_desconto": 10, "promo_inicio": format!("{}-01-01", ano - 1), "promo_fim": format!("{}-12-31", ano + 1) }),
    )
    .await["id"]
        .as_i64()
        .unwrap();
    let futuro = rpc(
        &st,
        "artigos.guardar",
        json!({ "descricao": "Hinário Adventista", "taxa_iva_id": 1, "preco1": 500000, "custo": 300000,
                "promo_desconto": 20, "promo_inicio": format!("{}-01-01", ano + 1) }),
    )
    .await["id"]
        .as_i64()
        .unwrap();
    assert!(rpc_err(&st, "artigos.guardar", json!({ "descricao": "X", "taxa_iva_id": 1, "preco1": 1, "promo_desconto": 5, "promo_inicio": "2026-05-01", "promo_fim": "2026-04-01" })).await.contains("termina antes"));
    let a = rpc(&st, "artigos.obter", json!({ "id": livro })).await;
    assert_eq!(a["promo_atual"].as_f64(), Some(10.0));
    assert_eq!(rpc(&st, "artigos.obter", json!({ "id": futuro })).await["promo_atual"].as_f64(), Some(0.0));
    for (id, q) in [(livro, 20), (futuro, 10)] {
        rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": id, "quantidade": q, "preco_unitario": 600000 }] })).await;
    }
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Escola Adventista do Huambo", "nif": "5417000123" })).await["id"].as_i64().unwrap();
    // sem desconto indicado: aplica a promoção em vigor; o artigo com promoção futura vende ao preço normal
    let ft = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": livro, "quantidade": 1 }, { "artigo_id": futuro, "quantidade": 1 }] })).await;
    let linhas = ft["linhas"].as_array().unwrap().clone();
    let l_livro = linhas.iter().find(|l| l["artigo_id"] == livro).unwrap();
    assert_eq!(l_livro["desconto_pct"].as_f64(), Some(10.0));
    assert_eq!(l_livro["valor_liquido"], 900000);
    assert_eq!(linhas.iter().find(|l| l["artigo_id"] == futuro).unwrap()["desconto_pct"].as_f64(), Some(0.0));
    // operador sem permissão de desconto: a promoção passa sem PIN, acima dela não
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Caixa Huambo", "login": "caixa1", "perfil": "CAIXA", "senha": "caixa123", "mudar_senha": false, "permissoes": ["vendas.fatura"] })).await;
    rpc(&st, "auth.login", json!({ "login": "caixa1", "senha": "caixa123" })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": livro, "quantidade": 1, "desconto_pct": 10 }] })).await;
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": livro, "quantidade": 1, "desconto_pct": 15 }] })).await.contains("PIN"));
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": futuro, "quantidade": 1, "desconto_pct": 20 }] })).await.contains("PIN"));
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;

    // ---- reservas: encomenda de cliente por facturar e encomenda a fornecedor por receber ----
    let forn = rpc(&st, "entidades.guardar", json!({ "tipo": "F", "nome": "Publicadora Servir", "nif": "5410000777" })).await["id"].as_i64().unwrap();
    let ne = rpc(&st, "documentos.emitir", json!({ "tipo": "NE", "entidade_id": cli, "linhas": [{ "artigo_id": livro, "quantidade": 5 }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "VNE", "entidade_id": forn, "doc_externo": "ENC-77", "linhas": [{ "artigo_id": livro, "quantidade": 30, "preco_unitario": 600000 }] })).await;
    let linha_stock = |v: Value| v.as_array().unwrap().iter().find(|l| l["id"] == livro).cloned().unwrap();
    let s = linha_stock(rpc(&st, "stock.listar", json!({ "q": "Desejado" })).await);
    let existencia = s["quantidade"].as_f64().unwrap();
    assert_eq!(s["reservado"].as_f64(), Some(5.0));
    assert_eq!(s["encomendado"].as_f64(), Some(30.0));
    assert_eq!(s["disponivel"].as_f64(), Some(existencia - 5.0));
    // facturada a encomenda, a reserva desaparece
    rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "doc_origem_id": ne["documento"]["id"], "linhas": [{ "artigo_id": livro, "quantidade": 5 }] })).await;
    let s = linha_stock(rpc(&st, "stock.listar", json!({ "q": "Desejado" })).await);
    assert_eq!(s["reservado"].as_f64(), Some(0.0));
    assert_eq!(s["encomendado"].as_f64(), Some(30.0));

    // ---- lista de preços e previsão de venda ----
    let precos = rpc(&st, "relatorios.stock", json!({ "situacao": "precos" })).await;
    let p = precos.as_array().unwrap().iter().find(|l| l["descricao"] == "O Desejado de Todas as Nações").unwrap().clone();
    assert_eq!(p["pvp1"], 1140000, "PVP com IVA de 14%");
    assert_eq!(p["promo_atual"].as_f64(), Some(10.0));
    let prev = rpc(&st, "relatorios.stock", json!({ "situacao": "previsao" })).await;
    let p = prev.as_array().unwrap().iter().find(|l| l["descricao"] == "O Desejado de Todas as Nações").unwrap().clone();
    let q = p["quantidade"].as_f64().unwrap();
    assert_eq!(p["valor_venda"].as_i64(), Some((q * 1000000.0).round() as i64));
    assert_eq!(p["lucro"].as_i64(), Some(p["valor_venda"].as_i64().unwrap() - p["valor_custo"].as_i64().unwrap()));
    let exist = rpc(&st, "relatorios.stock", json!({ "situacao": "existencias" })).await;
    let e = exist.as_array().unwrap().iter().find(|l| l["descricao"] == "O Desejado de Todas as Nações").unwrap().clone();
    assert_eq!(e["quantidade"].as_f64(), Some(q));
    assert!(exist.as_array().unwrap().iter().any(|l| l["descricao"] == "Hinário Adventista"));

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

// =====================================================================================
// Utilizadores, perfis de acesso e autenticação
// =====================================================================================
#[tokio::test]
async fn utilizadores_permissoes_autenticacao() {
    let pasta = std::env::temp_dir().join(format!("kigest-teste-auth-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Livraria Teste", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "admin123" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "admin123" })).await;

    // ---- política de segurança (a pública não exige sessão) ----
    rpc(&st, "seguranca.guardar", json!({ "senha_min": 8, "tentativas": 3, "bloqueio_min": 15, "inatividade_min": 10, "login_pin": true })).await;
    let pub_ = rpc(&st, "seguranca.politica", Value::Null).await;
    assert_eq!((pub_["login_pin"].as_bool(), pub_["inatividade_min"].as_i64()), (Some(true), Some(10)));

    // ---- perfil próprio «Armazém» ----
    let arm = rpc(&st, "perfis.guardar", json!({ "descricao": "Armazém", "nivel": 1, "permissoes": ["stock.entrada", "stock.saida", "artigos.editar"] })).await;
    assert_eq!(arm["codigo"], "ARMAZEM");
    assert!(rpc_err(&st, "perfis.guardar", json!({ "descricao": "x", "nivel": 1, "permissoes": ["nao.existe"] })).await.contains("desconhecida"));
    let perfis = rpc(&st, "perfis.listar", Value::Null).await;
    assert!(perfis.as_array().unwrap().iter().any(|p| p["codigo"] == "ARMAZEM" && p["permissoes"].as_array().unwrap().len() == 3));
    assert!(perfis.as_array().unwrap().iter().any(|p| p["codigo"] == "GESTOR" && !p["permissoes"].as_array().unwrap().contains(&json!("sistema.importar"))));

    // ---- utilizador novo: senha conforme a política, PIN único, senha provisória ----
    assert!(rpc_err(&st, "utilizadores.guardar", json!({ "nome": "Ana", "login": "ana", "perfil": "ARMAZEM", "senha": "curta" })).await.contains("8 caracteres"));
    assert!(rpc_err(&st, "utilizadores.guardar", json!({ "nome": "Ana", "login": "ana", "perfil": "INEXISTENTE", "senha": "armazem01" })).await.contains("Perfil"));
    let ana = rpc(&st, "utilizadores.guardar", json!({ "nome": "Ana Armazém", "login": "ana", "perfil": "ARMAZEM", "senha": "armazem01", "pin": "567800" })).await["id"].as_i64().unwrap();
    assert!(rpc_err(&st, "utilizadores.guardar", json!({ "nome": "Rui", "login": "rui", "perfil": "CAIXA", "senha": "caixa0001", "pin": "567800" })).await.contains("PIN"));
    assert!(rpc_err(&st, "utilizadores.guardar", json!({ "nome": "Outra Ana", "login": "ANA", "perfil": "CAIXA", "senha": "caixa0001" })).await.contains("Já existe"));
    // o último administrador não perde o acesso
    assert!(rpc_err(&st, "utilizadores.guardar", json!({ "id": 1, "nome": "Admin", "login": "admin", "perfil": "CAIXA" })).await.contains("único administrador"));
    // perfis em uso e de origem não se eliminam
    assert!(rpc_err(&st, "perfis.eliminar", json!({ "codigo": "ARMAZEM" })).await.contains("usam este perfil"));
    assert!(rpc_err(&st, "perfis.eliminar", json!({ "codigo": "GESTOR" })).await.contains("origem"));

    // ---- primeiro acesso: tem de mudar a senha provisória antes de tudo ----
    let s = rpc(&st, "auth.login", json!({ "login": "ana", "senha": "armazem01" })).await;
    assert_eq!(s["mudar_senha"], true);
    assert_eq!(s["nivel"], 1);
    assert!(rpc_err(&st, "artigos.listar", json!({ "q": "" })).await.contains("senha provisória"));
    assert!(rpc_err(&st, "auth.alterarSenha", json!({ "atual": "armazem01", "nova": "curta" })).await.contains("8 caracteres"));
    assert!(rpc_err(&st, "auth.alterarSenha", json!({ "atual": "armazem01", "nova": "armazem01" })).await.contains("diferente"));
    let s = rpc(&st, "auth.alterarSenha", json!({ "atual": "armazem01", "nova": "Livros#2026" })).await;
    assert_eq!(s["mudar_senha"], false);
    // agora trabalha, só com as permissões do perfil
    rpc(&st, "artigos.listar", json!({ "q": "" })).await;
    let livro = {
        rpc(&st, "auth.login", json!({ "login": "admin", "senha": "admin123" })).await;
        let id = rpc(&st, "artigos.guardar", json!({ "descricao": "Bíblia de Estudo", "taxa_iva_id": 1, "preco1": 1500000 })).await["id"].as_i64().unwrap();
        rpc(&st, "auth.login", json!({ "login": "ana", "senha": "Livros#2026" })).await;
        id
    };
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": livro, "quantidade": 10, "preco_unitario": 900000 }] })).await;
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": 1, "linhas": [{ "artigo_id": livro, "quantidade": 1 }] })).await.to_lowercase().contains("permiss"));
    assert!(rpc_err(&st, "importar.ficheiros", Value::Null).await.to_lowercase().contains("permiss"));

    // ---- sessão bloqueada: só se retoma com a senha ou o PIN do próprio ----
    let b = rpc(&st, "auth.bloquear", Value::Null).await;
    assert_eq!(b["bloqueada"], true);
    assert!(rpc_err(&st, "artigos.listar", json!({ "q": "" })).await.contains("bloqueada"));
    assert!(rpc_err(&st, "auth.desbloquear", json!({ "pin": "000000" })).await.contains("incorrectos"));
    let r = rpc(&st, "auth.desbloquear", json!({ "pin": "567800" })).await;
    assert_eq!(r["bloqueada"], false);
    rpc(&st, "artigos.listar", json!({ "q": "" })).await;
    rpc(&st, "auth.logout", Value::Null).await;

    // ---- tentativas falhadas: à 3.ª a conta bloqueia, mesmo com a senha certa ----
    assert!(rpc_err(&st, "auth.login", json!({ "login": "ana", "senha": "errada1" })).await.contains("Resta(m) 2"));
    assert!(rpc_err(&st, "auth.login", json!({ "login": "ana", "senha": "errada2" })).await.contains("Resta(m) 1"));
    assert!(rpc_err(&st, "auth.login", json!({ "login": "ana", "senha": "errada3" })).await.contains("Conta bloqueada"));
    assert!(rpc_err(&st, "auth.login", json!({ "login": "ana", "senha": "Livros#2026" })).await.contains("bloqueada"));
    assert!(rpc_err(&st, "auth.login", json!({ "login": "ninguem", "senha": "x" })).await.contains("incorrectos"));
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "admin123" })).await;
    let lista = rpc(&st, "utilizadores.listar", Value::Null).await;
    let a = lista.as_array().unwrap().iter().find(|u| u["login"] == "ana").unwrap().clone();
    assert!(a["bloqueado_ate"].is_string());
    assert_eq!(a["perfil_descricao"], "Armazém");
    rpc(&st, "utilizadores.desbloquear", json!({ "id": ana })).await;

    // ---- entrada por PIN ----
    assert!(rpc_err(&st, "auth.loginPin", json!({ "pin": "999999" })).await.contains("PIN incorrecto"));
    let p = rpc(&st, "auth.loginPin", json!({ "pin": "567800" })).await;
    assert_eq!(p["login"], "ana");
    // os PIN novos têm 6 dígitos (o dono, 1/12): quem grava é o administrador
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "admin123" })).await;
    assert!(rpc_err(&st, "utilizadores.guardar", json!({ "id": ana, "nome": "Ana Armazém", "login": "ana", "perfil": "ARMAZEM", "pin": "1234" })).await.contains("6 dígitos"));
    // e a ana volta a entrar pelo PIN (a sessão guardada no posto passa a ser a dela)
    assert_eq!(rpc(&st, "auth.loginPin", json!({ "pin": "567800" })).await["login"], "ana");

    // ---- a sessão guardada neste posto (o dono, 1/12): quem não sai retoma só com o PIN; quem sai, com a senha ----
    // a ana entrou pelo PIN e o KanGest fechou sem «Sair» (a sessão em memória perde-se; a deste posto fica)
    st.definir_sessao(None);
    let l = rpc(&st, "auth.lembrada", Value::Null).await;
    assert_eq!((l["login"].as_str(), l["tem_pin"].as_bool()), (Some("ana"), Some(true)), "{l}");
    assert!(rpc_err(&st, "auth.retomar", json!({ "pin": "999999" })).await.contains("incorrect"));
    let r = rpc(&st, "auth.retomar", json!({ "pin": "567800" })).await;
    assert_eq!(r["login"], "ana");
    assert!(rpc(&st, "auth.lembrada", Value::Null).await.is_null(), "com a sessão aberta, não há nada a retomar");
    // também com a senha
    st.definir_sessao(None);
    assert_eq!(rpc(&st, "auth.retomar", json!({ "senha": "Livros#2026" })).await["login"], "ana");
    // «Sair»: a sessão guardada esquece-se e volta a entrada completa
    rpc(&st, "auth.logout", Value::Null).await;
    assert!(rpc(&st, "auth.lembrada", Value::Null).await.is_null());
    assert!(rpc_err(&st, "auth.retomar", json!({ "pin": "567800" })).await.contains("utilizador e a senha"));
    // «Entrar com outra conta» esquece-a também
    rpc(&st, "auth.loginPin", json!({ "pin": "567800" })).await;
    st.definir_sessao(None);
    rpc(&st, "auth.esquecer", Value::Null).await;
    assert!(rpc(&st, "auth.lembrada", Value::Null).await.is_null());

    // ---- senha redefinida pelo administrador: provisória outra vez ----
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "admin123" })).await;
    let nova = rpc(&st, "utilizadores.redefinirSenha", json!({ "id": ana })).await;
    let provisoria = nova["senha"].as_str().unwrap().to_string();
    assert!(provisoria.len() >= 8);
    let s = rpc(&st, "auth.login", json!({ "login": "ana", "senha": provisoria })).await;
    assert_eq!(s["mudar_senha"], true);

    // ---- permissões de um perfil de origem alteradas chegam aos seus utilizadores ----
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "admin123" })).await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Gestor", "login": "gestor", "perfil": "GESTOR", "senha": "gestor2026", "mudar_senha": false })).await;
    rpc(&st, "perfis.guardar", json!({ "codigo": "GESTOR", "descricao": "Gestor", "nivel": 2, "permissoes": ["relatorios.ver", "clientes"] })).await;
    let g = rpc(&st, "auth.login", json!({ "login": "gestor", "senha": "gestor2026" })).await;
    assert_eq!(g["permissoes"], json!(["relatorios.ver", "clientes"]));
    assert_eq!(g["nivel"], 2);

    // ---- registo de acessos e auditoria ----
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "admin123" })).await;
    let hoje = db::hoje();
    let acessos = rpc(&st, "acessos.listar", json!({ "de": hoje, "ate": hoje })).await;
    let eventos: Vec<&str> = acessos.as_array().unwrap().iter().map(|a| a["evento"].as_str().unwrap()).collect();
    for e in ["LOGIN", "LOGOUT", "FALHA", "BLOQUEIO", "DESBLOQUEIO", "SENHA", "SESSAO_BLOQUEADA", "SESSAO_RETOMADA", "SENHA_REDEFINIDA"] {
        assert!(eventos.contains(&e), "falta {e} em {eventos:?}");
    }
    let falhas = rpc(&st, "acessos.listar", json!({ "de": hoje, "ate": hoje, "evento": "FALHA", "utilizador_id": ana })).await;
    assert!(falhas.as_array().unwrap().len() >= 4);
    let auditoria = rpc(&st, "auditoria.listar", json!({ "de": hoje, "ate": hoje })).await;
    assert!(auditoria.as_array().unwrap().iter().any(|a| a["acao"] == "PERFIL"));
    assert!(auditoria.as_array().unwrap().iter().any(|a| a["acao"] == "UTILIZADOR"));
    // um gestor não vê o registo de acessos
    rpc(&st, "auth.login", json!({ "login": "gestor", "senha": "gestor2026" })).await;
    assert!(rpc_err(&st, "acessos.listar", json!({ "de": hoje, "ate": hoje })).await.to_lowercase().contains("permiss"));

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// O KanGest a falar com o servidor de licenças a correr no Node (servidor-licencas/teste/servidor-local.mjs):
///   KANGEST_CHAVE_SERVIDOR=~/.kangest-licencas/servidor/privada.pem ADMIN_TOKEN=<t> node teste/servidor-local.mjs 8787
///   KANGEST_LICENCAS_URL=http://127.0.0.1:8787 KANGEST_ADMIN_TOKEN=<t> cargo test --lib licencas_servidor_local -- --ignored
#[tokio::test]
#[ignore]
async fn licencas_servidor_local() {
    use crate::http;
    let url = std::env::var("KANGEST_LICENCAS_URL").expect("KANGEST_LICENCAS_URL");
    let token = std::env::var("KANGEST_ADMIN_TOKEN").expect("KANGEST_ADMIN_TOKEN");
    let admin = |caminho: &str, corpo: Option<Value>| {
        let (url, token, caminho) = (url.clone(), token.clone(), caminho.to_string());
        async move {
            tokio::task::spawn_blocking(move || {
                let dados = corpo.map(|c| serde_json::to_vec(&c).unwrap());
                let r = http::pedido(
                    if dados.is_some() { "POST" } else { "GET" },
                    &format!("{url}/admin/api/{caminho}"),
                    &[("Authorization", format!("Bearer {token}")), ("Content-Type", "application/json".into())],
                    dados.as_deref(),
                    std::time::Duration::from_secs(20),
                )
                .unwrap();
                serde_json::from_slice::<Value>(&r.corpo).unwrap()
            })
            .await
            .unwrap()
        }
    };

    let pasta = std::env::temp_dir().join(format!("kigest-teste-licenca-servidor-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Empresa Exemplo, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;

    // registo: pede o código e confirma-o
    assert!(rpc_err(&st, "licenca.registar", json!({ "email": "sem-arroba" })).await.contains("email"));
    let r = rpc(&st, "licenca.registar", json!({ "email": "Geral@Exemplo.ao", "telefone": "923000000" })).await;
    assert_eq!(r["enviado"].as_bool(), Some(false), "{r}");
    let maquina = super::licenca::id_maquina();
    let resumo = admin("resumo", None).await;
    let codigo = resumo["codigos"].as_array().unwrap().iter().find(|c| c["maquina"] == maquina.as_str()).expect("pedido no painel")["codigo_aberto"].as_str().unwrap().to_string();
    assert!(rpc_err(&st, "licenca.confirmar", json!({ "codigo": if codigo == "000000" { "111111" } else { "000000" } })).await.contains("Código errado"));
    let r = rpc(&st, "licenca.confirmar", json!({ "codigo": codigo })).await;
    let e = &r["estado"];
    assert_eq!((e["modo"].as_str(), e["plano"].as_str(), e["registada"].as_bool(), e["dias"].as_i64()), (Some("EXPERIENCIA"), Some("EXPERIENCIA"), Some(true), Some(30)), "{r}");
    assert!(e["licenca_id"].as_str().unwrap().starts_with("LIC-"));
    assert_eq!(e["email_registo"].as_str(), Some("geral@exemplo.ao"));

    // pagamento no painel: a licença nova chega ao sincronizar
    let pg = admin("pagamento", Some(json!({ "nif": "5000000000", "plano": "COMERCIO", "meses": 12, "valor": 0, "metodo": "TRANSFERENCIA" }))).await;
    assert_eq!(pg["ok"].as_bool(), Some(true), "{pg}");
    let r = rpc(&st, "licenca.sincronizar", Value::Null).await;
    assert_eq!(r["mudou"].as_bool(), Some(false), "acabou de sincronizar: espera");
    let r = rpc(&st, "licenca.sincronizar", json!({ "forcar": true })).await;
    let e = &r["estado"];
    assert_eq!((r["mudou"].as_bool(), e["modo"].as_str(), e["plano"].as_str(), e["postos"].as_i64(), e["fim"].as_str()), (Some(true), Some("ACTIVA"), Some("COMERCIO"), Some(3), pg["pago_ate"].as_str()), "{r}");
    assert!(e["mensagem"].as_str().unwrap().contains("Comércio"), "{e}");

    // sem mudanças no servidor: nada muda
    let r = rpc(&st, "licenca.sincronizar", json!({ "forcar": true })).await;
    assert_eq!(r["mudou"].as_bool(), Some(false), "{r}");

    // computador bloqueado no painel: a sincronização explica, a licença que já tem continua
    admin("maquina", Some(json!({ "nif": "5000000000", "maquina": maquina, "bloqueada": true }))).await;
    assert!(rpc_err(&st, "licenca.sincronizar", json!({ "forcar": true })).await.contains("bloqueado"));
    assert_eq!(rpc(&st, "licenca.estado", Value::Null).await["modo"].as_str(), Some("ACTIVA"));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Base temporária com a empresa criada e o administrador com sessão iniciada.
/// Fecha o pool só quando todas as ligações estão fechadas de facto. O `close()` do sqlx pode acabar antes de a
/// última ligação usada voltar ao pool (isso faz-se numa tarefa à parte), e essa ligação, ao fechar, faria o
/// checkpoint do WAL antigo para dentro do ficheiro já trocado. No programa o restauro aplica-se no arranque,
/// antes de abrir a base, por isso só os testes precisam disto.
async fn fechar_de_vez(pool: &sqlx::SqlitePool) {
    let espera = std::time::Duration::from_millis(10);
    for _ in 0..500 {
        if pool.num_idle() == pool.size() as usize {
            break;
        }
        tokio::time::sleep(espera).await;
    }
    pool.close().await;
    for _ in 0..500 {
        if pool.size() == 0 {
            break;
        }
        tokio::time::sleep(espera).await;
    }
    assert_eq!(pool.size(), 0, "ficaram ligações abertas à base");
}

async fn base_com_admin(nome: &str) -> (AppState, std::path::PathBuf) {
    let pasta = std::env::temp_dir().join(format!("kigest-{nome}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.expect("posto 1");
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja Teste, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    (st, pasta)
}

#[tokio::test]
async fn notas_de_credito_limitadas_a_origem() {
    let (st, pasta) = base_com_admin("nc-limites").await;
    let arroz = rpc(&st, "artigos.guardar", json!({ "descricao": "Arroz", "taxa_iva_id": 1, "preco1": 100000, "custo": 50000 })).await["id"].as_i64().unwrap();
    let oleo = rpc(&st, "artigos.guardar", json!({ "descricao": "Óleo", "taxa_iva_id": 1, "preco1": 500000, "custo": 50000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": arroz, "quantidade": 20, "preco_unitario": 50000 }, { "artigo_id": oleo, "quantidade": 20, "preco_unitario": 50000 }] })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let fr = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": arroz, "quantidade": 3 }], "pagamentos": [{ "modo": "NU", "valor": 342000 }] })).await;
    let fr_id = fr["documento"]["id"].as_i64().unwrap();
    // o preço mudou depois da venda: a nota usa o preço da factura
    rpc(&st, "artigos.guardar", json!({ "id": arroz, "descricao": "Arroz", "taxa_iva_id": 1, "preco1": 900000, "custo": 50000 })).await;
    let nc = |q: f64, artigo: i64| json!({ "tipo": "NC", "entidade_id": 1, "doc_origem_id": fr_id, "motivo": "Devolução de mercadoria", "linhas": [{ "artigo_id": artigo, "quantidade": q }] });

    // mais do que o facturado, ou um artigo que não estava na factura: recusado
    assert!(rpc_err(&st, "documentos.emitir", nc(5.0, arroz)).await.contains("só pode creditar 3"));
    assert!(rpc_err(&st, "documentos.emitir", nc(1.0, oleo)).await.contains("não consta do documento de origem"));
    // preço acima do facturado: o valor excede o que falta creditar
    let caro = json!({ "tipo": "NC", "entidade_id": 1, "doc_origem_id": fr_id, "motivo": "Devolução de mercadoria", "linhas": [{ "artigo_id": arroz, "quantidade": 1, "preco_unitario": 400000 }] });
    assert!(rpc_err(&st, "documentos.emitir", caro).await.contains("excede"));

    // duas notas parciais que somam a factura; a terceira já não cabe
    let n1 = rpc(&st, "documentos.emitir", nc(2.0, arroz)).await;
    assert_eq!(n1["documento"]["total"], 228000, "preço da factura (1 000,00 + IVA), não o preço novo");
    let disp = rpc(&st, "documentos.creditavel", json!({ "id": fr_id })).await;
    assert_eq!(disp["artigos"][0]["disponivel"].as_f64(), Some(1.0));
    assert_eq!(disp["disponivel"], 114000);
    let n2 = rpc(&st, "documentos.emitir", nc(1.0, arroz)).await;
    assert!(rpc_err(&st, "documentos.emitir", nc(1.0, arroz)).await.contains("só pode creditar 0"));
    // a devolução em dinheiro nunca passa do que a venda recebeu
    let cx = rpc(&st, "caixa.estado", Value::Null).await;
    assert_eq!(cx["saidas"], 342000);
    assert_eq!(cx["numerario_esperado"], 0);
    // a nota que devolveu dinheiro não se anula (regra que já existia)
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": n2["documento"]["id"], "motivo": "Nota emitida por engano" })).await.contains("movimentado"));

    // factura a crédito: anular a nota liberta a quantidade
    let cli = rpc(&st, "entidades.guardar", json!({ "tipo": "C", "nome": "Cliente Lda", "nif": "5417000000" })).await["id"].as_i64().unwrap();
    let ft = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": oleo, "quantidade": 2 }] })).await;
    let ft_id = ft["documento"]["id"].as_i64().unwrap();
    let nc_ft = |q: f64| json!({ "tipo": "NC", "entidade_id": cli, "doc_origem_id": ft_id, "motivo": "Devolução de mercadoria", "linhas": [{ "artigo_id": oleo, "quantidade": q }] });
    let n3 = rpc(&st, "documentos.emitir", nc_ft(2.0)).await;
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": ft_id })).await["documento"]["valor_pendente"], 0);
    assert!(rpc_err(&st, "documentos.emitir", nc_ft(1.0)).await.contains("só pode creditar 0"));
    rpc(&st, "documentos.anular", json!({ "id": n3["documento"]["id"], "motivo": "Nota emitida por engano" })).await;
    assert_eq!(rpc(&st, "documentos.creditavel", json!({ "id": ft_id })).await["artigos"][0]["disponivel"].as_f64(), Some(2.0));
    rpc(&st, "documentos.emitir", nc_ft(1.0)).await;

    // compras: a V/Nota de crédito segue as mesmas regras
    let forn = rpc(&st, "entidades.guardar", json!({ "tipo": "F", "nome": "Fornecedor SA", "nif": "5410000000" })).await["id"].as_i64().unwrap();
    let fc = rpc(&st, "documentos.emitir", json!({ "tipo": "FC", "entidade_id": forn, "doc_externo": "FT A/1", "linhas": [{ "artigo_id": oleo, "quantidade": 4, "preco_unitario": 60000 }] })).await;
    let vnc = |q: f64| json!({ "tipo": "VNC", "entidade_id": forn, "doc_externo": "NC 9", "motivo": "Devolução ao fornecedor", "doc_origem_id": fc["documento"]["id"], "linhas": [{ "artigo_id": oleo, "quantidade": q }] });
    assert!(rpc_err(&st, "documentos.emitir", vnc(5.0)).await.contains("só pode creditar 4"));
    let v = rpc(&st, "documentos.emitir", vnc(4.0)).await;
    assert_eq!(v["documento"]["total"], 273600, "4 × 600,00 + IVA, ao custo da factura do fornecedor");
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn integridade_da_cadeia_e_proteccao() {
    let (st, pasta) = base_com_admin("integridade").await;
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Arroz", "taxa_iva_id": 1, "preco1": 100000, "custo": 50000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": art, "quantidade": 20, "preco_unitario": 50000 }] })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let mut ids = Vec::new();
    for q in [1, 2, 3] {
        let d = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": q }], "pagamentos": [{ "modo": "NU", "valor": 114000 * q }] })).await;
        ids.push(d["documento"]["id"].as_i64().unwrap());
    }
    let v = rpc(&st, "agt.verificarIntegridade", Value::Null).await;
    assert_eq!(v["ok"], true, "{v}");
    assert!(v["verificados"].as_i64().unwrap() >= 3);
    assert_eq!(v["protecao"]["ativa"], true);

    // os dados fiscais de um documento assinado não se alteram nem se apagam
    let e = sqlx::query("UPDATE documentos SET total = 1 WHERE id = ?").bind(ids[0]).execute(&st.pool).await.unwrap_err().to_string();
    assert!(e.contains("Documento assinado"), "{e}");
    assert!(sqlx::query("DELETE FROM documentos WHERE id = ?").bind(ids[2]).execute(&st.pool).await.is_err());
    assert!(sqlx::query("UPDATE documento_linhas SET quantidade = 9 WHERE documento_id = ?").bind(ids[1]).execute(&st.pool).await.is_err());
    assert!(sqlx::query("DELETE FROM documento_pagamentos WHERE documento_id = ?").bind(ids[1]).execute(&st.pool).await.is_err());
    assert!(sqlx::query("UPDATE series SET ultimo_numero = 1 WHERE tipo_codigo = 'FR'").execute(&st.pool).await.is_err());
    assert!(sqlx::query("DELETE FROM series WHERE tipo_codigo = 'FR'").execute(&st.pool).await.is_err());
    // o que a aplicação muda depois de emitir continua a funcionar (anulação, conta corrente)
    rpc(&st, "documentos.anular", json!({ "id": ids[2], "motivo": "Venda registada por engano" })).await;
    assert!(sqlx::query("UPDATE documentos SET estado = 'N' WHERE id = ?").bind(ids[2]).execute(&st.pool).await.is_err(), "anulado não volta a valer");
    assert_eq!(rpc(&st, "agt.verificarIntegridade", Value::Null).await["ok"], true, "anular não quebra a cadeia");

    // quem desligar a protecção e mexer no total é apanhado pela verificação
    sqlx::query("DROP TRIGGER trg_doc_assinado_upd").execute(&st.pool).await.unwrap();
    sqlx::query("UPDATE documentos SET total = 1000 WHERE id = ?").bind(ids[1]).execute(&st.pool).await.unwrap();
    let v = rpc(&st, "agt.verificarIntegridade", Value::Null).await;
    assert_eq!(v["ok"], false);
    assert_eq!(v["protecao"]["em_falta"][0], "trg_doc_assinado_upd");
    let fr = v["series"].as_array().unwrap().iter().find(|s| s["tipo"] == "FR").unwrap().clone();
    let problemas: Vec<String> = fr["erros"].as_array().unwrap().iter().map(|e| format!("{}: {}", e["documento"], e["problema"])).collect();
    assert!(problemas.iter().any(|p| p.contains("/2") && p.contains("assinatura não confere")), "{problemas:?}");
    assert!(problemas.iter().any(|p| p.contains("/2") && p.contains("totais")), "{problemas:?}");

    // trocar de chave não estraga a verificação dos documentos antigos (só em desenvolvimento se carrega uma chave)
    if crate::produtor::chave_agt().unwrap().is_some() {
        let _ = std::fs::remove_dir_all(&pasta);
        return;
    }
    let (st2, pasta2) = base_com_admin("integridade-chave").await;
    let a2 = rpc(&st2, "artigos.guardar", json!({ "descricao": "Serviço", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    rpc(&st2, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    rpc(&st2, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a2, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    let nova = {
        use rsa::pkcs8::{EncodePrivateKey, LineEnding};
        rsa::RsaPrivateKey::new(&mut rand::thread_rng(), 1024).unwrap().to_pkcs8_pem(LineEnding::LF).unwrap().to_string()
    };
    rpc(&st2, "agt.importarChave", json!({ "pem": nova })).await;
    rpc(&st2, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a2, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    let v2 = rpc(&st2, "agt.verificarIntegridade", Value::Null).await;
    assert_eq!(v2["ok"], true, "{v2}");
    assert_eq!(v2["chaves"], 2);
    let _ = std::fs::remove_dir_all(&pasta);
    let _ = std::fs::remove_dir_all(&pasta2);
}

#[tokio::test]
async fn chave_do_produtor_sai_da_base_de_dados() {
    // simula a passagem de uma instalação de desenvolvimento para a versão oficial
    if crate::produtor::chave_agt().unwrap().is_some() {
        return;
    }
    let (st, pasta) = base_com_admin("chave-produtor").await;
    let a = rpc(&st, "artigos.guardar", json!({ "descricao": "Serviço", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let fr = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    assert_eq!(fr["documento"]["hash_versao"], "0", "sem certificado: HashControl 0");
    let antes = agt::chave(&st.pool).await.unwrap();
    // o que a versão oficial faz no arranque: a chave privada que estava na base sai, fica a pública
    let produtor = rsa::RsaPrivateKey::new(&mut rand::thread_rng(), 1024).unwrap();
    agt::retirar_chave_da_base(&st.pool, &produtor).await.unwrap();
    let privada: Option<String> = sqlx::query_scalar("SELECT valor FROM config WHERE chave = ?").bind(agt::CHAVE_CONFIG).fetch_optional(&st.pool).await.unwrap();
    assert!(privada.is_none(), "a chave privada já não está na base de dados");
    let arquivadas: Vec<(String, String)> = sqlx::query_as("SELECT chave_publica, origem FROM agt_chaves").fetch_all(&st.pool).await.unwrap();
    assert_eq!(arquivadas.len(), 1);
    assert_eq!(arquivadas[0], (agt::chave_publica_pem(&antes).unwrap(), "DESENVOLVIMENTO".to_string()));
    // os documentos já assinados continuam verificáveis pela chave pública arquivada
    let v = rpc(&st, "agt.verificarIntegridade", Value::Null).await;
    assert_eq!(v["series"][0]["total_erros"], 0, "{v}");
    // com certificado configurado, os documentos novos levam a versão da chave
    rpc(&st, "agt.guardarCertificado", json!({ "certificado": "123" })).await;
    let fr2 = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    assert_eq!(fr2["documento"]["hash_versao"], "1");
    let info = rpc(&st, "agt.info", Value::Null).await;
    assert_eq!((info["chave_origem"].as_str(), info["certificado"].as_str()), (Some("DESENVOLVIMENTO"), Some("123")));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Só faz alguma coisa numa compilação com a chave do produtor embutida (KANGEST_AGT_CHAVE), como no CI.
#[tokio::test]
async fn chave_embutida_quando_existe() {
    let Some(produtor) = crate::produtor::chave_agt().unwrap() else { return };
    let (st, pasta) = base_com_admin("chave-embutida").await;
    let a = rpc(&st, "artigos.guardar", json!({ "descricao": "Serviço", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    let privada: Option<String> = sqlx::query_scalar("SELECT valor FROM config WHERE chave = ?").bind(agt::CHAVE_CONFIG).fetch_optional(&st.pool).await.unwrap();
    assert!(privada.is_none(), "com a chave do produtor, nenhuma chave privada fica na base de dados");
    let info = rpc(&st, "agt.info", Value::Null).await;
    assert_eq!(info["chave_origem"], "PRODUTOR");
    assert_eq!(info["chave_publica"].as_str().unwrap(), agt::chave_publica_pem(produtor).unwrap());
    assert!(rpc_err(&st, "agt.importarChave", json!({ "pem": "x" })).await.contains("já traz a chave"));
    assert_eq!(rpc(&st, "agt.verificarIntegridade", Value::Null).await["ok"], true);
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn segredos_cifrados_na_configuracao() {
    let (st, pasta) = base_com_admin("segredos").await;
    let pem = {
        use rsa::pkcs8::{EncodePrivateKey, LineEnding};
        rsa::RsaPrivateKey::new(&mut rand::thread_rng(), 2048).unwrap().to_pkcs8_pem(LineEnding::LF).unwrap().to_string()
    };
    rpc(&st, "fe.guardar", json!({ "ativo": false, "ambiente": "HML", "utilizador": "produtor", "senha": "senha-secreta", "numero_validacao": "C_1",
        "estabelecimento": "SEDE", "chave_contribuinte": pem })).await;
    let bruto = |k: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, String>("SELECT valor FROM config WHERE chave = ?").bind(k).fetch_one(&pool).await.unwrap() }
    };
    for k in ["fe.senha", "fe.chave_contribuinte"] {
        let v = bruto(k).await;
        assert!(v.starts_with("kgs1:") && !v.contains("BEGIN") && !v.contains("senha-secreta"), "{k} fica cifrado: {v}");
    }
    // o programa continua a ler os valores
    let estado = rpc(&st, "fe.estado", Value::Null).await;
    assert_eq!((estado["senha"].as_bool(), estado["chave_contribuinte"].as_bool()), (Some(true), Some(true)));
    // segredos gravados em texto por versões anteriores são cifrados no arranque
    sqlx::query("UPDATE config SET valor = 'antiga' WHERE chave = 'fe.senha'").execute(&st.pool).await.unwrap();
    assert_eq!(crate::segredos::cifrar_existentes(&st.pool).await.unwrap(), 1);
    assert!(bruto("fe.senha").await.starts_with("kgs1:"));
    assert_eq!(crate::segredos::ler(&st.pool, "fe.senha").await.unwrap().as_deref(), Some("antiga"));
    // a chave de desenvolvimento também fica cifrada
    if crate::produtor::chave_agt().unwrap().is_none() {
        assert!(bruto("agt.chave_privada").await.starts_with("kgs1:"));
    }
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn actualizacao_conferida_antes_de_instalar() {
    let (st, pasta) = base_com_admin("actualizacao").await;
    let origem = pasta.join("origem");
    std::fs::create_dir_all(&origem).unwrap();
    let plat = rpc(&st, "atualizacao.estado", Value::Null).await["plataforma"].as_str().unwrap().to_string();
    let pacote = b"instalador de teste";
    std::fs::write(origem.join("KanGest_9.9.9.bin"), pacote).unwrap();
    let manifesto = json!({ "versao": "9.9.9", "data": "2026-12-01", "notas": "teste",
        "pacotes": { plat: { "ficheiro": "KanGest_9.9.9.bin", "sha256": crate::services::atualizacao::sha256_hex(pacote) } } });
    std::fs::write(origem.join("kangest-atualizacao.json"), manifesto.to_string()).unwrap();
    // a origem do KanGest oficial (releases do GitHub) passa à da edição; a da edição vem no estado para o botão
    rpc(&st, "atualizacao.guardar", json!({ "fonte": "https://github.com/fernandotunas6-bot/KanGest/releases/latest/download" })).await;
    let e = rpc(&st, "atualizacao.estado", Value::Null).await;
    assert_eq!(e["fonte_efectiva"], crate::services::atualizacao::ORIGEM_OFICIAL);
    assert_eq!(e["origem_oficial"], crate::services::atualizacao::ORIGEM_OFICIAL);
    rpc(&st, "atualizacao.guardar", json!({ "fonte": origem.display().to_string() })).await;
    assert_eq!(rpc(&st, "atualizacao.estado", Value::Null).await["fonte_efectiva"], origem.display().to_string());
    let d = rpc(&st, "atualizacao.descarregar", Value::Null).await;
    let ficheiro = d["ficheiro"].as_str().unwrap().to_string();
    // trocado depois de descarregado: não se abre
    std::fs::write(&ficheiro, b"outro programa").unwrap();
    assert!(rpc_err(&st, "atualizacao.instalar", json!({ "ficheiro": ficheiro })).await.contains("alterado"));
    // o «Actualizar agora» (a faixa do topo) confere o mesmo antes de fechar o KanGest
    assert!(rpc_err(&st, "atualizacao.agora", json!({ "ficheiro": ficheiro })).await.contains("alterado"));
    // sem chave embutida (desenvolvimento) a assinatura continua opcional; com ela é obrigatória
    if crate::produtor::chave_actualizacoes().is_some() {
        assert_eq!(rpc(&st, "atualizacao.estado", Value::Null).await["chave_embutida"], true);
    }
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn copias_externas_cifradas_e_restauro() {
    let (st, pasta) = base_com_admin("copias").await;
    let pen = pasta.join("pen");
    std::fs::create_dir_all(&pen).unwrap();
    rpc(&st, "artigos.guardar", json!({ "descricao": "Antes da cópia", "taxa_iva_id": 1, "preco1": 100000 })).await;
    // pasta externa inexistente é recusada; a pen, aceite, com cópias cifradas
    assert!(rpc_err(&st, "sistema.copiasGuardar", json!({ "intervalo_horas": 4, "manter": 5, "pasta_externa": pasta.join("nao-existe").display().to_string() })).await.contains("não existe"));
    assert!(rpc_err(&st, "sistema.copiasGuardar", json!({ "intervalo_horas": 4, "manter": 5, "pasta_externa": pen.display().to_string(), "cifrar_externa": true })).await.contains("senha"));
    rpc(&st, "sistema.copiasGuardar", json!({ "intervalo_horas": 2, "manter": 5, "pasta_externa": pen.display().to_string(), "cifrar_externa": true, "senha": "senha-da-pen-123" })).await;
    let c = rpc(&st, "sistema.copiaAgora", Value::Null).await;
    let externa = c["externa"].as_str().expect("cópia na pen").to_string();
    assert!(externa.ends_with(".kgc"));
    let bytes = std::fs::read(&externa).unwrap();
    assert!(bytes.starts_with(b"KGCOPIA1") && !bytes.windows(15).any(|w| w == b"Antes da c\xc3\xb3pia"), "a cópia da pen está cifrada");
    let lista = rpc(&st, "sistema.copias", Value::Null).await;
    assert_eq!(lista["externas"].as_array().unwrap().len(), 1);
    assert_eq!(lista["copias"][0]["verificada"], true);
    assert!(lista["estado"]["erro_externa"].is_null());

    // depois da cópia entra outro artigo; restaurar a cópia da pen (com a senha) volta ao estado anterior
    rpc(&st, "artigos.guardar", json!({ "descricao": "Depois da cópia", "taxa_iva_id": 1, "preco1": 100000 })).await;
    assert!(rpc_err(&st, "sistema.restaurar", json!({ "ficheiro": externa, "senha": "errada-errada" })).await.contains("Senha errada"));
    let r = rpc(&st, "sistema.restaurar", json!({ "ficheiro": externa, "senha": "senha-da-pen-123" })).await;
    assert_eq!(r["reiniciar"], true);
    assert!(std::path::Path::new(r["copia_da_base_atual"].as_str().unwrap()).exists(), "a base actual fica guardada antes do restauro");
    // o que o arranque faz: fecha a base, troca o ficheiro e volta a abrir
    fechar_de_vez(&st.pool).await;
    assert!(super::sistema::aplicar_restauro_pendente(&pasta).unwrap().is_some());
    let pool = db::abrir(&pasta.join("kigest.db")).await.unwrap();
    let nomes: Vec<String> = sqlx::query_scalar("SELECT descricao FROM artigos ORDER BY id").fetch_all(&pool).await.unwrap();
    assert!(nomes.contains(&"Antes da cópia".to_string()) && !nomes.contains(&"Depois da cópia".to_string()), "{nomes:?}");
    pool.close().await;

    // um ficheiro que não é uma cópia do KanGest é recusado
    let (st2, pasta2) = base_com_admin("copias-2").await;
    let lixo = pasta2.join("lixo.db");
    std::fs::write(&lixo, b"nada de sqlite aqui").unwrap();
    let e = rpc_err(&st2, "sistema.restaurar", json!({ "ficheiro": lixo.display().to_string() })).await;
    assert!(e.contains("não é uma cópia de segurança"), "{e}");
    // o restauro inicial só existe enquanto o KanGest não está configurado
    assert!(rpc_err(&st2, "setup.restaurar", json!({ "ficheiro": externa })).await.contains("já está configurado"));

    // uma cópia feita por uma versão mais recente (com migrações que esta não conhece) não se restaura:
    // depois da troca, a base deixaria de abrir e o programa não arrancava
    let nova = pasta2.join("kangest-versao-nova.db");
    super::sistema::copiar(&st2.pool, &nova).await.unwrap();
    {
        // as cópias locais saem cifradas com a chave deste computador
        let o = db::com_chave(sqlx::sqlite::SqliteConnectOptions::new().filename(&nova), &crate::segredos::chave_base().unwrap());
        let p = sqlx::SqlitePool::connect_with(o).await.unwrap();
        sqlx::query("INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time) VALUES (999999, 'de uma versão futura', 1, x'00', 0)")
            .execute(&p)
            .await
            .unwrap();
        p.close().await;
    }
    assert!(db::abrir(&nova).await.is_err(), "esta versão não abre uma base com migrações que não conhece");
    let e = rpc_err(&st2, "sistema.restaurar", json!({ "ficheiro": nova.display().to_string() })).await;
    assert!(e.contains("versão mais recente"), "{e}");
    assert!(!pasta2.join("restaurar.json").exists(), "nada fica marcado para o arranque");
    let _ = std::fs::remove_dir_all(&pasta);
    let _ = std::fs::remove_dir_all(&pasta2);
}

/// Uma edição numa pasta de dados (a base aberta como no arranque), ainda por configurar.
async fn edicao_em(pasta: &std::path::Path) -> AppState {
    std::fs::create_dir_all(pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.to_path_buf();
    st.pasta_exportacao = pasta.to_path_buf();
    st.carregar_posto(1).await.expect("posto 1");
    st
}

/// Um KanGest oficial em `<raiz>/ao.kigest.app`, como no computador da loja: configurado (empresa, administrador, 2
/// artigos e uma entrada de stock), com a base cifrada pela chave que vem da chave mestra dele (`mestra`, no
/// kangest.chave) e os segredos cifrados com ela, um deles dentro da configuração em JSON da importação do KIGEST.
/// Leva também um segredo de outro computador (não abre), o posto 2 e uma rede em modo servidor (que não vem).
/// Devolve a pasta do oficial e quantos documentos tem.
async fn oficial_de_teste(raiz: &std::path::Path, mestra: &[u8; 32]) -> (std::path::PathBuf, i64) {
    let construir = raiz.join("a-construir");
    let st = edicao_em(&construir).await;
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja Oficial, Lda", "nif": "5000000001" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let arroz = rpc(&st, "artigos.guardar", json!({ "descricao": "Arroz 5kg", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    rpc(&st, "artigos.guardar", json!({ "descricao": "Óleo 1L", "taxa_iva_id": 1, "preco1": 80000 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": arroz, "quantidade": 10, "preco_unitario": 50000 }] })).await;
    sqlx::query("INSERT INTO postos (id, descricao) VALUES (2, 'Caixa 2')").execute(&st.pool).await.unwrap();
    crate::segredos::gravar(&st.pool, "fe.senha", "senha-da-fe").await.unwrap();
    // os segredos passam para a chave mestra do oficial
    let cifrados: Vec<(String, String)> = sqlx::query_as("SELECT chave, valor FROM config WHERE valor LIKE 'kgs1:%'").fetch_all(&st.pool).await.unwrap();
    for (chave, valor) in cifrados {
        let texto = crate::segredos::decifrar(&valor).unwrap();
        sqlx::query("UPDATE config SET valor = ? WHERE chave = ?").bind(crate::segredos::cifrar_com(mestra, &texto)).bind(chave).execute(&st.pool).await.unwrap();
    }
    sqlx::query("UPDATE utilizadores SET totp_segredo = ? WHERE login = 'admin'").bind(crate::segredos::cifrar_com(mestra, "JBSWY3DPEHPK3PXP")).execute(&st.pool).await.unwrap();
    let auto = json!({ "ativo": false, "senha_cifrada": crate::segredos::cifrar_com(mestra, "sa-123"), "conexao": { "servidor": "LOJA", "base": "KigestGC" } });
    for (chave, valor) in [("importar.automatico", auto.to_string()), ("email.senha", crate::segredos::cifrar_com(&[3u8; 32], "de outro computador"))] {
        sqlx::query("INSERT INTO config (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").bind(chave).bind(valor).execute(&st.pool).await.unwrap();
    }
    let docs: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM documentos").fetch_one(&st.pool).await.unwrap();
    fechar_de_vez(&st.pool).await;
    // a base passa da chave desta edição para a do oficial
    let oficial = raiz.join("ao.kigest.app");
    std::fs::create_dir_all(&oficial).unwrap();
    let chave_edicao = crate::segredos::chave_base().unwrap();
    db::recifrar(&construir.join("kigest.db"), Some(chave_edicao.as_str()), &oficial.join("kigest.db"), &crate::segredos::chave_base_de(mestra)).await.unwrap();
    std::fs::write(oficial.join("kangest.chave"), mestra).unwrap();
    std::fs::write(oficial.join("posto.json"), r#"{"posto_id":2}"#).unwrap();
    std::fs::write(oficial.join("rede.json"), r#"{"modo":"servidor","porta":7799}"#).unwrap();
    let _ = std::fs::remove_dir_all(&construir);
    (oficial, docs)
}

/// Os ficheiros de uma pasta e o conteúdo de cada um (para conferir que a pasta do oficial não mudou).
fn ficheiros_de(p: &std::path::Path) -> Vec<(String, Vec<u8>)> {
    let mut v: Vec<(String, Vec<u8>)> =
        std::fs::read_dir(p).unwrap().filter_map(|e| e.ok()).map(|e| (e.file_name().to_string_lossy().to_string(), std::fs::read(e.path()).unwrap_or_default())).collect();
    v.sort();
    v
}

/// O KanGest oficial deste computador trazido no primeiro arranque: a base copiada sem lhe tocar, passada para a chave
/// desta edição com as mesmas linhas, os segredos recifrados (também dentro de JSON), o posto dele, a linha
/// IMPORTAR_OFICIAL na auditoria e a troca feita no arranque seguinte.
#[tokio::test]
async fn oficial_trazido_no_primeiro_arranque() {
    let raiz = std::env::temp_dir().join(format!("kigest-oficial-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&raiz);
    let mestra = [0x4bu8; 32];
    let (oficial, docs) = oficial_de_teste(&raiz, &mestra).await;
    let antes = ficheiros_de(&oficial);
    let edicao = raiz.join("ao.livrariaadventista.kangest");
    let st = edicao_em(&edicao).await;
    let e = rpc(&st, "setup.estado", Value::Null).await;
    assert_eq!(e["oficial"]["pasta"], oficial.display().to_string());
    assert!(e["oficial"]["aviso"].as_str().unwrap().contains("não pode continuar a emitir"));

    let r = rpc(&st, "setup.importarOficial", Value::Null).await;
    assert_eq!(r["reiniciar"], true);
    assert_eq!(r["contagens"]["documentos"], docs);
    assert_eq!((r["contagens"]["artigos"].as_i64(), r["contagens"]["utilizadores"].as_i64()), (Some(2), Some(1)));
    assert!(r["segredos"]["recifrados"].as_u64().unwrap() >= 3, "{r}");
    assert_eq!(r["segredos"]["ilegiveis"], json!(["email.senha"]));
    assert_eq!(r["posto"], 2);
    assert!(r["copia_da_base_atual"].is_null(), "no primeiro arranque não há base a guardar");
    assert!(r["aviso"].as_str().unwrap().contains("AGT"));
    // o oficial ficou como estava, e não sobra nada da cópia
    assert_eq!(ficheiros_de(&oficial), antes, "nada se criou nem mudou na pasta do oficial");
    assert!(!edicao.join("importar-oficial").exists());
    assert!(!edicao.join("rede.json").exists(), "a rede do oficial não vem");

    // o arranque seguinte faz a troca, com o posto do oficial
    fechar_de_vez(&st.pool).await;
    let origem = super::sistema::aplicar_restauro_pendente(&edicao).unwrap().expect("troca marcada");
    assert!(origem.contains("KanGest oficial"), "{origem}");
    assert_eq!(crate::posto_local(&edicao), 2);
    let pool = db::abrir(&edicao.join("kigest.db")).await.unwrap();
    let empresa: String = sqlx::query_scalar("SELECT nome FROM empresa WHERE id = 1").fetch_one(&pool).await.unwrap();
    assert_eq!(empresa, "Loja Oficial, Lda");
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM documentos").fetch_one(&pool).await.unwrap();
    assert_eq!(n, docs);
    // os segredos abrem com a chave desta edição; o de outro computador volta a pedir-se
    assert_eq!(crate::segredos::ler(&pool, "fe.senha").await.unwrap().as_deref(), Some("senha-da-fe"));
    let totp: String = sqlx::query_scalar("SELECT totp_segredo FROM utilizadores WHERE login = 'admin'").fetch_one(&pool).await.unwrap();
    assert_eq!(crate::segredos::decifrar(&totp).unwrap(), "JBSWY3DPEHPK3PXP");
    let auto: String = sqlx::query_scalar("SELECT valor FROM config WHERE chave = 'importar.automatico'").fetch_one(&pool).await.unwrap();
    let auto: Value = serde_json::from_str(&auto).unwrap();
    assert_eq!(crate::segredos::decifrar(auto["senha_cifrada"].as_str().unwrap()).unwrap(), "sa-123");
    assert_eq!(auto["conexao"]["servidor"], "LOJA");
    assert!(crate::segredos::ler(&pool, "email.senha").await.is_err());
    // a linha da auditoria, selada com as outras
    let linha: String = sqlx::query_scalar("SELECT detalhe FROM auditoria WHERE acao = 'IMPORTAR_OFICIAL'").fetch_one(&pool).await.unwrap();
    assert!(linha.contains("no primeiro arranque") && linha.contains(&format!("{docs} documentos")) && linha.contains("email.senha"), "{linha}");
    assert_eq!(crate::auditoria::verificar(&pool).await.unwrap()["integra"], true);
    let mut st = AppState::new(pool);
    st.pasta_dados = edicao.clone();
    let e = rpc(&st, "setup.estado", Value::Null).await;
    assert_eq!((e["inicializado"].as_bool(), e["oficial"].is_null()), (Some(true), true));
    fechar_de_vez(&st.pool).await;
    let _ = std::fs::remove_dir_all(&raiz);
}

/// Em Configurações → Sistema, os dados do oficial só vêm para uma edição sem dados (e a base dela fica guardada
/// antes); com dados, não se substituem: recusa e explica o caminho à mão. Um oficial mais recente do que esta edição
/// (com migrações que ela não conhece, ou com outro conteúdo) é recusado sem marcar nada.
#[tokio::test]
async fn oficial_recusado_com_dados_ou_mais_recente() {
    let raiz = std::env::temp_dir().join(format!("kigest-oficial-recusas-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&raiz);
    let mestra = [0x2cu8; 32];
    let (oficial, _) = oficial_de_teste(&raiz, &mestra).await;
    // uma edição já configurada, ainda sem dados
    let edicao = raiz.join("edicao");
    let st = edicao_em(&edicao).await;
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Livraria Teste", "nif": "5000000002" }, "admin": { "nome": "Gestor", "login": "gestor", "senha": "1234" } })).await;
    assert!(rpc_err(&st, "setup.importarOficial", Value::Null).await.contains("já está configurado"));
    assert!(rpc_err(&st, "sistema.importarOficial", Value::Null).await.contains("Sessão"));
    rpc(&st, "auth.login", json!({ "login": "gestor", "senha": "1234" })).await;
    let e = rpc(&st, "sistema.oficial", Value::Null).await;
    assert_eq!(e["oficial"]["pasta"], oficial.display().to_string());
    assert_eq!(e["dados"], json!([]));
    let r = rpc(&st, "sistema.importarOficial", Value::Null).await;
    let copia = r["copia_da_base_atual"].as_str().expect("a base actual fica guardada antes").to_string();
    assert!(std::path::Path::new(&copia).is_file());
    assert!(edicao.join("restaurar.json").exists());
    let pendente = super::sistema::ficheiro_pendente(&edicao).unwrap();
    {
        let o = db::com_chave(sqlx::sqlite::SqliteConnectOptions::new().filename(&pendente).read_only(true), &crate::segredos::chave_base().unwrap());
        let p = sqlx::SqlitePool::connect_with(o).await.unwrap();
        let linha: String = sqlx::query_scalar("SELECT detalhe FROM auditoria WHERE acao = 'IMPORTAR_OFICIAL'").fetch_one(&p).await.unwrap();
        assert!(linha.contains("pedido por gestor"), "{linha}");
        p.close().await;
    }
    // a troca não se faz aqui: desmarca-se, para conferir as recusas
    std::fs::remove_file(edicao.join("restaurar.json")).unwrap();
    std::fs::remove_file(&pendente).unwrap();

    // com dados, recusa e explica o caminho à mão
    rpc(&st, "artigos.guardar", json!({ "descricao": "Livro da edição", "taxa_iva_id": 1, "preco1": 100000 })).await;
    assert_eq!(rpc(&st, "sistema.oficial", Value::Null).await["dados"], json!(["1 artigo"]));
    let erro = rpc_err(&st, "sistema.importarOficial", Value::Null).await;
    assert!(erro.contains("já tem dados (1 artigo)") && erro.contains("cópia exportada"), "{erro}");
    assert!(!edicao.join("restaurar.json").exists() && !pendente.exists(), "nada fica marcado");

    // um oficial mais recente: uma 0053 que não é a desta edição e uma 9001 que ela não tem
    {
        let o = db::com_chave(sqlx::sqlite::SqliteConnectOptions::new().filename(oficial.join("kigest.db")), &crate::segredos::chave_base_de(&mestra));
        let p = sqlx::SqlitePool::connect_with(o).await.unwrap();
        sqlx::query("UPDATE _sqlx_migrations SET checksum = x'00' WHERE version = 53").execute(&p).await.unwrap();
        sqlx::query("INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time) VALUES (9001, 'do oficial mais recente', 1, x'00', 0)")
            .execute(&p)
            .await
            .unwrap();
        p.close().await;
    }
    let nova = raiz.join("edicao-nova");
    let st2 = edicao_em(&nova).await;
    let erro = rpc_err(&st2, "setup.importarOficial", Value::Null).await;
    assert!(erro.contains("mais recente") && erro.contains("0053") && erro.contains("9001"), "{erro}");
    for f in ["restaurar.json", "importar-oficial", "copias/restauro-pendente.db"] {
        assert!(!nova.join(f).exists(), "{f} não devia ficar");
    }
    // e uma cópia dele restaurada à mão também é recusada (a base deixava de abrir e o programa não arrancava)
    let exportada = raiz.join("exportada-do-oficial.db");
    db::recifrar(&oficial.join("kigest.db"), Some(crate::segredos::chave_base_de(&mestra).as_str()), &exportada, &crate::segredos::chave_base().unwrap()).await.unwrap();
    let erro = rpc_err(&st2, "setup.restaurar", json!({ "ficheiro": exportada.display().to_string() })).await;
    assert!(erro.contains("0053 (diferente da desta versão)") && erro.contains("9001 (que esta versão não tem)"), "{erro}");
    assert!(!nova.join("restaurar.json").exists());
    let _ = std::fs::remove_dir_all(&raiz);
}

/// Dois postos a gravar ao mesmo tempo: a segunda gravação espera pela primeira em vez de falhar com
/// «database is locked» (as transacções de escrita começam com BEGIN IMMEDIATE).
#[tokio::test]
async fn gravacoes_simultaneas_esperam_pela_vez() {
    let (st, pasta) = base_com_admin("gravacoes-simultaneas").await;
    // outra ligação (outro posto) a meio de uma gravação, que só termina daqui a 300 ms
    let mut outra = crate::db::transacao(&st.pool).await.unwrap();
    sqlx::query("UPDATE empresa SET nome = nome WHERE id = 1").execute(&mut *outra).await.unwrap();
    let terminar = async {
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        outra.commit().await.unwrap();
    };
    let gravar = dispatch(&st, "artigos.guardar", json!({ "descricao": "Gravado à espera", "taxa_iva_id": 1, "preco1": 100000 }));
    let (r, _) = tokio::join!(gravar, terminar);
    assert!(r.is_ok(), "a gravação devia esperar pela outra: {:?}", r.err());
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM artigos WHERE descricao = 'Gravado à espera'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(n, 1);
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Base restaurada noutro computador (compilação de desenvolvimento): a chave cifrada não se lê,
/// gera-se outra e os documentos antigos continuam verificáveis.
#[tokio::test]
async fn chave_ilegivel_depois_de_restaurar() {
    if crate::produtor::chave_agt().unwrap().is_some() {
        return;
    }
    let (st, pasta) = base_com_admin("chave-ilegivel").await;
    let a = rpc(&st, "artigos.guardar", json!({ "descricao": "Serviço", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let venda = json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] });
    rpc(&st, "documentos.emitir", venda.clone()).await;
    // o que acontece com a chave mestra de outra máquina: o valor cifrado não abre
    sqlx::query("UPDATE config SET valor = 'kgs1:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' WHERE chave = ?").bind(agt::CHAVE_CONFIG).execute(&st.pool).await.unwrap();
    rpc(&st, "documentos.emitir", venda).await;
    let v = rpc(&st, "agt.verificarIntegridade", Value::Null).await;
    assert_eq!(v["ok"], true, "{v}");
    assert_eq!(v["chaves"], 2);
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn fecho_de_caixa_cego_por_notas_e_formas_de_pagamento() {
    let (st, pasta) = base_com_admin("fecho-cego").await;
    let a = rpc(&st, "artigos.guardar", json!({ "descricao": "Serviço", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    // o posto fecha às cegas; a operadora (perfil Caixa) não tem «ver totais»
    rpc(&st, "posto.guardar", json!({ "id": 1, "descricao": "Caixa 1", "armazem_id": 1, "opcoes": { "fecho_cego": true } })).await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Ana", "login": "ana", "senha": "ana12345", "perfil": "CAIXA", "mudar_senha": false })).await;
    rpc(&st, "auth.logout", Value::Null).await;
    rpc(&st, "auth.login", json!({ "login": "ana", "senha": "ana12345" })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 500000 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 200000 }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 2 }], "pagamentos": [{ "modo": "MB", "valor": 228000 }] })).await;
    let aberto = rpc(&st, "caixa.estado", Value::Null).await;
    assert_eq!(aberto["cego"], true);
    assert!(aberto["numerario_esperado"].is_null() && aberto["total_vendido"].is_null(), "às cegas: {aberto}");
    assert!(aberto["por_modo"].as_array().unwrap().iter().all(|m| m["total"].is_null()));

    // nota que não existe é recusada; a contagem por notas dá o total
    assert!(rpc_err(&st, "caixa.fechar", json!({ "contagem": { "3000": 1 } })).await.contains("3000"));
    // esperado em numerário: 5 000 + 1 140 = 6 140 Kz; contados 6 100 (faltam 40) e o talão do TPA certo
    let z = rpc(&st, "caixa.fechar", json!({ "contagem": { "5000": 1, "1000": 1, "100": 1 }, "contado_modos": { "MB": 228000 }, "observacoes": "Faltam 40 Kz" })).await;
    assert_eq!(z["sessao"]["numero_z"], 1);
    assert_eq!(z["sessao"]["valor_contado"], 610000);
    assert_eq!(z["sessao"]["contagem"]["5000"], 1);
    assert_eq!(z["numerario_esperado"], 614000, "depois de fechar, o relatório Z mostra tudo");
    let conf = |c: &str| z["conferencia"].as_array().unwrap().iter().find(|m| m["codigo"] == c).cloned().unwrap();
    assert_eq!((conf("NU")["diferenca"].as_i64(), conf("MB")["diferenca"].as_i64()), (Some(-4000), Some(0)));
    // o fecho seguinte do mesmo posto é o Z n.º 2
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let z2 = rpc(&st, "caixa.fechar", json!({ "valor_contado": 0 })).await;
    assert_eq!(z2["sessao"]["numero_z"], 2);
    // quem tem «ver totais» (o gestor/administrador) vê o esperado mesmo às cegas
    rpc(&st, "auth.logout", Value::Null).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 100 })).await;
    assert_eq!(rpc(&st, "caixa.estado", Value::Null).await["numerario_esperado"], 100);
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn nif_angolano_validado() {
    let (st, pasta) = base_com_admin("nif").await;
    // válidos: empresa (10 algarismos), BI (com espaços e minúsculas, normalizado) e estrangeiro com outro formato
    let a = rpc(&st, "entidades.guardar", json!({ "tipo": "C", "nome": "Empresa A", "nif": "5417 189 230" })).await;
    assert_eq!(rpc(&st, "entidades.obter", json!({ "id": a["id"] })).await["nif"], "5417189230");
    let b = rpc(&st, "entidades.guardar", json!({ "tipo": "C", "nome": "Maria", "nif": "001234567la041" })).await;
    assert_eq!(rpc(&st, "entidades.obter", json!({ "id": b["id"] })).await["nif"], "001234567LA041");
    rpc(&st, "entidades.guardar", json!({ "tipo": "F", "nome": "Fornecedor PT", "nif": "PT509999999", "pais": "PT" })).await;
    // inválidos em Angola
    for nif in ["12345", "54171892301", "ABC1234567", "001234567L4041"] {
        let e = rpc_err(&st, "entidades.guardar", json!({ "tipo": "C", "nome": "X", "nif": nif })).await;
        assert!(e.contains("NIF inválido"), "{nif}: {e}");
    }
    // uma ficha antiga com NIF mal escrito continua a gravar-se se o NIF não mudar
    sqlx::query("UPDATE entidades SET nif = '123' WHERE id = ?").bind(a["id"].as_i64().unwrap()).execute(&st.pool).await.unwrap();
    rpc(&st, "entidades.guardar", json!({ "id": a["id"], "tipo": "C", "nome": "Empresa A, Lda", "nif": "123" })).await;
    assert!(super::entidades::nif_angolano_valido("999999999"));
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn precos_com_iva_incluido() {
    let (st, pasta) = base_com_admin("iva-incluido").await;
    // PVP de prateleira: 1 000,00 Kz com IVA (14%)
    let a = rpc(&st, "artigos.guardar", json!({ "descricao": "Leite", "tipo": "S", "taxa_iva_id": 1, "preco1": 0, "pvp1": 100000 })).await["id"].as_i64().unwrap();
    let art = rpc(&st, "artigos.obter", json!({ "id": a })).await;
    assert_eq!((art["preco1"].as_i64(), art["pvp1"].as_i64()), (Some(87719), Some(100000)), "o preço sem IVA sai do PVP");
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let venda = |q: i64| json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": q }], "pagamentos": [{ "modo": "NU", "valor": 100000 * q }] });

    // sem a opção: o cálculo antigo (a partir do preço sem IVA) dá 2 999,99
    let antes = rpc(&st, "documentos.emitir", venda(3)).await;
    assert_eq!(antes["documento"]["total"], 299999);

    // com a opção: 3 × 1 000,00 = 3 000,00 e o IVA sai do total
    rpc(&st, "parametros.opcoesGuardar", json!({ "precos_com_iva": true })).await;
    assert_eq!(rpc(&st, "tabelas", Value::Null).await["precos_com_iva"], true);
    let fr = rpc(&st, "documentos.emitir", venda(3)).await;
    let d = &fr["documento"];
    assert_eq!((d["total"].as_i64(), d["total_iva"].as_i64(), d["total_liquido"].as_i64()), (Some(300000), Some(36842), Some(263158)));
    assert_eq!(fr["linhas"][0]["pvp_unitario"], 100000);
    assert_eq!(fr["documento"]["troco"], 0);

    // desconto de linha (10%) e desconto global em Kz, como o cliente os vê
    let com_desc = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 1, "desconto_pct": 10 }], "pagamentos": [{ "modo": "NU", "valor": 90000 }] })).await;
    assert_eq!(com_desc["documento"]["total"], 90000);
    let global = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "desconto_global_valor": 50000, "linhas": [{ "artigo_id": a, "quantidade": 3 }], "pagamentos": [{ "modo": "NU", "valor": 250000 }] })).await;
    assert_eq!(global["documento"]["total"], 250000, "3 000,00 − 500,00");

    // a nota de crédito parte do PVP da factura: 1 unidade da venda de 3 × 1 000,00 = 1 000,00
    let nc = rpc(&st, "documentos.emitir", json!({ "tipo": "NC", "entidade_id": 1, "doc_origem_id": d["id"], "motivo": "Devolução", "linhas": [{ "artigo_id": a, "quantidade": 1 }] })).await;
    assert_eq!(nc["documento"]["total"], 100000);
    // a cadeia e os totais continuam coerentes
    assert_eq!(rpc(&st, "agt.verificarIntegridade", Value::Null).await["ok"], true);
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn codigos_de_barras_embalagens_e_balanca() {
    let (st, pasta) = base_com_admin("codigos").await;
    let agua = rpc(&st, "artigos.guardar", json!({ "descricao": "Água 1,5L", "taxa_iva_id": 1, "preco1": 10000, "codigo_barras": "5601234567890",
        "codigos": [{ "codigo": "15601234567897", "descricao": "Pack de 12", "quantidade": 12 }] })).await["id"].as_i64().unwrap();
    let lido = rpc(&st, "artigos.codigo", json!({ "codigo": "15601234567897" })).await;
    assert_eq!((lido["id"].as_i64(), lido["quantidade_lida"].as_f64()), (Some(agua), Some(12.0)));
    assert!(rpc(&st, "artigos.codigo", json!({ "codigo": "5601234567890" })).await["quantidade_lida"].is_null());
    assert_eq!(rpc(&st, "artigos.obter", json!({ "id": agua })).await["codigos"][0]["quantidade"].as_f64(), Some(12.0));
    // editar sem referência mantém a que o artigo já tem (não gera outra)
    let referencia = rpc(&st, "artigos.obter", json!({ "id": agua })).await["referencia"].as_str().unwrap().to_string();
    let r = rpc(&st, "artigos.guardar", json!({ "id": agua, "descricao": "Água 1,5L (garrafa)", "taxa_iva_id": 1, "preco1": 10000, "codigo_barras": "5601234567890" })).await;
    assert_eq!(r["referencia"], referencia.as_str());
    // a API lê as mesmas embalagens: o pack vale 12 unidades
    let (id, leitura) = super::catalogo::ler_codigo(&st.pool, "15601234567897").await.unwrap().unwrap();
    assert_eq!((id, leitura.unwrap()["quantidade"].as_f64()), (agua, Some(12.0)));
    assert_eq!(super::catalogo::ler_codigo(&st.pool, "5601234567890").await.unwrap(), Some((agua, None)));
    // o mesmo código não pode ser de dois artigos
    let e = rpc_err(&st, "artigos.guardar", json!({ "descricao": "Outra", "taxa_iva_id": 1, "preco1": 100, "codigos": [{ "codigo": "5601234567890" }] })).await;
    assert!(e.contains("já está em uso"), "{e}");

    // balança: carne a 3 000,00 Kz/kg, PLU 123
    let carne = rpc(&st, "artigos.guardar", json!({ "descricao": "Carne de vaca", "taxa_iva_id": 1, "preco1": 0, "pvp1": 300000, "codigo_balanca": "123" })).await["id"].as_i64().unwrap();
    let ean = |doze: &str| format!("{doze}{}", super::catalogo::ean13_controlo(doze).unwrap());
    // etiqueta de peso: 21 00123 01250 → 1,250 kg
    let peso = rpc(&st, "artigos.codigo", json!({ "codigo": ean("210012301250") })).await;
    assert_eq!((peso["id"].as_i64(), peso["quantidade_lida"].as_f64()), (Some(carne), Some(1.25)));
    // etiqueta de preço: 22 00123 03750 → 3 750 Kz → 1,25 kg
    let preco = rpc(&st, "artigos.codigo", json!({ "codigo": ean("220012303750") })).await;
    assert_eq!(preco["quantidade_lida"].as_f64(), Some(1.25));
    // algarismo de controlo errado: não é uma etiqueta
    let certo = ean("210012301250");
    let errado = format!("{}{}", &certo[..12], (certo[12..].parse::<u32>().unwrap() + 1) % 10);
    assert!(rpc(&st, "artigos.codigo", json!({ "codigo": errado })).await.is_null());
    // vender pela etiqueta: o total bate com o preço da etiqueta
    rpc(&st, "parametros.opcoesGuardar", json!({ "precos_com_iva": true })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": carne, "quantidade": 50, "preco_unitario": 150000 }] })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let v = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": carne, "quantidade": 1.25 }], "pagamentos": [{ "modo": "NU", "valor": 375000 }] })).await;
    assert_eq!(v["documento"]["total"], 375000);
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn promocoes_por_regras_e_cupoes() {
    let (st, pasta) = base_com_admin("promocoes").await;
    let familia = rpc(&st, "tabela.guardar", json!({ "tabela": "familias", "descricao": "Bebidas" })).await["id"].as_i64().unwrap();
    let sumo = rpc(&st, "artigos.guardar", json!({ "descricao": "Sumo", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000, "familia_id": familia })).await["id"].as_i64().unwrap();
    let agua = rpc(&st, "artigos.guardar", json!({ "descricao": "Água", "tipo": "S", "taxa_iva_id": 1, "preco1": 10000, "familia_id": familia })).await["id"].as_i64().unwrap();
    // regras inválidas são recusadas
    assert!(rpc_err(&st, "promocoes.regraGuardar", json!({ "descricao": "x", "tipo": "LEVE_PAGUE", "artigo_id": sumo, "leve": 2, "pague": 3 })).await.contains("maior"));
    rpc(&st, "promocoes.regraGuardar", json!({ "descricao": "Leve 3 pague 2", "tipo": "LEVE_PAGUE", "artigo_id": sumo, "leve": 3, "pague": 2 })).await;
    rpc(&st, "promocoes.regraGuardar", json!({ "descricao": "Bebidas: 5% a partir de 10", "tipo": "QUANTIDADE", "familia_id": familia, "quantidade_min": 10, "desconto_pct": 5 })).await;
    let calc = rpc(&st, "promocoes.calcular", json!({ "linhas": [{ "artigo_id": sumo, "quantidade": 3 }, { "artigo_id": agua, "quantidade": 12 }] })).await;
    assert_eq!(calc[0]["regra"], "Leve 3 pague 2");
    assert!((calc[0]["desconto"].as_f64().unwrap() - 33.3333).abs() < 0.001, "{calc}");
    assert_eq!((calc[1]["desconto"].as_f64(), calc[1]["regra"].as_str()), (Some(5.0), Some("Bebidas: 5% a partir de 10")));

    // a operadora (sem permissão de desconto) vende com a promoção sem pedir PIN
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Rita", "login": "rita", "senha": "rita1234", "perfil": "CAIXA", "mudar_senha": false })).await;
    assert!(rpc_err(&st, "cupoes.validar", json!({ "codigo": "nada", "total": 0 })).await.contains("não existe"));
    rpc(&st, "promocoes.cupaoGuardar", json!({ "codigo": "natal10", "descricao": "Natal", "tipo": "PCT", "valor": 10, "valor_minimo": 100000, "utilizacoes_max": 1 })).await;
    rpc(&st, "auth.logout", Value::Null).await;
    rpc(&st, "auth.login", json!({ "login": "rita", "senha": "rita1234" })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let v = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": sumo, "quantidade": 3 }], "pagamentos": [{ "modo": "NU", "valor": 228000 }] })).await;
    assert_eq!(v["documento"]["total"], 228000, "3 sumos pelo preço de 2 (2 000,00 + IVA)");
    // mais desconto do que a promoção já pede PIN
    let e = rpc_err(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": sumo, "quantidade": 3, "desconto_pct": 50 }], "pagamentos": [{ "modo": "NU", "valor": 300000 }] })).await;
    assert!(e.contains("supervisor"), "{e}");

    // cupão: compra mínima, desconto sem PIN, uma só utilização, devolvida ao anular
    assert!(rpc_err(&st, "cupoes.validar", json!({ "codigo": "NATAL10", "total": 50000 })).await.contains("a partir de"));
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FR", "cupao": "NATAL10", "linhas": [{ "artigo_id": agua, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 11400 }] })).await.contains("a partir de"));
    let c = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "cupao": "natal10", "linhas": [{ "artigo_id": sumo, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    assert_eq!((c["documento"]["total"].as_i64(), c["documento"]["cupao"].as_str()), (Some(102600), Some("NATAL10")), "1 140,00 − 10%");
    assert!(rpc_err(&st, "documentos.emitir", json!({ "tipo": "FR", "cupao": "NATAL10", "linhas": [{ "artigo_id": sumo, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await.contains("número de vezes"));
    rpc(&st, "auth.logout", Value::Null).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    rpc(&st, "documentos.anular", json!({ "id": c["documento"]["id"], "motivo": "Venda repetida" })).await;
    assert_eq!(rpc(&st, "promocoes.listar", Value::Null).await["cupoes"][0]["utilizacoes"], 0);
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn sugestao_de_encomendas_e_lancamentos_contabilisticos() {
    let (st, pasta) = base_com_admin("sugestao").await;
    let forn = rpc(&st, "entidades.guardar", json!({ "tipo": "F", "nome": "Fornecedor SA", "nif": "5410000000" })).await["id"].as_i64().unwrap();
    let cli = rpc(&st, "entidades.guardar", json!({ "tipo": "C", "nome": "Cliente Lda", "nif": "5417000000" })).await["id"].as_i64().unwrap();
    let arroz = rpc(&st, "artigos.guardar", json!({ "descricao": "Arroz", "taxa_iva_id": 1, "preco1": 100000, "qtd_minima": 10, "qtd_maxima": 50 })).await["id"].as_i64().unwrap();
    let oleo = rpc(&st, "artigos.guardar", json!({ "descricao": "Óleo", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    // compra do arroz (5 un. a 600,00) e entrada do óleo (40 un.)
    rpc(&st, "documentos.emitir", json!({ "tipo": "FC", "entidade_id": forn, "doc_externo": "FT A/1", "linhas": [{ "artigo_id": arroz, "quantidade": 5, "preco_unitario": 60000 }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": oleo, "quantidade": 40, "preco_unitario": 50000 }] })).await;
    // vendem-se 30 óleos (1 por dia nos últimos 30 dias, em média)
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": oleo, "quantidade": 30 }], "pagamentos": [{ "modo": "NU", "valor": 3420000 }] })).await;
    // encomenda em curso de 3 arrozes: 5 + 3 = 8 continua abaixo do mínimo (10)
    rpc(&st, "documentos.emitir", json!({ "tipo": "VNE", "entidade_id": forn, "doc_externo": "ENC-1", "linhas": [{ "artigo_id": arroz, "quantidade": 3, "preco_unitario": 60000 }] })).await;
    let s = rpc(&st, "compras.sugestao", json!({ "dias": 30, "cobertura": 15 })).await;
    let linha = |id: i64| s["linhas"].as_array().unwrap().iter().find(|l| l["artigo_id"] == id).cloned().unwrap();
    let a = linha(arroz);
    assert_eq!((a["sugerido"].as_f64(), a["fornecedor"].as_str(), a["custo"].as_i64()), (Some(42.0), Some("Fornecedor SA"), Some(60000)), "até ao máximo: 50 − 5 − 3; {a}");
    let o = linha(oleo);
    assert_eq!((o["sugerido"].as_f64(), o["motivo"].as_str()), (Some(5.0), Some("não cobre os dias pedidos")), "15 dias × 1/dia − 10 em stock; {o}");

    // diário contabilístico: vendas a pronto e a crédito, recibo, nota de crédito e compra
    let ft = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": oleo, "quantidade": 2 }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": cli, "liquidar": [{ "documento_id": ft["documento"]["id"], "valor": 114000 }], "pagamentos": [{ "modo": "TB", "valor": 114000 }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "NC", "entidade_id": cli, "doc_origem_id": ft["documento"]["id"], "motivo": "Devolução", "linhas": [{ "artigo_id": oleo, "quantidade": 1 }] })).await;
    let hoje = db::hoje();
    let l = rpc(&st, "contabilidade.lancamentos", json!({ "de": hoje, "ate": hoje })).await;
    assert_eq!(l["equilibrado"], true, "débito = crédito: {}", l["balancete"]);
    let saldo = |conta: &str| l["balancete"].as_array().unwrap().iter().find(|c| c["conta"] == conta).map(|c| c["saldo"].as_i64().unwrap()).unwrap_or(0);
    // caixa: FR de 30 óleos (34 200,00); bancos: recibo (1 140,00); clientes: 2 280 − 1 140 − 1 140 = 0
    assert_eq!((saldo("45.1"), saldo("43.1"), saldo("31.1.1")), (3420000, 114000, 0));
    // vendas (crédito): 30 + 2 − 1 = 31 óleos a 1 000,00; IVA liquidado 14%
    assert_eq!((saldo("61.1"), saldo("34.5.3")), (-3100000, -434000));
    // compras: 600,00 × 5 + IVA, contra fornecedores
    assert_eq!((saldo("21.1"), saldo("34.5.2"), saldo("32.1.1")), (300000, 42000, -342000));
    // contas configuráveis
    rpc(&st, "contabilidade.contasGuardar", json!({ "caixa": "45.1.1" })).await;
    let l2 = rpc(&st, "contabilidade.lancamentos", json!({ "de": hoje, "ate": hoje })).await;
    assert!(l2["balancete"].as_array().unwrap().iter().any(|c| c["conta"] == "45.1.1"));
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn fidelizacao_pontos_ganhos_pagos_e_devolvidos() {
    let (st, pasta) = base_com_admin("fidelizacao").await;
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Serviço de lavagem", "tipo": "S", "taxa_iva_id": 1, "preco1": 1000000 })).await["id"].as_i64().unwrap();
    let ana = rpc(&st, "entidades.guardar", json!({ "nome": "Ana Domingos", "nif": "5417000001" })).await["id"].as_i64().unwrap();
    let saldo = |v: Value| v["pontos"].as_i64().unwrap();
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let venda = |cliente: i64, qtd: i64, pagamentos: Value| json!({ "tipo": "FR", "entidade_id": cliente, "linhas": [{ "artigo_id": art, "quantidade": qtd }], "pagamentos": pagamentos });

    // desactivada: não dá pontos nem aceita pagamento com pontos
    rpc(&st, "documentos.emitir", venda(ana, 1, json!([{ "modo": "NU", "valor": 1140000 }]))).await;
    assert_eq!(saldo(rpc(&st, "fidelizacao.saldo", json!({ "entidade_id": ana })).await), 0);
    assert!(rpc_err(&st, "documentos.emitir", venda(ana, 1, json!([{ "modo": "DE", "valor": 1000 }, { "modo": "NU", "valor": 1139000 }]))).await.contains("não está activa"));

    // 1 ponto por cada 1 000 Kz, cada ponto vale 10 Kz, a partir de 50 pontos
    assert!(rpc_err(&st, "fidelizacao.configGuardar", json!({ "ativa": true, "compra_por_ponto": 0, "valor_ponto": 1000, "minimo_resgate": 50 })).await.contains("Indique"));
    rpc(&st, "fidelizacao.configGuardar", json!({ "ativa": true, "compra_por_ponto": 100000, "valor_ponto": 1000, "minimo_resgate": 50 })).await;
    let t = rpc(&st, "tabelas", Value::Null).await;
    assert_eq!(t["fidelizacao"]["ativa"], true);
    assert!(t["modos_pagamento"].as_array().unwrap().iter().all(|m| m["codigo"] != "DE"), "os pontos têm botão próprio no POS");

    // ganhos: 22 800 Kz → 22 pontos; a crédito (FT) também: 34 200 Kz → 34; consumidor final não acumula
    rpc(&st, "documentos.emitir", venda(ana, 2, json!([{ "modo": "NU", "valor": 2280000 }]))).await;
    let ft = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": ana, "linhas": [{ "artigo_id": art, "quantidade": 3 }] })).await;
    rpc(&st, "documentos.emitir", venda(1, 1, json!([{ "modo": "NU", "valor": 1140000 }]))).await;
    assert_eq!(saldo(rpc(&st, "fidelizacao.saldo", json!({ "entidade_id": ana })).await), 56);
    assert_eq!(rpc(&st, "fidelizacao.saldo", json!({ "entidade_id": ana })).await["pode_pagar"], true);
    assert!(rpc_err(&st, "documentos.emitir", venda(1, 1, json!([{ "modo": "DE", "valor": 1000 }, { "modo": "NU", "valor": 1139000 }]))).await.contains("cliente identificado"));

    // paga 560 Kz com os 56 pontos e o resto em numerário: só o numerário dá pontos (10 840 Kz → 10)
    let pp = rpc(&st, "documentos.emitir", venda(ana, 1, json!([{ "modo": "DE", "valor": 56000 }, { "modo": "NU", "valor": 1084000 }]))).await;
    assert_eq!(pp["documento"]["total"], 1140000, "pagar com pontos não é desconto: a factura e o IVA ficam iguais");
    assert_eq!(pp["fidelizacao"], json!({ "ganhos": 10, "gastos": 56, "saldo": 10 }));
    assert!(pp["pagamentos"].as_array().unwrap().iter().any(|p| p["modo_codigo"] == "DE" && p["valor"] == 56000));

    // abaixo do mínimo; ajuste manual; pontos insuficientes
    assert!(rpc_err(&st, "documentos.emitir", venda(ana, 1, json!([{ "modo": "DE", "valor": 10000 }, { "modo": "NU", "valor": 1130000 }]))).await.contains("a partir de 50"));
    assert!(rpc_err(&st, "fidelizacao.ajustar", json!({ "entidade_id": ana, "pontos": 100, "motivo": "" })).await.contains("motivo"));
    assert_eq!(rpc(&st, "fidelizacao.ajustar", json!({ "entidade_id": ana, "pontos": 100, "motivo": "Campanha de aniversário" })).await["saldo"], 110);
    let e = rpc_err(&st, "documentos.emitir", venda(ana, 1, json!([{ "modo": "DE", "valor": 120000 }, { "modo": "NU", "valor": 1020000 }]))).await;
    assert!(e.contains("Pontos insuficientes") && e.contains("120"), "{e}");
    // os pontos não dão troco
    assert!(rpc_err(&st, "documentos.emitir", venda(ana, 1, json!([{ "modo": "DE", "valor": 1200000 }]))).await.contains("troco"));

    // nota de crédito da venda paga com pontos: estorna os 10 ganhos, devolve os 56 em pontos e só o numerário em dinheiro
    let nc = rpc(&st, "documentos.emitir", json!({ "tipo": "NC", "entidade_id": ana, "doc_origem_id": pp["documento"]["id"], "motivo": "Serviço não prestado",
                                                    "linhas": [{ "artigo_id": art, "quantidade": 1 }] })).await;
    assert_eq!(nc["fidelizacao"], json!({ "ganhos": 56, "gastos": 10, "saldo": 156 }));
    let devolvido: i64 = sqlx::query_scalar("SELECT valor FROM caixa_movimentos WHERE descricao = ?").bind(format!("Devolução {}", nc["documento"]["numero_doc"].as_str().unwrap())).fetch_one(&st.pool).await.unwrap();
    assert_eq!(devolvido, 1084000, "em dinheiro só o que foi pago em dinheiro");
    // segunda nota de crédito da mesma venda: nada mais a creditar
    let e = rpc_err(&st, "documentos.emitir", json!({ "tipo": "NC", "entidade_id": ana, "doc_origem_id": pp["documento"]["id"], "motivo": "Repetida",
                                                      "linhas": [{ "artigo_id": art, "quantidade": 1 }] })).await;
    assert!(e.contains("creditar"), "{e}");

    // anular a FT tira os 34 pontos que deu
    rpc(&st, "documentos.anular", json!({ "id": ft["documento"]["id"], "motivo": "Factura em duplicado" })).await;
    assert_eq!(saldo(rpc(&st, "fidelizacao.saldo", json!({ "entidade_id": ana })).await), 122);
    let movs = rpc(&st, "fidelizacao.movimentos", json!({ "entidade_id": ana })).await;
    let tipos: Vec<&str> = movs.as_array().unwrap().iter().map(|m| m["tipo"].as_str().unwrap()).collect();
    for t in ["GANHO", "RESGATE", "AJUSTE", "ESTORNO", "DEVOLUCAO", "ANULACAO"] {
        assert!(tipos.contains(&t), "falta o movimento {t}: {tipos:?}");
    }
    let lista = rpc(&st, "fidelizacao.clientes", json!({ "q": "ana" })).await;
    assert_eq!((lista[0]["saldo"].as_i64(), lista[0]["gastos"].as_i64()), (Some(122), Some(56)));

    // o pagamento com pontos não entra na tesouraria; na contabilidade vai para a conta própria e o diário fecha
    let fluxo: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM vw_fluxo WHERE rubrica = 'Pontos de fidelização'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(fluxo, 0);
    let hoje = db::hoje();
    let l = rpc(&st, "contabilidade.lancamentos", json!({ "de": hoje, "ate": hoje })).await;
    assert_eq!(l["equilibrado"], true, "{l}");
    assert!(l["linhas"].as_array().unwrap().iter().any(|x| x["conta"] == "37.9" && x["debito"] == 56000), "{l}");

    // o SAF-T leva o mecanismo «DE» (dinheiro electrónico: cartões de pontos)
    let saft = rpc(&st, "saft.exportar", json!({ "de": "2000-01-01", "ate": "2100-12-31" })).await;
    let xml = std::fs::read_to_string(saft["ficheiro"].as_str().unwrap()).unwrap();
    assert!(xml.contains("<PaymentMechanism>DE</PaymentMechanism>"));
    validar_xsd(saft["ficheiro"].as_str().unwrap());
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Parte HTML (base64) de uma mensagem MIME recebida pelo servidor SMTP falso.
fn html_da_mensagem(dados: &str) -> String {
    use base64::Engine;
    let i = dados.find("Content-Type: text/html").expect("parte HTML");
    let resto = &dados[i..];
    let corpo = &resto[resto.find("\r\n\r\n").unwrap() + 4..];
    let b64: String = corpo.lines().take_while(|l| !l.starts_with("--")).collect::<Vec<_>>().join("");
    String::from_utf8(base64::engine::general_purpose::STANDARD.decode(b64.trim()).unwrap()).unwrap()
}

#[tokio::test]
async fn recibo_digital_por_email_e_whatsapp() {
    let (st, pasta) = base_com_admin("recibo-digital").await;
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Pão & Bolos <especial>", "tipo": "S", "taxa_iva_id": 1, "preco1": 50000 })).await["id"].as_i64().unwrap();
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Hotel Baía Azul", "nif": "5417002211", "telefone": "923 456 789", "email": "reservas@baia.ao" })).await["id"].as_i64().unwrap();
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let fr = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "entidade_id": cli, "linhas": [{ "artigo_id": art, "quantidade": 2 }], "pagamentos": [{ "modo": "NU", "valor": 120000 }] })).await;
    let id = fr["documento"]["id"].as_i64().unwrap();
    let numero = fr["documento"]["numero_doc"].as_str().unwrap().to_string();

    // sem configuração não envia; configuração validada; a senha fica cifrada e não volta ao ecrã
    assert!(rpc_err(&st, "documentos.enviarEmail", json!({ "id": id, "para": "reservas@baia.ao" })).await.contains("não está configurado"));
    assert!(rpc_err(&st, "email.configGuardar", json!({ "servidor": "", "porta": 465, "remetente": "loja@kianda.ao" })).await.contains("servidor"));
    let (porta, rx) = crate::smtp::testes::servidor_falso();
    let c = rpc(&st, "email.configGuardar", json!({ "servidor": "127.0.0.1", "porta": porta, "seguranca": "NENHUMA", "utilizador": "loja@kianda.ao",
                                                   "remetente": "loja@kianda.ao", "copia": "arquivo@kianda.ao", "senha": "segredo" })).await;
    assert_eq!((c["tem_senha"].as_bool(), c.get("senha").is_none()), (Some(true), true));
    let guardada: String = sqlx::query_scalar("SELECT valor FROM config WHERE chave = 'email.senha'").fetch_one(&st.pool).await.unwrap();
    assert!(guardada.starts_with("kgs1:") && !guardada.contains("segredo"), "senha cifrada");
    // gravar sem senha mantém a anterior
    rpc(&st, "email.configGuardar", json!({ "servidor": "127.0.0.1", "porta": porta, "seguranca": "NENHUMA", "utilizador": "loja@kianda.ao", "remetente": "loja@kianda.ao", "copia": "arquivo@kianda.ao" })).await;
    rpc(&st, "email.testar", json!({ "para": "gerente@kianda.ao" })).await;
    let (cmds, _) = rx.recv_timeout(std::time::Duration::from_secs(5)).unwrap();
    assert!(cmds.iter().any(|c| c == "RCPT TO:<gerente@kianda.ao>"), "{cmds:?}");

    // o documento por email: HTML com as linhas (escapadas), o total, o rodapé da AGT; cópia oculta para o arquivo
    assert!(rpc_err(&st, "documentos.enviarEmail", json!({ "id": id, "para": "reservas@baia" })).await.contains("inválido"));
    let r = rpc(&st, "documentos.enviarEmail", json!({ "id": id, "para": "reservas@baia.ao" })).await;
    assert!(r["resposta"].as_str().unwrap().contains("queued"));
    let (cmds, dados) = rx.recv_timeout(std::time::Duration::from_secs(5)).unwrap();
    assert!(cmds.iter().any(|c| c == "RCPT TO:<reservas@baia.ao>") && cmds.iter().any(|c| c == "RCPT TO:<arquivo@kianda.ao>"), "{cmds:?}");
    let html = html_da_mensagem(&dados);
    assert!(html.contains(&numero) && html.contains("Pão &amp; Bolos &lt;especial&gt;") && html.contains("1.140,00") && html.contains("Processado por programa"), "{html}");
    assert!(!dados.contains("multipart/mixed"), "sem PDF, a mensagem é a de sempre");
    let auditoria: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'EMAIL' AND detalhe LIKE ?").bind(format!("{numero}%")).fetch_one(&st.pool).await.unwrap();
    assert_eq!(auditoria, 1);

    // com o documento em PDF, vai em anexo; o que não é um PDF não sai
    let pdf = |t: &str| {
        use base64::Engine;
        json!({ "nome": "Factura-Recibo FR 2026-1 — Baía.pdf", "dados": base64::engine::general_purpose::STANDARD.encode(t) })
    };
    let e = rpc_err(&st, "documentos.enviarEmail", json!({ "id": id, "para": "reservas@baia.ao", "pdf": pdf("<html>") })).await;
    assert!(e.contains("não é um PDF"), "{e}");
    rpc(&st, "documentos.enviarEmail", json!({ "id": id, "para": "reservas@baia.ao", "pdf": pdf("%PDF-1.4 teste") })).await;
    let (_, dados) = rx.recv_timeout(std::time::Duration::from_secs(5)).unwrap();
    assert!(dados.contains("multipart/mixed") && dados.contains("Content-Type: application/pdf") && dados.contains("filename*=UTF-8''Factura-Recibo%20FR%202026-1"), "{dados}");
    assert!(html_da_mensagem(&dados).contains(&numero), "o texto continua a ir na mensagem");
    // para o WhatsApp, o PDF grava-se neste computador, sem apagar o anterior
    let a = rpc(&st, "partilha.guardarPdf", pdf("%PDF-1.4 um")).await["ficheiro"].as_str().unwrap().to_string();
    let b = rpc(&st, "partilha.guardarPdf", pdf("%PDF-1.4 dois")).await["ficheiro"].as_str().unwrap().to_string();
    assert!(a.contains("Documentos emitidos") && a.ends_with("Baía.pdf") && b.ends_with("Baía (2).pdf"), "{a} {b}");
    assert_eq!(std::fs::read(&a).unwrap(), b"%PDF-1.4 um");
    assert!(rpc_err(&st, "partilha.guardarPdf", pdf("MZ")).await.contains("não é um PDF"));

    // WhatsApp: telefone da ficha com o indicativo de Angola, texto com o documento e o total
    let m = rpc(&st, "documentos.mensagem", json!({ "id": id })).await;
    assert_eq!((m["numero"].as_str(), m["email"].as_str()), (Some("244923456789"), Some("reservas@baia.ao")));
    assert!(m["url"].as_str().unwrap().starts_with("https://wa.me/244923456789?text="));
    let texto = m["texto"].as_str().unwrap();
    assert!(texto.contains(&numero) && texto.contains("*Total: 1.140,00 Kz*"), "{texto}");
    assert!(rpc_err(&st, "documentos.mensagem", json!({ "id": id, "telefone": "123" })).await.contains("Telefone inválido"));
    assert_eq!(rpc(&st, "documentos.mensagem", json!({ "id": id, "telefone": "+351 912 345 678" })).await["numero"], "351912345678");
    // só abre ligações do WhatsApp
    assert!(rpc_err(&st, "partilha.abrir", json!({ "url": "https://exemplo.com/" })).await.contains("não permitido"));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// A API tem um só servidor e um só estado na aplicação: os testes que a ligam correm um de cada vez.
static API_UMA_DE_CADA_VEZ: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Pedido HTTP simples à API: (código, cabeçalhos, corpo em JSON — ou em texto se não for JSON).
fn api_http(porta: u16, metodo: &str, caminho: &str, chave: Option<&str>, corpo: Option<&Value>, extra: &[(&str, &str)]) -> (u16, String, Value) {
    use std::io::{Read, Write};
    let mut s = std::net::TcpStream::connect(("127.0.0.1", porta)).expect("ligar à API");
    let b = corpo.map(|c| c.to_string()).unwrap_or_default();
    let mut req = format!("{metodo} {caminho} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n");
    if let Some(k) = chave {
        req.push_str(&format!("Authorization: Bearer {k}\r\n"));
    }
    for (k, v) in extra {
        req.push_str(&format!("{k}: {v}\r\n"));
    }
    if corpo.is_some() {
        req.push_str(&format!("Content-Type: application/json\r\nContent-Length: {}\r\n", b.len()));
    }
    req.push_str("\r\n");
    req.push_str(&b);
    s.write_all(req.as_bytes()).unwrap();
    let mut r = Vec::new();
    s.read_to_end(&mut r).unwrap();
    let r = String::from_utf8_lossy(&r).to_string();
    let (cab, corpo) = r.split_once("\r\n\r\n").expect("resposta HTTP");
    let estado = cab.split_whitespace().nth(1).unwrap().parse().unwrap();
    let v = serde_json::from_str(corpo).unwrap_or_else(|_| Value::String(corpo.to_string()));
    (estado, cab.to_string(), v)
}

/// API de integração: chaves de acesso, permissões por chave limitadas às do utilizador, IPs permitidos,
/// limite de pedidos, emissão com idempotência, cliente por NIF, artigos por referência, SAF-T e registo.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn api_integracao() {
    let _so_uma_api = API_UMA_DE_CADA_VEZ.lock().await;
    let pasta = std::env::temp_dir().join(format!("kigest-api-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();

    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja API, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let arroz = rpc(&st, "artigos.guardar", json!({ "descricao": "Arroz 5kg", "referencia": "ARZ5", "codigo_barras": "5601234567890", "taxa_iva_id": 1, "preco1": 100000, "custo": 60000 })).await["id"].as_i64().unwrap();
    let oleo = rpc(&st, "artigos.guardar", json!({ "descricao": "Óleo 1L", "referencia": "OLE1", "taxa_iva_id": 1, "preco1": 80000, "custo": 50000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": arroz, "quantidade": 50, "preco_unitario": 60000 }, { "artigo_id": oleo, "quantidade": 10, "preco_unitario": 50000 }] })).await;
    let posto = rpc(&st, "posto.guardar", json!({ "descricao": "Loja online", "armazem_id": 1, "serie_prefixo": "W" })).await["id"].as_i64().unwrap();
    let loja = rpc(&st, "utilizadores.guardar", json!({ "nome": "Loja Online", "login": "loja", "senha": "segredo99", "perfil": "CAIXA", "mudar_senha": false })).await["id"].as_i64().unwrap();
    assert!(!crate::state::permissoes_perfil("GESTOR").contains(&"sistema.api".to_string()), "só o administrador gere a API por omissão");

    // ---- chaves: validação e criação (o segredo só aparece aqui) ----
    assert!(rpc_err(&st, "api.chaveCriar", json!({ "nome": "X", "utilizador_id": loja, "permissoes": [] })).await.contains("pelo menos uma"));
    assert!(rpc_err(&st, "api.chaveCriar", json!({ "nome": "X", "utilizador_id": loja, "permissoes": ["sistema.utilizadores"] })).await.contains("desconhecida"));
    assert!(rpc_err(&st, "api.chaveCriar", json!({ "nome": "X", "utilizador_id": loja, "permissoes": ["api.artigos"], "ips": "300.1.1.1" })).await.contains("inválido"));
    let perms = json!(["api.artigos", "api.stock", "api.entidades", "api.documentos", "vendas.fatura_recibo", "vendas.fatura", "clientes", "stock.entrada"]);
    let criada = rpc(&st, "api.chaveCriar", json!({ "nome": "Loja online", "utilizador_id": loja, "posto_id": posto, "permissoes": perms })).await;
    let k1 = criada["chave"].as_str().unwrap().to_string();
    let k1_id = criada["id"].as_i64().unwrap();
    assert!(k1.starts_with("kg_") && k1.len() == 51, "{k1}");
    let est = rpc(&st, "api.estado", Value::Null).await;
    assert!(!est.to_string().contains(&k1), "o segredo não volta a ser mostrado");
    let c1 = est["chaves"].as_array().unwrap().iter().find(|c| c["id"] == k1_id).unwrap().clone();
    assert_eq!((c1["estado"].as_str(), c1["prefixo"].as_str()), (Some("ACTIVA"), Some(&k1[..11])));
    assert_eq!(c1["sem_efeito"], json!(["stock.entrada"]), "a caixa não faz entradas de stock: a chave também não");
    assert!(est["permissoes"].as_array().unwrap().len() >= 20);

    // ---- servidor da API (só nesta máquina, numa porta livre) ----
    let porta = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let arc = std::sync::Arc::new(st);
    crate::api::registar_estado(arc.clone());
    assert!(rpc_err(&arc, "api.guardar", json!({ "ativo": true, "porta": 80 })).await.contains("1024"));
    let e = rpc(&arc, "api.guardar", json!({ "ativo": true, "porta": porta, "rede": false })).await;
    assert_eq!(e["a_servir"], porta);
    let http = |m: &str, c: &str, k: Option<&str>, b: Option<&Value>| api_http(porta, m, c, k, b, &[]);

    // públicos, sem chave
    assert_eq!(http("GET", "/api/v1/saude", None, None).2["ok"], true);
    let (s, _, spec) = http("GET", "/api/v1/openapi.json", None, None);
    assert_eq!(s, 200);
    assert!(spec["openapi"].as_str().unwrap().starts_with("3."), "{spec}");
    // sem chave, chave errada, rota desconhecida, método errado
    let (s, cab, v) = http("GET", "/api/v1", None, None);
    assert_eq!((s, v["erro"]["codigo"].as_str()), (401, Some("nao_autenticado")));
    assert!(cab.contains("WWW-Authenticate"));
    let falsa = format!("kg_{}", "x".repeat(48));
    assert_eq!(http("GET", "/api/v1", Some(&falsa), None).2["erro"]["codigo"], "chave_invalida");
    assert_eq!(http("GET", "/api/v1/naoexiste", Some(&k1), None).0, 404);
    assert_eq!(http("DELETE", "/api/v1/artigos", Some(&k1), None).0, 405);
    // cada resposta leva o número do pedido no registo; nos erros, também dentro de «erro»
    let (_, cab, erro) = http("GET", "/api/v1/naoexiste", Some(&k1), None);
    let numero: i64 = cab.lines().find_map(|l| l.strip_prefix("X-KanGest-Pedido: ")).expect("cabeçalho X-KanGest-Pedido").trim().parse().unwrap();
    assert_eq!(erro["erro"]["pedido"], numero, "{erro}");
    let registado: String = sqlx::query_scalar("SELECT caminho FROM api_pedidos WHERE id = ?").bind(numero).fetch_one(&arc.pool).await.unwrap();
    assert_eq!(registado, "/api/v1/naoexiste");
    // a chave por X-API-Key também serve
    let (s, _, info) = api_http(porta, "GET", "/api/v1", None, None, &[("X-API-Key", &k1)]);
    assert_eq!(s, 200, "{info}");
    assert_eq!(info["empresa"]["nif"], "5000000000");
    assert_eq!(info["posto"]["serie_prefixo"], "W");
    assert_eq!(info["chave"]["utilizador"], "Loja Online");
    assert!(!info["chave"]["permissoes"].as_array().unwrap().contains(&json!("stock.entrada")), "permissão sem efeito não conta");

    // ---- artigos: sem custos (falta api.custos), preço com IVA, paginação por id ----
    let (s, _, l) = http("GET", "/api/v1/artigos?limite=1", Some(&k1), None);
    assert_eq!(s, 200, "{l}");
    assert_eq!((l["mais"].as_bool(), l["seguinte"].as_i64()), (Some(true), Some(arroz)));
    let a = &l["dados"][0];
    assert_eq!((a["referencia"].as_str(), a["preco1_iva"].as_i64(), a["stock"].as_f64(), a["ativo"].as_bool()), (Some("ARZ5"), Some(114000), Some(50.0), Some(true)));
    assert!(a.get("custo").is_none() && a.get("custo_medio").is_none(), "sem api.custos não há custos: {a}");
    let l2 = http("GET", &format!("/api/v1/artigos?desde_id={arroz}"), Some(&k1), None).2;
    assert_eq!((l2["dados"][0]["id"].as_i64(), l2["mais"].as_bool()), (Some(oleo), Some(false)));
    assert_eq!(http("GET", "/api/v1/artigos?q=%C3%93leo", Some(&k1), None).2["dados"].as_array().unwrap().len(), 1);
    assert_eq!(http("GET", "/api/v1/artigos/codigo/5601234567890", Some(&k1), None).2["id"], arroz);
    assert_eq!(http("GET", "/api/v1/artigos/codigo/000", Some(&k1), None).0, 404);
    assert_eq!(http("GET", "/api/v1/artigos?alterado_desde=2000-01-01", Some(&k1), None).2["dados"].as_array().unwrap().len(), 2);
    assert_eq!(http("GET", "/api/v1/artigos?alterado_desde=2999-01-01", Some(&k1), None).2["dados"].as_array().unwrap().len(), 0);
    let t = http("GET", "/api/v1/tabelas", Some(&k1), None).2;
    assert!(t["taxas_iva"].as_array().unwrap().iter().any(|x| x["percentagem"] == 14.0));
    // stock com o detalhe por armazém
    let sk = http("GET", &format!("/api/v1/stock?artigo_id={arroz}"), Some(&k1), None).2;
    assert_eq!((sk["dados"][0]["quantidade"].as_f64(), sk["dados"][0]["armazens"][0]["armazem"].as_str()), (Some(50.0), Some("Principal")));
    assert!(sk["dados"][0].get("custo_medio").is_none());

    // ---- venda FR pela referência, com Idempotency-Key: repetir não emite outra ----
    let venda = json!({ "tipo": "FR", "referencia": "ENC-1001", "linhas": [{ "referencia": "ARZ5", "quantidade": 2 }], "pagamentos": [{ "modo": "TB", "valor": 228000 }] });
    let (s, cab, fr) = api_http(porta, "POST", "/api/v1/documentos", Some(&k1), Some(&venda), &[("Idempotency-Key", "enc-1001")]);
    assert_eq!(s, 201, "{fr}");
    assert!(cab.contains("Location: /api/v1/documentos/"));
    let fr_id = fr["id"].as_i64().unwrap();
    assert!(fr["numero_doc"].as_str().unwrap().contains('W'), "série do posto da chave: {}", fr["numero_doc"]);
    assert_eq!((fr["total"].as_i64(), fr["api_chave_id"].as_i64(), fr["referencia"].as_str()), (Some(228000), Some(k1_id), Some("ENC-1001")));
    assert_eq!(fr["hash_controlo"].as_str().unwrap().len(), 4);
    assert!(fr["linhas"][0].get("custo").is_none());
    let (s, cab, de_novo) = api_http(porta, "POST", "/api/v1/documentos", Some(&k1), Some(&venda), &[("Idempotency-Key", "enc-1001")]);
    assert_eq!((s, de_novo["id"].as_i64()), (200, Some(fr_id)));
    assert!(cab.contains("Idempotent-Replayed: true"));
    assert_eq!(http("GET", &format!("/api/v1/stock?artigo_id={arroz}"), Some(&k1), None).2["dados"][0]["quantidade"], 48.0, "só uma venda");
    // preço com IVA igual ao da ficha não precisa de permissão; preço diferente precisa
    let ok = json!({ "tipo": "FR", "linhas": [{ "artigo_id": oleo, "quantidade": 1, "preco_com_iva": 91200 }], "pagamentos": [{ "modo": "NU", "valor": 91200 }] });
    assert_eq!(http("POST", "/api/v1/documentos", Some(&k1), Some(&ok)).0, 201);
    let barato = json!({ "tipo": "FR", "linhas": [{ "artigo_id": oleo, "quantidade": 1, "preco_unitario": 1000 }], "pagamentos": [{ "modo": "NU", "valor": 1140 }] });
    let (s, _, v) = http("POST", "/api/v1/documentos", Some(&k1), Some(&barato));
    assert_eq!((s, v["erro"]["codigo"].as_str()), (403, Some("sem_permissao")), "{v}");
    assert!(v["erro"]["mensagem"].as_str().unwrap().contains("pos.alterar_preco"));
    // erros de negócio: 422 com a mensagem do programa
    let curto = json!({ "tipo": "FR", "linhas": [{ "artigo_id": oleo, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 100 }] });
    let (s, _, v) = http("POST", "/api/v1/documentos", Some(&k1), Some(&curto));
    assert_eq!(s, 422);
    assert!(v["erro"]["mensagem"].as_str().unwrap().contains("insuficiente"), "{v}");
    assert_eq!(http("POST", "/api/v1/documentos", Some(&k1), Some(&json!({ "tipo": "FR", "linhas": [{ "referencia": "NAO", "quantidade": 1 }] }))).0, 422);
    // valores absurdos ficam à porta (nada de totais que transbordem num documento assinado)
    for linha in [json!({ "artigo_id": oleo, "quantidade": 1e12 }), json!({ "artigo_id": oleo, "quantidade": 1, "preco_unitario": -5 }), json!({ "artigo_id": oleo, "quantidade": 1, "desconto_pct": 150 }), json!({ "artigo_id": oleo })] {
        let (s, _, v) = http("POST", "/api/v1/documentos", Some(&k1), Some(&json!({ "tipo": "FR", "linhas": [linha], "pagamentos": [{ "modo": "NU", "valor": 1 }] })));
        assert_eq!((s, v["erro"]["codigo"].as_str()), (422, Some("validacao")), "{v}");
    }
    assert_eq!(http("POST", "/api/v1/documentos", Some(&k1), Some(&json!({ "tipo": "FR", "linhas": [], "pagamentos": [{ "modo": "NU", "valor": 1e300 }] }))).0, 422);
    // tipos sem permissão ou fora da API
    assert_eq!(http("POST", "/api/v1/documentos", Some(&k1), Some(&json!({ "tipo": "NC" }))).2["erro"]["codigo"], "sem_permissao");
    assert_eq!(http("POST", "/api/v1/documentos", Some(&k1), Some(&json!({ "tipo": "ES", "linhas": [{ "artigo_id": arroz, "quantidade": 1 }] }))).0, 403, "o utilizador não tem stock.entrada");
    assert_eq!(http("POST", "/api/v1/documentos", Some(&k1), Some(&json!({ "tipo": "VRC" }))).0, 422);
    assert_eq!(http("POST", "/api/v1/artigos", Some(&k1), Some(&json!({ "descricao": "X", "taxa_iva_id": 1, "preco1": 1 }))).0, 403);
    // JSON inválido
    {
        use std::io::{Read, Write};
        let mut s = std::net::TcpStream::connect(("127.0.0.1", porta)).unwrap();
        s.write_all(format!("POST /api/v1/clientes HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer {k1}\r\nContent-Length: 4\r\n\r\n{{abc").as_bytes()).unwrap();
        let mut r = String::new();
        s.read_to_string(&mut r).unwrap();
        assert!(r.starts_with("HTTP/1.1 400") && r.contains("JSON inv"), "{r}");
    }

    // corpo «chunked» malformado (antes de qualquer chave): 400, e o servidor continua a responder
    {
        use std::io::{Read, Write};
        let mut s = std::net::TcpStream::connect(("127.0.0.1", porta)).unwrap();
        s.write_all(b"POST /api/v1/documentos HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\n\r\n5\r\n0\r\n\r\n").unwrap();
        let mut r = String::new();
        s.read_to_string(&mut r).unwrap();
        assert!(r.starts_with("HTTP/1.1 400"), "{r}");
        assert_eq!(http("GET", "/api/v1/saude", None, None).0, 200);
    }

    // ---- FT a crédito com o cliente indicado pelo NIF (criado na primeira vez) ----
    let ft = json!({ "tipo": "FT", "cliente": { "nif": "5000111222", "nome": "Empresa X, Lda", "email": "compras@x.ao" }, "linhas": [{ "codigo_barras": "5601234567890", "quantidade": 1 }] });
    let (s, _, f1) = http("POST", "/api/v1/documentos", Some(&k1), Some(&ft));
    assert_eq!(s, 201, "{f1}");
    assert_eq!((f1["entidade_nome"].as_str(), f1["valor_pendente"].as_i64()), (Some("Empresa X, Lda"), Some(114000)));
    let f2 = http("POST", "/api/v1/documentos", Some(&k1), Some(&ft)).2;
    assert_eq!(f2["entidade_id"], f1["entidade_id"], "o mesmo NIF não cria outro cliente");
    let cli = http("GET", "/api/v1/clientes?nif=5000111222", Some(&k1), None).2;
    assert_eq!((cli["dados"].as_array().unwrap().len(), cli["dados"][0]["saldo"].as_i64()), (1, Some(228000)));
    let pend = http("GET", &format!("/api/v1/clientes/{}/pendentes", f1["entidade_id"]), Some(&k1), None).2;
    assert_eq!(pend["dados"].as_array().unwrap().len(), 2);

    // ---- clientes: criar, alterar só um campo, campos desconhecidos ----
    let (s, _, c) = http("POST", "/api/v1/clientes", Some(&k1), Some(&json!({ "nome": "Cliente API", "nif": "5000999888", "email": "a@b.ao" })));
    assert_eq!(s, 201, "{c}");
    let cid = c["id"].as_i64().unwrap();
    let (s, _, c) = http("PATCH", &format!("/api/v1/clientes/{cid}"), Some(&k1), Some(&json!({ "telefone": "923000000" })));
    assert_eq!((s, c["nome"].as_str(), c["email"].as_str(), c["telefone"].as_str()), (200, Some("Cliente API"), Some("a@b.ao"), Some("923000000")));
    assert_eq!(http("POST", "/api/v1/clientes", Some(&k1), Some(&json!({ "nome": "Y", "campo_errado": 1 }))).2["erro"]["codigo"], "campo_desconhecido");
    assert_eq!(http("GET", &format!("/api/v1/fornecedores/{cid}"), Some(&k1), None).0, 404, "um cliente não é fornecedor");
    assert_eq!(http("POST", "/api/v1/fornecedores", Some(&k1), Some(&json!({ "nome": "Forn" }))).0, 403);

    // ---- documentos: lista por id com linhas, filtros, só os desta chave ----
    let ds = http("GET", "/api/v1/documentos?linhas=1", Some(&k1), None).2;
    let lista = ds["dados"].as_array().unwrap();
    assert!(lista.iter().any(|d| d["tipo_codigo"] == "ES"));
    assert!(lista.iter().all(|d| d["linhas"].is_array() && d["pagamentos"].is_array()));
    assert_eq!(http("GET", "/api/v1/documentos?tipo=FT", Some(&k1), None).2["dados"].as_array().unwrap().len(), 2);
    assert_eq!(http("GET", "/api/v1/documentos?tipo=FT,FR&desta_chave=1", Some(&k1), None).2["dados"].as_array().unwrap().len(), 4);
    let d = http("GET", &format!("/api/v1/documentos/{fr_id}"), Some(&k1), None).2;
    assert_eq!((d["numero_doc"].as_str(), d["pagamentos"][0]["modo_codigo"].as_str()), (fr["numero_doc"].as_str(), Some("TB")));
    assert!(d.get("empresa").is_none());
    assert_eq!(http("POST", &format!("/api/v1/documentos/{fr_id}/anular"), Some(&k1), Some(&json!({ "motivo": "Encomenda cancelada" }))).0, 403);

    // ---- conversão de uma nota de encomenda: sem pos.alterar_preco, preços e descontos vêm da origem ----
    let ne = rpc(&arc, "documentos.emitir", json!({ "tipo": "NE", "linhas": [{ "artigo_id": oleo, "quantidade": 2, "preco_unitario": 70000, "desconto_pct": 5 }] })).await;
    let ne_id = ne["documento"]["id"].as_i64().unwrap();
    let conv = |linhas: Value| json!({ "tipo": "FR", "doc_origem_id": ne_id, "linhas": linhas, "pagamentos": [{ "modo": "NU", "valor": 151620 }] });
    let (s, _, v) = http("POST", "/api/v1/documentos", Some(&k1), Some(&conv(json!([{ "artigo_id": oleo, "quantidade": 2, "preco_unitario": 1 }]))));
    assert_eq!(s, 403, "a origem não serve para mudar o preço: {v}");
    assert_eq!(http("POST", "/api/v1/documentos", Some(&k1), Some(&conv(json!([{ "artigo_id": oleo, "quantidade": 2, "desconto_pct": 50 }])))).0, 403);
    assert_eq!(http("POST", "/api/v1/documentos", Some(&k1), Some(&conv(json!([{ "artigo_id": arroz, "quantidade": 1 }])))).0, 422, "artigo fora da origem");
    let (s, _, f) = http("POST", "/api/v1/documentos", Some(&k1), Some(&conv(json!([{ "artigo_id": oleo, "quantidade": 2 }]))));
    assert_eq!((s, f["total"].as_i64(), f["linhas"][0]["desconto_pct"].as_f64()), (201, Some(151620), Some(5.0)), "{f}");
    assert_eq!(rpc(&arc, "documentos.obter", json!({ "id": ne_id })).await["documento"]["estado"], "F", "a encomenda fica facturada");

    // ---- chave de catálogo (administrador): custos, criar e alterar artigos, limite de pedidos ----
    let admin_id = rpc(&arc, "utilizadores.listar", Value::Null).await.as_array().unwrap().iter().find(|u| u["login"] == "admin").unwrap()["id"].as_i64().unwrap();
    let k2 = rpc(&arc, "api.chaveCriar", json!({ "nome": "Catálogo", "utilizador_id": admin_id, "permissoes": ["api.artigos", "api.custos", "artigos.criar", "artigos.editar"], "limite_minuto": 6 })).await["chave"].as_str().unwrap().to_string();
    let (s, _, a) = http("POST", "/api/v1/artigos", Some(&k2), Some(&json!({ "descricao": "Feijão 1kg", "referencia": "FEI1", "taxa_iva_id": 1, "preco1_iva": 57000, "custo": 30000 })));
    assert_eq!(s, 201, "{a}");
    assert_eq!((a["preco1"].as_i64(), a["preco1_iva"].as_i64(), a["custo"].as_i64()), (Some(50000), Some(57000), Some(30000)));
    let fid = a["id"].as_i64().unwrap();
    let (s, _, a) = http("PUT", &format!("/api/v1/artigos/{fid}"), Some(&k2), Some(&json!({ "preco1_iva": 68400 })));
    assert_eq!((s, a["preco1"].as_i64(), a["descricao"].as_str(), a["custo"].as_i64(), a["referencia"].as_str()), (200, Some(60000), Some("Feijão 1kg"), Some(30000), Some("FEI1")), "{a}");
    assert_eq!(http("PUT", &format!("/api/v1/artigos/{fid}"), Some(&k2), Some(&json!({ "preco1": 1, "preco1_iva": 2 }))).0, 422);
    // 5 pedidos feitos neste minuto; o 7.º passa o limite de 6
    let mut ultimo = 0;
    for _ in 0..3 {
        ultimo = http("GET", "/api/v1/artigos?limite=1", Some(&k2), None).0;
    }
    if ultimo != 429 {
        // (o minuto pode ter mudado a meio: insiste até ao limite)
        for _ in 0..8 {
            ultimo = http("GET", "/api/v1/artigos?limite=1", Some(&k2), None).0;
            if ultimo == 429 {
                break;
            }
        }
    }
    assert_eq!(ultimo, 429, "limite de pedidos por minuto");
    let (_, cab, _) = http("GET", "/api/v1", Some(&k2), None);
    assert!(cab.contains("Retry-After"));

    // ---- IPs permitidos (e o IP indicado por um túnel na própria máquina) ----
    let base = json!({ "id": k1_id, "nome": "Loja online", "utilizador_id": loja, "posto_id": posto, "permissoes": perms });
    let mut com_ips = base.clone();
    com_ips["ips"] = json!("10.0.0.0/8");
    rpc(&arc, "api.chaveGuardar", com_ips).await;
    let (s, _, v) = http("GET", "/api/v1", Some(&k1), None);
    assert_eq!((s, v["erro"]["codigo"].as_str()), (403, Some("ip_nao_autorizado")));
    assert_eq!(api_http(porta, "GET", "/api/v1", Some(&k1), None, &[("X-Forwarded-For", "10.1.2.3")]).0, 200);

    // ---- validade, desactivar, renovar e revogar ----
    let mut expirada = base.clone();
    expirada["expira_em"] = json!("2001-01-01");
    rpc(&arc, "api.chaveGuardar", expirada).await;
    assert_eq!(http("GET", "/api/v1", Some(&k1), None).2["erro"]["codigo"], "chave_expirada");
    let mut inactiva = base.clone();
    inactiva["ativa"] = json!(false);
    rpc(&arc, "api.chaveGuardar", inactiva).await;
    assert_eq!(http("GET", "/api/v1", Some(&k1), None).2["erro"]["codigo"], "chave_inactiva");
    rpc(&arc, "api.chaveGuardar", base.clone()).await;
    assert_eq!(http("GET", "/api/v1", Some(&k1), None).0, 200);
    let nova = rpc(&arc, "api.chaveRenovar", json!({ "id": k1_id })).await["chave"].as_str().unwrap().to_string();
    assert_eq!(http("GET", "/api/v1", Some(&k1), None).0, 401, "o segredo antigo deixa de servir");
    assert_eq!(http("GET", "/api/v1", Some(&nova), None).0, 200);
    // o utilizador desactivado leva as suas chaves
    rpc(&arc, "utilizadores.guardar", json!({ "id": loja, "nome": "Loja Online", "login": "loja", "perfil": "CAIXA", "ativo": false })).await;
    assert_eq!(http("GET", "/api/v1", Some(&nova), None).2["erro"]["codigo"], "utilizador_inactivo");
    rpc(&arc, "api.chaveRevogar", json!({ "id": k1_id })).await;
    assert_eq!(http("GET", "/api/v1", Some(&nova), None).2["erro"]["codigo"], "chave_revogada");
    assert!(rpc_err(&arc, "api.chaveGuardar", base.clone()).await.contains("revogada"));
    assert!(rpc_err(&arc, "api.chaveRevogar", json!({ "id": k1_id })).await.contains("revogada"));

    // ---- vendas da API não entram no caixa aberto do posto (nem as devoluções saem da gaveta) ----
    rpc(&arc, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let k4 = rpc(&arc, "api.chaveCriar", json!({ "nome": "Balcão virtual", "utilizador_id": admin_id, "permissoes": ["vendas.fatura_recibo", "vendas.nota_credito", "api.documentos"] })).await["chave"].as_str().unwrap().to_string();
    let (s, _, fr4) = http("POST", "/api/v1/documentos", Some(&k4), Some(&json!({ "tipo": "FR", "linhas": [{ "artigo_id": arroz, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })));
    assert_eq!(s, 201, "{fr4}");
    assert!(fr4["caixa_sessao_id"].is_null(), "a venda da API não fica no caixa do posto 1");
    assert!(fr4["api_chave_id"].as_i64().is_some());
    let nc4 = http("POST", "/api/v1/documentos", Some(&k4), Some(&json!({ "tipo": "NC", "doc_origem_id": fr4["id"], "motivo": "Devolução da encomenda", "linhas": [{ "artigo_id": arroz, "quantidade": 1 }] }))).2;
    assert_eq!(nc4["credito_disponivel"], 114000, "sem gaveta, o valor fica como crédito do cliente: {nc4}");
    let cx = rpc(&arc, "caixa.estado", Value::Null).await;
    assert!(!cx.to_string().contains("Devolução NC"), "nenhuma saída de dinheiro no caixa: {cx}");
    let fr_balcao = rpc(&arc, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": arroz, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    assert!(fr_balcao["documento"]["caixa_sessao_id"].as_i64().is_some(), "no programa, a venda continua a entrar no caixa");
    assert!(fr_balcao["documento"]["api_chave_id"].is_null());

    // ---- SAF-T pela API ----
    let k3 = rpc(&arc, "api.chaveCriar", json!({ "nome": "Contabilidade", "utilizador_id": admin_id, "permissoes": ["sistema.saft", "api.documentos"] })).await["chave"].as_str().unwrap().to_string();
    let hoje = db::hoje();
    let (s, cab, xml) = http("GET", &format!("/api/v1/saft?de={}-01&ate={hoje}", &hoje[..7]), Some(&k3), None);
    assert_eq!(s, 200, "{xml}");
    assert!(cab.contains("application/xml") && cab.contains("SAFT_AO_5000000000"));
    let xml = xml.as_str().unwrap();
    assert!(xml.starts_with("<?xml") && xml.contains("<AuditFile") && xml.contains(fr["numero_doc"].as_str().unwrap()));
    assert!(std::fs::read_dir(&pasta).unwrap().all(|f| !f.unwrap().file_name().to_string_lossy().starts_with("SAFT")), "a API não grava ficheiros");
    assert_eq!(http("GET", "/api/v1/saft?de=2026-02-30&ate=2026-03-01", Some(&k3), None).0, 400);
    assert_eq!(http("GET", "/api/v1/artigos", Some(&k3), None).0, 403);

    // ---- registo de pedidos e auditoria ----
    let reg = rpc(&arc, "api.pedidos", json!({ "chave_id": k1_id })).await;
    let reg = reg.as_array().unwrap();
    assert!(reg.iter().any(|r| r["estado"] == 201 && r["metodo"] == "POST"));
    assert!(reg.iter().any(|r| r["estado"] == 403 && r["erro"].as_str().is_some_and(|e| e.contains("10.0.0.0") || e.contains("autorizado"))));
    assert!(rpc(&arc, "api.pedidos", json!({ "erros": true })).await.as_array().unwrap().iter().all(|r| r["estado"].as_i64().unwrap() >= 400));
    let est = rpc(&arc, "api.estado", Value::Null).await;
    let c1 = est["chaves"].as_array().unwrap().iter().find(|c| c["id"] == k1_id).unwrap().clone();
    assert_eq!((c1["estado"].as_str(), c1["documentos"].as_i64()), (Some("REVOGADA"), Some(5)));
    assert!(c1["pedidos"].as_i64().unwrap() > 10);
    let hoje_ = db::hoje();
    let aud = rpc(&arc, "auditoria.listar", json!({ "de": hoje_, "ate": hoje_, "evento": "API_CHAVE" })).await;
    assert!(aud.as_array().unwrap().len() >= 4, "{aud}");

    // ---- plano: a API faz parte do plano Empresa (e da experiência); nos outros, com o módulo «api» ----
    {
        use super::licenca::teste;
        let dia = |d: i64| (chrono::Local::now().date_naive() + chrono::Duration::days(d)).format("%Y-%m-%d").to_string();
        let lic = |plano: &str, modulos: Value| {
            teste::emitir(&json!({ "v": 1, "id": format!("LIC-{plano}"), "nif": "5000000000", "empresa": "Loja API, Lda", "plano": plano, "postos": 0,
                                   "modulos": modulos, "inicio": dia(-1), "fim": dia(365), "tolerancia": 15, "emitida": dia(0) }))
        };
        assert_eq!(rpc(&arc, "api.estado", Value::Null).await["licenca"]["experiencia"], true);
        rpc(&arc, "licenca.activar", json!({ "chave": lic("COMERCIO", json!([])) })).await;
        let (s, _, v) = http("GET", "/api/v1", Some(&k4), None);
        assert_eq!((s, v["erro"]["codigo"].as_str()), (403, Some("plano_sem_api")), "{v}");
        assert!(v["erro"]["mensagem"].as_str().unwrap().contains("Comércio"));
        let e = rpc(&arc, "api.estado", Value::Null).await;
        assert_eq!((e["licenca"]["incluida"].as_bool(), e["licenca"]["plano"].as_str()), (Some(false), Some("Comércio")));
        assert!(rpc_err(&arc, "api.guardar", json!({ "ativo": true, "porta": porta, "rede": false })).await.contains("plano Empresa"));
        rpc(&arc, "licenca.activar", json!({ "chave": lic("COMERCIO", json!(["api"])) })).await;
        assert_eq!(http("GET", "/api/v1", Some(&k4), None).0, 200, "o módulo «api» acrescenta a API ao plano Comércio");
        rpc(&arc, "licenca.activar", json!({ "chave": lic("EMPRESA", json!([])) })).await;
        assert_eq!(http("GET", "/api/v1", Some(&k4), None).0, 200);
        assert_eq!(rpc(&arc, "api.estado", Value::Null).await["licenca"]["incluida"], true);
    }

    // ---- Cloudflare Access: o que chega pela Cloudflare tem de trazer o JWT do Access ----
    {
        use crate::api::teste_cf::{chave, jwks, jwt};
        let equipa = "kangest-teste.cloudflareaccess.com";
        let aud = "a".repeat(64);
        crate::api::cf_chaves_teste(equipa, &jwks(chave(), "k1"));
        assert!(rpc_err(&arc, "api.guardar", json!({ "ativo": true, "porta": porta, "rede": false, "cf_equipa": equipa })).await.contains("AUD"));
        assert!(rpc_err(&arc, "api.guardar", json!({ "ativo": true, "porta": porta, "rede": false, "cf_equipa": "exemplo.com", "cf_aud": aud })).await.contains("cloudflareaccess.com"));
        let e = rpc(&arc, "api.guardar", json!({ "ativo": true, "porta": porta, "rede": false, "cf_equipa": format!("https://{equipa}/"), "cf_aud": aud })).await;
        assert_eq!(e["cf_equipa"], equipa);
        assert_eq!(http("GET", "/api/v1", Some(&k4), None).0, 200, "da rede local basta a chave de API");
        let pela_cf = [("CF-Connecting-IP", "41.63.1.2")];
        let (s, _, v) = api_http(porta, "GET", "/api/v1", Some(&k4), None, &pela_cf);
        assert_eq!((s, v["erro"]["codigo"].as_str()), (403, Some("cloudflare_access")), "{v}");
        let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
        let bom = jwt(chave(), "k1", &json!({ "aud": [aud], "iss": format!("https://{equipa}"), "exp": agora + 300, "iat": agora }));
        assert_eq!(api_http(porta, "GET", "/api/v1", Some(&k4), None, &[pela_cf[0], ("Cf-Access-Jwt-Assertion", &bom)]).0, 200);
        let outro = jwt(chave(), "k1", &json!({ "aud": ["b".repeat(64)], "iss": format!("https://{equipa}"), "exp": agora + 300 }));
        assert_eq!(api_http(porta, "GET", "/api/v1", Some(&k4), None, &[pela_cf[0], ("Cf-Access-Jwt-Assertion", &outro)]).0, 403);
        // o JWT não dispensa a chave de API
        assert_eq!(api_http(porta, "GET", "/api/v1", None, None, &[pela_cf[0], ("Cf-Access-Jwt-Assertion", &bom)]).0, 401);
        rpc(&arc, "api.guardar", json!({ "ativo": true, "porta": porta, "rede": false })).await;
    }

    // ---- desligar: a porta fecha ----
    let e = rpc(&arc, "api.guardar", json!({ "ativo": false, "porta": porta, "rede": false })).await;
    assert!(e["a_servir"].is_null());
    assert!(std::net::TcpStream::connect(("127.0.0.1", porta)).is_err(), "a API desligada não aceita ligações");

    arc.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Loja online pela API (o caso da Livraria Adventista): encomenda (NE) na loja do levantamento com o stock reservado,
/// procurada pelo n.º da encomenda, facturada ao pagar (FR a partir da NE, no armazém da NE) ou anulada; vendas por
/// canal, por loja e por mês, mais vendidos, síntese do ano e existências de uma loja.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn api_loja_online() {
    let _so_uma_api = API_UMA_DE_CADA_VEZ.lock().await;
    let pasta = std::env::temp_dir().join(format!("kigest-api-loja-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Livraria, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;

    let livro = rpc(&st, "artigos.guardar", json!({ "descricao": "O Desejado de Todas as Nações", "referencia": "LIV-001", "taxa_iva_id": 1, "preco1": 500000, "custo": 300000 })).await["id"].as_i64().unwrap();
    let lubango = rpc(&st, "tabela.guardar", json!({ "tabela": "armazens", "descricao": "Livraria do Lubango" })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": livro, "quantidade": 20, "preco_unitario": 300000 }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "armazem_id": lubango, "linhas": [{ "artigo_id": livro, "quantidade": 5, "preco_unitario": 300000 }] })).await;
    // uma venda ao balcão (sem chave): conta no canal «balcao»
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": livro, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 570000 }] })).await;
    let posto = rpc(&st, "posto.guardar", json!({ "descricao": "Loja online", "armazem_id": 1, "serie_prefixo": "W" })).await["id"].as_i64().unwrap();
    let admin = rpc(&st, "utilizadores.listar", Value::Null).await.as_array().unwrap().iter().find(|u| u["login"] == "admin").unwrap()["id"].as_i64().unwrap();
    let perms = json!(["api.artigos", "api.stock", "api.documentos", "vendas.proforma", "vendas.fatura_recibo", "documentos.anular", "relatorios.ver"]);
    let k = rpc(&st, "api.chaveCriar", json!({ "nome": "Livraria online", "utilizador_id": admin, "posto_id": posto, "permissoes": perms })).await["chave"].as_str().unwrap().to_string();
    let so_stock = rpc(&st, "api.chaveCriar", json!({ "nome": "Só stock", "utilizador_id": admin, "permissoes": ["api.stock"] })).await["chave"].as_str().unwrap().to_string();

    let porta = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let arc = std::sync::Arc::new(st);
    crate::api::registar_estado(arc.clone());
    rpc(&arc, "api.guardar", json!({ "ativo": true, "porta": porta, "rede": false })).await;
    let http = |m: &str, c: &str, b: Option<&Value>| api_http(porta, m, c, Some(&k), b, &[]);
    let emitir = |b: &Value, idem: &str| api_http(porta, "POST", "/api/v1/documentos", Some(&k), Some(b), &[("Idempotency-Key", idem)]);
    let lubango_de = |artigo: i64| {
        let sk = http("GET", &format!("/api/v1/stock?artigo_id={artigo}"), None).2;
        sk["dados"][0]["armazens"].as_array().unwrap().iter().find(|a| a["armazem_id"] == lubango).cloned().unwrap()
    };

    // as lojas: armazéns e postos (num servidor central, cada loja é um armazém)
    let t = http("GET", "/api/v1/tabelas", None).2;
    assert!(t["armazens"].as_array().unwrap().iter().any(|a| a["id"] == lubango));
    assert!(t["postos"].as_array().unwrap().iter().any(|p| p["id"] == posto && p["serie_prefixo"] == "W"), "{t}");

    // ---- encomenda feita no site, a levantar no Lubango: NE no armazém dessa loja, com o stock reservado ----
    let ne_corpo = |enc: &str| json!({ "tipo": "NE", "referencia": enc, "armazem_id": lubango, "linhas": [{ "referencia": "LIV-001", "quantidade": 2 }] });
    let (s, _, ne) = emitir(&ne_corpo("ENC-2001"), "ne-ENC-2001");
    assert_eq!(s, 201, "{ne}");
    let ne_id = ne["id"].as_i64().unwrap();
    assert_eq!(ne["armazem_id"], lubango);
    let l = lubango_de(livro);
    assert_eq!((l["quantidade"].as_f64(), l["reservado"].as_f64(), l["disponivel"].as_f64()), (Some(5.0), Some(2.0), Some(3.0)), "{l}");
    // o site encontra a encomenda pelo n.º dela
    let achados = http("GET", "/api/v1/documentos?referencia=ENC-2001", None).2;
    assert_eq!(achados["dados"].as_array().unwrap().len(), 1, "{achados}");
    assert_eq!((achados["dados"][0]["tipo_codigo"].as_str(), achados["dados"][0]["id"].as_i64()), (Some("NE"), Some(ne_id)));
    assert_eq!(http("GET", &format!("/api/v1/documentos?armazem_id={lubango}&tipo=NE"), None).2["dados"].as_array().unwrap().len(), 1);

    // ---- pagamento confirmado: FR a partir da NE (sem preços), sai do stock do Lubango, a NE fica facturada ----
    let fr_corpo = json!({ "tipo": "FR", "doc_origem_id": ne_id, "referencia": "ENC-2001", "linhas": [{ "referencia": "LIV-001", "quantidade": 2 }], "pagamentos": [{ "modo": "TB", "valor": 1140000 }] });
    let (s, _, fr) = emitir(&fr_corpo, "fr-ENC-2001");
    assert_eq!((s, fr["total"].as_i64(), fr["armazem_id"].as_i64()), (201, Some(1140000), Some(lubango)), "{fr}");
    assert!(fr["numero_doc"].as_str().unwrap().starts_with("FR W"), "série do posto da loja online: {fr}");
    let (s, cab, _) = emitir(&fr_corpo, "fr-ENC-2001");
    assert!(s == 200 && cab.contains("Idempotent-Replayed: true"), "repetir o pedido não factura duas vezes");
    let l = lubango_de(livro);
    assert_eq!((l["quantidade"].as_f64(), l["reservado"].as_f64()), (Some(3.0), Some(0.0)), "{l}");
    assert_eq!(http("GET", &format!("/api/v1/documentos/{ne_id}"), None).2["estado"], "F");
    assert_eq!(http("GET", "/api/v1/documentos?referencia=ENC-2001", None).2["dados"].as_array().unwrap().len(), 2);

    // ---- encomenda cancelada: anula-se a NE e a reserva desaparece ----
    let (_, _, ne2) = emitir(&ne_corpo("ENC-2002"), "ne-ENC-2002");
    assert_eq!(lubango_de(livro)["reservado"].as_f64(), Some(2.0));
    let (s, _, an) = http("POST", &format!("/api/v1/documentos/{}/anular", ne2["id"]), Some(&json!({ "motivo": "Encomenda cancelada no site" })));
    assert_eq!((s, an["estado"].as_str()), (200, Some("A")), "{an}");
    assert_eq!(lubango_de(livro)["reservado"].as_f64(), Some(0.0));

    // ---- relatórios: canal, loja e mês ----
    let hoje = db::hoje();
    let rel = |q: &str| http("GET", &format!("/api/v1/relatorios/vendas?de={hoje}&ate={hoje}&{q}"), None);
    let total = |q: &str| rel(q).2["dados"].as_array().unwrap().iter().map(|l| l["total"].as_i64().unwrap()).sum::<i64>();
    assert_eq!(total("agrupar=mes&canal=api"), 1140000, "a loja online");
    assert_eq!(total("agrupar=mes&canal=balcao"), 570000, "o balcão");
    assert_eq!(total(&format!("agrupar=dia&armazem_id={lubango}")), 1140000);
    let (s, _, v) = rel("agrupar=mes&canal=site");
    assert_eq!((s, v["erro"]["codigo"].as_str()), (400, Some("pedido_invalido")));
    let por_loja = rel("agrupar=mes_armazem").2;
    assert_eq!(por_loja["dados"].as_array().unwrap().len(), 2, "{por_loja}");
    let lub = por_loja["dados"].as_array().unwrap().iter().find(|l| l["armazem_id"] == lubango).unwrap();
    assert_eq!((lub["mes"].as_str(), lub["armazem"].as_str(), lub["total"].as_i64()), (Some(&hoje[..7]), Some("Livraria do Lubango"), Some(1140000)));
    assert_eq!(rel("agrupar=mes_posto&canal=api").2["dados"][0]["posto_id"], posto);
    // mais vendidos: com a referência e o id do artigo (para ligar ao catálogo do site), sem lucro sem api.custos
    let top = rel("agrupar=artigo&limite=1").2;
    let t0 = &top["dados"][0];
    assert_eq!((t0["referencia"].as_str(), t0["artigo_id"].as_i64(), t0["quantidade"].as_f64()), (Some("LIV-001"), Some(livro), Some(3.0)), "{top}");
    assert!(t0.get("lucro").is_none());
    // síntese do ano (um registo por loja e por ano, com os 12 meses)
    let mes = hoje[5..7].parse::<usize>().unwrap();
    let si = http("GET", &format!("/api/v1/relatorios/sintese?ano={}&armazem_id={lubango}", &hoje[..4]), None).2;
    assert_eq!(si["meses"][mes - 1]["atual"], 1140000, "{si}");
    assert_eq!(http("GET", &format!("/api/v1/relatorios/sintese?ano={}&canal=balcao", &hoje[..4]), None).2["meses"][mes - 1]["atual"], 570000);
    // existências de uma loja (sem valores ao custo sem api.custos)
    let ex = http("GET", &format!("/api/v1/relatorios/stock?situacao=existencias&armazem_id={lubango}"), None).2;
    let linha = ex["dados"].as_array().unwrap().iter().find(|l| l["referencia"] == "LIV-001").unwrap();
    assert_eq!(linha["quantidade"].as_f64(), Some(3.0), "{ex}");
    assert!(linha.get("valor_custo").is_none() && linha.get("custo_medio").is_none(), "{linha}");
    assert_eq!(http("GET", "/api/v1/relatorios/stock?situacao=inventada", None).0, 400);
    assert_eq!(api_http(porta, "GET", "/api/v1/relatorios/stock", Some(&so_stock), None, &[]).0, 403, "sem relatorios.ver");

    rpc(&arc, "api.guardar", json!({ "ativo": false, "porta": porta, "rede": false })).await;
    arc.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Contrato com a loja online da Livraria Adventista (supabase/functions/app/kangest.ts, repositório do site): os
/// pedidos exactamente como o site os faz — NE com o preço com IVA do site, produtos digitais no artigo genérico
/// (cada um com o seu título e preço), portes, cliente pelo NIF; FR a partir da NE com as linhas sem preço; nota de
/// crédito da FR; anulação da NE — e o que o site lê de volta (stock paginado, relatórios, avisos).
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn api_loja_online_contrato() {
    let _so_uma_api = API_UMA_DE_CADA_VEZ.lock().await;
    let pasta = std::env::temp_dir().join(format!("kigest-loja-online-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Livraria, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let livro = rpc(&st, "artigos.guardar", json!({ "descricao": "O Desejado de Todas as Nações", "referencia": "LIV001", "taxa_iva_id": 1, "preco1": 500000 })).await["id"].as_i64().unwrap();
    rpc(&st, "artigos.guardar", json!({ "descricao": "Edição digital", "referencia": "DIGITAL", "tipo": "S", "taxa_iva_id": 1, "preco1": 0 })).await;
    rpc(&st, "artigos.guardar", json!({ "descricao": "Portes", "referencia": "PORTES", "tipo": "S", "taxa_iva_id": 1, "preco1": 0 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": livro, "quantidade": 10, "preco_unitario": 300000 }] })).await;
    let posto = rpc(&st, "posto.guardar", json!({ "descricao": "Loja online", "armazem_id": 1, "serie_prefixo": "W" })).await["id"].as_i64().unwrap();
    // servidor central: a segunda livraria é outro armazém
    let lubango = rpc(&st, "tabela.guardar", json!({ "tabela": "armazens", "descricao": "Livraria do Lubango" })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "armazem_id": lubango, "linhas": [{ "artigo_id": livro, "quantidade": 4, "preco_unitario": 300000 }] })).await;
    let utilizador = rpc(&st, "utilizadores.guardar", json!({ "nome": "Loja Online", "login": "loja", "senha": "segredo99", "perfil": "GESTOR", "mudar_senha": false })).await["id"].as_i64().unwrap();
    // as permissões que docs/KANGEST.md do site pede para a chave (sem pos.desconto)
    let perms = json!(["api.artigos", "api.stock", "api.documentos", "vendas.proforma", "vendas.fatura_recibo", "vendas.nota_credito", "documentos.anular", "clientes", "relatorios.ver", "pos.alterar_preco"]);
    let criada = rpc(&st, "api.chaveCriar", json!({ "nome": "Loja online", "utilizador_id": utilizador, "posto_id": posto, "permissoes": perms })).await;
    let chave = criada["chave"].as_str().unwrap().to_string();
    let chave_id = criada["id"].as_i64().unwrap();
    let estado = rpc(&st, "api.estado", Value::Null).await;
    let sem_efeito = estado["chaves"].as_array().unwrap().iter().find(|c| c["id"] == chave_id).unwrap()["sem_efeito"].clone();
    assert_eq!(sem_efeito, json!([]), "um utilizador Gestor tem todas as permissões da chave da loja online");
    let (porta_avisos, recebidos) = receptor_webhooks();
    rpc(&st, "api.webhookGuardar", json!({ "nome": "Loja online", "url": format!("http://127.0.0.1:{porta_avisos}/webhooks/kangest?ligacao=central"),
        "eventos": ["stock.alterado", "artigo.alterado", "documento.emitido", "documento.anulado"] })).await;

    let porta = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let arc = std::sync::Arc::new(st);
    crate::api::registar_estado(arc.clone());
    rpc(&arc, "api.guardar", json!({ "ativo": true, "porta": porta, "rede": false })).await;
    // como o site: Authorization, Accept, Content-Type e, nas emissões, Idempotency-Key
    let pedir = |metodo: &str, caminho: &str, corpo: Option<&Value>, idem: Option<&str>| {
        let mut extra = vec![("Accept", "application/json")];
        if let Some(i) = idem {
            extra.push(("Idempotency-Key", i));
        }
        let (s, _, v) = api_http(porta, metodo, &format!("/api/v1{caminho}"), Some(&chave), corpo, &extra);
        (s, v)
    };

    // ---- encomenda 1001 feita: NE (corpoNE) ----
    let ne_corpo = json!({
        "tipo": "NE", "referencia": "1001", "observacoes": "Loja online · encomenda 1001", "armazem_id": 1,
        "linhas": [
            { "referencia": "LIV001", "quantidade": 2, "preco_com_iva": 513000 },
            { "referencia": "DIGITAL", "quantidade": 1, "preco_com_iva": 150000, "descricao": "Caminho a Cristo (e-book)" },
            { "referencia": "DIGITAL", "quantidade": 1, "preco_com_iva": 90000, "descricao": "Primeiros Escritos (e-book)" },
            { "referencia": "PORTES", "quantidade": 1, "preco_com_iva": 250000, "descricao": "Portes de envio" }
        ],
        "cliente": { "nif": "5417189230", "nome": "Igreja do Huambo", "email": "tesouraria@igreja.ao", "telefone": "923456789" }
    });
    let (s, ne) = pedir("POST", "/documentos", Some(&ne_corpo), Some("ne-1001"));
    assert_eq!(s, 201, "{ne}");
    let ne_id = ne["id"].as_i64().unwrap();
    assert!(ne["numero_doc"].as_str().unwrap().starts_with("NE W"), "{ne}");
    assert_eq!(ne["armazem_id"], 1, "o site guarda o armazém da NE: {ne}");
    let total_ne = ne["total"].as_i64().unwrap();
    assert_eq!(total_ne, 2 * 513000 + 150000 + 90000 + 250000, "o total é o que o site cobrou: {ne}");
    let descricoes: Vec<&str> = ne["linhas"].as_array().unwrap().iter().filter_map(|l| l["descricao"].as_str()).collect();
    assert!(descricoes.contains(&"Caminho a Cristo (e-book)") && descricoes.contains(&"Primeiros Escritos (e-book)"), "o título do produto vai na linha do genérico: {descricoes:?}");
    // repetir (ligação caída): o mesmo documento
    let (s, de_novo) = pedir("POST", "/documentos", Some(&ne_corpo), Some("ne-1001"));
    assert_eq!((s, de_novo["id"].as_i64()), (200, Some(ne_id)));

    // ---- stock (sincronizarStock): paginado, por armazém, com o reservado e o disponível ----
    let (s, pag) = pedir("GET", "/stock?limite=500&desde_id=0", None, None);
    assert_eq!(s, 200, "{pag}");
    assert_eq!(pag["mais"], false);
    let l = pag["dados"].as_array().unwrap().iter().find(|d| d["referencia"] == "LIV001").expect("o livro no stock").clone();
    let a = &l["armazens"][0];
    assert_eq!((a["armazem_id"].as_i64(), a["quantidade"].as_f64(), a["reservado"].as_f64(), a["disponivel"].as_f64()), (Some(1), Some(10.0), Some(2.0), Some(8.0)), "{l}");

    // ---- pagamento confirmado: FR a partir da NE (corpoFR), linhas sem preço, pagamento = total da NE ----
    let fr_corpo = json!({
        "tipo": "FR", "doc_origem_id": ne_id, "referencia": "1001",
        "linhas": [
            { "referencia": "LIV001", "quantidade": 2 },
            { "referencia": "DIGITAL", "quantidade": 1, "descricao": "Caminho a Cristo (e-book)" },
            { "referencia": "DIGITAL", "quantidade": 1, "descricao": "Primeiros Escritos (e-book)" },
            { "referencia": "PORTES", "quantidade": 1, "descricao": "Portes de envio" }
        ],
        "pagamentos": [{ "modo": "MB", "valor": total_ne }]
    });
    let (s, fr) = pedir("POST", "/documentos", Some(&fr_corpo), Some("fr-1001"));
    assert_eq!(s, 201, "{fr}");
    assert_eq!(fr["total"].as_i64(), Some(total_ne), "a FR tem os preços da NE, linha a linha: {fr}");
    assert_eq!(fr["armazem_id"], 1);
    let fr_id = fr["id"].as_i64().unwrap();
    let (_, ne_agora) = pedir("GET", &format!("/documentos/{ne_id}"), None, None);
    assert_eq!(ne_agora["estado"], "F", "a NE fica facturada: {ne_agora}");
    let (_, pag) = pedir("GET", "/stock?limite=500&desde_id=0", None, None);
    let l = pag["dados"].as_array().unwrap().iter().find(|d| d["referencia"] == "LIV001").unwrap().clone();
    assert_eq!((l["armazens"][0]["quantidade"].as_f64(), l["armazens"][0]["reservado"].as_f64()), (Some(8.0), Some(0.0)), "{l}");

    // ---- reembolso: NC a partir da FR (corpoNC) ----
    let nc_corpo = json!({
        "tipo": "NC", "doc_origem_id": fr_id, "referencia": "1001", "motivo": "Reembolso da encomenda 1001 na loja online",
        "linhas": fr_corpo["linhas"]
    });
    let (s, nc) = pedir("POST", "/documentos", Some(&nc_corpo), Some("nc-1001"));
    assert_eq!(s, 201, "{nc}");
    assert_eq!(nc["total"].as_i64().map(i64::abs), Some(total_ne), "{nc}");

    // ---- uma chave com preço e desconto: a FR também leva os preços da NE (não os da ficha) ----
    let k2 = rpc(&arc, "api.chaveCriar", json!({ "nome": "Loja online 2", "utilizador_id": utilizador, "posto_id": posto,
        "permissoes": ["api.documentos", "vendas.proforma", "vendas.fatura_recibo", "pos.alterar_preco", "pos.desconto"] })).await["chave"].as_str().unwrap().to_string();
    let pedir2 = |corpo: &Value, idem: &str| api_http(porta, "POST", "/api/v1/documentos", Some(&k2), Some(corpo), &[("Idempotency-Key", idem)]);
    let (s, _, ne3) = pedir2(&json!({ "tipo": "NE", "referencia": "1003", "linhas": [{ "referencia": "LIV001", "quantidade": 1, "preco_com_iva": 456000 },
        { "referencia": "DIGITAL", "quantidade": 1, "preco_com_iva": 120000, "descricao": "Hinário (e-book)" }] }), "ne-1003");
    assert_eq!(s, 201, "{ne3}");
    let (s, _, fr3) = pedir2(&json!({ "tipo": "FR", "doc_origem_id": ne3["id"], "referencia": "1003",
        "linhas": [{ "referencia": "LIV001", "quantidade": 1 }, { "referencia": "DIGITAL", "quantidade": 1, "descricao": "Hinário (e-book)" }],
        "pagamentos": [{ "modo": "TB", "valor": ne3["total"] }] }), "fr-1003");
    assert_eq!((s, fr3["total"].as_i64()), (201, ne3["total"].as_i64()), "{fr3}");

    // ---- encomenda 1004 para levantar no Lubango (servidor central): a NE reserva lá e a FR sai de lá ----
    let (s, ne4) = pedir("POST", "/documentos", Some(&json!({ "tipo": "NE", "referencia": "1004", "armazem_id": lubango,
        "linhas": [{ "referencia": "LIV001", "quantidade": 3, "preco_com_iva": 570000 }] })), Some("ne-1004"));
    assert_eq!((s, ne4["armazem_id"].as_i64()), (201, Some(lubango)), "{ne4}");
    let (s, fr4) = pedir("POST", "/documentos", Some(&json!({ "tipo": "FR", "doc_origem_id": ne4["id"], "referencia": "1004",
        "linhas": [{ "referencia": "LIV001", "quantidade": 3 }], "pagamentos": [{ "modo": "MB", "valor": ne4["total"] }] })), Some("fr-1004"));
    assert_eq!((s, fr4["armazem_id"].as_i64()), (201, Some(lubango)), "a FR sai do armazém da NE: {fr4}");
    let (_, pag) = pedir("GET", "/stock?limite=500&desde_id=0", None, None);
    let l = pag["dados"].as_array().unwrap().iter().find(|d| d["referencia"] == "LIV001").unwrap().clone();
    let no_lubango = l["armazens"].as_array().unwrap().iter().find(|a| a["armazem_id"] == lubango).unwrap().clone();
    assert_eq!((no_lubango["quantidade"].as_f64(), no_lubango["reservado"].as_f64()), (Some(1.0), Some(0.0)), "{l}");

    // ---- encomenda 1002 cancelada com a NE no KanGest: anular ----
    let (s, ne2) = pedir("POST", "/documentos", Some(&json!({ "tipo": "NE", "referencia": "1002", "linhas": [{ "referencia": "LIV001", "quantidade": 1, "preco_com_iva": 570000 }] })), Some("ne-1002"));
    assert_eq!(s, 201, "{ne2}");
    let (s, anulada) = pedir("POST", &format!("/documentos/{}/anular", ne2["id"]), Some(&json!({ "motivo": "Encomenda 1002 cancelada no site" })), None);
    assert_eq!(s, 200, "{anulada}");
    let (_, pag) = pedir("GET", "/stock?limite=500&desde_id=0", None, None);
    let l = pag["dados"].as_array().unwrap().iter().find(|d| d["referencia"] == "LIV001").unwrap().clone();
    assert_eq!(l["armazens"][0]["reservado"].as_f64(), Some(0.0), "a reserva desaparece: {l}");
    // onde está a encomenda? (o painel do site)
    let (_, docs) = pedir("GET", "/documentos?referencia=1001", None, None);
    assert_eq!(docs["dados"].as_array().unwrap().len(), 3, "NE, FR e NC da encomenda 1001: {docs}");

    // ---- vendas (sincronizarVendas): por mês, por canal; e por armazém num servidor central ----
    let ano = chrono::Local::now().format("%Y").to_string();
    let mes = chrono::Local::now().format("%Y-%m").to_string();
    for agrupar in ["mes", "mes_armazem"] {
        let (s, v) = pedir("GET", &format!("/relatorios/vendas?de={ano}-01-01&ate={ano}-12-31&agrupar={agrupar}&canal=api"), None, None);
        assert_eq!(s, 200, "{v}");
        let d = v["dados"].as_array().unwrap();
        // o site lê o mês de `mes` ou de `chave` (linhasVendas)
        let mes_de = |x: &Value| x["mes"].as_str().or(x["chave"].as_str()).unwrap_or_default().to_string();
        assert!(!d.is_empty() && d.iter().all(|x| mes_de(x).starts_with(&mes) && x["total"].is_number() && x["docs"].is_number()), "{agrupar}: {v}");
        assert_eq!(d.iter().map(|x| x["docs"].as_i64().unwrap()).sum::<i64>(), 4, "as FR e a NC da loja online (as NE não são vendas): {v}");
        if agrupar == "mes_armazem" {
            let armazens: Vec<i64> = d.iter().filter_map(|x| x["armazem_id"].as_i64()).collect();
            assert!(armazens.contains(&1) && armazens.contains(&lubango), "uma linha por livraria: {v}");
        }
        let (s, b) = pedir("GET", &format!("/relatorios/vendas?de={ano}-01-01&ate={ano}-12-31&agrupar={agrupar}&canal=balcao"), None, None);
        assert_eq!(s, 200, "{b}");
    }

    // ---- avisos (tratarAviso): o que o site lê de cada um ----
    rpc(&arc, "artigos.guardar", json!({ "id": livro, "descricao": "O Desejado de Todas as Nações", "referencia": "LIV001", "taxa_iva_id": 1, "preco1": 520000 })).await;
    let balcao = rpc(&arc, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": livro, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 592800 }] })).await;
    let balcao_id = balcao["documento"]["id"].as_i64().unwrap();
    while crate::webhooks::ciclo(&arc).await.unwrap() > 0 {}
    let corpos: Vec<Value> = recebidos.lock().unwrap().iter().filter(|x| x.0.starts_with("/webhooks/kangest?ligacao=central")).map(|x| serde_json::from_str(&x.2).unwrap()).collect();
    let ultimo = |evento: &str, f: &dyn Fn(&Value) -> bool| corpos.iter().rev().find(|c| c["evento"] == evento && f(&c["dados"])).cloned();
    let stock = ultimo("stock.alterado", &|d| d["referencia"] == "LIV001").expect("aviso de stock");
    let a = &stock["dados"]["armazens"][0];
    assert!(a["armazem_id"].is_number() && a["quantidade"].is_number() && a["reservado"].is_number() && a["disponivel"].is_number(), "{stock}");
    let artigo = ultimo("artigo.alterado", &|d| d["referencia"] == "LIV001").expect("aviso do artigo");
    assert_eq!(artigo["dados"]["preco1_iva"], 592800, "{artigo}");
    let venda = ultimo("documento.emitido", &|d| d["id"] == balcao_id).expect("aviso da venda ao balcão");
    let d = &venda["dados"];
    assert_eq!((d["tipo_codigo"].as_str(), d["api_chave_id"].is_null(), d["armazem_id"].as_i64(), d["estado"].as_str()), (Some("FR"), true, Some(1), Some("N")), "{venda}");
    assert!(d["data_hora"].as_str().is_some_and(|h| h.len() >= 16) && d["numero_doc"].is_string() && d["total"].is_number(), "{venda}");
    let linha = &d["linhas"][0];
    assert!(linha["referencia"] == "LIV001" && linha["descricao"].is_string() && linha["quantidade"].is_number() && linha["total"].is_number(), "{venda}");
    let da_loja = ultimo("documento.emitido", &|d| d["id"] == fr_id).expect("aviso da FR da loja online");
    assert_eq!(da_loja["dados"]["api_chave_id"], chave_id, "o site ignora as vendas da própria chave: {da_loja}");
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Receptor HTTP de avisos para os testes: guarda (caminho, cabeçalhos, corpo); responde 500 em /falha e 200 no resto.
/// Avisos recebidos pelo receptor de teste: (caminho do pedido, cabeçalhos, corpo).
type AvisosRecebidos = std::sync::Arc<std::sync::Mutex<Vec<(String, String, String)>>>;

fn receptor_webhooks() -> (u16, AvisosRecebidos) {
    use std::io::{Read, Write};
    let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let porta = l.local_addr().unwrap().port();
    let recebidos = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
    let r = recebidos.clone();
    std::thread::spawn(move || {
        for s in l.incoming() {
            let Ok(mut s) = s else { continue };
            let mut dados = Vec::new();
            let mut buf = [0u8; 8192];
            let corpo = loop {
                let n = s.read(&mut buf).unwrap_or(0);
                if n == 0 {
                    break None;
                }
                dados.extend_from_slice(&buf[..n]);
                if let Some(fim) = dados.windows(4).position(|w| w == b"\r\n\r\n") {
                    let cab = String::from_utf8_lossy(&dados[..fim]).to_string();
                    let tamanho: usize = cab.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse().unwrap_or(0))).unwrap_or(0);
                    if dados.len() >= fim + 4 + tamanho {
                        break Some((cab, String::from_utf8_lossy(&dados[fim + 4..fim + 4 + tamanho]).to_string()));
                    }
                }
            };
            let Some((cab, corpo)) = corpo else { continue };
            let caminho = cab.split_whitespace().nth(1).unwrap_or("").to_string();
            let falha = caminho.starts_with("/falha");
            r.lock().unwrap().push((caminho, cab, corpo));
            let resp = if falha { "HTTP/1.1 500 Erro\r\nContent-Length: 5\r\nConnection: close\r\n\r\nerro!" } else { "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok" };
            let _ = s.write_all(resp.as_bytes());
        }
    });
    (porta, recebidos)
}

/// Avisos automáticos da API (webhooks): eventos por gatilhos, entregas assinadas (HMAC-SHA256), stock agregado
/// por artigo, novas tentativas, reenvio, teste «ping» e anulação.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn webhooks_api() {
    let pasta = std::env::temp_dir().join(format!("kigest-webhooks-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja Avisos, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let conta = |tipo: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM api_eventos WHERE tipo = ?").bind(tipo).fetch_one(&pool).await.unwrap() }
    };

    // sem webhooks, os gatilhos não registam nada
    let antes = rpc(&st, "artigos.guardar", json!({ "descricao": "Antes", "taxa_iva_id": 1, "preco1": 1000 })).await;
    assert!(antes["id"].as_i64().is_some());
    assert_eq!(conta("artigo.alterado").await, 0);

    // ---- criar: validação e segredo ----
    let (porta, recebidos) = receptor_webhooks();
    assert!(rpc_err(&st, "api.webhookGuardar", json!({ "nome": "X", "url": "ftp://x", "eventos": ["documento.emitido"] })).await.contains("endereço"));
    assert!(rpc_err(&st, "api.webhookGuardar", json!({ "nome": "X", "url": "https://x.ao/h", "eventos": [] })).await.contains("evento"));
    assert!(rpc_err(&st, "api.webhookGuardar", json!({ "nome": "X", "url": "https://x.ao/h", "eventos": ["nada"] })).await.contains("desconhecido"));
    let w = rpc(&st, "api.webhookGuardar", json!({ "nome": "Loja online", "url": format!("http://127.0.0.1:{porta}/avisos"),
        "eventos": ["documento.emitido", "documento.anulado", "stock.alterado", "artigo.alterado"] })).await;
    let segredo = w["segredo"].as_str().unwrap().to_string();
    assert!(segredo.starts_with("whsec_"));
    let falha = rpc(&st, "api.webhookGuardar", json!({ "nome": "Servidor em baixo", "url": format!("http://127.0.0.1:{porta}/falha"), "eventos": ["documento.emitido"] })).await["id"].as_i64().unwrap();

    // ---- eventos: artigo, entrada de stock (2 movimentos do mesmo artigo → um aviso de stock), venda ----
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Café 250g", "referencia": "CAF250", "taxa_iva_id": 1, "preco1": 150000, "custo": 90000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": art, "quantidade": 5, "preco_unitario": 90000 }, { "artigo_id": art, "quantidade": 3, "preco_unitario": 90000 }] })).await;
    assert_eq!(conta("stock.alterado").await, 1, "vários movimentos, um aviso de stock enquanto não foi distribuído");
    let fr = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 171000 }] })).await;
    let fr_id = fr["documento"]["id"].as_i64().unwrap();
    let enviados = crate::webhooks::ciclo(&st).await.unwrap();
    assert!(enviados >= 4, "artigo, ES, stock e FR: {enviados}");

    // ---- o que chegou: assinatura HMAC-SHA256 confere, cabeçalhos e dados ----
    let lista = recebidos.lock().unwrap().clone();
    let avisos: Vec<&(String, String, String)> = lista.iter().filter(|x| x.0 == "/avisos").collect();
    for (_, cab, corpo) in &avisos {
        let linha = cab.lines().find(|l| l.to_ascii_lowercase().starts_with("x-kangest-assinatura:")).expect("assinatura");
        let valor = linha.split_once(':').unwrap().1.trim();
        let t: u64 = valor.split(',').next().unwrap().trim_start_matches("t=").parse().unwrap();
        assert_eq!(valor, crate::webhooks::assinatura(&segredo, t, corpo), "a assinatura confere com o segredo");
    }
    let corpos: Vec<Value> = avisos.iter().map(|x| serde_json::from_str(&x.2).unwrap()).collect();
    let fr_aviso = corpos.iter().find(|c| c["evento"] == "documento.emitido" && c["dados"]["tipo_codigo"] == "FR").expect("aviso da FR");
    assert_eq!((fr_aviso["dados"]["numero_doc"].as_str(), fr_aviso["dados"]["total"].as_i64()), (fr["documento"]["numero_doc"].as_str(), Some(171000)));
    assert_eq!(fr_aviso["dados"]["linhas"][0]["referencia"], "CAF250");
    assert_eq!((fr_aviso["dados"]["armazem_id"].as_i64(), fr_aviso["dados"]["posto_id"].as_i64()), (Some(1), Some(1)), "a loja (armazém) e o posto da venda");
    assert!(fr_aviso["dados"]["linhas"][0].get("custo").is_none(), "os avisos não levam custos");
    let stock = corpos.iter().find(|c| c["evento"] == "stock.alterado").expect("aviso de stock");
    assert_eq!(stock["dados"]["quantidade"].as_f64(), Some(7.0), "o aviso leva o stock no momento do envio (8 − 1)");
    let artigo = corpos.iter().find(|c| c["evento"] == "artigo.alterado" && c["dados"]["id"] == art).expect("aviso do artigo");
    assert_eq!((artigo["dados"]["preco1_iva"].as_i64(), artigo["dados"]["ativo"].as_bool()), (Some(171000), Some(true)));
    assert!(artigo["dados"].get("custo").is_none());

    // ---- falhas: nova tentativa mais tarde, e o reenvio põe-na já na fila ----
    let estado = rpc(&st, "api.webhooks", Value::Null).await;
    let wf = estado["webhooks"].as_array().unwrap().iter().find(|x| x["id"] == falha).unwrap().clone();
    assert!(wf["falhas_seguidas"].as_i64().unwrap() >= 1 && wf["ultimo_estado"] == 500, "{wf}");
    let entrega = estado["entregas"].as_array().unwrap().iter().find(|e| e["webhook"] == "Servidor em baixo").unwrap().clone();
    assert_eq!((entrega["estado"].as_str(), entrega["tentativas"].as_i64()), (Some("PENDENTE"), Some(1)));
    assert!(entrega["proxima_em"].as_str().is_some() && entrega["erro"].as_str().unwrap().contains("500"));
    let n = recebidos.lock().unwrap().len();
    crate::webhooks::ciclo(&st).await.unwrap();
    assert_eq!(recebidos.lock().unwrap().len(), n, "antes da hora da nova tentativa não volta a enviar");
    rpc(&st, "api.entregaReenviar", json!({ "id": entrega["id"] })).await;
    crate::webhooks::ciclo(&st).await.unwrap();
    assert!(recebidos.lock().unwrap().len() > n, "o reenvio sai no ciclo seguinte");

    // ---- anulação e teste «ping» ----
    rpc(&st, "documentos.anular", json!({ "id": fr_id, "motivo": "venda de teste" })).await;
    crate::webhooks::ciclo(&st).await.unwrap();
    assert!(recebidos.lock().unwrap().iter().any(|x| x.1.contains("documento.anulado")));
    let t = rpc(&st, "api.webhookTestar", json!({ "id": w["id"] })).await;
    assert_eq!((t["aceite"].as_bool(), t["codigo_http"].as_i64()), (Some(true), Some(200)), "{t}");
    let t = rpc(&st, "api.webhookTestar", json!({ "id": falha })).await;
    assert_eq!((t["aceite"].as_bool(), t["codigo_http"].as_i64()), (Some(false), Some(500)));

    // ---- reservas: uma NE muda o disponível sem mexer na existência, e o aviso de stock diz quanto ----
    let ultimo_stock = || -> Value {
        recebidos.lock().unwrap().iter().rev().filter_map(|x| serde_json::from_str::<Value>(&x.2).ok()).find(|c| c["evento"] == "stock.alterado").expect("aviso de stock")
    };
    let ne = rpc(&st, "documentos.emitir", json!({ "tipo": "NE", "linhas": [{ "artigo_id": art, "quantidade": 2 }] })).await;
    crate::webhooks::ciclo(&st).await.unwrap();
    let s1 = ultimo_stock();
    assert_eq!((s1["dados"]["quantidade"].as_f64(), s1["dados"]["reservado"].as_f64(), s1["dados"]["disponivel"].as_f64()), (Some(8.0), Some(2.0), Some(6.0)), "{s1}");
    assert_eq!((s1["dados"]["armazens"][0]["reservado"].as_f64(), s1["dados"]["armazens"][0]["disponivel"].as_f64()), (Some(2.0), Some(6.0)));
    rpc(&st, "documentos.anular", json!({ "id": ne["documento"]["id"], "motivo": "encomenda cancelada" })).await;
    crate::webhooks::ciclo(&st).await.unwrap();
    let s2 = ultimo_stock();
    assert_eq!((s2["dados"]["reservado"].as_f64(), s2["dados"]["disponivel"].as_f64()), (Some(0.0), Some(8.0)), "a encomenda anulada liberta a reserva: {s2}");

    // ---- segredo novo; desactivar; apagar ----
    let novo = rpc(&st, "api.webhookSegredo", json!({ "id": w["id"] })).await["segredo"].as_str().unwrap().to_string();
    assert_ne!(novo, segredo);
    rpc(&st, "api.webhookGuardar", json!({ "id": falha, "nome": "Servidor em baixo", "url": format!("http://127.0.0.1:{porta}/falha"), "eventos": ["documento.emitido"], "ativo": false })).await;
    rpc(&st, "api.webhookApagar", json!({ "id": w["id"] })).await;
    let antes = conta("artigo.alterado").await;
    rpc(&st, "artigos.guardar", json!({ "descricao": "Depois", "taxa_iva_id": 1, "preco1": 1000 })).await;
    assert_eq!(conta("artigo.alterado").await, antes, "sem webhooks activos, os gatilhos param");
    let aud = rpc(&st, "auditoria.listar", json!({ "de": db::hoje(), "ate": db::hoje(), "evento": "API_WEBHOOK" })).await;
    assert!(aud.as_array().unwrap().len() >= 4);

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Comissões de vendedores: taxa do vendedor, taxa própria da família, NC descontam (no vendedor da origem),
/// anulados não contam, e o total do mês entra no processamento de salários (rubrica 019).
#[tokio::test]
async fn comissoes_de_vendedores() {
    use chrono::Datelike;
    let (st, pasta) = base_com_admin("comissoes").await;
    let hoje = chrono::Local::now().date_naive();
    let (ano, mes) = (hoje.year(), hoje.month());
    let inicio = format!("{ano:04}-{mes:02}-01");
    let servicos = rpc(&st, "tabela.guardar", json!({ "tabela": "familias", "descricao": "Serviços" })).await["id"].as_i64().unwrap();
    let telemoveis = rpc(&st, "tabela.guardar", json!({ "tabela": "familias", "descricao": "Telemóveis" })).await["id"].as_i64().unwrap();
    let artigo = |descricao: &'static str, preco: i64, familia: Option<i64>| {
        let st = &st;
        async move { rpc(st, "artigos.guardar", json!({ "descricao": descricao, "tipo": "S", "taxa_iva_id": 1, "preco1": preco, "familia_id": familia })).await["id"].as_i64().unwrap() }
    };
    let servico = artigo("Configuração", 1_000_000, Some(servicos)).await;
    let telemovel = artigo("Telemóvel X", 10_000_000, Some(telemoveis)).await;
    let capa = artigo("Capa", 200_000, None).await;
    let func = |nome: &'static str| {
        let st = &st;
        async move { rpc(st, "rh.funcionarioGuardar", json!({ "nome": nome, "salario_base": 20000000, "desconta_inss": true, "desconta_irt": true })).await["id"].as_i64().unwrap() }
    };
    let (ana, beto, carla) = (func("Ana").await, func("Beto").await, func("Carla").await);
    let cliente = rpc(&st, "entidades.guardar", json!({ "nome": "Cliente Comissões", "nif": "5417000000" })).await["id"].as_i64().unwrap();

    // ---- taxas ----
    assert!(rpc_err(&st, "comissoes.taxaGuardar", json!({ "tipo": "VENDEDOR", "id": ana, "pct": 150 })).await.contains("entre 0 e 100"));
    assert!(rpc_err(&st, "comissoes.taxaGuardar", json!({ "tipo": "OUTRO", "id": ana, "pct": 1 })).await.contains("inválido"));
    rpc(&st, "comissoes.taxaGuardar", json!({ "tipo": "VENDEDOR", "id": ana, "pct": 2 })).await;
    rpc(&st, "comissoes.taxaGuardar", json!({ "tipo": "VENDEDOR", "id": beto, "pct": 3 })).await;
    rpc(&st, "comissoes.taxaGuardar", json!({ "tipo": "FAMILIA", "id": servicos, "pct": 10 })).await;
    let t = rpc(&st, "comissoes.taxas", Value::Null).await;
    assert_eq!(t["vendedores"].as_array().unwrap().iter().find(|v| v["id"] == ana).unwrap()["pct"], 2.0);
    assert_eq!(t["vendedores"].as_array().unwrap().iter().find(|v| v["id"] == carla).unwrap()["pct"], 0.0);
    assert_eq!(t["familias"].as_array().unwrap().iter().find(|f| f["id"] == servicos).unwrap()["pct"], 10.0);

    // ---- vendas do mês ----
    let venda = |vendedor: i64, linhas: Value| {
        let st = &st;
        async move {
            rpc(st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cliente, "vendedor_id": vendedor, "linhas": linhas })).await["documento"].clone()
        }
    };
    let liquido = |id: i64, artigo: i64| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, i64>("SELECT SUM(valor_liquido) FROM documento_linhas WHERE documento_id = ? AND artigo_id = ?").bind(id).bind(artigo).fetch_one(&pool).await.unwrap() }
    };
    let ft1 = venda(ana, json!([{ "artigo_id": servico, "quantidade": 1 }, { "artigo_id": telemovel, "quantidade": 1 }])).await;
    let ft2 = venda(beto, json!([{ "artigo_id": capa, "quantidade": 2 }])).await;
    venda(carla, json!([{ "artigo_id": servico, "quantidade": 1 }])).await;
    let anulada = venda(ana, json!([{ "artigo_id": telemovel, "quantidade": 3 }])).await;
    rpc(&st, "documentos.anular", json!({ "id": anulada["id"], "motivo": "erro de digitação no documento" })).await;
    // devolução do telemóvel, sem vendedor na NC: desconta à Ana (vendedora da factura)
    rpc(&st, "documentos.emitir", json!({ "tipo": "NC", "entidade_id": cliente, "doc_origem_id": ft1["id"], "motivo": "Devolução", "linhas": [{ "artigo_id": telemovel, "quantidade": 1 }] })).await;

    let (ft1_id, ft2_id) = (ft1["id"].as_i64().unwrap(), ft2["id"].as_i64().unwrap());
    let servico_liq = liquido(ft1_id, servico).await;
    let capa_liq = liquido(ft2_id, capa).await;
    let r = rpc(&st, "comissoes.relatorio", json!({ "de": inicio, "ate": hoje.format("%Y-%m-%d").to_string() })).await;
    let de = |id: i64| r["vendedores"].as_array().unwrap().iter().find(|v| v["vendedor_id"] == id).cloned().unwrap_or(Value::Null);
    // Ana: serviços a 10 % (taxa da família); telemóvel vendido e devolvido (base 0); a factura anulada não conta
    assert_eq!(de(ana)["base"], servico_liq, "{r}");
    assert_eq!(de(ana)["comissao"], (servico_liq as f64 * 0.10).round() as i64, "{r}");
    let tel = de(ana)["familias"].as_array().unwrap().iter().find(|f| f["familia"] == "Telemóveis").cloned().unwrap();
    assert_eq!((tel["base"].as_i64(), tel["comissao"].as_i64()), (Some(0), Some(0)));
    // Beto: artigo sem família, à sua taxa
    assert_eq!(de(beto)["comissao"], (capa_liq as f64 * 0.03).round() as i64);
    // Carla: vende, mas sem comissão (a taxa da família só vale para quem tem comissão)
    assert_eq!(de(carla)["comissao"], 0);

    // ---- lançar no salário do mês (duas vezes: substitui, não duplica) ----
    let l = rpc(&st, "comissoes.lancar", json!({ "ano": ano, "mes": mes })).await;
    assert_eq!(l["lancados"], 2, "{l}");
    rpc(&st, "comissoes.lancar", json!({ "ano": ano, "mes": mes })).await;
    let alts = rpc(&st, "rh.alteracoes", json!({ "ano": ano, "mes": mes })).await;
    let comissoes: Vec<&Value> = alts.as_array().unwrap().iter().filter(|a| a["rubrica"] == "019").collect();
    assert_eq!(comissoes.len(), 2, "{alts}");
    let sim = rpc(&st, "rh.simular", json!({ "ano": ano, "mes": mes })).await;
    let recibo_ana = sim.as_array().unwrap().iter().find(|x| x["funcionario_id"] == ana).unwrap();
    let linha = recibo_ana["linhas"].as_array().unwrap().iter().find(|x| x["rubrica"] == "019").cloned().expect("linha de comissões no recibo");
    assert_eq!(linha["valor"], de(ana)["comissao"]);
    assert_eq!(recibo_ana["total_remuneracoes"], 20000000 + de(ana)["comissao"].as_i64().unwrap(), "a comissão é remuneração");
    // mês processado: as comissões já não mudam
    rpc(&st, "rh.processar", json!({ "ano": ano, "mes": mes })).await;
    assert!(rpc_err(&st, "comissoes.lancar", json!({ "ano": ano, "mes": mes })).await.contains("já foram processados"));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Tempos das consultas mais usadas numa base com volume (para afinar os índices). Corre-se à mão sobre uma cópia:
///   KANGEST_BASE=/caminho/kigest.db cargo test --release --lib volume_tempos -- --ignored --nocapture
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn volume_tempos() {
    use chrono::Datelike;
    let Ok(base) = std::env::var("KANGEST_BASE") else { return };
    let caminho = std::path::PathBuf::from(&base);
    let pool = db::abrir(&caminho).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = caminho.parent().unwrap().to_path_buf();
    st.pasta_exportacao = st.pasta_dados.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let hoje = chrono::Local::now().date_naive();
    let (mes, ano) = (format!("{}-{:02}-01", hoje.year(), hoje.month()), format!("{}-01-01", hoje.year()));
    let h = hoje.format("%Y-%m-%d").to_string();
    let cliente: i64 = sqlx::query_scalar("SELECT entidade_id FROM documentos WHERE entidade_id <> 1 GROUP BY entidade_id ORDER BY COUNT(*) DESC LIMIT 1").fetch_one(&st.pool).await.unwrap();
    let artigo: i64 = sqlx::query_scalar("SELECT artigo_id FROM movimentos_stock GROUP BY artigo_id ORDER BY COUNT(*) DESC LIMIT 1").fetch_one(&st.pool).await.unwrap();
    let casos: Vec<(&str, &str, Value)> = vec![
        ("Painel", "dashboard", Value::Null),
        ("Documentos do mês", "documentos.listar", json!({ "de": mes, "ate": h })),
        ("Documentos: pesquisa", "documentos.listar", json!({ "q": "Cliente Volume 12" })),
        ("Documentos de um cliente", "documentos.listar", json!({ "entidade_id": cliente })),
        ("Vendas por dia (ano)", "relatorios.vendas", json!({ "de": ano, "ate": h, "agrupar": "dia" })),
        ("Vendas por artigo (ano)", "relatorios.vendas", json!({ "de": ano, "ate": h, "agrupar": "artigo" })),
        ("Vendas por família (ano)", "relatorios.vendas", json!({ "de": ano, "ate": h, "agrupar": "familia" })),
        ("Vendas por operador (ano)", "relatorios.vendas", json!({ "de": ano, "ate": h, "agrupar": "operador" })),
        ("Vendas por vendedor (ano)", "relatorios.vendas", json!({ "de": ano, "ate": h, "agrupar": "vendedor" })),
        ("Vendas por pagamento (ano)", "relatorios.vendas", json!({ "de": ano, "ate": h, "agrupar": "pagamento" })),
        ("Vendas por cliente (ano)", "relatorios.vendas", json!({ "de": ano, "ate": h, "agrupar": "cliente" })),
        ("Síntese do ano", "relatorios.sintese", json!({ "ano": hoje.year() })),
        ("Tesouraria: contas e saldos", "tesouraria.contas", Value::Null),
        ("Tesouraria: fluxo do mês", "tesouraria.fluxo", json!({ "de": mes, "ate": h })),
        ("Tesouraria: resumo mensal", "tesouraria.resumoMensal", json!({ "ano": hoje.year().to_string() })),
        ("Contas correntes: pendentes", "contas.pendentes", json!({ "tipo": "C" })),
        ("Conta corrente de um cliente", "contas.extrato", json!({ "entidade_id": cliente })),
        ("Vencidos", "contas.vencidos", json!({ "tipo": "C" })),
        ("Clientes", "entidades.listar", json!({ "tipo": "C" })),
        ("Clientes: pesquisa", "entidades.listar", json!({ "q": "Volume 21" })),
        ("Stock", "stock.listar", json!({})),
        ("Movimentos de um artigo", "stock.movimentos", json!({ "artigo_id": artigo })),
        ("Stock parado", "relatorios.stock", json!({ "situacao": "parado", "dias": 90 })),
        ("Caixa: estado", "caixa.estado", Value::Null),
    ];
    let mut total = 0.0;
    for (nome, metodo, params) in casos {
        let mut melhor = f64::MAX;
        let mut tamanho = 0;
        for _ in 0..3 {
            let t = std::time::Instant::now();
            let r = dispatch(&st, metodo, params.clone()).await;
            melhor = melhor.min(t.elapsed().as_secs_f64() * 1000.0);
            tamanho = r.map(|v| v.to_string().len()).unwrap_or_else(|e| { eprintln!("  {metodo}: {e}"); 0 });
        }
        total += melhor;
        eprintln!("{nome:<32} {melhor:>9.1} ms  {:>9} bytes", tamanho);
    }
    eprintln!("{:<32} {total:>9.1} ms", "TOTAL");
}

/// Ramos de actividade: dados de ramo nos artigos (pesquisáveis), ISBN na livraria e variantes na moda.
#[tokio::test]
async fn ramos_de_actividade() {
    let (st, pasta) = base_com_admin("ramos").await;
    assert_eq!(rpc(&st, "ramo.obter", Value::Null).await["ramo"], "comercio", "sem escolha, é comércio geral");
    assert!(rpc_err(&st, "ramo.definir", json!({ "ramo": "nave-espacial" })).await.contains("desconhecido"));

    // ---- livraria: ISBN-10 passa a ISBN-13, o autor e a editora encontram o livro ----
    rpc(&st, "ramo.definir", json!({ "ramo": "livraria" })).await;
    assert_eq!(rpc(&st, "tabelas", Value::Null).await["ramo"], "livraria");
    let livro = rpc(
        &st,
        "artigos.guardar",
        json!({ "descricao": "Mayombe", "taxa_iva_id": 1, "preco1": 450000, "codigo_barras": "972-20-1290-8",
                "atributos": { "autor": "Pepetela", "editora": "Dom Quixote", "ano": 1980, "vazio": "" } }),
    )
    .await["id"]
        .as_i64()
        .unwrap();
    let a = rpc(&st, "artigos.obter", json!({ "id": livro })).await;
    assert_eq!(a["codigo_barras"], "9789722012904");
    let at: Value = serde_json::from_str(a["atributos"].as_str().unwrap()).unwrap();
    assert_eq!(at, json!({ "autor": "Pepetela", "editora": "Dom Quixote", "ano": 1980 }));
    assert!(rpc_err(&st, "artigos.guardar", json!({ "descricao": "Livro errado", "taxa_iva_id": 1, "preco1": 1, "codigo_barras": "978-989-52-7385-9" })).await.contains("ISBN"));
    assert!(
        rpc_err(&st, "artigos.guardar", json!({ "descricao": "Mayombe (outro)", "taxa_iva_id": 1, "preco1": 1, "codigo_barras": "9789722012904" })).await.contains("já é do artigo"),
        "o mesmo ISBN não pode ficar em dois artigos"
    );
    let achados = rpc(&st, "artigos.listar", json!({ "q": "pepetela" })).await;
    assert_eq!(achados.as_array().unwrap().len(), 1, "o autor encontra o livro");
    assert!(rpc(&st, "artigos.listar", json!({ "q": "autor" })).await.as_array().unwrap().is_empty(), "o nome do campo não conta como texto");
    assert_eq!(rpc(&st, "artigos.codigo", json!({ "codigo": "9789722012904" })).await["id"], livro, "o leitor lê o ISBN");
    // gravar sem "atributos" mantém os que existem
    rpc(&st, "artigos.guardar", json!({ "id": livro, "descricao": "Mayombe (bolso)", "taxa_iva_id": 1, "preco1": 450000, "codigo_barras": "9789722012904" })).await;
    assert!(rpc(&st, "artigos.obter", json!({ "id": livro })).await["atributos"].as_str().unwrap().contains("Pepetela"));
    assert!(rpc_err(&st, "artigos.guardar", json!({ "descricao": "X", "taxa_iva_id": 1, "preco1": 1, "atributos": { "Autor": "x" } })).await.contains("inválido"));

    // ---- moda: uma camisa em 3 tamanhos × 2 cores = 6 artigos, cada um com o seu stock ----
    rpc(&st, "ramo.definir", json!({ "ramo": "moda" })).await;
    let camisa = rpc(&st, "artigos.guardar", json!({ "referencia": "CAM01", "descricao": "Camisa Polo", "taxa_iva_id": 1, "preco1": 1200000, "atributos": { "marca": "Kianda" } }))
        .await["id"]
        .as_i64()
        .unwrap();
    let eixos = json!([{ "nome": "tamanho", "valores": ["S", "M", "L"] }, { "nome": "cor", "valores": ["Azul marinho", " Branco ", ""] }]);
    let r = rpc(&st, "artigos.variantes", json!({ "artigo_id": camisa, "eixos": eixos })).await;
    let criados = r["criados"].as_array().unwrap();
    assert_eq!(criados.len(), 6);
    assert_eq!(criados[0]["referencia"], "CAM01-S-AZULMA");
    assert_eq!(criados[0]["descricao"], "Camisa Polo S / Azul marinho");
    let v = rpc(&st, "artigos.obter", json!({ "id": criados[5]["id"] })).await;
    assert_eq!(v["preco1"], 1200000, "a variante herda o preço");
    let at: Value = serde_json::from_str(v["atributos"].as_str().unwrap()).unwrap();
    assert_eq!(at, json!({ "marca": "Kianda", "modelo": "CAM01", "tamanho": "L", "cor": "Branco" }));
    assert_eq!(rpc(&st, "artigos.listar", json!({ "q": "Azul marinho" })).await.as_array().unwrap().len(), 3);
    let outra = rpc(&st, "artigos.variantes", json!({ "artigo_id": camisa, "eixos": eixos })).await;
    assert_eq!((outra["criados"].as_array().unwrap().len(), outra["existentes"].as_i64()), (0, Some(6)), "não se repetem");
    assert!(rpc_err(&st, "artigos.variantes", json!({ "artigo_id": camisa, "eixos": [] })).await.contains("Indique"));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Avenças: contratos facturados periodicamente; os períodos em atraso saem um a um e nunca em duplicado.
#[tokio::test]
async fn avencas_facturacao_periodica() {
    use chrono::{Datelike, Months};
    let (st, pasta) = base_com_admin("avencas").await;
    let hoje = chrono::Local::now().date_naive();
    let inicio = hoje.with_day(1).unwrap().checked_sub_months(Months::new(2)).unwrap();
    let servico = rpc(&st, "artigos.guardar", json!({ "descricao": "Contabilidade organizada", "tipo": "S", "taxa_iva_id": 1, "preco1": 15_000_000 })).await["id"].as_i64().unwrap();
    let cliente = rpc(&st, "entidades.guardar", json!({ "nome": "Padaria Kianda", "nif": "5417111111" })).await["id"].as_i64().unwrap();

    assert!(rpc_err(&st, "avencas.guardar", json!({ "entidade_id": 1, "descricao": "X", "periodicidade": "MENSAL", "proxima": inicio.to_string(), "linhas": [{ "artigo_id": servico, "quantidade": 1 }] }))
        .await
        .contains("cliente identificado"));
    assert!(rpc_err(&st, "avencas.guardar", json!({ "entidade_id": cliente, "descricao": "X", "periodicidade": "SEMANAL", "proxima": inicio.to_string(), "linhas": [{ "artigo_id": servico, "quantidade": 1 }] }))
        .await
        .contains("Periodicidade"));
    assert!(rpc_err(&st, "avencas.guardar", json!({ "entidade_id": cliente, "descricao": "X", "periodicidade": "MENSAL", "proxima": inicio.to_string(), "linhas": [] })).await.contains("serviço"));

    let id = rpc(
        &st,
        "avencas.guardar",
        json!({ "entidade_id": cliente, "descricao": "Contabilidade mensal", "periodicidade": "MENSAL", "proxima": inicio.to_string(),
                "linhas": [{ "artigo_id": servico, "quantidade": 1, "descricao": "Contabilidade — {periodo}", "desconto": 10 }] }),
    )
    .await["id"]
        .as_i64()
        .unwrap();
    let lista = rpc(&st, "avencas.listar", Value::Null).await;
    let a = &lista.as_array().unwrap()[0];
    assert_eq!(a["por_facturar"], true);
    assert_eq!(a["valor"], 15_390_000, "15 000 000 − 10% + IVA 14%");
    assert_eq!(rpc(&st, "dashboard", Value::Null).await["alertas"]["avencas_por_facturar"], 1);

    // três meses em atraso (o de há dois meses, o passado e o actual): três facturas, uma por mês
    let r = rpc(&st, "avencas.emitir", json!({})).await;
    let emitidos = r["emitidos"].as_array().unwrap();
    assert_eq!(emitidos.len(), 3, "{r}");
    assert!(r["erros"].as_array().unwrap().is_empty());
    let doc = rpc(&st, "documentos.obter", json!({ "id": emitidos[0]["documento_id"] })).await;
    assert_eq!(doc["documento"]["tipo_codigo"], "FT");
    assert_eq!(doc["documento"]["entidade_id"], cliente);
    let rotulo = emitidos[0]["periodo"].as_str().unwrap().to_string();
    assert!(doc["linhas"][0]["descricao"].as_str().unwrap().ends_with(&rotulo), "o período vai na linha: {}", doc["linhas"][0]["descricao"]);
    assert!(doc["documento"]["observacoes"].as_str().unwrap().contains("Contabilidade mensal"));
    let proxima = rpc(&st, "avencas.listar", Value::Null).await[0]["proxima"].as_str().unwrap().to_string();
    assert_eq!(proxima, inicio.checked_add_months(Months::new(3)).unwrap().to_string());

    // de novo: nada por facturar (nem em duplicado)
    let r2 = rpc(&st, "avencas.emitir", json!({ "ids": [id] })).await;
    assert!(r2["emitidos"].as_array().unwrap().is_empty());
    assert_eq!(rpc(&st, "dashboard", Value::Null).await["alertas"]["avencas_por_facturar"], 0);
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM avenca_emissoes WHERE avenca_id = ? AND documento_id IS NOT NULL").bind(id).fetch_one(&st.pool).await.unwrap();
    assert_eq!(n, 3);

    // com facturas emitidas, «apagar» só desactiva (fica o histórico)
    assert_eq!(rpc(&st, "avencas.apagar", json!({ "id": id })).await["desactivada"], true);
    assert_eq!(rpc(&st, "avencas.listar", Value::Null).await[0]["ativo"], 0);
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn tamanho_do_despachante_temp() {
    let (st, pasta) = base_com_admin("tamanho").await;
    let f = super::dispatch(&st, "x", Value::Null);
    eprintln!("TAMANHO dispatch = {}", std::mem::size_of_val(&f));
    let g = super::avencas::emitir(&st, serde_json::from_value(json!({})).unwrap());
    eprintln!("TAMANHO avencas::emitir = {}", std::mem::size_of_val(&g));
    let h = super::documentos::emitir(&st, serde_json::from_value(json!({"tipo":"FT"})).unwrap());
    eprintln!("TAMANHO documentos::emitir = {}", std::mem::size_of_val(&h));
    drop((f, g, h));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Servidor de licenças falso: responde às rotas do registo e do acesso web e guarda os corpos recebidos.
/// Pedidos recebidos pelo servidor de licenças falso: (caminho, corpo).
type PedidosRecebidos = std::sync::Arc<std::sync::Mutex<Vec<(String, Value)>>>;

fn licencas_falso() -> (u16, PedidosRecebidos) {
    use std::io::{Read, Write};
    let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let porta = l.local_addr().unwrap().port();
    let recebidos = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
    let r = recebidos.clone();
    std::thread::spawn(move || {
        for f in l.incoming().flatten() {
            let mut f = f;
            let mut dados = Vec::new();
            let mut b = [0u8; 8192];
            loop {
                let n = f.read(&mut b).unwrap_or(0);
                dados.extend_from_slice(&b[..n]);
                let texto = String::from_utf8_lossy(&dados).to_string();
                if let Some((cab, corpo)) = texto.split_once("\r\n\r\n") {
                    let tam: usize = cab.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse().unwrap_or(0))).unwrap_or(0);
                    if corpo.len() >= tam || n == 0 {
                        break;
                    }
                }
                if n == 0 {
                    break;
                }
            }
            let texto = String::from_utf8_lossy(&dados).to_string();
            let caminho = texto.split_whitespace().nth(1).unwrap_or("").to_string();
            let corpo: Value = serde_json::from_str(texto.split_once("\r\n\r\n").map(|x| x.1).unwrap_or("")).unwrap_or(Value::Null);
            r.lock().unwrap().push((caminho.clone(), corpo));
            let resposta = match caminho.as_str() {
                "/v1/confirmar" => json!({ "ok": true, "segredo": "segredo-do-computador-1234", "estado": "EXPERIENCIA", "licenca": null }),
                "/v1/web/estado" => json!({ "ok": true, "disponivel": true, "dominio": "kangest.ao", "nome": "kianda", "endereco": "https://kianda.kangest.ao", "neste_computador": true }),
                "/v1/web/activar" => json!({ "ok": true, "nome": "kianda", "endereco": "https://kianda.kangest.ao", "token": "token-do-tunel-1" }),
                _ => json!({ "ok": true, "licenca": null }),
            }
            .to_string();
            let _ = f.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{resposta}", resposta.len()).as_bytes());
        }
    });
    (porta, recebidos)
}

/// Acesso pela Internet: o segredo do computador vem do registo e autentica a renovação e o pedido do subdomínio;
/// o token do túnel fica cifrado e o cloudflared é lançado com ele.
#[tokio::test]
async fn acesso_pela_internet_por_subdominio() {
    let (porta_lic, recebidos) = licencas_falso();
    std::env::set_var("KANGEST_LICENCAS_URL", format!("http://127.0.0.1:{porta_lic}"));
    let (st, pasta) = base_com_admin("acesso-web").await;
    let arc = std::sync::Arc::new(st);
    // um cloudflared falso no lugar do verdadeiro (assim o teste não descarrega nada)
    let exe = pasta.join("cloudflared").join(format!("cloudflared-{}{}", super::acesso_web::VERSAO_CLOUDFLARED, std::env::consts::EXE_SUFFIX));
    std::fs::create_dir_all(exe.parent().unwrap()).unwrap();
    std::fs::write(&exe, "#!/bin/sh\necho \"$(date) INF Registered tunnel connection token=${TUNNEL_TOKEN}\" >&2\nexec sleep 30\n").unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&exe, std::fs::Permissions::from_mode(0o755)).unwrap();
    }
    let corpo = |caminho: &str| recebidos.lock().unwrap().iter().rev().find(|(c, _)| c == caminho).map(|(_, v)| v.clone());

    // fora do modo servidor: explica o que fazer (a configuração da rede destes testes é a de omissão, sozinho)
    if crate::rede::config().modo != "servidor" {
        assert!(rpc_err(&arc, "web.activar", json!({ "nome": "kianda" })).await.contains("servidor"));
    }
    // antes do registo não há segredo: explica o que fazer
    let porta = 7811;
    *super::acesso_web::SERVIDOR_TESTE.lock().unwrap() = Some(porta);
    assert!(rpc_err(&arc, "web.activar", json!({ "nome": "kianda" })).await.contains("Registe este KanGest"));

    // registo: o segredo fica cifrado na base e vai nas renovações
    rpc(&arc, "licenca.confirmar", json!({ "codigo": "123456" })).await;
    let guardado: String = sqlx::query_scalar("SELECT valor FROM config WHERE chave = 'licenca.segredo'").fetch_one(&arc.pool).await.unwrap();
    assert!(guardado.starts_with("kgs1:") && !guardado.contains("segredo-do-computador"), "{guardado}");
    sqlx::query("INSERT INTO config (chave, valor) VALUES ('copias.ultima', '2026-11-20T18:02:11'), ('copias.erro_externa', '2026-11-21T09:00:00 — a pasta externa /Volumes/PEN não está acessível')")
        .execute(&arc.pool)
        .await
        .unwrap();
    rpc(&arc, "licenca.sincronizar", json!({ "forcar": true })).await;
    let renovar = corpo("/v1/renovar").unwrap();
    assert_eq!(renovar["segredo"], "segredo-do-computador-1234");
    // o estado da instalação vai para a área do produtor: só datas e indicadores, nunca caminhos
    assert_eq!(renovar["estado"]["modo"], "loja");
    assert!(renovar["estado"]["licenca"]["estado"].is_string());
    assert_eq!(renovar["estado"]["copias"]["ultima"], "2026-11-20T18:02:11");
    assert_eq!(renovar["estado"]["copias"]["ultima_externa"], Value::Null);
    assert_eq!(renovar["estado"]["copias"]["erro_externa"], true);
    assert!(!renovar["estado"].to_string().contains("/Volumes"), "o erro da cópia externa não leva o caminho: {}", renovar["estado"]);
    // a equipa, as lojas e os postos vão para o painel da conta; nunca senhas, PIN nem segredos
    let equipa = &renovar["estado"]["equipa"];
    assert!(equipa["utilizadores"].as_array().unwrap().iter().any(|u| u["login"] == "admin" && u["perfil"] == "ADMIN" && u["ativo"] == true), "{equipa}");
    assert!(!equipa["perfis"].as_array().unwrap().is_empty() && !equipa["lojas"].as_array().unwrap().is_empty() && !equipa["postos"].as_array().unwrap().is_empty());
    let texto = equipa.to_string();
    assert!(!texto.contains("senha") && !texto.contains("pin") && !texto.contains("$argon") && !texto.contains("totp_segredo"), "{texto}");
    assert_eq!(renovar["estado"]["equipa_versao"], 0, "ainda nenhuma equipa do site aplicada");

    // activar: pede o endereço com o segredo e a porta do servidor; o token fica cifrado e o túnel liga-se
    let e = rpc(&arc, "web.activar", json!({ "nome": " Kianda " })).await;
    let pedido = corpo("/v1/web/activar").unwrap();
    assert_eq!((pedido["nome"].as_str(), pedido["porta"].as_u64(), pedido["segredo"].as_str()), (Some("kianda"), Some(porta as u64), Some("segredo-do-computador-1234")));
    assert_eq!(e["endereco"], "https://kianda.kangest.ao");
    assert_eq!(e["activo"], true);
    let token: String = sqlx::query_scalar("SELECT valor FROM config WHERE chave = 'web.token'").fetch_one(&arc.pool).await.unwrap();
    assert!(token.starts_with("kgs1:") && !token.contains("token-do-tunel"), "o token do túnel fica cifrado");
    #[cfg(unix)]
    {
        let mut ligado = false;
        for _ in 0..50 {
            let t = rpc(&arc, "web.estado", Value::Null).await["tunel"].clone();
            if t["ligado"] == true {
                ligado = true;
                assert!(t["linhas"][0].as_str().unwrap().contains("token=token-do-tunel-1"), "o token vai pelo ambiente: {t}");
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        assert!(ligado, "o cloudflared ligou o túnel");
    }
    let v = rpc(&arc, "web.estado", json!({ "verificar": true })).await;
    assert_eq!((v["remoto"]["disponivel"].as_bool(), v["remoto"]["dominio"].as_str()), (Some(true), Some("kangest.ao")));

    // desligar: pára o cloudflared, apaga o endereço no servidor e aqui
    let v = rpc(&arc, "web.desactivar", Value::Null).await;
    assert!(v.get("aviso").is_none(), "{v}");
    assert_eq!((v["activo"].as_bool(), v["endereco"].is_null(), v["tunel"]["a_correr"].as_bool()), (Some(false), true, Some(false)));
    assert!(corpo("/v1/web/desactivar").is_some());
    let auditoria: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'ACESSO_WEB'").fetch_one(&arc.pool).await.unwrap();
    assert_eq!(auditoria, 2);

    // domínio da empresa: o token do túnel dela (aqui dentro do comando de instalação do painel da Cloudflare)
    use base64::Engine;
    let token = base64::engine::general_purpose::STANDARD.encode(r#"{"a":"conta-da-loja","t":"tunel-da-loja","s":"c2VncmVkbw=="}"#);
    assert!(rpc_err(&arc, "web.activarProprio", json!({ "endereco": "gestao", "token": token })).await.contains("endereço completo"));
    assert!(rpc_err(&arc, "web.activarProprio", json!({ "endereco": "gestao.loja.ao", "token": "abc" })).await.contains("token do túnel"));
    let e = rpc(&arc, "web.activarProprio", json!({ "endereco": "https://Gestao.Loja.ao/", "token": format!("sudo cloudflared service install {token}") })).await;
    assert_eq!((e["endereco"].as_str(), e["proprio"].as_bool(), e["activo"].as_bool()), (Some("https://gestao.loja.ao"), Some(true), Some(true)));
    let cifrado: String = sqlx::query_scalar("SELECT valor FROM config WHERE chave = 'web.token'").fetch_one(&arc.pool).await.unwrap();
    assert!(cifrado.starts_with("kgs1:") && !cifrado.contains(&token));
    #[cfg(unix)]
    {
        let mut ligado = false;
        for _ in 0..50 {
            let t = rpc(&arc, "web.estado", Value::Null).await["tunel"].clone();
            if t["ligado"] == true && t["linhas"][0].as_str().unwrap().contains(&token) {
                ligado = true;
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        assert!(ligado, "o cloudflared corre com o token da empresa");
    }
    // enquanto usa o domínio da empresa, não pede um endereço do KanGest; desligar não fala com o servidor de licenças
    assert!(rpc_err(&arc, "web.activar", json!({ "nome": "kianda" })).await.contains("próprio domínio"));
    let pedidos_antes = recebidos.lock().unwrap().len();
    let v = rpc(&arc, "web.desactivar", Value::Null).await;
    assert_eq!((v["activo"].as_bool(), v["proprio"].as_bool(), v["endereco"].is_null()), (Some(false), Some(false), true));
    assert_eq!(recebidos.lock().unwrap().len(), pedidos_antes, "o túnel é da empresa: nada a apagar no servidor");
    std::env::remove_var("KANGEST_LICENCAS_URL");
    *super::acesso_web::SERVIDOR_TESTE.lock().unwrap() = None;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Verificação em dois passos: ligar com a senha e um código, entrar com código (uma vez cada), códigos de recuperação,
/// e pela Internet (túnel) a política que a exige e a recusa da entrada só com PIN.
#[tokio::test]
async fn verificacao_em_dois_passos() {
    use super::dois_passos::{codigo, de_base32};
    use crate::state::{Contexto, CONTEXTO};
    let (st, pasta) = base_com_admin("dois-passos").await;
    let passo = || chrono::Utc::now().timestamp().div_euclid(30);

    let n = rpc(&st, "auth.doisPassosNovo", Value::Null).await;
    let segredo = de_base32(n["segredo"].as_str().unwrap()).unwrap();
    assert_eq!(segredo.len(), 20);
    assert!(n["uri"].as_str().unwrap().starts_with("otpauth://totp/KanGest:admin?secret="));
    let ligar = |c: String, senha: &str| json!({ "segredo": n["segredo"], "codigo": c, "senha": senha });
    assert!(rpc_err(&st, "auth.doisPassosLigar", ligar(codigo(&segredo, passo()), "errada")).await.contains("senha"));
    let fora: String = (0..1_000_000).map(|x| format!("{x:06}")).find(|c| (-2..=2).all(|d| codigo(&segredo, passo() + d) != *c)).unwrap();
    assert!(rpc_err(&st, "auth.doisPassosLigar", ligar(fora.clone(), "1234")).await.contains("não confere"));
    let p0 = passo();
    let l = rpc(&st, "auth.doisPassosLigar", ligar(codigo(&segredo, p0), "1234")).await;
    let recuperacao: Vec<String> = serde_json::from_value(l["codigos"].clone()).unwrap();
    assert_eq!(recuperacao.len(), 8);
    let guardado: String = sqlx::query_scalar("SELECT totp_segredo FROM utilizadores WHERE login = 'admin'").fetch_one(&st.pool).await.unwrap();
    assert!(guardado.starts_with("kgs1:"), "o segredo fica cifrado");
    assert_eq!(rpc(&st, "auth.doisPassosEstado", Value::Null).await["activo"], true);

    // entrar: depois da senha certa, o código; sem sessão até lá
    rpc(&st, "auth.logout", Value::Null).await;
    let r = rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    assert_eq!(r, json!({ "dois_passos": true }));
    assert!(rpc(&st, "auth.sessao", Value::Null).await.is_null());
    rpc_err(&st, "auth.login", json!({ "login": "admin", "senha": "1234", "codigo": codigo(&segredo, p0) })).await;
    let tentativas: i64 = sqlx::query_scalar("SELECT tentativas FROM utilizadores WHERE login = 'admin'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(tentativas, 1, "o código já usado não serve outra vez e conta como falha");
    assert!(rpc_err(&st, "auth.login", json!({ "login": "admin", "senha": "errada", "codigo": codigo(&segredo, p0 + 1) })).await.contains("incorrect"));
    let s = rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234", "codigo": codigo(&segredo, p0 + 1) })).await;
    assert_eq!(s["login"], "admin");
    // código de recuperação: uma vez
    rpc(&st, "auth.logout", Value::Null).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234", "codigo": recuperacao[0].to_uppercase() })).await;
    rpc(&st, "auth.logout", Value::Null).await;
    rpc_err(&st, "auth.login", json!({ "login": "admin", "senha": "1234", "codigo": recuperacao[0] })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234", "codigo": recuperacao[1] })).await;
    assert_eq!(rpc(&st, "auth.doisPassosEstado", Value::Null).await["codigos_restantes"], 6);

    // pela Internet: com a política, quem não tem os dois passos não entra; o PIN não serve
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Ana", "login": "ana", "senha": "ana12345", "perfil": "CAIXA", "pin": "432100", "mudar_senha": false })).await;
    let pol = rpc(&st, "seguranca.obter", Value::Null).await;
    let mut nova = pol.clone();
    nova["dois_passos_internet"] = json!(true);
    nova["login_pin"] = json!(true);
    rpc(&st, "seguranca.guardar", nova).await;
    let pela_internet = |metodo: &'static str, params: Value| {
        let ctx = Contexto { sessao: std::sync::Arc::new(std::sync::Mutex::new(None)), posto: st.posto(), api_chave: None, pela_internet: true, ligacao: None };
        CONTEXTO.scope(ctx, super::dispatch(&st, metodo, params))
    };
    let e = pela_internet("auth.login", json!({ "login": "ana", "senha": "ana12345" })).await.unwrap_err().to_string();
    assert!(e.contains("dois passos"), "{e}");
    let e = pela_internet("auth.loginPin", json!({ "pin": "432100" })).await.unwrap_err().to_string();
    assert!(e.contains("PIN não se usa pela Internet"), "{e}");
    assert_eq!(pela_internet("auth.login", json!({ "login": "admin", "senha": "1234" })).await.unwrap(), json!({ "dois_passos": true }));
    // na loja, a Ana entra como sempre
    rpc(&st, "auth.logout", Value::Null).await;
    assert_eq!(rpc(&st, "auth.login", json!({ "login": "ana", "senha": "ana12345" })).await["login"], "ana");

    // o administrador repõe; o próprio desliga com senha e código
    rpc(&st, "auth.logout", Value::Null).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234", "codigo": recuperacao[2] })).await;
    assert!(rpc_err(&st, "auth.doisPassosDesligar", json!({ "senha": "1234", "codigo": fora })).await.contains("não confere"));
    rpc(&st, "auth.doisPassosDesligar", json!({ "senha": "1234", "codigo": recuperacao[3] })).await;
    assert_eq!(rpc(&st, "auth.doisPassosEstado", Value::Null).await["activo"], false);
    let ana: i64 = sqlx::query_scalar("SELECT id FROM utilizadores WHERE login = 'ana'").fetch_one(&st.pool).await.unwrap();
    rpc(&st, "utilizadores.doisPassosRepor", json!({ "id": ana })).await;
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'DOIS_PASSOS'").fetch_one(&st.pool).await.unwrap();
    assert!(n >= 4, "{n}");
    let _ = std::fs::remove_dir_all(&pasta);
}

/// «Esqueci-me da senha» no ecrã de entrada: só com a verificação em dois passos (código da aplicação ou de
/// recuperação), a mesma mensagem para tudo o que falha, códigos errados contam para o bloqueio, a autorização vale uma
/// vez e só na loja (pela Internet não).
#[tokio::test]
async fn recuperar_a_senha_com_dois_passos() {
    use super::dois_passos::{codigo, de_base32};
    use crate::state::{Contexto, CONTEXTO};
    let (st, pasta) = base_com_admin("recuperar-senha").await;
    let passo = || chrono::Utc::now().timestamp().div_euclid(30);
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Ana", "login": "ana", "senha": "ana12345", "perfil": "CAIXA", "mudar_senha": false })).await;
    let n = rpc(&st, "auth.doisPassosNovo", Value::Null).await;
    let segredo = de_base32(n["segredo"].as_str().unwrap()).unwrap();
    let p0 = passo();
    let l = rpc(&st, "auth.doisPassosLigar", json!({ "segredo": n["segredo"], "codigo": codigo(&segredo, p0), "senha": "1234" })).await;
    let recuperacao: Vec<String> = serde_json::from_value(l["codigos"].clone()).unwrap();
    rpc(&st, "auth.logout", Value::Null).await;
    let tentativas = |login: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, i64>("SELECT tentativas FROM utilizadores WHERE login = ?").bind(login).fetch_one(&pool).await.unwrap() }
    };
    let verificar = |login: &str, c: &str| json!({ "login": login, "codigo": c });
    let fora: String = (0..1_000_000).map(|x| format!("{x:06}")).find(|c| (-2..=2).all(|d| codigo(&segredo, passo() + d) != *c)).unwrap();

    // sem dois passos, ou utilizador que não existe: a mesma mensagem, e não conta como tentativa
    let e_ana = rpc_err(&st, "auth.recuperarVerificar", verificar("ana", "123456")).await;
    assert!(e_ana.contains("peça ao administrador uma senha provisória"), "{e_ana}");
    assert_eq!(rpc_err(&st, "auth.recuperarVerificar", verificar("ninguem", "123456")).await, e_ana);
    assert_eq!(tentativas("ana").await, 0);
    // código errado: a mesma mensagem, conta como tentativa falhada
    assert_eq!(rpc_err(&st, "auth.recuperarVerificar", verificar("admin", &fora)).await, e_ana);
    assert_eq!(tentativas("admin").await, 1);

    // código certo: autorização; uma senha fraca não a gasta; a boa muda a senha e desfaz as tentativas
    let r = rpc(&st, "auth.recuperarVerificar", verificar("admin", &codigo(&segredo, p0 + 1))).await;
    assert_eq!(r["nome"], "Admin");
    let token = r["token"].as_str().unwrap().to_string();
    assert_eq!(token.len(), 64);
    assert!(rpc_err(&st, "auth.recuperarConcluir", json!({ "token": token, "nova": "12" })).await.contains("caracteres"));
    rpc(&st, "auth.recuperarConcluir", json!({ "token": token, "nova": "nova-senha-9" })).await;
    assert!(rpc_err(&st, "auth.recuperarConcluir", json!({ "token": token, "nova": "outra-senha-8" })).await.contains("expirou"), "serve uma vez");
    assert!(rpc_err(&st, "auth.recuperarConcluir", json!({ "token": "inventado", "nova": "outra-senha-8" })).await.contains("expirou"));
    assert_eq!(tentativas("admin").await, 0);
    assert!(rpc_err(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await.contains("incorrect"), "a senha antiga já não serve");
    assert_eq!(rpc(&st, "auth.login", json!({ "login": "admin", "senha": "nova-senha-9" })).await, json!({ "dois_passos": true }), "os dois passos continuam");
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "nova-senha-9", "codigo": recuperacao[0] })).await;
    rpc(&st, "auth.logout", Value::Null).await;

    // com um código de recuperação, que se gasta
    let r = rpc(&st, "auth.recuperarVerificar", verificar("admin", &recuperacao[1])).await;
    rpc(&st, "auth.recuperarConcluir", json!({ "token": r["token"], "nova": "outra-senha-7" })).await;
    assert_eq!(rpc_err(&st, "auth.recuperarVerificar", verificar("admin", &recuperacao[1])).await, e_ana);
    let usados: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE detalhe LIKE 'Recuperação da senha com um código de recuperação%'")
        .fetch_one(&st.pool)
        .await
        .unwrap();
    assert_eq!(usados, 1);
    let registos: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM acessos WHERE evento = 'RECUPERACAO' AND login = 'admin'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(registos, 2);

    // pela Internet (túnel) não se recupera
    let pela_internet = |metodo: &'static str, params: Value| {
        let ctx = Contexto { sessao: std::sync::Arc::new(std::sync::Mutex::new(None)), posto: st.posto(), api_chave: None, pela_internet: true, ligacao: None };
        CONTEXTO.scope(ctx, super::dispatch(&st, metodo, params))
    };
    let e = pela_internet("auth.recuperarVerificar", verificar("admin", &recuperacao[2])).await.unwrap_err().to_string();
    assert!(e.contains("não se recupera pela Internet"), "{e}");

    // códigos errados seguidos bloqueiam a conta (política por omissão: 5); bloqueada, nem o código certo serve
    let mut ultimo = String::new();
    for _ in 0..5 {
        ultimo = rpc_err(&st, "auth.recuperarVerificar", verificar("admin", &fora)).await;
    }
    assert!(ultimo.contains("bloqueada"), "{ultimo}");
    assert!(rpc_err(&st, "auth.recuperarVerificar", verificar("admin", &recuperacao[2])).await.contains("bloqueada"));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Aparência da empresa: o jogo de cores (na instalação e em Configurações → Aparência), que se lê antes de entrar; só
/// quem configura o sistema o muda.
#[tokio::test]
async fn aparencia_jogo_de_cores() {
    // na instalação: um jogo desconhecido recusa-se antes de criar seja o que for
    let pasta = std::env::temp_dir().join(format!("kigest-aparencia-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let mut st = AppState::new(db::abrir(&pasta.join("kigest.db")).await.unwrap());
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    let setup = |cores: Value| json!({ "empresa": { "nome": "Loja Cores, Lda", "nif": "5000000001" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" }, "cores": cores });
    assert!(rpc_err(&st, "setup.inicializar", setup(json!({ "paleta": "arco-iris" }))).await.contains("desconhecido"));
    assert_eq!(rpc(&st, "setup.estado", Value::Null).await["inicializado"], false);
    rpc(&st, "setup.inicializar", setup(json!({ "paleta": "oceano" }))).await;
    assert_eq!(rpc(&st, "setup.estado", Value::Null).await["cores"], json!({ "paleta": "oceano" }));

    // em Configurações → Aparência
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    assert!(rpc_err(&st, "aparencia.guardar", json!({ "cores": { "paleta": "personalizada", "marca": "#12345", "destaque": "#e09a2b" } })).await.contains("duas cores"));
    let r = rpc(&st, "aparencia.guardar", json!({ "cores": { "paleta": "personalizada", "marca": "#1F4E8C", "destaque": " #E09A2B " } })).await;
    assert_eq!(r["cores"], json!({ "paleta": "personalizada", "marca": "#1f4e8c", "destaque": "#e09a2b" }));
    rpc(&st, "aparencia.guardar", json!({ "cores": { "paleta": "vinho", "marca": "#000000" } })).await;

    // antes de entrar, o ecrã lê as cores; sem sessão nada se muda
    rpc(&st, "auth.logout", Value::Null).await;
    assert_eq!(rpc(&st, "setup.estado", Value::Null).await["cores"], json!({ "paleta": "vinho" }));
    assert!(!rpc_err(&st, "aparencia.guardar", json!({ "cores": { "paleta": "azul" } })).await.is_empty());

    // quem não configura o sistema (perfil de caixa) não muda a aparência
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Caixa", "login": "caixa", "senha": "caixa123", "perfil": "CAIXA", "mudar_senha": false })).await;
    rpc(&st, "auth.logout", Value::Null).await;
    rpc(&st, "auth.login", json!({ "login": "caixa", "senha": "caixa123" })).await;
    assert!(rpc_err(&st, "aparencia.guardar", json!({ "cores": { "paleta": "azul" } })).await.contains("permiss"));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// O meu perfil: cada um muda o seu nome, contactos e fotografia (e só os seus); o nome novo fica na sessão e o
/// antigo no registo de acessos; o utilizador (login) e o perfil não mudam por aqui.
#[tokio::test]
async fn o_meu_perfil() {
    let (st, pasta) = base_com_admin("perfil").await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Ana", "login": "ana", "senha": "ana12345", "perfil": "CAIXA", "mudar_senha": false })).await;
    rpc(&st, "auth.logout", Value::Null).await;
    rpc(&st, "auth.login", json!({ "login": "ana", "senha": "ana12345" })).await;
    let p = rpc(&st, "auth.perfil", Value::Null).await;
    assert_eq!((p["nome"].clone(), p["login"].clone(), p["foto"].clone()), (json!("Ana"), json!("ana"), Value::Null));

    let guardar = |extra: Value| {
        let mut v = json!({ "nome": "Ana Paula", "email": "ana@loja.ao", "telefone": "923 000 111" });
        for (k, x) in extra.as_object().unwrap() {
            v[k] = x.clone();
        }
        v
    };
    assert!(rpc_err(&st, "auth.guardarPerfil", guardar(json!({ "nome": "  " }))).await.contains("nome"));
    assert!(rpc_err(&st, "auth.guardarPerfil", guardar(json!({ "email": "ana loja" }))).await.contains("email"));
    assert!(rpc_err(&st, "auth.guardarPerfil", guardar(json!({ "foto": "data:image/svg+xml;base64,PHN2Zz4=" }))).await.contains("JPEG, PNG ou WebP"));
    let foto = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
    let s = rpc(&st, "auth.guardarPerfil", guardar(json!({ "foto": foto, "login": "outra", "perfil": "ADMIN" }))).await;
    assert_eq!((s["nome"].clone(), s["login"].clone(), s["perfil"].clone()), (json!("Ana Paula"), json!("ana"), json!("CAIXA")), "o login e o perfil não mudam");
    assert_eq!(rpc(&st, "auth.sessao", Value::Null).await["nome"], "Ana Paula");
    let p = rpc(&st, "auth.perfil", Value::Null).await;
    assert_eq!((p["email"].clone(), p["telefone"].clone(), p["foto"].clone()), (json!("ana@loja.ao"), json!("923 000 111"), json!(foto)));
    // sem `foto`, a fotografia fica; com "" sai
    rpc(&st, "auth.guardarPerfil", json!({ "nome": "Ana Paula", "email": "", "telefone": "" })).await;
    let p = rpc(&st, "auth.perfil", Value::Null).await;
    assert_eq!((p["foto"].clone(), p["email"].clone()), (json!(foto), json!("")));
    rpc(&st, "auth.guardarPerfil", json!({ "nome": "Ana Paula", "foto": "" })).await;
    assert!(rpc(&st, "auth.perfil", Value::Null).await["foto"].is_null());
    let registo: String = sqlx::query_scalar("SELECT detalhe FROM acessos WHERE evento = 'PERFIL' ORDER BY id LIMIT 1").fetch_one(&st.pool).await.unwrap();
    assert_eq!(registo, "nome: «Ana» → «Ana Paula»");

    // o administrador vê a fotografia na lista; sem sessão não há perfil
    rpc(&st, "auth.guardarPerfil", json!({ "nome": "Ana Paula", "foto": foto })).await;
    rpc(&st, "auth.logout", Value::Null).await;
    assert!(!rpc_err(&st, "auth.perfil", Value::Null).await.is_empty());
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let lista = rpc(&st, "utilizadores.listar", Value::Null).await;
    let ana = lista.as_array().unwrap().iter().find(|u| u["login"] == "ana").unwrap();
    assert_eq!((ana["nome"].clone(), ana["foto"].clone()), (json!("Ana Paula"), json!(foto)));
    assert!(rpc(&st, "auth.perfil", Value::Null).await["foto"].is_null(), "o perfil é o de quem está a usar");
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Fotografias dos artigos: conferidas, miniaturas em lote para o POS e a imagem pela API.
#[tokio::test]
async fn fotografias_dos_artigos() {
    let (st, pasta) = base_com_admin("fotos").await;
    let a = rpc(&st, "artigos.guardar", json!({ "descricao": "Sumo de múcua", "taxa_iva_id": 1, "preco1": 50000 })).await["id"].as_i64().unwrap();
    let webp = |extra: &str| format!("data:image/webp;base64,{}", B64.encode([b"RIFF\x10\x00\x00\x00WEBPVP8 ".as_slice(), extra.as_bytes()].concat()));
    assert!(rpc_err(&st, "fotos.guardar", json!({ "artigo_id": a, "miniatura": "data:image/svg+xml;base64,PHN2Zz4=", "imagem": webp("x") })).await.contains("WebP, JPEG ou PNG"));
    assert!(rpc_err(&st, "fotos.guardar", json!({ "artigo_id": 9999, "miniatura": webp("m"), "imagem": webp("i") })).await.contains("encontr"));
    rpc(&st, "fotos.guardar", json!({ "artigo_id": a, "miniatura": webp("m"), "imagem": webp("imagem grande") })).await;
    let lista = rpc(&st, "artigos.listar", json!({ "q": "múcua" })).await;
    let versao = lista[0]["foto"].as_str().unwrap().to_string();
    assert!(!versao.is_empty(), "a lista diz que há foto (e de quando, para a cache)");
    let m = rpc(&st, "fotos.miniaturas", json!({ "ids": [a, 9999] })).await;
    assert_eq!(m.as_object().unwrap().len(), 1);
    assert_eq!(m[a.to_string()], webp("m"));
    assert_eq!(rpc(&st, "fotos.obter", json!({ "artigo_id": a })).await["imagem"], webp("imagem grande"));
    // trocar a foto muda a versão; apagar tira-a
    tokio::time::sleep(std::time::Duration::from_millis(5)).await;
    rpc(&st, "fotos.guardar", json!({ "artigo_id": a, "miniatura": webp("m2"), "imagem": webp("i2") })).await;
    assert_ne!(rpc(&st, "artigos.listar", json!({ "q": "múcua" })).await[0]["foto"].as_str().unwrap(), versao);
    rpc(&st, "fotos.apagar", json!({ "artigo_id": a })).await;
    assert!(rpc(&st, "artigos.listar", json!({ "q": "múcua" })).await[0]["foto"].is_null());
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Numerário em moeda estrangeira no POS: valor em Kz ao câmbio do dia, troco em Kz e gaveta conferida por moeda.
#[tokio::test]
async fn pagamento_em_moeda_estrangeira() {
    let (st, pasta) = base_com_admin("moeda_pos").await;
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Garrafão de água", "tipo": "S", "taxa_iva_id": 1, "preco1": 5_000_000 })).await["id"].as_i64().unwrap();
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 10_000_000 })).await;
    let venda = |pags: Value| json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 1 }], "pagamentos": pags });
    // sem câmbio definido não se aceita
    assert!(rpc_err(&st, "documentos.emitir", venda(json!([{ "modo": "NU", "valor": 0, "moeda": "USD", "valor_moeda": 10_000 }]))).await.contains("câmbio"));
    rpc(&st, "moedas.guardar", json!({ "codigo": "USD", "descricao": "Dólar americano", "simbolo": "US$", "cambio": 900.0 })).await;
    assert!(rpc_err(&st, "documentos.emitir", venda(json!([{ "modo": "CC", "valor": 0, "moeda": "USD", "valor_moeda": 10_000 }]))).await.contains("numerário"));

    // total 57 000 Kz (50 000 + IVA 14%) pago com 100 US$ (= 90 000 Kz): troco de 33 000 Kz
    let d = rpc(&st, "documentos.emitir", venda(json!([{ "modo": "NU", "valor": 0, "moeda": "USD", "valor_moeda": 10_000 }]))).await;
    assert_eq!(d["documento"]["total"], 5_700_000);
    assert_eq!(d["documento"]["troco"], 3_300_000);
    let pg = &d["pagamentos"][0];
    assert_eq!((pg["modo_codigo"].as_str(), pg["valor"].as_i64(), pg["moeda"].as_str(), pg["valor_moeda"].as_i64()), (Some("NU"), Some(5_700_000), Some("USD"), Some(10_000)));

    // misto: 50 US$ (45 000 Kz) + 20 000 Kz em notas para 57 000 Kz → troco 8 000 Kz das notas
    let d2 = rpc(&st, "documentos.emitir", venda(json!([{ "modo": "NU", "valor": 0, "moeda": "USD", "valor_moeda": 5_000 }, { "modo": "NU", "valor": 2_000_000 }]))).await;
    assert_eq!(d2["documento"]["troco"], 800_000);
    let soma: i64 = d2["pagamentos"].as_array().unwrap().iter().map(|p| p["valor"].as_i64().unwrap()).sum();
    assert_eq!(soma, 5_700_000, "os pagamentos somam o total (SAF-T)");

    // gaveta: kwanzas = 100 000 inicial − 33 000 de troco + 20 000 − 8 000 = 79 000; dólares = 150 US$
    let c = rpc(&st, "caixa.estado", Value::Null).await;
    assert_eq!(c["numerario_esperado"], 7_900_000, "{c}");
    let usd = &c["moedas_estrangeiras"][0];
    assert_eq!((usd["moeda"].as_str(), usd["valor"].as_i64()), (Some("USD"), Some(15_000)));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Utilizador de uma loja (servidor central com várias livrarias): só entra nos postos dela e só vê os documentos,
/// os relatórios e o painel dela; o administrador vê todas.
#[tokio::test]
async fn utilizador_de_uma_loja() {
    let (st, pasta) = base_com_admin("utilizador_loja").await;
    let lubango = rpc(&st, "tabela.guardar", json!({ "tabela": "armazens", "descricao": "Livraria do Lubango" })).await["id"].as_i64().unwrap();
    let posto_lub = rpc(&st, "posto.guardar", json!({ "descricao": "Caixa do Lubango", "armazem_id": lubango, "serie_prefixo": "L" })).await["id"].as_i64().unwrap();
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Livro", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    let fr_sede = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await["documento"]["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "armazem_id": lubango, "linhas": [{ "artigo_id": art, "quantidade": 2 }], "pagamentos": [{ "modo": "NU", "valor": 228000 }] })).await;
    // o administrador vê todas as lojas: não se lhe põe uma
    assert!(rpc_err(&st, "utilizadores.guardar", json!({ "nome": "Outro Admin", "login": "admin2", "perfil": "ADMIN", "senha": "segredo99", "armazem_id": lubango })).await.contains("administrador"));
    assert!(rpc_err(&st, "utilizadores.guardar", json!({ "nome": "X", "login": "x", "perfil": "GESTOR", "senha": "segredo99", "armazem_id": 999 })).await.contains("inválida"));
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Gerente do Lubango", "login": "gerlub", "perfil": "GESTOR", "senha": "segredo99", "mudar_senha": false, "armazem_id": lubango })).await;
    rpc(&st, "auth.logout", json!({})).await;

    // num posto de outra loja não entra
    assert!(rpc_err(&st, "auth.login", json!({ "login": "gerlub", "senha": "segredo99" })).await.contains("Livraria do Lubango"));
    // num posto da loja dele entra, e a sessão diz a loja
    st.carregar_posto(posto_lub).await.unwrap();
    let s = rpc(&st, "auth.login", json!({ "login": "gerlub", "senha": "segredo99" })).await;
    assert_eq!(s["armazem_id"], lubango);

    // documentos: só os da loja; o da sede não se abre
    let docs = rpc(&st, "documentos.listar", json!({ "tipo": "FR" })).await;
    assert_eq!(docs.as_array().unwrap().len(), 1, "{docs}");
    assert!(rpc_err(&st, "documentos.obter", json!({ "id": fr_sede })).await.contains("outra loja"));
    // relatórios: a loja dele, peça o que pedir
    let hoje = db::hoje();
    let mes = rpc(&st, "relatorios.vendas", json!({ "de": hoje, "ate": hoje, "agrupar": "dia", "armazem_id": 1 })).await;
    assert_eq!(mes[0]["total"], 228000, "{mes}");
    let ano: i64 = hoje[..4].parse().unwrap();
    let mes_n: usize = hoje[5..7].parse().unwrap();
    assert_eq!(rpc(&st, "relatorios.sintese", json!({ "ano": ano })).await["meses"][mes_n - 1]["atual"], 228000);
    // o painel inicial: as vendas de hoje da loja
    assert_eq!(rpc(&st, "dashboard", Value::Null).await["vendas_hoje"], 228000);

    // o administrador continua a ver tudo
    rpc(&st, "auth.logout", json!({})).await;
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    assert_eq!(rpc(&st, "documentos.listar", json!({ "tipo": "FR" })).await.as_array().unwrap().len(), 2);
    assert_eq!(rpc(&st, "dashboard", Value::Null).await["vendas_hoje"], 342000);
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Auditoria séria: o antes e o depois de cada ficha, sem senhas nem imagens, e o selo em cadeia que denuncia o que
/// se mexer na base de dados por fora (linhas alteradas no meio ou apagadas no fim).
#[tokio::test]
async fn auditoria_com_antes_depois_e_selo() {
    let (st, pasta) = base_com_admin("auditoria-seria").await;
    let hoje = db::hoje();

    // artigo: criar, alterar, gravar sem mudanças
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Caneta azul", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    let alterado = json!({ "id": art, "descricao": "Caneta azul BIC", "taxa_iva_id": 1, "preco1": 120000 });
    rpc(&st, "artigos.guardar", alterado.clone()).await;
    rpc(&st, "artigos.guardar", alterado).await;
    let h = rpc(&st, "auditoria.historico", json!({ "entidade": "artigos", "registo_id": art })).await;
    let h = h.as_array().unwrap();
    assert_eq!(h.len(), 2, "uma criação e uma alteração (a gravação sem mudanças não conta): {h:?}");
    assert_eq!(h[0]["acao"], "ALTERAR");
    assert_eq!(h[0]["antes"]["preco1"], 100000);
    assert_eq!(h[0]["depois"]["preco1"], 120000);
    assert_eq!(h[0]["depois"]["descricao"], "Caneta azul BIC");
    assert!(h[0]["antes"].get("taxa_iva_id").is_none(), "numa alteração só ficam os campos que mudaram");
    assert!(h[0]["detalhe"].as_str().unwrap().contains("preço 1"), "{}", h[0]["detalhe"]);
    assert_eq!(h[0]["origem"], "local");
    assert_eq!(h[0]["utilizador"], "Admin");
    assert_eq!(h[1]["acao"], "CRIAR");
    assert_eq!(h[1]["depois"]["descricao"], "Caneta azul");

    // utilizador: a senha e o PIN nunca vão para o registo
    let u = rpc(&st, "utilizadores.guardar", json!({ "nome": "Operador", "login": "caixa1", "perfil": "CAIXA", "senha": "caixa123", "mudar_senha": false })).await["id"].as_i64().unwrap();
    rpc(&st, "utilizadores.guardar", json!({ "id": u, "nome": "Operador", "login": "caixa1", "perfil": "CAIXA", "pin": "432100" })).await;
    let hu = rpc(&st, "auditoria.historico", json!({ "entidade": "utilizadores", "registo_id": u })).await;
    let texto = hu.to_string();
    let hash: String = sqlx::query_scalar("SELECT senha_hash FROM utilizadores WHERE id = ?").bind(u).fetch_one(&st.pool).await.unwrap();
    assert!(!texto.contains(&hash) && !texto.contains("caixa123") && !texto.contains("432100"), "segredos no registo: {texto}");
    assert_eq!(hu[1]["depois"]["senha_hash"], "•••");
    assert!(hu[0]["depois"]["pin_hash"].as_str().unwrap().starts_with("•••"), "{}", hu[0]);

    // configurações: só as chaves que mudaram
    rpc(&st, "seguranca.guardar", json!({ "senha_min": 9, "tentativas": 4, "bloqueio_min": 15, "inatividade_min": 10, "login_pin": true })).await;
    let cfg = rpc(&st, "auditoria.listar", json!({ "de": hoje, "ate": hoje, "entidade": "config" })).await;
    let cfg = cfg.as_array().unwrap();
    assert_eq!(cfg.len(), 1, "{cfg:?}");
    assert!(cfg[0]["depois"].as_object().unwrap().values().any(|v| v == "9"), "{}", cfg[0]);
    assert_eq!(cfg[0]["entidade_nome"], "Configurações");

    // filtros: texto, acção e utilizador
    let por_texto = rpc(&st, "auditoria.listar", json!({ "de": hoje, "ate": hoje, "texto": "BIC" })).await;
    assert!(por_texto.as_array().unwrap().iter().all(|l| l["entidade"] == "artigos"));
    assert!(!por_texto.as_array().unwrap().is_empty());
    let criacoes = rpc(&st, "auditoria.listar", json!({ "de": hoje, "ate": hoje, "evento": "CRIAR" })).await;
    assert_eq!(criacoes.as_array().unwrap().len(), 2);
    let opcoes = rpc(&st, "auditoria.opcoes", Value::Null).await;
    assert!(opcoes["acoes"].as_array().unwrap().iter().any(|a| a == "ALTERAR"));
    assert!(opcoes["fichas"].as_array().unwrap().iter().any(|f| f["nome"] == "Artigo"));

    // selo: todas as linhas seladas e a cadeia íntegra
    let sem_selo: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE selo IS NULL").fetch_one(&st.pool).await.unwrap();
    assert_eq!(sem_selo, 0);
    let v = rpc(&st, "auditoria.verificar", Value::Null).await;
    assert_eq!(v["integra"], true, "{v}");

    // pelo programa não se apaga nem se altera
    assert!(sqlx::query("DELETE FROM auditoria").execute(&st.pool).await.is_err());
    assert!(sqlx::query("UPDATE auditoria SET detalhe = 'outra coisa' WHERE id = 1").execute(&st.pool).await.is_err());
    assert!(sqlx::query("UPDATE auditoria SET selo = 'x' WHERE id = 1").execute(&st.pool).await.is_err());

    // por fora (sem os gatilhos): mudar uma linha do meio parte a cadeia nessa linha
    let alvo: i64 = sqlx::query_scalar("SELECT id FROM auditoria WHERE acao = 'ALTERAR' AND entidade = 'artigos'").fetch_one(&st.pool).await.unwrap();
    sqlx::query("DROP TRIGGER auditoria_nao_se_altera").execute(&st.pool).await.unwrap();
    sqlx::query("UPDATE auditoria SET depois = '{\"preco1\":110000}' WHERE id = ?").bind(alvo).execute(&st.pool).await.unwrap();
    let v = rpc(&st, "auditoria.verificar", Value::Null).await;
    assert_eq!(v["integra"], false);
    assert_eq!(v["problema"]["id"], alvo, "{v}");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);

    // noutra base: apagar as últimas linhas por fora fica escrito no próprio registo
    let (st, pasta) = base_com_admin("auditoria-quebra").await;
    rpc(&st, "entidades.guardar", json!({ "nome": "Cliente A", "nif": "5417000001" })).await;
    rpc(&st, "entidades.guardar", json!({ "nome": "Cliente B", "nif": "5417000002" })).await;
    assert_eq!(rpc(&st, "auditoria.verificar", Value::Null).await["integra"], true);
    let ultimo: i64 = sqlx::query_scalar("SELECT MAX(id) FROM auditoria").fetch_one(&st.pool).await.unwrap();
    sqlx::query("DROP TRIGGER auditoria_nao_se_apaga").execute(&st.pool).await.unwrap();
    sqlx::query("DELETE FROM auditoria WHERE id = ?").bind(ultimo).execute(&st.pool).await.unwrap();
    // a actividade seguinte dá pela falta e deixa-o escrito, selado
    rpc(&st, "entidades.guardar", json!({ "nome": "Cliente C", "nif": "5417000003" })).await;
    let quebra: String = sqlx::query_scalar("SELECT detalhe FROM auditoria WHERE acao = 'AUDITORIA_QUEBRA'").fetch_one(&st.pool).await.unwrap();
    assert!(quebra.contains(&format!("n.º {ultimo}")), "{quebra}");
    let v = rpc(&st, "auditoria.verificar", Value::Null).await;
    assert_eq!(v["integra"], false);
    assert_eq!(v["quebras"], 1);
    assert!(v["problema"]["motivo"].as_str().unwrap().contains("fora do KanGest"), "{v}");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// CRUD seguros: eliminar só o que nunca foi usado (o resto fica desactivado), acções em lote e avisos de duplicados.
#[tokio::test]
async fn eliminar_com_seguranca_e_accoes_em_lote() {
    let (st, pasta) = base_com_admin("cruds").await;
    let hoje = db::hoje();

    // artigo nunca usado: elimina-se de vez
    let novo = rpc(&st, "artigos.guardar", json!({ "descricao": "Artigo de teste", "taxa_iva_id": 1, "preco1": 10000, "codigo_barras": "7700001" })).await["id"].as_i64().unwrap();
    assert_eq!(rpc(&st, "artigos.codigoUsado", json!({ "codigo": "7700001" })).await["id"], novo);
    assert!(rpc(&st, "artigos.codigoUsado", json!({ "codigo": "7700001", "id": novo })).await.is_null());
    assert_eq!(rpc(&st, "artigos.eliminar", json!({ "id": novo })).await["eliminado"], true);
    let existe: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM artigos WHERE id = ?").bind(novo).fetch_one(&st.pool).await.unwrap();
    assert_eq!(existe, 0);
    let h = rpc(&st, "auditoria.historico", json!({ "entidade": "artigos", "registo_id": novo })).await;
    assert_eq!(h[0]["acao"], "ELIMINAR");
    assert_eq!(h[0]["antes"]["descricao"], "Artigo de teste");

    // artigo com movimentos: fica desactivado (e reactiva-se em lote)
    let usado = rpc(&st, "artigos.guardar", json!({ "descricao": "Feijão 1kg", "taxa_iva_id": 1, "preco1": 87720 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": usado, "quantidade": 5, "preco_unitario": 50000 }] })).await;
    let r = rpc(&st, "artigos.eliminar", json!({ "id": usado })).await;
    assert_eq!(r["desactivado"], true, "{r}");
    assert_eq!(rpc(&st, "auditoria.historico", json!({ "entidade": "artigos", "registo_id": usado })).await[0]["acao"], "DESACTIVAR");
    rpc(&st, "artigos.lote", json!({ "ids": [usado], "accao": "activar" })).await;
    assert_eq!(rpc(&st, "artigos.obter", json!({ "id": usado })).await["ativo"], 1);

    // preços em lote: +10% no PVP 1, arredondado a 50 Kz (1 000,00 c/ IVA → 1 100,00)
    let pvp = rpc(&st, "artigos.obter", json!({ "id": usado })).await["preco1_iva"].as_i64().unwrap();
    assert_eq!(pvp, 100001, "PVP de partida");
    let r = rpc(&st, "artigos.lote", json!({ "ids": [usado], "accao": "preco", "percentagem": 10, "arredondar": 50 })).await;
    assert_eq!(r["alterados"], 1);
    assert_eq!(rpc(&st, "artigos.obter", json!({ "id": usado })).await["preco1_iva"], 110000);
    assert!(rpc_err(&st, "artigos.lote", json!({ "ids": [usado], "accao": "preco", "percentagem": 0 })).await.contains("percentagem"));
    let familia = rpc(&st, "tabela.guardar", json!({ "tabela": "familias", "descricao": "Mercearia" })).await["id"].as_i64().unwrap();
    rpc(&st, "artigos.lote", json!({ "ids": [usado], "accao": "familia", "familia_id": familia })).await;
    assert_eq!(rpc(&st, "artigos.obter", json!({ "id": usado })).await["familia_id"], familia);
    let alt = rpc(&st, "auditoria.listar", json!({ "de": hoje, "ate": hoje, "entidade": "artigos", "registo_id": usado, "evento": "ALTERAR" })).await;
    assert!(alt.as_array().unwrap().iter().any(|l| l["antes"]["pvp1"].is_number() || l["antes"]["preco1"] == 87720), "{alt}");

    // entidades: sem documentos elimina-se; com documentos desactiva-se e sai da lista
    let sem = rpc(&st, "entidades.guardar", json!({ "nome": "Cliente Sem Nada", "nif": "5417000010" })).await["id"].as_i64().unwrap();
    assert_eq!(rpc(&st, "entidades.nifUsado", json!({ "nif": "5417000010" })).await["id"], sem);
    assert_eq!(rpc(&st, "entidades.eliminar", json!({ "id": sem })).await["eliminado"], true);
    let com = rpc(&st, "entidades.guardar", json!({ "nome": "Cliente Com Proforma", "nif": "5417000011" })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "PP", "entidade_id": com, "linhas": [{ "artigo_id": usado, "quantidade": 1 }] })).await;
    assert_eq!(rpc(&st, "entidades.eliminar", json!({ "id": com })).await["desactivado"], true);
    let activos = rpc(&st, "entidades.listar", json!({ "tipo": "C", "q": "Proforma" })).await;
    assert_eq!(activos.as_array().unwrap().len(), 0);
    let todos = rpc(&st, "entidades.listar", json!({ "tipo": "C", "q": "Proforma", "inativos": true })).await;
    assert_eq!(todos[0]["ativo"], 0);
    // reactivar: recusado se o NIF já estiver noutra ficha activa
    let outra = rpc(&st, "entidades.guardar", json!({ "nome": "Mesmo NIF", "nif": "5417000011" })).await["id"].as_i64().unwrap();
    assert!(rpc_err(&st, "entidades.lote", json!({ "ids": [com], "accao": "activar" })).await.contains("Mesmo NIF"));
    rpc(&st, "entidades.lote", json!({ "ids": [outra], "accao": "desactivar" })).await;
    assert_eq!(rpc(&st, "entidades.lote", json!({ "ids": [com], "accao": "activar" })).await["alterados"], 1);
    assert!(rpc_err(&st, "entidades.eliminar", json!({ "id": 1 })).await.contains("Consumidor Final"));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Leitor de códigos: prefixo AIM, UPC-A contra EAN-13, GS1 (DataMatrix dos medicamentos) com lote e validade,
/// ISBN-10, e associar a um artigo um código que o leitor não conhecia.
#[tokio::test]
async fn leitor_de_codigos() {
    use super::catalogo::{gtin_valido, interpretar_codigo};
    assert!(gtin_valido("5601234567892") && gtin_valido("012345678905") && gtin_valido("05601234567892") && gtin_valido("96385074"));
    assert!(!gtin_valido("5601234567890"));
    let l = interpretar_codigo("]E05601234567892\r");
    assert_eq!(l.limpo, "5601234567892");
    assert!(interpretar_codigo("012345678905").candidatos.contains(&"0012345678905".to_string()));
    // DataMatrix com o prefixo AIM: GTIN e validade
    let g = interpretar_codigo("]d2010560123456789217271231");
    assert_eq!(g.gs1.as_ref().unwrap()["validade"], "2027-12-31");
    // validade só com o mês (dia 00), lote até ao separador FNC1, série
    let g = interpretar_codigo("01056012345678921727120010LOTE42\u{1d}21SER9");
    let gs1 = g.gs1.expect("GS1");
    assert_eq!(gs1["gtin"], "05601234567892");
    assert_eq!(gs1["validade"], "2027-12");
    assert_eq!(gs1["lote"], "LOTE42");
    assert_eq!(gs1["serie"], "SER9");
    assert!(g.candidatos.contains(&"5601234567892".to_string()));
    // com parênteses (o texto impresso por baixo)
    let g = interpretar_codigo("(01)05601234567892(17)271231(10)L7");
    assert_eq!(g.gs1.unwrap()["lote"], "L7");
    // ISBN-10 com hífenes → ISBN-13
    assert!(interpretar_codigo("0-306-40615-2").candidatos.contains(&"9780306406157".to_string()));

    let (st, pasta) = base_com_admin("leitor").await;
    let arroz = rpc(&st, "artigos.guardar", json!({ "descricao": "Arroz", "taxa_iva_id": 1, "preco1": 100000, "codigo_barras": "5601234567892" })).await["id"].as_i64().unwrap();
    let cola = rpc(&st, "artigos.guardar", json!({ "descricao": "Cola lata", "taxa_iva_id": 1, "preco1": 30000, "codigo_barras": "0012345678905" })).await["id"].as_i64().unwrap();
    assert_eq!(rpc(&st, "artigos.codigo", json!({ "codigo": "]E05601234567892" })).await["id"], arroz);
    assert_eq!(rpc(&st, "artigos.codigo", json!({ "codigo": "012345678905" })).await["id"], cola, "UPC-A de 12 algarismos encontra o EAN-13 com o zero");
    let r = rpc(&st, "artigos.codigo", json!({ "codigo": "01056012345678921727123110L9\u{1d}" })).await;
    assert_eq!(r["id"], arroz);
    assert_eq!(r["gs1"]["validade"], "2027-12-31");
    // a API de integração lê da mesma maneira
    assert_eq!(super::catalogo::ler_codigo(&st.pool, "012345678905").await.unwrap(), Some((cola, None)));

    // código desconhecido: associa-se a um artigo (caixa de 6) e passa a vender 6
    assert!(rpc(&st, "artigos.codigo", json!({ "codigo": "7891234567895" })).await.is_null());
    let r = rpc(&st, "artigos.associarCodigo", json!({ "artigo_id": cola, "codigo": "7891234567895", "quantidade": 6, "descricao": "Caixa de 6" })).await;
    assert_eq!(r["id"], cola);
    assert_eq!(r["quantidade_lida"], 6.0);
    assert_eq!(rpc(&st, "artigos.codigo", json!({ "codigo": "7891234567895" })).await["quantidade_lida"], 6.0);
    assert!(rpc_err(&st, "artigos.associarCodigo", json!({ "artigo_id": arroz, "codigo": "7891234567895" })).await.contains("Cola lata"));
    assert!(rpc_err(&st, "artigos.associarCodigo", json!({ "artigo_id": arroz, "codigo": "012345678905" })).await.contains("já está"));
    let h = rpc(&st, "auditoria.historico", json!({ "entidade": "artigos", "registo_id": cola })).await;
    assert_eq!(h[0]["depois"]["outro_codigo"], "7891234567895");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Moedas no pagamento do POS: só as escolhidas (na instalação ou em Tabelas → Moedas), activas e com câmbio.
#[tokio::test]
async fn moedas_aceites_no_pos() {
    // instalação: escolhe-se o dólar com o câmbio; sem câmbio é recusado
    let pasta = std::env::temp_dir().join(format!("kigest-moedas-pos-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let st = AppState::new(db::abrir(&pasta.join("kigest.db")).await.unwrap());
    let base = json!({ "empresa": { "nome": "Loja Teste, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } });
    let mut sem_cambio = base.clone();
    sem_cambio["moedas_pos"] = json!([{ "codigo": "USD", "cambio": 0 }]);
    assert!(rpc_err(&st, "setup.inicializar", sem_cambio).await.contains("câmbio"));
    let mut com = base.clone();
    com["moedas_pos"] = json!([{ "codigo": "USD", "cambio": 956.45 }]);
    rpc(&st, "setup.inicializar", com).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let moedas = rpc(&st, "moedas.listar", Value::Null).await;
    let m = |c: &str| moedas.as_array().unwrap().iter().find(|x| x["codigo"] == c).unwrap().clone();
    assert_eq!(m("USD")["pos"], 1);
    assert_eq!(m("USD")["cambio"], 956.45);
    assert_eq!(m("EUR")["pos"], 0);

    // Tabelas → Moedas: aceitar exige câmbio; gravar sem dizer mantém; desmarcar tira
    assert!(rpc_err(&st, "moedas.guardar", json!({ "codigo": "EUR", "descricao": "Euro", "simbolo": "€", "cambio": 0, "pos": true })).await.contains("câmbio"));
    rpc(&st, "moedas.guardar", json!({ "codigo": "EUR", "descricao": "Euro", "simbolo": "€", "cambio": 1100, "pos": true })).await;
    rpc(&st, "moedas.guardar", json!({ "codigo": "EUR", "descricao": "Euro", "simbolo": "€", "cambio": 1105 })).await;
    let eur = |v: &Value| v.as_array().unwrap().iter().find(|x| x["codigo"] == "EUR").unwrap()["pos"].clone();
    assert_eq!(eur(&rpc(&st, "moedas.listar", Value::Null).await), 1);
    rpc(&st, "moedas.guardar", json!({ "codigo": "EUR", "descricao": "Euro", "simbolo": "€", "cambio": 1105, "pos": false })).await;
    assert_eq!(eur(&rpc(&st, "moedas.listar", Value::Null).await), 0);
    assert!(rpc_err(&st, "moedas.guardar", json!({ "codigo": "AOA", "descricao": "Kwanza", "simbolo": "Kz", "cambio": 1, "pos": true })).await.contains("Kwanza"));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Tipo de inventário do SAF-T por artigo (M, P, A, S, T): na ficha, em lote, no ficheiro e na importação do KIGEST.
#[tokio::test]
async fn tipo_de_inventario_no_saft() {
    use super::importar::tipo_inventario_pela_descricao as pela_descricao;
    assert_eq!(pela_descricao("Mercadorias"), Some("M"));
    assert_eq!(pela_descricao("Matérias-primas, subsidiárias e de consumo"), Some("P"));
    assert_eq!(pela_descricao("Produtos acabados e intermédios"), Some("A"));
    assert_eq!(pela_descricao("Subprodutos, desperdícios e refugos"), Some("S"));
    assert_eq!(pela_descricao("Produtos e trabalhos em curso"), Some("T"));
    assert_eq!(pela_descricao("Outra coisa"), None);

    let (st, pasta) = base_com_admin("tipo-inventario").await;
    let farinha = rpc(&st, "artigos.guardar", json!({ "descricao": "Farinha (matéria-prima)", "taxa_iva_id": 1, "preco1": 50000, "tipo_inventario": "p" })).await["id"].as_i64().unwrap();
    let pao = rpc(&st, "artigos.guardar", json!({ "descricao": "Pão", "taxa_iva_id": 1, "preco1": 10000 })).await["id"].as_i64().unwrap();
    assert_eq!(rpc(&st, "artigos.obter", json!({ "id": pao })).await["tipo_inventario"], "M", "por omissão: mercadoria");
    assert_eq!(rpc(&st, "artigos.obter", json!({ "id": farinha })).await["tipo_inventario"], "P");
    assert!(rpc_err(&st, "artigos.guardar", json!({ "descricao": "X", "taxa_iva_id": 1, "preco1": 1, "tipo_inventario": "Z" })).await.contains("Tipo de inventário"));
    // gravar sem o tipo mantém o que estava
    rpc(&st, "artigos.guardar", json!({ "id": farinha, "descricao": "Farinha de trigo", "taxa_iva_id": 1, "preco1": 50000 })).await;
    assert_eq!(rpc(&st, "artigos.obter", json!({ "id": farinha })).await["tipo_inventario"], "P");
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": farinha, "quantidade": 10, "preco_unitario": 20000 }, { "artigo_id": pao, "quantidade": 5, "preco_unitario": 5000 }] })).await;
    // em lote: o pão passa a produto acabado
    rpc(&st, "artigos.lote", json!({ "ids": [pao], "accao": "tipo_inventario", "tipo_inventario": "A" })).await;
    assert!(rpc_err(&st, "artigos.lote", json!({ "ids": [pao], "accao": "tipo_inventario", "tipo_inventario": "Q" })).await.contains("tipo de inventário"));
    let ano: i32 = db::hoje()[..4].parse().unwrap();
    let inv = rpc(&st, "saft.inventario", json!({ "ano": ano })).await;
    let linha = |d: &str| inv["linhas"].as_array().unwrap().iter().find(|l| l["descricao"] == d).unwrap().clone();
    assert_eq!(linha("Farinha de trigo")["tipo"], "Matérias-primas, subsidiárias e de consumo");
    assert_eq!(linha("Farinha de trigo")["tipo_codigo"], "P");
    assert_eq!(linha("Pão")["tipo"], "Produtos acabados e intermédios");
    let tipos: Vec<&str> = inv["por_tipo"].as_array().unwrap().iter().map(|t| t["codigo"].as_str().unwrap()).collect();
    assert_eq!(tipos, vec!["P", "A"], "{}", inv["por_tipo"]);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Retenção na fonte feita no pagamento: o cliente retém ao pagar (recibo com o recebido mais o retido) e a
/// retenção habitual na ficha do cliente. O SAF-T leva a retenção no pagamento.
#[tokio::test]
async fn retencao_no_recibo_e_habitual_do_cliente() {
    let (st, pasta) = base_com_admin("retencao-recibo").await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let servico = rpc(&st, "artigos.guardar", json!({ "descricao": "Manutenção", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    // retenção habitual: na ficha do cliente; desconhecida recusada; «» tira
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Empresa Grande, SA", "nif": "5417000099", "retencao": "II" })).await["id"].as_i64().unwrap();
    assert_eq!(rpc(&st, "entidades.obter", json!({ "id": cli })).await["retencao"], "II");
    assert!(rpc_err(&st, "entidades.guardar", json!({ "id": cli, "nome": "Empresa Grande, SA", "nif": "5417000099", "retencao": "ZZ" })).await.contains("ZZ"));
    rpc(&st, "entidades.guardar", json!({ "id": cli, "nome": "Empresa Grande, SA", "nif": "5417000099" })).await;
    assert_eq!(rpc(&st, "entidades.obter", json!({ "id": cli })).await["retencao"], "II", "sem o campo mantém");
    // gravar a ficha tal como a lista a devolve (o `estado` vem como número da base)
    let mut ficha = rpc(&st, "entidades.obter", json!({ "id": cli })).await;
    ficha["telefone"] = json!("923000000");
    assert_eq!(ficha["estado"], 0);
    rpc(&st, "entidades.guardar", ficha).await;
    assert_eq!(rpc(&st, "entidades.obter", json!({ "id": cli })).await["telefone"], "923000000");

    // factura a crédito de 1 000,00 + IVA 14% = 1 140,00
    let ft = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": servico, "quantidade": 1 }] })).await;
    let ft_id = ft["documento"]["id"].as_i64().unwrap();
    assert_eq!(ft["documento"]["total"], 114000);
    // recibo: o cliente retém 6,5% de Imposto Industrial sobre 1 000,00 (65,00) e paga 1 075,00
    let rc_falta = rpc_err(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": cli, "liquidar": [{ "documento_id": ft_id, "valor": 114000 }], "retencoes": [{ "codigo": "II" }], "pagamentos": [{ "modo": "TB", "valor": 100000 }] })).await;
    assert!(rc_falta.contains("insuficiente"), "{rc_falta}");
    let rc = rpc(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": cli, "liquidar": [{ "documento_id": ft_id, "valor": 114000 }], "retencoes": [{ "codigo": "II" }], "pagamentos": [{ "modo": "TB", "valor": 107500 }] })).await;
    assert_eq!(rc["documento"]["total"], 114000);
    assert_eq!(rc["documento"]["total_retencao"], 6500);
    let pendente: i64 = sqlx::query_scalar("SELECT valor_pendente FROM documentos WHERE id = ?").bind(ft_id).fetch_one(&st.pool).await.unwrap();
    assert_eq!(pendente, 0, "o recebido mais o retido liquidam a factura toda");
    let extrato = rpc(&st, "contas.extrato", json!({ "entidade_id": cli })).await;
    assert_eq!(extrato["saldo"], 0, "{extrato}");

    // o valor retido pode vir escrito (o do comprovativo do cliente); a parte de outra factura
    let ft2 = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": servico, "quantidade": 2 }] })).await["documento"]["id"].as_i64().unwrap();
    let rc2 = rpc(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": cli, "liquidar": [{ "documento_id": ft2, "valor": 114000 }], "retencoes": [{ "codigo": "II", "valor": 6000 }], "pagamentos": [{ "modo": "NU", "valor": 108000 }] })).await;
    assert_eq!(rc2["documento"]["total_retencao"], 6000, "metade da factura: base 1 000,00; vale o valor escrito");
    // factura com a retenção já na emissão: o recibo não a repete
    let ft3 = rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": servico, "quantidade": 1 }], "retencoes": [{ "codigo": "II" }] })).await["documento"]["id"].as_i64().unwrap();
    let e = rpc_err(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": cli, "liquidar": [{ "documento_id": ft3, "valor": 107500 }], "retencoes": [{ "codigo": "II" }], "pagamentos": [{ "modo": "NU", "valor": 107500 }] })).await;
    assert!(e.contains("não se repete"), "{e}");

    // SAF-T: o pagamento leva a retenção (recebido + retido = total)
    let saft = rpc(&st, "saft.exportar", json!({ "de": "2000-01-01", "ate": "2100-12-31" })).await;
    validar_xsd(saft["ficheiro"].as_str().unwrap());
    let xml = std::fs::read_to_string(saft["ficheiro"].as_str().unwrap()).unwrap();
    let pagamento = xml.split("<Payment>").nth(1).expect("um pagamento");
    assert!(pagamento.contains("<PaymentAmount>1075.00</PaymentAmount>"), "{pagamento}");
    assert!(pagamento.contains("<WithholdingTaxType>II</WithholdingTaxType>") && pagamento.contains("<WithholdingTaxAmount>65.00</WithholdingTaxAmount>"), "{pagamento}");
    assert!(pagamento.find("</DocumentTotals>").unwrap() < pagamento.find("<WithholdingTax>").unwrap(), "a retenção vem depois dos totais");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Dados pessoais e de contacto na ficha do cliente: gravar, validar, manter quando não vêm, apagar com «».
#[tokio::test]
async fn dados_pessoais_do_cliente() {
    let (st, pasta) = base_com_admin("dados-pessoais").await;
    let base = json!({ "nome": "Ana Domingos", "nif": "001234567LA041", "telefone": "923000111" });
    let mut ficha = base.clone();
    for (k, v) in [("pessoa_contacto", "Ana"), ("telefone2", "912000222"), ("data_nascimento", "1990-05-17"), ("sexo", "f"), ("documento_identificacao", "001234567LA041"), ("nacionalidade", "Angolana"), ("profissao", "Enfermeira")] {
        ficha[k] = json!(v);
    }
    let id = rpc(&st, "entidades.guardar", ficha).await["id"].as_i64().unwrap();
    let e = rpc(&st, "entidades.obter", json!({ "id": id })).await;
    assert_eq!(e["sexo"], "F");
    assert_eq!(e["data_nascimento"], "1990-05-17");
    assert_eq!(e["profissao"], "Enfermeira");
    assert_eq!(e["telefone2"], "912000222");
    // validações
    for (k, v, msg) in [("data_nascimento", "2999-01-01", "entre 1900"), ("data_nascimento", "17/05/1990", "inválida"), ("sexo", "X", "M ou F")] {
        let mut f = base.clone();
        f["id"] = json!(id);
        f[k] = json!(v);
        assert!(rpc_err(&st, "entidades.guardar", f).await.contains(msg), "{k}={v}");
    }
    // sem os campos: mantêm-se; com «»: apagam-se
    let mut f = base.clone();
    f["id"] = json!(id);
    rpc(&st, "entidades.guardar", f.clone()).await;
    assert_eq!(rpc(&st, "entidades.obter", json!({ "id": id })).await["profissao"], "Enfermeira");
    f["profissao"] = json!("");
    rpc(&st, "entidades.guardar", f).await;
    assert!(rpc(&st, "entidades.obter", json!({ "id": id })).await["profissao"].is_null());
    let h = rpc(&st, "auditoria.historico", json!({ "entidade": "entidades", "registo_id": id })).await;
    assert_eq!(h[0]["antes"]["profissao"], "Enfermeira", "{}", h[0]);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Tops do painel à escolha: artigos, clientes, famílias, operadores; por valor ou quantidade; num período.
#[tokio::test]
async fn tops_do_painel() {
    let (st, pasta) = base_com_admin("tops").await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let bebidas = rpc(&st, "tabela.guardar", json!({ "tabela": "familias", "descricao": "Bebidas" })).await["id"].as_i64().unwrap();
    let agua = rpc(&st, "artigos.guardar", json!({ "descricao": "Água", "taxa_iva_id": 1, "preco1": 10000, "familia_id": bebidas, "tipo": "S" })).await["id"].as_i64().unwrap();
    let mesa = rpc(&st, "artigos.guardar", json!({ "descricao": "Mesa", "taxa_iva_id": 1, "preco1": 500000, "tipo": "S" })).await["id"].as_i64().unwrap();
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Escola Kianda", "nif": "5417000123" })).await["id"].as_i64().unwrap();
    // 10 águas a pronto (114,00 cada com IVA = 1 140,00) e uma mesa a crédito (5 700,00)
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": agua, "quantidade": 10 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": mesa, "quantidade": 1 }] })).await;
    let top = |tipo: &str, ordem: &str| rpc(&st, "relatorios.top", json!({ "tipo": tipo, "periodo": "mes", "ordem": ordem }));
    let nomes = |v: &Value| v["linhas"].as_array().unwrap().iter().map(|l| l["nome"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    assert_eq!(nomes(&top("artigos", "valor").await), vec!["Mesa", "Água"]);
    assert_eq!(nomes(&top("artigos", "quantidade").await), vec!["Água", "Mesa"]);
    let clientes = top("clientes", "valor").await;
    assert_eq!(nomes(&clientes)[0], "Escola Kianda");
    assert_eq!(nomes(&clientes).len(), 2, "o mesmo cliente não se repete: {:?}", nomes(&clientes));
    assert_eq!(clientes["total_periodo"], 114000 + 570000);
    assert_eq!(nomes(&top("familias", "valor").await), vec!["(sem família)", "Bebidas"]);
    assert_eq!(nomes(&top("operadores", "quantidade").await), vec!["Admin"]);
    assert_eq!(top("operadores", "quantidade").await["linhas"][0]["quantidade"], 2);
    assert!(rpc_err(&st, "relatorios.top", json!({ "tipo": "x" })).await.contains("Tipo inválido"));
    assert!(rpc_err(&st, "relatorios.top", json!({ "periodo": "seculo" })).await.contains("Período inválido"));
    // os menos vendidos: do que vendeu menos para o que vendeu mais
    let menos = rpc(&st, "relatorios.top", json!({ "tipo": "artigos", "periodo": "mes", "ordem": "valor", "sentido": "asc" })).await;
    assert_eq!(nomes(&menos), vec!["Água", "Mesa"]);
    // os parados: com stock e sem vendas no período (as águas e a mesa são serviços, sem stock)
    let livro = rpc(&st, "artigos.guardar", json!({ "descricao": "Livro parado", "taxa_iva_id": 1, "preco1": 250000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": livro, "quantidade": 5, "preco_unitario": 100000 }] })).await;
    let parados = rpc(&st, "relatorios.top", json!({ "tipo": "sem_vendas", "periodo": "mes" })).await;
    assert_eq!(nomes(&parados), vec!["Livro parado"]);
    assert_eq!(parados["linhas"][0]["quantidade"].as_f64(), Some(5.0));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// As vendas do site nos relatórios do KanGest (parte I): a lista das encomendas pagas da loja online, com o cliente,
/// o canal e a FR; e, nas listas de documentos e de clientes, a FR de uma encomenda (a Consumidor Final) mostra o nome
/// do cliente da encomenda e «loja online», sem mexer no documento.
#[tokio::test]
async fn vendas_da_loja_online_nos_relatorios() {
    let (st, pasta) = base_com_admin("relatorios-loja-online").await;
    let livro = rpc(&st, "artigos.guardar", json!({ "descricao": "O Desejado", "tipo": "S", "taxa_iva_id": 1, "preco1": 500000 })).await["id"].as_i64().unwrap();
    let hoje = db::hoje();
    sqlx::query("INSERT INTO loja_encomendas (id, numero, estado, pagamento, total, cliente, levantamento, dados) VALUES ('e-1', 'LIV-77', 'processing', 'paid', 5700, 'Rui Manuel', 1, ?)")
        .bind(json!({ "pago_em": format!("{hoje}T10:00:00+01:00"), "canal": "whatsapp" }).to_string())
        .execute(&st.pool)
        .await
        .unwrap();
    let vendas = |agrupar: &str| rpc(&st, "relatorios.vendas", json!({ "de": hoje, "ate": hoje, "agrupar": agrupar }));
    let online = vendas("loja_online").await;
    assert_eq!(online.as_array().unwrap().len(), 1, "{online}");
    let chave = online[0]["chave"].as_str().unwrap().to_string();
    assert!(chave.contains("LIV-77") && chave.contains("Rui Manuel") && chave.contains("whatsapp") && chave.contains("levantamento na loja") && chave.contains("sem FR ainda"), "{chave}");
    assert_eq!(online[0]["total"], 570000, "do site em kwanzas, aqui em cêntimos");

    // a FR da encomenda, emitida pela loja online (a chave da API), a Consumidor Final
    let fr = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "referencia": "LIV-77", "linhas": [{ "artigo_id": livro, "quantidade": 1 }], "pagamentos": [{ "modo": "TB", "valor": 570000 }] })).await;
    sqlx::query("UPDATE documentos SET api_chave_id = 1 WHERE id = ?").bind(fr["documento"]["id"].as_i64().unwrap()).execute(&st.pool).await.unwrap();
    let numero = fr["documento"]["numero_doc"].as_str().unwrap().to_string();
    assert!(vendas("loja_online").await[0]["chave"].as_str().unwrap().contains(&numero), "a FR aparece na encomenda");
    let docs = vendas("documento").await;
    let linha = docs.as_array().unwrap().iter().find(|l| l["chave"].as_str().unwrap().contains(&numero)).cloned().unwrap();
    assert!(linha["chave"].as_str().unwrap().contains("Rui Manuel (loja online)") && linha["chave"].as_str().unwrap().contains("· loja online ·"), "{linha}");
    let clientes = vendas("cliente").await;
    assert!(clientes.as_array().unwrap().iter().any(|l| l["chave"].as_str().unwrap().starts_with("Rui Manuel (loja online)")), "{clientes}");
    // o documento fiscal continua a Consumidor Final
    let nome: String = sqlx::query_scalar("SELECT entidade_nome FROM documentos WHERE id = ?").bind(fr["documento"]["id"].as_i64().unwrap()).fetch_one(&st.pool).await.unwrap();
    assert_ne!(nome, "Rui Manuel");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// «A sua atenção» avisa quando uma integração deixa de sincronizar: uma chave usada com regularidade sem contacto
/// há mais de 3 horas, ou um webhook com 3 falhas seguidas. Uma chave nova (poucos pedidos) ou revogada não conta.
#[tokio::test]
async fn aviso_de_integracao_parada() {
    let (st, pasta) = base_com_admin("integracao-parada").await;
    let st_ = &st;
    let paradas = move || async move { rpc(st_, "dashboard", json!({})).await["alertas"]["integracoes_paradas"].as_i64().unwrap() };
    assert_eq!(paradas().await, 0);
    let chave = |nome: &'static str, prefixo: &'static str, pedidos: i64, horas: i64, revogada: bool| {
        let pool = st.pool.clone();
        async move {
            sqlx::query(
                "INSERT INTO api_chaves (nome, prefixo, hash, utilizador_id, pedidos, ultimo_uso, revogada_em)
                 VALUES (?, ?, 'x', 1, ?, strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime', ? || ' hours'), ?)",
            )
            .bind(nome).bind(prefixo).bind(pedidos).bind(format!("-{horas}")).bind(revogada.then_some("2026-01-01"))
            .execute(&pool).await.unwrap();
        }
    };
    chave("Loja online", "kg_a", 500, 1, false).await; // a sincronizar
    chave("Teste", "kg_b", 3, 48, false).await; // poucos pedidos: não é uma ligação regular
    chave("Antiga", "kg_c", 900, 48, true).await; // revogada
    assert_eq!(paradas().await, 0);
    chave("Contabilidade", "kg_d", 120, 5, false).await; // parada há 5 horas
    assert_eq!(paradas().await, 1);
    sqlx::query("INSERT INTO api_webhooks (nome, url, segredo, falhas_seguidas) VALUES ('Livraria', 'https://x.invalid', 's', 3)")
        .execute(&st.pool).await.unwrap();
    assert_eq!(paradas().await, 2);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// «Aparelhos com sessão» (como no Claude): este computador e os postos ou browsers ligados, com o aparelho e o local;
/// terminar uma, «sair em todos os aparelhos» e mudar a senha (que termina as outras). O token nunca sai.
#[tokio::test]
async fn aparelhos_com_sessao() {
    use crate::rede::{descrever_aparelho, id_ligacao, ligar_para_teste, sessoes_ligadas, terminar_ligacao};
    let mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
    assert_eq!(descrever_aparelho(Some(mac), ""), "Chrome (Mac OS X)");
    assert_eq!(
        descrever_aparelho(Some("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"), ""),
        "Safari (iPhone)"
    );
    assert_eq!(descrever_aparelho(Some("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0"), ""), "Edge (Windows)");
    assert_eq!(descrever_aparelho(None, "Caixa 2"), "Programa KanGest (Caixa 2)");

    let (st, pasta) = base_com_admin("aparelhos").await;
    let admin = st.sessao().unwrap();
    let mut outro = admin.clone();
    outro.id = 999_001;
    outro.nome = "Outra Pessoa".into();
    let pref = format!("teste-aparelhos-{}", std::process::id());
    let (ta, tb, tc) = (format!("{pref}-a"), format!("{pref}-b"), format!("{pref}-c"));
    ligar_para_teste(&ta, Some(admin.clone()), Some(mac), "", "Lubango, Huíla, AO", true);
    ligar_para_teste(&tb, Some(admin.clone()), None, "Caixa 2", "Rede da loja", false);
    ligar_para_teste(&tc, Some(outro), None, "Caixa 3", "Rede da loja", false);
    let lista = |v: Value| v["sessoes"].as_array().unwrap().clone();
    let ids = |l: &[Value]| l.iter().filter_map(|x| x["id"].as_str().map(String::from)).collect::<Vec<_>>();

    let minhas = lista(rpc(&st, "auth.sessoes", json!({})).await);
    let ver = ids(&minhas);
    assert!(ver.contains(&"local".to_string()) && ver.contains(&id_ligacao(&ta)) && ver.contains(&id_ligacao(&tb)), "{ver:?}");
    assert!(!ver.contains(&id_ligacao(&tc)), "as sessões de outra pessoa não aparecem");
    assert_eq!((minhas[0]["id"].as_str(), minhas[0]["actual"].as_bool()), (Some("local"), Some(true)), "este aparelho vem primeiro");
    assert!(minhas[0]["entrada"].is_string(), "a hora de entrada deste computador");
    let a = minhas.iter().find(|x| x["id"] == id_ligacao(&ta)).unwrap();
    assert_eq!((a["aparelho"].as_str(), a["local"].as_str(), a["pela_internet"].as_bool()), (Some("Chrome (Mac OS X)"), Some("Lubango, Huíla, AO"), Some(true)));
    assert!(!serde_json::to_string(&minhas).unwrap().contains(&pref), "o token das ligações nunca sai");
    assert!(ids(&lista(rpc(&st, "auth.sessoes", json!({ "todos": true })).await)).contains(&id_ligacao(&tc)), "com «Utilizadores», as de toda a gente");

    // terminar uma
    rpc(&st, "auth.terminarSessao", json!({ "id": id_ligacao(&ta) })).await;
    assert!(!ids(&lista(rpc(&st, "auth.sessoes", json!({})).await)).contains(&id_ligacao(&ta)));
    assert!(rpc_err(&st, "auth.terminarSessao", json!({ "id": id_ligacao(&ta) })).await.contains("já terminou"));

    // sair em todos os aparelhos: fica só este computador; a sessão de outra pessoa não se mexe
    assert_eq!(rpc(&st, "auth.terminarOutras", json!({})).await["terminadas"], 1);
    assert_eq!(lista(rpc(&st, "auth.sessoes", json!({})).await).len(), 1);
    assert!(sessoes_ligadas().iter().any(|x| x.id == id_ligacao(&tc)));

    // mudar a senha termina as sessões nos outros aparelhos
    ligar_para_teste(&tb, Some(admin.clone()), None, "Caixa 2", "Rede da loja", false);
    rpc(&st, "auth.alterarSenha", json!({ "atual": "1234", "nova": "Nova-senha-2026" })).await;
    assert!(!sessoes_ligadas().iter().any(|x| x.id == id_ligacao(&tb)), "a senha mudou: o Caixa 2 volta ao ecrã de entrada");
    assert!(st.sessao().is_ok(), "este aparelho continua com sessão");

    terminar_ligacao(&id_ligacao(&tc));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// «Conta diferente» (como no Claude): com a sessão de uma pessoa no aparelho, entrar com outra conta pede a troca
/// explícita, antes do código de dois passos; confirmada, fica na auditoria. A mesma pessoa entra sem perguntas.
#[tokio::test]
async fn conta_diferente_pede_troca() {
    use crate::state::{Contexto, CONTEXTO};
    let (st, pasta) = base_com_admin("conta-diferente").await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Maria Caixa", "login": "maria", "perfil": "CAIXA", "senha": "Maria-2026", "mudar_senha": false })).await;
    // um browser ligado ao servidor com a sessão do admin (as abas partilham-na); a Maria tenta entrar noutra aba
    let sessao = std::sync::Arc::new(std::sync::Mutex::new(Some(st.sessao().unwrap())));
    let no_browser = |metodo: &'static str, params: Value| {
        let ctx = Contexto { sessao: sessao.clone(), posto: st.posto(), api_chave: None, pela_internet: false, ligacao: Some("browser-1".into()) };
        CONTEXTO.scope(ctx, super::dispatch(&st, metodo, params))
    };
    let erro = no_browser("auth.login", json!({ "login": "maria", "senha": "Maria-2026" })).await.unwrap_err().to_string();
    assert!(erro.starts_with("Conta diferente: este aparelho tem a sessão de Admin"), "{erro}");
    assert_eq!(sessao.lock().unwrap().as_ref().unwrap().login, "admin", "sem confirmar, nada muda");
    // senha errada não revela a sessão de ninguém
    assert!(!no_browser("auth.login", json!({ "login": "maria", "senha": "errada" })).await.unwrap_err().to_string().contains("Conta diferente"));
    // confirmada a troca
    no_browser("auth.login", json!({ "login": "maria", "senha": "Maria-2026", "trocar": true })).await.unwrap();
    assert_eq!(sessao.lock().unwrap().as_ref().unwrap().login, "maria");
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM acessos WHERE evento = 'CONTA_TROCADA'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(n, 1, "a troca fica registada");
    // a mesma pessoa volta a entrar sem perguntas; no próprio computador (sem ligação) não se pergunta
    no_browser("auth.login", json!({ "login": "maria", "senha": "Maria-2026" })).await.unwrap();
    rpc(&st, "auth.login", json!({ "login": "maria", "senha": "Maria-2026" })).await;
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Verificação de humano (como no Claude): pela Internet, num endereço do KanGest, a entrada pede o widget do Cloudflare
/// antes da senha; na loja não. Confirmado, o aparelho não volta a pedir durante 10 minutos (o token só se usa uma vez).
#[tokio::test]
async fn verificacao_de_humano_pela_internet() {
    use crate::state::{Contexto, CONTEXTO};
    let (st, pasta) = base_com_admin("humano").await;
    sqlx::query("UPDATE empresa SET nome = 'Humano Teste, Lda' WHERE id = 1").execute(&st.pool).await.unwrap();
    let definir = |resposta: bool| super::humano::TESTE.lock().unwrap().get_or_insert_with(Default::default).insert("Humano Teste, Lda".into(), (Some("0x4AAA-site".into()), resposta));
    definir(false);
    let pela_internet = |aparelho: &'static str, metodo: &'static str, params: Value| {
        let ctx = Contexto { sessao: std::sync::Arc::new(std::sync::Mutex::new(None)), posto: st.posto(), api_chave: None, pela_internet: true, ligacao: Some(aparelho.into()) };
        CONTEXTO.scope(ctx, super::dispatch(&st, metodo, params))
    };
    // na loja não se pede
    assert_eq!(rpc(&st, "seguranca.politica", json!({})).await["humano"], Value::Null);
    // pela Internet: a chave vai para o ecrã; sem token, ou com um que não vale, a entrada não chega à senha
    assert_eq!(pela_internet("h-1", "seguranca.politica", json!({})).await.unwrap()["humano"], "0x4AAA-site");
    let e = pela_internet("h-1", "auth.login", json!({ "login": "admin", "senha": "1234" })).await.unwrap_err().to_string();
    assert!(e.contains("não é um robô"), "{e}");
    let e = pela_internet("h-1", "auth.login", json!({ "login": "admin", "senha": "errada", "humano": "tok-mau" })).await.unwrap_err().to_string();
    assert!(e.contains("não é um robô"), "recusado antes da senha: {e}");
    // com o token certo entra; o mesmo aparelho, logo a seguir, não precisa de outro
    definir(true);
    let e = pela_internet("h-1", "auth.login", json!({ "login": "admin", "senha": "errada", "humano": "tok-bom" })).await.unwrap_err().to_string();
    assert!(e.contains("incorrect"), "passou a verificação e chegou à senha: {e}");
    definir(false);
    pela_internet("h-1", "auth.login", json!({ "login": "admin", "senha": "1234" })).await.unwrap();
    // outro aparelho precisa da sua
    let e = pela_internet("h-2", "auth.login", json!({ "login": "admin", "senha": "1234" })).await.unwrap_err().to_string();
    assert!(e.contains("não é um robô"), "{e}");
    super::humano::TESTE.lock().unwrap().as_mut().unwrap().remove("Humano Teste, Lda");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Modo TV: vendas de hoje e do mês, hora a hora, a loja contra a meta, as últimas vendas sem nomes de clientes e os
/// artigos mais vendidos; as metas só se guardam com «Empresa e rede» e para lojas que existem.
#[tokio::test]
async fn modo_tv() {
    let (st, pasta) = base_com_admin("tv").await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let agua = rpc(&st, "artigos.guardar", json!({ "descricao": "Água", "taxa_iva_id": 1, "preco1": 10000, "tipo": "S" })).await["id"].as_i64().unwrap();
    let mesa = rpc(&st, "artigos.guardar", json!({ "descricao": "Mesa", "taxa_iva_id": 1, "preco1": 500000, "tipo": "S" })).await["id"].as_i64().unwrap();
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Escola Kianda", "nif": "5417000123" })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": agua, "quantidade": 10 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": mesa, "quantidade": 1 }] })).await;
    let loja: i64 = sqlx::query_scalar("SELECT MIN(id) FROM armazens").fetch_one(&st.pool).await.unwrap();

    // metas: só lojas que existem e valores válidos
    assert!(rpc_err(&st, "tv.metasGuardar", json!({ "metas": { "999": 100 } })).await.contains("Loja inválida"));
    assert!(rpc_err(&st, "tv.metasGuardar", json!({ "metas": { loja.to_string(): -5 } })).await.contains("meta"));
    rpc(&st, "tv.metasGuardar", json!({ "metas": { loja.to_string(): 6_840_000 } })).await;
    assert_eq!(rpc(&st, "tv.metas", json!({})).await["lojas"][0]["meta"], 6_840_000);

    let t = rpc(&st, "tv.painel", json!({})).await;
    let total = 114000 + 570000;
    assert_eq!(t["hoje"]["total"], total);
    assert_eq!(t["mes"]["total"], total);
    assert_eq!(t["mes"]["meta"], 6_840_000);
    assert_eq!(t["mes"]["percentagem"], 10.0);
    let horas: i64 = t["horas"].as_array().unwrap().iter().map(|h| h["hoje"].as_i64().unwrap()).sum();
    assert_eq!(horas, total, "hora a hora soma o dia");
    let l = &t["lojas"][0];
    assert_eq!((l["id"].as_i64(), l["mes"].as_i64(), l["percentagem"].as_f64()), (Some(loja), Some(total), Some(10.0)));
    assert_eq!(t["ultimas"].as_array().unwrap().len(), 2);
    assert_eq!(t["ultimas"][0]["artigo"], "Mesa");
    assert!(!t["ultimas"].to_string().contains("Kianda"), "na TV não aparecem nomes de clientes");
    assert_eq!(t["top"][0]["descricao"], "Mesa");
    // tirar a meta (0) deixa a loja sem percentagem
    rpc(&st, "tv.metasGuardar", json!({ "metas": { loja.to_string(): 0 } })).await;
    assert_eq!(rpc(&st, "tv.painel", json!({})).await["lojas"][0]["percentagem"], Value::Null);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Equipa gerida no site: lojas, postos e funcionários aplicados na verificação; adopta o que já existe pelo nome ou
/// login; a senha provisória (PBKDF2) entra uma vez e obriga a mudar; o último administrador nunca perde o acesso;
/// aplicar de novo a mesma versão não duplica nada.
#[tokio::test]
async fn equipa_gerida_no_site() {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    let (st, pasta) = base_com_admin("equipa-site").await;
    let resumo = |senha: &str| {
        let sal = b"sal-de-teste-16b";
        let mut r = [0u8; 32];
        ring::pbkdf2::derive(ring::pbkdf2::PBKDF2_HMAC_SHA256, std::num::NonZeroU32::new(100_000).unwrap(), sal, senha.as_bytes(), &mut r);
        format!("pbkdf2-sha256$100000${}${}", URL_SAFE_NO_PAD.encode(sal), URL_SAFE_NO_PAD.encode(r))
    };
    let equipa = json!({
        "versao": 3,
        "lojas": [{ "id": "L1", "nome": "Loja Nova", "ativo": true }],
        "postos": [{ "id": "P1", "descricao": "Caixa Nova", "loja": "Loja Nova" }, { "id": "P2", "descricao": "Caixa Fantasma", "loja": "Loja Inexistente" }],
        "funcionarios": [
            { "id": "F1", "login": "Maria", "nome": "Maria Caixa", "perfil": "CAIXA", "loja": "Loja Nova", "ativo": true, "senha_provisoria": resumo("Prov-1234-abcd") },
            { "id": "F2", "login": "admin", "nome": "Administrador", "perfil": "CAIXA", "loja": null, "ativo": false, "senha_provisoria": null },
            { "id": "F3", "login": "joao", "nome": "Sem Senha", "perfil": "CAIXA", "ativo": true, "senha_provisoria": null },
            { "id": "F4", "login": "rui", "nome": "Perfil Estranho", "perfil": "DONO", "ativo": true, "senha_provisoria": resumo("x") },
        ],
    });
    let r = super::equipa_conta::aplicar(&st, &equipa).await.unwrap();
    assert_eq!(r["aplicada"], 3);
    let avisos = r["avisos"].to_string();
    assert!(avisos.contains("Loja Inexistente") && avisos.contains("único administrador") && avisos.contains("falta a senha provisória") && avisos.contains("DONO"), "{avisos}");
    assert_eq!(super::equipa_conta::versao(&st).await, 3);
    let (loja, posto_loja): (i64, i64) = sqlx::query_as("SELECT a.id, p.armazem_id FROM armazens a JOIN postos p ON p.conta_id = 'P1' WHERE a.conta_id = 'L1'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(loja, posto_loja, "o posto fica na loja certa");
    let (perfil, ativo, conta): (String, i64, Option<String>) = sqlx::query_as("SELECT perfil, ativo, conta_id FROM utilizadores WHERE login = 'admin'").fetch_one(&st.pool).await.unwrap();
    assert_eq!((perfil.as_str(), ativo, conta.as_deref()), ("ADMIN", 1, Some("F2")), "o único administrador continua administrador e activo, mas fica ligado ao site");
    // a Maria fica na loja nova (e só entra nos postos dessa loja); para entrar no posto deste teste, sem loja
    let loja_maria: Option<i64> = sqlx::query_scalar("SELECT armazem_id FROM utilizadores WHERE login = 'maria'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(loja_maria, Some(loja));
    sqlx::query("UPDATE utilizadores SET armazem_id = NULL WHERE login = 'maria'").execute(&st.pool).await.unwrap();
    // a Maria entra com a senha provisória e tem de a mudar; a senha provisória não serve para mais nada
    rpc(&st, "auth.logout", json!({})).await;
    assert!(rpc_err(&st, "auth.login", json!({ "login": "maria", "senha": "errada" })).await.contains("incorrect"));
    let s = rpc(&st, "auth.login", json!({ "login": "maria", "senha": "Prov-1234-abcd" })).await;
    assert_eq!(s["mudar_senha"], true);
    rpc(&st, "auth.alterarSenha", json!({ "atual": "Prov-1234-abcd", "nova": "Maria-Nova-2026" })).await;
    let hash: String = sqlx::query_scalar("SELECT senha_hash FROM utilizadores WHERE login = 'maria'").fetch_one(&st.pool).await.unwrap();
    assert!(hash.starts_with("$argon2"), "a senha nova já é do programa");
    // a mesma versão outra vez não muda nada (nem volta a pôr a senha provisória)
    super::equipa_conta::aplicar(&st, &equipa).await.unwrap();
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM utilizadores WHERE login = 'maria'").fetch_one(&st.pool).await.unwrap();
    let hash2: String = sqlx::query_scalar("SELECT senha_hash FROM utilizadores WHERE login = 'maria'").fetch_one(&st.pool).await.unwrap();
    assert_eq!((n, hash2), (1, hash));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// referência, tipo, motivo de isenção, % IVA, preço, PVP, controla stock, unidade
type ArtigoBaseLido = (String, String, Option<String>, f64, i64, i64, i64, String);

/// Tipo de gestão na instalação: escola com propinas e emolumentos isentos (M21); hospital ainda não;
/// a base revista é validada antes de gravar e a mudança posterior não duplica o que já existe.
#[tokio::test]
async fn modo_de_gestao_na_instalacao() {
    let pasta = std::env::temp_dir().join(format!("kigest-modo-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let st = AppState::new(db::abrir(&pasta.join("kigest.db")).await.unwrap());
    let base = json!({ "empresa": { "nome": "Colégio Kianda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } });
    let ensino = json!({
        "familias": ["Propinas e emolumentos"],
        "artigos": [
            { "referencia": "PROP", "descricao": "Propina mensal", "familia": "Propinas e emolumentos", "preco": 2500000, "unidade": "MES", "motivo_isencao": "M21" },
            { "referencia": "matr", "descricao": "Matrícula", "familia": "Propinas e emolumentos", "preco": 1500000, "motivo_isencao": "M21" },
            { "referencia": "FARDA", "descricao": "Fardamento", "tipo": "P", "preco": 800000 }
        ]
    });

    // hospital: ainda não; modo desconhecido: recusado
    let mut h = base.clone();
    h["modo"] = json!("hospital");
    assert!(rpc_err(&st, "setup.inicializar", h).await.contains("próxima versão"));
    let mut x = base.clone();
    x["modo"] = json!("nave");
    assert!(rpc_err(&st, "setup.inicializar", x).await.contains("desconhecido"));

    // base com erro: nada fica gravado (nem a empresa)
    for (campo, valor, erro) in [
        ("referencia", json!("PRO PINA"), "referência"),
        ("motivo_isencao", json!("M77"), "M77"),
        ("unidade", json!("XYZ"), "XYZ"),
        ("familia", json!("Inexistente"), "Inexistente"),
        ("preco", json!(-1), "preço"),
    ] {
        let mut e = base.clone();
        e["modo"] = json!("escola");
        e["base"] = ensino.clone();
        e["base"]["artigos"][0][campo] = valor;
        assert!(rpc_err(&st, "setup.inicializar", e).await.contains(erro), "{campo}");
    }
    let mut dup = base.clone();
    dup["base"] = ensino.clone();
    dup["base"]["artigos"][1]["referencia"] = json!("prop");
    assert!(rpc_err(&st, "setup.inicializar", dup).await.contains("duas vezes"));
    let empresas: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM empresa").fetch_one(&st.pool).await.unwrap();
    assert_eq!(empresas, 0, "a instalação recusada não deixa nada a meio");

    // escola: modo, família e artigos (ensino isento M21 sem stock; o fardamento com IVA normal e stock)
    let mut e = base.clone();
    e["modo"] = json!("escola");
    e["ramo"] = json!("servicos");
    e["base"] = ensino.clone();
    rpc(&st, "setup.inicializar", e).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    assert_eq!(rpc(&st, "tabelas", Value::Null).await["modo"], "escola");
    assert_eq!(rpc(&st, "modo.obter", Value::Null).await["modo"], "escola");
    let arts: Vec<ArtigoBaseLido> = sqlx::query_as(
        "SELECT a.referencia, a.tipo, a.motivo_isencao, t.percentagem, a.preco1, a.pvp1, a.controla_stock, COALESCE(u.abreviatura, '')
         FROM artigos a JOIN taxas_iva t ON t.id = a.taxa_iva_id LEFT JOIN unidades u ON u.id = a.unidade_id ORDER BY a.referencia",
    )
    .fetch_all(&st.pool)
    .await
    .unwrap();
    assert_eq!(arts.len(), 3);
    assert_eq!(arts[0], ("FARDA".into(), "P".into(), None, 14.0, 800000, 912000, 1, "UN".into()));
    assert_eq!(arts[1], ("MATR".into(), "S".into(), Some("M21".into()), 0.0, 1500000, 1500000, 0, "SV".into()), "referência em maiúsculas");
    assert_eq!(arts[2], ("PROP".into(), "S".into(), Some("M21".into()), 0.0, 2500000, 2500000, 0, "MES".into()));
    let familia: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM artigos a JOIN familias f ON f.id = a.familia_id WHERE f.descricao = 'Propinas e emolumentos'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(familia, 2);
    let motivo: String = sqlx::query_scalar("SELECT descricao FROM motivos_isencao WHERE codigo = 'M21'").fetch_one(&st.pool).await.unwrap();
    assert!(motivo.contains("alínea l)") && motivo.contains("artigo 12.º"));

    // mudar depois: loja e de novo escola com a mesma base — nada se duplica; fica na auditoria
    assert_eq!(rpc(&st, "modo.definir", json!({ "modo": "loja" })).await["modo"], "loja");
    assert_eq!(rpc(&st, "tabelas", Value::Null).await["modo"], "loja");
    let r = rpc(&st, "modo.definir", json!({ "modo": "escola", "base": ensino })).await;
    assert_eq!((r["familias"].as_i64(), r["artigos"].as_i64()), (Some(0), Some(0)));
    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM artigos").fetch_one(&st.pool).await.unwrap();
    assert_eq!(total, 3);
    assert!(rpc_err(&st, "modo.definir", json!({ "modo": "hospital" })).await.contains("próxima versão"));
    let audit: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE detalhe LIKE 'Tipo de gestão:%'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(audit, 2);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);

    // base sem escolha (instalações anteriores): loja
    let (st, pasta) = base_com_admin("modo-omissao").await;
    assert_eq!(rpc(&st, "tabelas", Value::Null).await["modo"], "loja");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Escola (só a parte financeira): ano lectivo, turmas com a propina, matrículas (o aluno é o cliente),
/// propinas facturadas uma vez por mês, pagamento, devedores por turma, mudança de turma e anulação.
#[tokio::test]
async fn escola_propinas_e_devedores() {
    use chrono::Datelike;
    let pasta = std::env::temp_dir().join(format!("kigest-escola-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let mut st = AppState::new(db::abrir(&pasta.join("kigest.db")).await.unwrap());
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Colégio Kianda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" },
        "modo": "escola", "ramo": "servicos",
        "base": { "familias": ["Propinas e emolumentos"], "artigos": [{ "referencia": "PROP", "descricao": "Propina mensal", "familia": "Propinas e emolumentos", "preco": 2500000, "unidade": "MES", "motivo_isencao": "M21" }] } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;

    // ano lectivo: começou há dois meses e tem 10 meses de propinas
    let hoje = chrono::Local::now().date_naive();
    let m1 = |n: i32| {
        let d = hoje.with_day(1).unwrap();
        let d = if n >= 0 { d.checked_add_months(chrono::Months::new(n as u32)) } else { d.checked_sub_months(chrono::Months::new((-n) as u32)) };
        d.unwrap().format("%Y-%m").to_string()
    };
    assert!(rpc_err(&st, "escola.anoGuardar", json!({ "designacao": "X", "inicio": m1(0), "fim": m1(-1) })).await.contains("anterior"));
    let ano = rpc(&st, "escola.anoGuardar", json!({ "designacao": "2026/2027", "inicio": m1(-2), "fim": m1(7) })).await["id"].as_i64().unwrap();
    assert!(rpc_err(&st, "escola.anoGuardar", json!({ "designacao": "2026/2027", "inicio": m1(0), "fim": m1(1) })).await.contains("já existe"));
    assert_eq!(rpc(&st, "escola.anos", Value::Null).await[0]["corrente"], 1, "o primeiro ano fica o corrente");

    let t7 = rpc(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano, "classe": "7.ª classe", "turma": "A", "propina": 3000000 })).await["id"].as_i64().unwrap();
    let t8 = rpc(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano, "classe": "8.ª classe" })).await["id"].as_i64().unwrap();
    assert!(rpc_err(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano, "classe": "7.ª classe", "turma": "A" })).await.contains("já existe"));

    // matrículas: aluno novo (fica cliente); com bolsa de 50% na turma sem propina própria (vale a do artigo)
    let ana = rpc(&st, "escola.matricular", json!({ "aluno": { "nome": "Ana Silva", "telefone": "923000111" }, "turma_id": t7, "primeiro_mes": m1(-2) })).await;
    let ana_cli = ana["entidade_id"].as_i64().unwrap();
    let bruno = rpc(&st, "escola.matricular", json!({ "aluno": { "nome": "Bruno Costa" }, "turma_id": t8, "desconto": 50, "primeiro_mes": m1(-2) })).await;
    let carla = rpc(&st, "escola.matricular", json!({ "aluno": { "nome": "Carla Mendes" }, "turma_id": t8, "desconto": 100 })).await;
    assert!(carla["avenca_id"].is_null(), "bolsa integral: sem propina");
    assert!(rpc_err(&st, "escola.matricular", json!({ "entidade_id": ana_cli, "turma_id": t8 })).await.contains("já está matriculado"));
    assert!(rpc_err(&st, "escola.matricular", json!({ "entidade_id": 1, "turma_id": t7 })).await.contains("consumidor final"));
    assert!(rpc_err(&st, "escola.matricular", json!({ "aluno": { "nome": "Fora" }, "turma_id": t7, "primeiro_mes": m1(9) })).await.contains("ano lectivo"));

    // mapa: três meses por facturar para cada aluno com propina
    let p = rpc(&st, "escola.propinas", json!({})).await;
    assert_eq!(p["meses"].as_array().unwrap().len(), 10);
    assert_eq!(p["totais"]["meses_por_facturar"], 6);
    let ids = p["avencas_por_facturar"].clone();
    assert_eq!(ids.as_array().unwrap().len(), 2);
    let linha = |p: &Value, nome: &str| p["linhas"].as_array().unwrap().iter().find(|l| l["nome"] == nome).unwrap().clone();
    assert_eq!(linha(&p, "Carla Mendes")["celulas"][0]["estado"], "BOLSA");
    assert_eq!(linha(&p, "Ana Silva")["celulas"][3]["estado"], "FUTURO");

    // as propinas gerem-se no ecrã Escola: fora da lista de avenças, que não as altera, apaga nem factura sem ids
    assert_eq!(rpc(&st, "dashboard", Value::Null).await["alertas"]["propinas_por_facturar"], 2);
    assert_eq!(rpc(&st, "dashboard", Value::Null).await["alertas"]["avencas_por_facturar"], 0);
    assert_eq!(rpc(&st, "avencas.listar", Value::Null).await.as_array().unwrap().len(), 0);
    let av = ana["avenca_id"].as_i64().unwrap();
    assert!(rpc_err(&st, "avencas.apagar", json!({ "id": av })).await.contains("ecrã Escola"));
    assert!(rpc_err(&st, "avencas.guardar", json!({ "id": av, "entidade_id": ana_cli, "descricao": "x", "periodicidade": "MENSAL", "proxima": format!("{}-01", m1(0)), "linhas": [{ "artigo_id": 1, "quantidade": 1 }] })).await.contains("ecrã Escola"));
    assert_eq!(rpc(&st, "avencas.emitir", json!({})).await["emitidos"].as_array().unwrap().len(), 0);

    // facturar: uma factura por mês e por aluno, isenta; repetir não duplica
    let e = rpc(&st, "avencas.emitir", json!({ "ids": ids })).await;
    assert_eq!(e["emitidos"].as_array().unwrap().len(), 6, "{e}");
    assert_eq!(rpc(&st, "avencas.emitir", json!({ "ids": ids })).await["emitidos"].as_array().unwrap().len(), 0);
    assert_eq!(rpc(&st, "dashboard", Value::Null).await["alertas"]["propinas_por_facturar"], 0);
    let p = rpc(&st, "escola.propinas", json!({ "ano_lectivo_id": ano })).await;
    let a = linha(&p, "Ana Silva");
    assert_eq!((a["em_divida"].as_i64(), a["meses_em_divida"].as_i64()), (Some(9000000), Some(3)));
    assert_eq!(linha(&p, "Bruno Costa")["em_divida"], 3750000, "25 000 Kz com 50% de bolsa, 3 meses");
    let doc = a["celulas"][0]["documento_id"].as_i64().unwrap();
    let iva: i64 = sqlx::query_scalar("SELECT COALESCE(SUM(total_iva), 0) FROM documentos WHERE entidade_id = ?").bind(ana_cli).fetch_one(&st.pool).await.unwrap();
    assert_eq!(iva, 0, "propina isenta");

    // pagamento do primeiro mês da Ana com recibo: o mapa mostra-o pago
    rpc(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": ana_cli, "liquidar": [{ "documento_id": doc, "valor": 3000000 }], "pagamentos": [{ "modo": "NU", "valor": 3000000 }] })).await;
    let p = rpc(&st, "escola.propinas", json!({})).await;
    let a = linha(&p, "Ana Silva");
    assert_eq!(a["celulas"][0]["estado"], "PAGA");
    assert_eq!((a["em_divida"].as_i64(), a["pago"].as_i64()), (Some(6000000), Some(3000000)));

    // devedores por turma, do atraso mais antigo
    let d = rpc(&st, "escola.devedores", json!({})).await;
    assert_eq!(d["total"], 6000000 + 3750000);
    assert_eq!(d["turmas"].as_array().unwrap().len(), 2);
    assert_eq!(d["turmas"][0]["turma"], "7.ª classe A");
    assert_eq!(d["turmas"][0]["alunos"][0]["meses"], 2);

    // propina nova da turma: vale para os próximos meses; mudar de turma leva a propina da turma nova
    assert_eq!(rpc(&st, "escola.turmaGuardar", json!({ "id": t7, "ano_lectivo_id": ano, "classe": "7.ª classe", "turma": "A", "propina": 3200000 })).await["matriculas_actualizadas"], 1);
    rpc(&st, "escola.mudarTurma", json!({ "id": bruno["id"], "turma_id": t7 })).await;
    let preco: i64 = sqlx::query_scalar("SELECT preco FROM avenca_linhas WHERE avenca_id = ?").bind(bruno["avenca_id"].as_i64().unwrap()).fetch_one(&st.pool).await.unwrap();
    assert_eq!(preco, 3200000);

    // anular: a propina deixa de se facturar; a dívida que já existe continua no mapa
    rpc(&st, "escola.matriculaAnular", json!({ "id": ana["id"] })).await;
    assert!(rpc_err(&st, "escola.matriculaAnular", json!({ "id": ana["id"] })).await.contains("anulada"));
    let p = rpc(&st, "escola.propinas", json!({})).await;
    let a = linha(&p, "Ana Silva");
    assert_eq!(a["em_divida"], 6000000);
    assert_eq!(a["celulas"][3]["estado"], "FORA");
    assert_eq!(rpc(&st, "escola.matricular", json!({ "entidade_id": ana_cli, "turma_id": t8 })).await["entidade_id"], ana_cli, "anulada, pode matricular-se de novo");

    // apagar turma: só sem matrículas
    assert!(rpc_err(&st, "escola.turmaApagar", json!({ "id": t7 })).await.contains("matrículas"));
    let t9 = rpc(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano, "classe": "9.ª classe", "propina": 100 })).await["id"].as_i64().unwrap();
    rpc(&st, "escola.turmaApagar", json!({ "id": t9 })).await;
    let audit: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'ESCOLA'").fetch_one(&st.pool).await.unwrap();
    assert!(audit >= 8);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Vale de caixa: saída com várias linhas, a quem se entregou e quem registou; o caixa desconta o total.
#[tokio::test]
async fn vale_de_caixa_com_linhas() {
    let (st, pasta) = base_com_admin("vale-caixa").await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 2000000 })).await;
    // à moda antiga (uma linha) continua a funcionar
    let r = rpc(&st, "caixa.movimento", json!({ "tipo": "ENTRADA", "valor": 500000, "descricao": "Reforço de trocos" })).await;
    assert!(r["movimento_id"].as_i64().is_some());
    // vale com linhas: o total é a soma; a rubrica comum fica no movimento
    let r = rpc(&st, "caixa.movimento", json!({ "tipo": "SAIDA", "modo": "NU", "beneficiario": "João Motorista", "linhas": [
        { "descricao": "Combustível", "rubrica": "Viatura", "valor": 1500000 },
        { "descricao": "Portagem", "rubrica": "Viatura", "valor": 200000 },
    ] })).await;
    let id = r["movimento_id"].as_i64().unwrap();
    assert_eq!((r["entradas"].as_i64(), r["saidas"].as_i64()), (Some(500000), Some(1700000)));
    assert_eq!(r["numerario_esperado"], 2000000 + 500000 - 1700000);
    let v = rpc(&st, "caixa.movimentoObter", json!({ "id": id })).await;
    assert_eq!((v["valor"].as_i64(), v["descricao"].as_str(), v["rubrica"].as_str()), (Some(1700000), Some("Combustível e mais 1"), Some("Viatura")));
    assert_eq!((v["beneficiario"].as_str(), v["utilizador"].as_str(), v["modo"].as_str()), (Some("João Motorista"), Some("Admin"), Some("Numerário")));
    assert_eq!(v["linhas"].as_array().unwrap().len(), 2);
    assert_eq!(v["linhas"][1]["valor"], 200000);
    // rubricas diferentes: sem rubrica comum
    let r = rpc(&st, "caixa.movimento", json!({ "tipo": "SAIDA", "descricao": "Despesas do dia", "linhas": [
        { "descricao": "Água", "rubrica": "Limpeza", "valor": 100000 }, { "descricao": "Pão", "valor": 50000 } ] })).await;
    let v = rpc(&st, "caixa.movimentoObter", json!({ "id": r["movimento_id"] })).await;
    assert_eq!((v["descricao"].as_str(), v["rubrica"].is_null()), (Some("Despesas do dia"), true));
    // recusas
    assert!(rpc_err(&st, "caixa.movimento", json!({ "tipo": "SAIDA", "linhas": [{ "descricao": "Sem valor", "valor": 0 }] })).await.contains("descrição e de um valor"));
    let muitas: Vec<Value> = (0..31).map(|i| json!({ "descricao": format!("L{i}"), "valor": 100 })).collect();
    assert!(rpc_err(&st, "caixa.movimento", json!({ "tipo": "SAIDA", "linhas": muitas })).await.contains("30 linhas"));
    assert!(rpc_err(&st, "caixa.movimento", json!({ "tipo": "SAIDA", "valor": 0, "descricao": "x" })).await.contains("valor"));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Vendedor habitual do cliente: entra nas vendas que não indicam outro; o indicado prevalece; 0 tira.
#[tokio::test]
async fn vendedor_habitual_do_cliente() {
    let (st, pasta) = base_com_admin("vendedor-habitual").await;
    let ana = rpc(&st, "rh.funcionarioGuardar", json!({ "nome": "Ana Vendedora", "salario_base": 20000000 })).await["id"].as_i64().unwrap();
    let rui = rpc(&st, "rh.funcionarioGuardar", json!({ "nome": "Rui Vendedor", "salario_base": 20000000 })).await["id"].as_i64().unwrap();
    assert!(rpc_err(&st, "entidades.guardar", json!({ "nome": "Cliente X", "vendedor_id": 999 })).await.contains("funcionário activo"));
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Hotel Baía", "nif": "5417002211", "vendedor_id": ana })).await["id"].as_i64().unwrap();
    assert_eq!(rpc(&st, "entidades.obter", json!({ "id": cli })).await["vendedor_id"], ana);
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Serviço", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    let vendedor_do = |doc: &Value| doc["documento"]["id"].as_i64().unwrap();
    let ft = |vendedor: Option<i64>| {
        let st = &st;
        async move {
            let mut p = json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": art, "quantidade": 1 }] });
            if let Some(v) = vendedor {
                p["vendedor_id"] = json!(v);
            }
            rpc(st, "documentos.emitir", p).await
        }
    };
    let ler = |id: i64| {
        let st = &st;
        async move { sqlx::query_scalar::<_, Option<i64>>("SELECT vendedor_id FROM documentos WHERE id = ?").bind(id).fetch_one(&st.pool).await.unwrap() }
    };
    // sem vendedor no documento: o habitual; com outro indicado: esse
    assert_eq!(ler(vendedor_do(&ft(None).await)).await, Some(ana));
    assert_eq!(ler(vendedor_do(&ft(Some(rui)).await)).await, Some(rui));
    // guardar a ficha sem dizer nada mantém; 0 tira
    rpc(&st, "entidades.guardar", json!({ "id": cli, "nome": "Hotel Baía", "nif": "5417002211" })).await;
    assert_eq!(rpc(&st, "entidades.obter", json!({ "id": cli })).await["vendedor_id"], ana);
    rpc(&st, "entidades.guardar", json!({ "id": cli, "nome": "Hotel Baía", "nif": "5417002211", "vendedor_id": 0 })).await;
    assert!(rpc(&st, "entidades.obter", json!({ "id": cli })).await["vendedor_id"].is_null());
    assert_eq!(ler(vendedor_do(&ft(None).await)).await, None);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Actualização de uma base da v1.3.4 (migrações até à 0040), com dados, para esta versão: as migrações novas
/// aplicam-se sem erro, os dados ficam e o programa trabalha com eles (é o que acontece nas lojas ao actualizar).
#[tokio::test]
async fn actualizacao_de_uma_base_da_1_3_4() {
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
    let pasta = std::env::temp_dir().join(format!("kigest-base-134-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let caminho = pasta.join("kigest.db");
    {
        // a base como a deixou a 1.3.4: só as migrações até à 0040, com dados de uma loja
        let opts = SqliteConnectOptions::new().filename(&caminho).create_if_missing(true).foreign_keys(true);
        let pool = SqlitePoolOptions::new().max_connections(1).connect_with(opts).await.unwrap();
        let todas = sqlx::migrate!("./migrations");
        let ate_40 = sqlx::migrate::Migrator {
            migrations: std::borrow::Cow::Owned(todas.migrations.iter().filter(|m| m.version <= 40).cloned().collect()),
            ..todas
        };
        ate_40.run(&pool).await.unwrap();
        for q in [
            "INSERT INTO empresa (id, nome, nif) VALUES (1, 'Loja Antiga, Lda', '5000000000')",
            "INSERT INTO utilizadores (nome, login, senha_hash, perfil) VALUES ('Admin', 'admin', 'x', 'ADMIN')",
            "INSERT INTO entidades (tipo, nome, nif) VALUES ('C', 'Cliente de Sempre', '5417002211')",
            "INSERT INTO caixa_sessoes (posto_id, utilizador_id, aberta_em, valor_inicial) VALUES (1, 1, datetime('now','localtime'), 100000)",
            "INSERT INTO caixa_movimentos (sessao_id, data_hora, tipo, valor, descricao) VALUES (1, datetime('now','localtime'), 'SAIDA', 5000, 'Água')",
        ] {
            sqlx::query(q).execute(&pool).await.unwrap_or_else(|e| panic!("{q}: {e}"));
        }
        pool.close().await;
    }

    // abre com esta versão: aplica as migrações novas
    let pool = db::abrir(&caminho).await.expect("a base da 1.3.4 abre nesta versão");
    let aplicadas: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations WHERE success = 1").fetch_one(&pool).await.unwrap();
    assert_eq!(aplicadas, db::ultima_migracao(), "todas as migrações aplicadas");
    let cliente: (String, Option<i64>) = sqlx::query_as("SELECT nome, vendedor_id FROM entidades WHERE nif = '5417002211'").fetch_one(&pool).await.unwrap();
    assert_eq!(cliente, ("Cliente de Sempre".into(), None));
    let mov: (String, Option<String>) = sqlx::query_as("SELECT descricao, beneficiario FROM caixa_movimentos WHERE id = 1").fetch_one(&pool).await.unwrap();
    assert_eq!(mov, ("Água".into(), None));
    let m21: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM motivos_isencao WHERE codigo = 'M21'").fetch_one(&pool).await.unwrap();
    assert_eq!(m21, 1);

    // o programa trabalha com a base actualizada: entra, vê o caixa e o vale antigo, o painel e o modo (loja)
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    sqlx::query("UPDATE utilizadores SET senha_hash = ? WHERE login = 'admin'").bind(crate::services::auth::hash_senha("1234").unwrap()).execute(&st.pool).await.unwrap();
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    assert_eq!(rpc(&st, "tabelas", Value::Null).await["modo"], "loja", "as lojas que actualizam continuam lojas");
    let c = rpc(&st, "caixa.estado", Value::Null).await;
    assert_eq!(c["saidas"], 5000);
    let v = rpc(&st, "caixa.movimentoObter", json!({ "id": 1 })).await;
    assert_eq!((v["descricao"].as_str(), v["linhas"].as_array().map(Vec::len)), (Some("Água"), Some(0)));
    rpc(&st, "dashboard", Value::Null).await;
    assert_eq!(rpc(&st, "escola.propinas", json!({})).await["linhas"].as_array().unwrap().len(), 0);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// A fila da ligação à base central da livraria (src/sinc/): os gatilhos só com ligação, os documentos antigos uma
/// vez, o lote com a cadeia da AGT, a anulação, o envio sem Internet (nada se perde) e desligar.
#[tokio::test]
async fn sincronizacao_com_a_livraria() {
    let pasta = std::env::temp_dir().join(format!("kigest-sinc-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.expect("posto 1");
    rpc(
        &st,
        "setup.inicializar",
        json!({ "empresa": { "nome": "Livraria Teste, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } }),
    )
    .await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let artigo = rpc(&st, "artigos.guardar", json!({ "descricao": "O Desejado", "taxa_iva_id": 1, "preco1": 500000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": artigo, "quantidade": 10, "preco_unitario": 250000 }] })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    // 5 000,00 Kz + IVA 14% = 5 700,00 por unidade, pagos em numerário
    let fr = |q: i64| json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": q }], "pagamentos": [{ "modo": "NU", "valor": 570000 * q }] });
    let conta = |sql: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, i64>(sql).fetch_one(&pool).await.unwrap() }
    };

    // sem ligação, nada entra na fila
    let a = rpc(&st, "documentos.emitir", fr(1)).await;
    let a_id = a["documento"]["id"].as_i64().unwrap();
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_saida").await, 0);
    assert_eq!(rpc(&st, "sinc.estado", Value::Null).await["ligada"], false);

    // ligar como o emparelhamento faz, mas sem o site: um endereço onde ninguém responde
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-11-25T10:00:00')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();

    // com ligação, o gatilho põe a factura na fila na mesma transacção
    let b = rpc(&st, "documentos.emitir", fr(2)).await;
    let b_id = b["documento"]["id"].as_i64().unwrap();
    let fila: Vec<(i64, String, String)> = sqlx::query_as("SELECT documento_id, operacao, estado FROM sinc_saida").fetch_all(&st.pool).await.unwrap();
    assert_eq!(fila, vec![(b_id, "emitido".to_string(), "pendente".to_string())]);

    // o que ficou para trás (a entrada de stock e a primeira FR) entra uma vez só
    assert_eq!(crate::sinc::enfileirar_tudo(&st.pool).await.unwrap(), 2);
    assert_eq!(crate::sinc::enfileirar_tudo(&st.pool).await.unwrap(), 0);

    // o lote: a FR 2 leva o hash da FR 1 como hash_anterior (a cadeia que o centro confere) e as linhas
    let item = crate::sinc::item_do_documento(&st.pool, b_id).await.unwrap().unwrap();
    assert_eq!(item["tipo"], "documento");
    assert_eq!(item["documento"]["numero_doc"], b["documento"]["numero_doc"]);
    assert_eq!(item["documento"]["hash"], b["documento"]["hash"]);
    assert_eq!(item["documento"]["hash_anterior"], a["documento"]["hash"]);
    assert_eq!(item["documento"]["total"], 1140000);
    assert_eq!(item["linhas"][0]["quantidade"].as_f64(), Some(2.0));
    // e o que os relatórios do site precisam: o canal, o operador, o pendente e a origem
    assert_eq!((item["documento"]["canal"].as_str(), item["documento"]["operador"].as_str()), (Some("balcao"), Some("Admin")));
    assert_eq!((item["documento"]["valor_pendente"].as_i64(), item["documento"]["doc_origem"].as_str()), (Some(0), Some("")));
    let primeiro = crate::sinc::item_do_documento(&st.pool, a_id).await.unwrap().unwrap();
    assert_eq!(primeiro["documento"]["hash_anterior"], "", "a primeira da série não tem anterior");

    // a anulação também entra na fila, e o lote leva já o estado
    rpc(&st, "documentos.anular", json!({ "id": b_id, "motivo": "teste da sincronização" })).await;
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_saida WHERE operacao = 'anulado'").await, 1);
    assert_eq!(crate::sinc::item_do_documento(&st.pool, b_id).await.unwrap().unwrap()["documento"]["estado"], "A");

    // sem Internet: a volta não perde nada, não conta tentativas e diz o que se passa
    let e = rpc(&st, "sinc.agora", Value::Null).await;
    assert_eq!(e["ligada"], true);
    let pendentes = conta("SELECT COUNT(*) FROM sinc_saida WHERE estado IN ('pendente', 'erro')").await;
    assert!(pendentes >= 4, "{pendentes}");
    assert_eq!(e["pendentes"], pendentes);
    assert!(e["ligacao"]["ultimo_erro"].as_str().unwrap().contains("Sem ligação"), "{e}");
    assert!(e["ligacao"].get("chave_assinatura").is_none(), "a chave do posto nunca sai para o ecrã");
    assert_eq!(conta("SELECT COALESCE(MAX(tentativas), 0) FROM sinc_saida").await, 0);

    // o pendente que muda (um recibo) põe o documento outra vez na fila, uma vez só enquanto espera (0062)
    sqlx::query("UPDATE sinc_saida SET estado = 'feito'").execute(&st.pool).await.unwrap();
    sqlx::query("UPDATE documentos SET valor_pendente = 1000 WHERE id = ?").bind(a_id).execute(&st.pool).await.unwrap();
    sqlx::query("UPDATE documentos SET valor_pendente = 500 WHERE id = ?").bind(a_id).execute(&st.pool).await.unwrap();
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_saida WHERE operacao = 'pendente' AND estado = 'pendente'").await, 1);
    assert_eq!(crate::sinc::item_do_documento(&st.pool, a_id).await.unwrap().unwrap()["documento"]["valor_pendente"], 500);

    // desligar: a chave sai e as vendas seguintes já não entram na fila
    rpc(&st, "sinc.desligar", Value::Null).await;
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_ligacao").await, 0);
    rpc(&st, "documentos.emitir", fr(1)).await;
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_saida").await, 0);

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// O catálogo para o site (src/sinc/catalogo.rs, migração 0057): os gatilhos marcam o stock e o artigo só com ligação,
/// uma linha por artigo; o lote leva o estado de cada armazém e o preço com IVA; uma mudança feita enquanto o lote ia a
/// caminho não se perde; os erros do centro esperam e o «Repetir» trá-los de volta; desligar apaga tudo.
#[tokio::test]
async fn sinc_catalogo_stock_e_artigos() {
    use crate::sinc::catalogo;
    let pasta = std::env::temp_dir().join(format!("kigest-sinc-catalogo-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.expect("posto 1");
    rpc(
        &st,
        "setup.inicializar",
        json!({ "empresa": { "nome": "Livraria Teste, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } }),
    )
    .await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let artigo = rpc(&st, "artigos.guardar", json!({ "descricao": "Caminho a Cristo", "referencia": "LIV-CAT", "taxa_iva_id": 1, "preco1": 250000 })).await["id"]
        .as_i64()
        .unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": artigo, "quantidade": 10, "preco_unitario": 120000 }] })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    // o pagamento é o preço com IVA de cada unidade: 2 500,00 + 14% = 2 850,00 (e 3 420,00 depois de o preço subir)
    let fr = |q: i64, unidade: i64| json!({ "tipo": "FR", "linhas": [{ "artigo_id": artigo, "quantidade": q }], "pagamentos": [{ "modo": "NU", "valor": unidade * q }] });
    let conta = |sql: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, i64>(sql).fetch_one(&pool).await.unwrap() }
    };
    let agora = chrono::Local::now().timestamp();

    // sem ligação, nada se marca
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_catalogo").await, 0);

    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-11-25T10:00:00')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();

    // duas vendas do mesmo livro: uma linha de stock, com o contador a subir
    rpc(&st, "documentos.emitir", fr(1, 285000)).await;
    rpc(&st, "documentos.emitir", fr(2, 285000)).await;
    let linhas: Vec<(String, i64)> = sqlx::query_as("SELECT tipo, mudou FROM sinc_catalogo WHERE artigo_id = ? ORDER BY tipo").bind(artigo).fetch_all(&st.pool).await.unwrap();
    assert_eq!(linhas.len(), 1, "{linhas:?}");
    assert_eq!(linhas[0].0, "stock");
    assert!(linhas[0].1 >= 2, "{linhas:?}");

    // o preço muda: o artigo marca-se; o custo médio (que muda a cada compra) não
    sqlx::query("UPDATE artigos SET preco1 = 300000 WHERE id = ?").bind(artigo).execute(&st.pool).await.unwrap();
    let (pendentes, itens) = catalogo::devidos(&st.pool, agora, catalogo::LOTE).await.unwrap();
    assert_eq!(pendentes.len(), 2, "{pendentes:?}");
    let stock = itens.iter().find(|i| i["tipo"] == "stock").expect("item do stock");
    assert_eq!(stock["referencia"], "LIV-CAT");
    assert_eq!(stock["artigo_id"], artigo);
    assert_eq!(stock["armazens"][0]["quantidade"].as_f64(), Some(7.0), "{stock}");
    assert_eq!(stock["armazens"][0]["disponivel"].as_f64(), Some(7.0), "{stock}");
    assert!(stock["armazens"][0].get("armazem").is_none(), "só o que o site usa: {stock}");
    let art = itens.iter().find(|i| i["tipo"] == "artigo").expect("item do artigo");
    assert_eq!(art["artigo"]["referencia"], "LIV-CAT");
    assert_eq!(art["artigo"]["preco1_iva"], 342000, "3 000,00 + 14%: {art}");
    assert_eq!(art["artigo"]["ativo"], true);

    // uma venda enquanto o lote ia a caminho: o stock fica para a volta seguinte; o artigo sai
    rpc(&st, "documentos.emitir", fr(1, 342000)).await;
    catalogo::concluir(&st.pool, &pendentes, &Default::default(), agora).await.unwrap();
    let ficou: Vec<String> = sqlx::query_scalar("SELECT tipo FROM sinc_catalogo WHERE artigo_id = ?").bind(artigo).fetch_all(&st.pool).await.unwrap();
    assert_eq!(ficou, vec!["stock".to_string()]);
    let (pendentes, itens) = catalogo::devidos(&st.pool, agora, catalogo::LOTE).await.unwrap();
    assert_eq!(itens[0]["armazens"][0]["quantidade"].as_f64(), Some(6.0), "o estado novo: {}", itens[0]);

    // o centro recusa o item: espera, e o «Repetir» trá-lo já
    let erros = catalogo::erros_do_resultado(&json!({ "erros": [
        { "tipo": "stock", "artigo_id": artigo, "erro": "Stock sem referência." },
        { "tipo": "documento", "documento_id": 3, "artigo_id": null, "erro": "outro" },
    ] }));
    assert_eq!(erros.len(), 1, "só os do catálogo: {erros:?}");
    catalogo::concluir(&st.pool, &pendentes, &erros, agora).await.unwrap();
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_catalogo WHERE erro <> '' AND tentativas = 1").await, 1);
    assert!(catalogo::devidos(&st.pool, agora, catalogo::LOTE).await.unwrap().0.is_empty(), "espera antes de voltar a tentar");
    let e = rpc(&st, "sinc.estado", Value::Null).await;
    assert_eq!((e["catalogo"]["pendentes"].as_i64(), e["catalogo"]["com_erro"].as_i64()), (Some(1), Some(1)), "{e}");
    rpc(&st, "sinc.repetir", Value::Null).await;
    assert_eq!(catalogo::devidos(&st.pool, agora, catalogo::LOTE).await.unwrap().0.len(), 1);

    // um artigo que deixou de existir para o site (sem controlar stock) sai sem seguir
    sqlx::query("UPDATE artigos SET controla_stock = 0 WHERE id = ?").bind(artigo).execute(&st.pool).await.unwrap();
    let (_, itens) = catalogo::devidos(&st.pool, agora, catalogo::LOTE).await.unwrap();
    assert!(itens.iter().all(|i| i["tipo"] != "stock"), "{itens:?}");
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_catalogo WHERE tipo = 'stock'").await, 0);
    sqlx::query("UPDATE artigos SET controla_stock = 1 WHERE id = ?").bind(artigo).execute(&st.pool).await.unwrap();

    // ao emparelhar segue o catálogo todo, uma vez
    catalogo::apagar(&st.pool).await.unwrap();
    assert_eq!(catalogo::enfileirar_tudo(&st.pool).await.unwrap(), 2, "o artigo e o stock");
    assert_eq!(catalogo::enfileirar_tudo(&st.pool).await.unwrap(), 0);

    // desligar: o que estava por enviar sai, e as vendas seguintes já não marcam nada
    rpc(&st, "sinc.desligar", Value::Null).await;
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_catalogo").await, 0);
    rpc(&st, "documentos.emitir", fr(1, 342000)).await;
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_catalogo").await, 0);

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Os documentos das encomendas online (src/sinc/encomendas.rs): as tarefas do site emitem-se pela própria API, com a
/// chave interna; sem quem emita, o erro volta ao site; a mesma tarefa (ou a mesma chave de idempotência) não dá outro
/// documento; a FR sai da NE; a anulação; um pedido que a ligação não faz é recusado aqui; desligar apaga tudo.
#[tokio::test]
async fn sinc_encomendas_pela_api_interna() {
    use crate::sinc::encomendas;
    let pasta = std::env::temp_dir().join(format!("kigest-sinc-encomendas-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.expect("posto 1");
    rpc(
        &st,
        "setup.inicializar",
        json!({ "empresa": { "nome": "Livraria Teste, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } }),
    )
    .await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let artigo = rpc(&st, "artigos.guardar", json!({ "descricao": "Caminho a Cristo", "referencia": "LIV-CAT", "taxa_iva_id": 1, "preco1": 250000 })).await["id"]
        .as_i64()
        .unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": artigo, "quantidade": 10, "preco_unitario": 120000 }] })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-11-25T10:00:00')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();
    let conta = |sql: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, i64>(sql).fetch_one(&pool).await.unwrap() }
    };
    // a NE de uma encomenda, como o site a manda (corpoNE em kangest.ts): os preços com IVA que o site cobrou
    let ne = |id: i64, numero: &str| {
        json!({ "id": id, "accao": "ne", "metodo": "POST", "caminho": "/documentos", "idem": format!("ne-{numero}"),
                "corpo": { "tipo": "NE", "referencia": numero, "observacoes": format!("Loja online · encomenda {numero}"),
                           "linhas": [{ "referencia": "LIV-CAT", "quantidade": 2, "preco_com_iva": 285000 }] } })
    };
    let resultado = |pool: sqlx::SqlitePool| async move {
        let (ids, itens) = encomendas::resultados(&pool).await.unwrap();
        encomendas::marcar_enviados(&pool, &ids).await.unwrap();
        itens
    };

    // sem quem emita: nada se emite, e o erro volta ao site (para o painel o mostrar)
    assert_eq!(encomendas::executar(&st, &json!([ne(11, "LIV-1")])).await.unwrap(), 1);
    let r = resultado(st.pool.clone()).await;
    assert_eq!((r[0]["tipo"].as_str(), r[0]["id"].as_i64(), r[0]["ok"].as_bool(), r[0]["estado"].as_i64()), (Some("tarefa"), Some(11), Some(false), Some(409)), "{r:?}");
    assert!(r[0]["erro"].as_str().unwrap().contains("quem emita"), "{r:?}");
    assert_eq!(conta("SELECT COUNT(*) FROM documentos WHERE tipo_codigo = 'NE'").await, 0);

    // escolher quem emite: a chave interna, em nome do administrador e com a série do posto 1
    let admin: i64 = sqlx::query_scalar("SELECT id FROM utilizadores WHERE login = 'admin'").fetch_one(&st.pool).await.unwrap();
    let e = rpc(&st, "sinc.encomendas.configurar", json!({ "utilizador_id": admin, "posto_id": 1 })).await;
    assert_eq!((e["chave"]["utilizador"].as_str(), e["chave"]["ativa"].as_i64()), (Some("Admin"), Some(1)), "{e}");
    let (prefixo, nome): (String, String) = sqlx::query_as("SELECT prefixo, nome FROM api_chaves WHERE id = ?").bind(e["chave"]["id"].as_i64()).fetch_one(&st.pool).await.unwrap();
    assert!(!prefixo.starts_with("kg_"), "nenhum token verdadeiro tem este prefixo: {prefixo}");
    assert_eq!(nome, "Loja online (ligação ao site)");

    // o site manda outra vez (depois do «Repetir»): a falha antiga não conta, e a NE emite-se pela API
    encomendas::executar(&st, &json!([ne(11, "LIV-1")])).await.unwrap();
    let r = resultado(st.pool.clone()).await;
    assert_eq!(r[0]["ok"], true, "{r:?}");
    let ne_id = r[0]["documento"]["id"].as_i64().expect("o número interno da NE");
    assert!(r[0]["documento"]["numero_doc"].as_str().unwrap().starts_with("NE"), "{r:?}");
    assert_eq!(r[0]["documento"]["total"], 570000, "{r:?}");

    // a mesma tarefa outra vez (o resultado perdeu-se): não sai outra NE, segue o mesmo resultado
    assert_eq!(encomendas::executar(&st, &json!([ne(11, "LIV-1")])).await.unwrap(), 1);
    assert_eq!(resultado(st.pool.clone()).await[0]["documento"]["id"].as_i64(), Some(ne_id));
    // outra linha da fila com a mesma chave de idempotência: a API devolve o mesmo documento
    encomendas::executar(&st, &json!([ne(12, "LIV-1")])).await.unwrap();
    assert_eq!(resultado(st.pool.clone()).await[0]["documento"]["id"].as_i64(), Some(ne_id));
    assert_eq!(conta("SELECT COUNT(*) FROM documentos WHERE tipo_codigo = 'NE'").await, 1);

    // a FR a partir da NE, com o pagamento que o site confirmou (corpoFR)
    let fr = json!({ "id": 13, "accao": "fr", "metodo": "POST", "caminho": "/documentos", "idem": "fr-LIV-1",
                     "corpo": { "tipo": "FR", "doc_origem_id": ne_id, "referencia": "LIV-1", "linhas": [{ "referencia": "LIV-CAT", "quantidade": 2 }],
                                "pagamentos": [{ "modo": "NU", "valor": 570000 }] } });
    encomendas::executar(&st, &json!([fr])).await.unwrap();
    let r = resultado(st.pool.clone()).await;
    assert_eq!(r[0]["ok"], true, "{r:?}");
    assert!(r[0]["documento"]["numero_doc"].as_str().unwrap().starts_with("FR"), "{r:?}");

    // uma encomenda cancelada: a NE dela anula-se
    encomendas::executar(&st, &json!([ne(14, "LIV-2")])).await.unwrap();
    let ne2 = resultado(st.pool.clone()).await[0]["documento"]["id"].as_i64().unwrap();
    let anular = json!({ "id": 15, "accao": "anular", "metodo": "POST", "caminho": format!("/documentos/{ne2}/anular"),
                         "corpo": { "motivo": "Encomenda LIV-2 cancelada no site" } });
    encomendas::executar(&st, &json!([anular])).await.unwrap();
    let r = resultado(st.pool.clone()).await;
    assert_eq!((r[0]["ok"].as_bool(), r[0]["documento"]["estado"].as_str()), (Some(true), Some("A")), "{r:?}");

    // um pedido que a ligação não faz é recusado aqui, sem chegar à API
    let mau = json!({ "id": 16, "accao": "fr", "metodo": "POST", "caminho": "/artigos", "corpo": { "tipo": "FR" } });
    encomendas::executar(&st, &json!([mau])).await.unwrap();
    let r = resultado(st.pool.clone()).await;
    assert_eq!((r[0]["ok"].as_bool(), r[0]["estado"].as_i64()), (Some(false), Some(400)), "{r:?}");

    // deixar de emitir: a chave desactiva-se e as tarefas seguintes voltam com o erro de quem emita
    rpc(&st, "sinc.encomendas.desligar", Value::Null).await;
    encomendas::executar(&st, &json!([ne(17, "LIV-3")])).await.unwrap();
    assert_eq!(resultado(st.pool.clone()).await[0]["estado"].as_i64(), Some(409));

    // desligar do site: os resultados saem e a chave fica desactivada
    encomendas::executar(&st, &json!([ne(18, "LIV-4")])).await.unwrap();
    assert!(encomendas::por_enviar(&st.pool).await.unwrap() > 0);
    rpc(&st, "sinc.desligar", Value::Null).await;
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_tarefas").await, 0);
    assert_eq!(conta("SELECT COUNT(*) FROM api_chaves WHERE nome = 'Loja online (ligação ao site)' AND ativa = 1").await, 0);

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// A cópia local da Loja online (src/sinc/loja.rs): as novidades do site entram e actualizam-se sem duplicar, os
/// filtros e a pesquisa, o stock desta loja pela referência, os cursores e, ao desligar, a cópia sai.
#[tokio::test]
async fn loja_online_copia_local() {
    let pasta = std::env::temp_dir().join(format!("kigest-loja-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.expect("posto 1");
    rpc(
        &st,
        "setup.inicializar",
        json!({ "empresa": { "nome": "Livraria Teste, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } }),
    )
    .await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    // um artigo desta loja com a referência que o site também tem, com 7 em stock
    let artigo = rpc(&st, "artigos.guardar", json!({ "descricao": "O Desejado", "referencia": "LIV-001", "taxa_iva_id": 1, "preco1": 500000 })).await["id"]
        .as_i64()
        .unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": artigo, "quantidade": 7, "preco_unitario": 250000 }] })).await;
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em, site_url)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', 'x', '1', 'x', '2026-11-25T10:00:00', 'https://livrariaadventista.ao')",
    )
    .execute(&st.pool)
    .await
    .unwrap();

    let encomenda = |id: &str, numero: &str, estado: &str, levantamento: bool, cliente: &str| {
        json!({
            "id": id, "numero": numero, "criada_em": format!("2026-11-25T09:0{}:00+00:00", &numero[numero.len() - 1..]),
            "actualizada_em": "2026-11-25T09:10:00+00:00", "estado": estado, "pagamento": "pending", "entrega": "received",
            "total": 5700, "levantamento": levantamento, "cliente": cliente, "telefone": "923000000",
            "itens": [{ "title": "O Desejado", "quantity": 1, "price": 5700 }],
        })
    };
    let novidades = json!({
        "encomendas": [encomenda("o1", "LIV-1001", "pending", true, "Ana Silva"), encomenda("o2", "LIV-1002", "confirmed", false, "Rui Costa")],
        "produtos": [
            { "id": "b1", "titulo": "O Desejado", "referencia": "LIV-001", "preco": 5700, "stock": 3, "activo": true },
            { "id": "b2", "titulo": "Rascunho do KanGest", "referencia": "NOVO-1", "preco": 0, "stock": 0, "activo": false },
            { "id": "b3", "titulo": "Só no site", "referencia": "", "preco": 900, "stock": 5, "activo": true },
        ],
        "cursores": { "encomendas": { "em": "2026-11-25T09:10:00+00:00", "id": "o2" }, "produtos": { "em": "2026-11-25T09:10:00+00:00", "id": "b3" } },
        "mais": { "encomendas": false, "produtos": false },
    });
    assert_eq!(crate::sinc::loja::aplicar(&st.pool, &novidades).await.unwrap(), (2, 3));

    let e = rpc(&st, "loja.estado", Value::Null).await;
    assert_eq!(e["ligacao"]["site_url"], "https://livrariaadventista.ao");
    assert_eq!(e["encomendas"], json!({ "total": 2, "por_confirmar": 1, "em_curso": 1, "levantamentos": 1, "concluidas": 0, "canceladas": 0 }));
    assert_eq!(e["produtos"], json!({ "total": 3, "a_venda": 2, "ocultos": 1, "sem_referencia": 1 }));

    let todas = rpc(&st, "loja.encomendas", json!({})).await;
    assert_eq!(todas.as_array().unwrap().len(), 2);
    assert_eq!(todas[0]["numero"], "LIV-1002", "a mais recente primeiro");
    assert_eq!(todas[1]["artigos"], 1);
    let por_confirmar = rpc(&st, "loja.encomendas", json!({ "filtro": "por_confirmar" })).await;
    assert_eq!(por_confirmar.as_array().unwrap().iter().map(|x| x["numero"].as_str().unwrap()).collect::<Vec<_>>(), ["LIV-1001"]);
    assert_eq!(rpc(&st, "loja.encomendas", json!({ "q": "Rui" })).await[0]["numero"], "LIV-1002");
    // um filtro desconhecido não é SQL: mostra tudo
    assert_eq!(rpc(&st, "loja.encomendas", json!({ "filtro": "1=1; DROP TABLE loja_encomendas" })).await.as_array().unwrap().len(), 2);
    assert_eq!(rpc(&st, "loja.encomenda", json!({ "id": "o1" })).await["itens"][0]["title"], "O Desejado");

    // o stock desta loja, pela referência, ao lado do que o site mostra
    let p = rpc(&st, "loja.produtos", json!({ "q": "Desejado" })).await;
    assert_eq!(p[0]["stock"].as_f64(), Some(3.0));
    assert_eq!(p[0]["stock_loja"].as_f64(), Some(7.0));
    let nao_na_loja = rpc(&st, "loja.produtos", json!({ "filtro": "nao_na_loja" })).await;
    assert_eq!(nao_na_loja.as_array().unwrap().iter().map(|x| x["titulo"].as_str().unwrap()).collect::<Vec<_>>(), ["Rascunho do KanGest"]);

    // os cursores para o próximo pedido
    let c = crate::sinc::loja::ler_cursores(&st.pool).await.unwrap();
    assert_eq!(c["encomendas"]["id"], "o2");
    assert_eq!(c["produtos"]["id"], "b3");

    // uma alteração no site actualiza a cópia, sem duplicar
    let alterada = json!({ "encomendas": [encomenda("o1", "LIV-1001", "cancelled", true, "Ana Silva")] });
    assert_eq!(crate::sinc::loja::aplicar(&st.pool, &alterada).await.unwrap(), (1, 0));
    let e = rpc(&st, "loja.estado", Value::Null).await;
    assert_eq!((e["encomendas"]["total"].as_i64(), e["encomendas"]["canceladas"].as_i64(), e["encomendas"]["por_confirmar"].as_i64()), (Some(2), Some(1), Some(0)));
    assert_eq!(crate::sinc::loja::ler_cursores(&st.pool).await.unwrap()["encomendas"]["id"], "o2", "sem cursor novo, fica o anterior");

    // desligar apaga a cópia (tem dados de clientes)
    rpc(&st, "sinc.desligar", Value::Null).await;
    let e = rpc(&st, "loja.estado", Value::Null).await;
    assert_eq!((e["ligada"].as_bool(), e["encomendas"]["total"].as_i64(), e["produtos"]["total"].as_i64()), (Some(false), Some(0), Some(0)));

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// A conta do site de cada pessoa (src/sinc/pessoa.rs): sem sessão não se altera nada; a sessão fica cifrada; sem
/// Internet, as alterações ficam na fila em nome de quem as fez; o turno acaba; sair; desligar apaga tudo.
#[tokio::test]
async fn loja_online_conta_do_site() {
    let pasta = std::env::temp_dir().join(format!("kigest-conta-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.expect("posto 1");
    rpc(
        &st,
        "setup.inicializar",
        json!({ "empresa": { "nome": "Livraria Teste, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } }),
    )
    .await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    // ligado, com o Auth do site num endereço onde ninguém responde
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em, auth_url, auth_apikey)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-11-25T10:00:00',
                 'http://127.0.0.1:9', 'chave-publica')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();
    let encomenda = json!({ "encomendas": [{ "id": "o1", "numero": "LIV-1001", "estado": "pending", "total": 5700, "levantamento": true, "itens": [] }] });
    crate::sinc::loja::aplicar(&st.pool, &encomenda).await.unwrap();

    // sem sessão do site, não se altera nada
    assert!(rpc_err(&st, "loja.conta.accao", json!({ "id": "o1", "accao": "preparar" })).await.contains("Entre com a sua conta do site"));
    assert_eq!(rpc(&st, "loja.conta.estado", Value::Null).await["entrou"], false);

    // a sessão que o «entrar» guarda (aqui sem o site): só em memória, nenhum token vai para o disco (KANGEST ONE, fase A)
    let uid = st.sessao().unwrap().id;
    let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs() as i64;
    let tokens = crate::sinc::pessoa::Tokens { access: "token-de-acesso-secreto".into(), refresh: "renovacao-secreta".into(), expira: agora + 3600 };
    crate::sinc::pessoa::guardar(&st.pool, uid, "ana@livraria.ao", &tokens, "", agora).await.unwrap();
    let tabela: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sqlite_master WHERE name = 'sessoes_site'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(tabela, 0, "já não há tabela de sessões na base");
    let claro = pasta.join("sem-tokens.db");
    crate::db::exportar_em_claro(&st.pool, &claro).await.unwrap();
    let bytes = std::fs::read(&claro).unwrap();
    let tem = |t: &str| bytes.windows(t.len()).any(|w| w == t.as_bytes());
    assert!(!tem("token-de-acesso-secreto") && !tem("renovacao-secreta"), "nenhum token na base, nem decifrada");
    let conta = rpc(&st, "loja.conta.estado", Value::Null).await;
    assert_eq!((conta["entrou"].as_bool(), conta["email"].as_str()), (Some(true), Some("ana@livraria.ao")));

    // sem Internet: as alterações ficam na fila, em nome de quem as fez
    let r = rpc(&st, "loja.conta.accao", json!({ "id": "o1", "accao": "preparar" })).await;
    assert_eq!(r["na_fila"], true);
    let r = rpc(&st, "loja.conta.accao", json!({ "id": "o1", "accao": "entregue", "pagamento": { "amount": 5700, "methodCode": "cash" } })).await;
    assert_eq!(r["na_fila"], true);
    let fila: Vec<(i64, String, String, String, String)> =
        sqlx::query_as("SELECT utilizador_id, numero, accao, estado, dados FROM loja_comandos ORDER BY id").fetch_all(&st.pool).await.unwrap();
    assert_eq!(fila.len(), 2);
    assert!(fila.iter().all(|(u, n, _, e, _)| *u == uid && n == "LIV-1001" && e == "pendente"), "{fila:?}");
    assert_eq!(serde_json::from_str::<Value>(&fila[1].4).unwrap()["payment"]["amount"], 5700);
    assert_eq!(rpc(&st, "loja.conta.comandos", Value::Null).await.as_array().unwrap().len(), 2);
    assert_eq!(rpc(&st, "loja.conta.estado", Value::Null).await["pendentes"], 2);

    // só as alterações conhecidas, e ids que podem ir num endereço
    assert!(rpc_err(&st, "loja.conta.accao", json!({ "id": "o1", "accao": "apagar" })).await.contains("desconhecida"));
    assert!(rpc_err(&st, "loja.conta.accao", json!({ "id": "o1&status=eq.x", "accao": "preparar" })).await.contains("desconhecida"));

    // a volta da sincronização sem Internet não perde as alterações
    rpc(&st, "sinc.agora", Value::Null).await;
    assert_eq!(sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM loja_comandos WHERE estado = 'pendente'").fetch_one(&st.pool).await.unwrap(), 2);

    // o turno acaba ao fim de 12 horas
    crate::sinc::pessoa::envelhecer_sessao(&st.pool, uid, 13 * 3600);
    assert_eq!(rpc(&st, "loja.conta.estado", Value::Null).await["entrou"], false);
    assert!(rpc_err(&st, "loja.conta.accao", json!({ "id": "o1", "accao": "preparar" })).await.contains("12 horas"));
    assert!(!crate::sinc::pessoa::tem_sessao(&st.pool, uid));

    // sair (sem Internet, sai na mesma)
    crate::sinc::pessoa::guardar(&st.pool, uid, "ana@livraria.ao", &tokens, "", agora).await.unwrap();
    assert_eq!(rpc(&st, "loja.conta.sair", Value::Null).await["entrou"], false);
    assert!(!crate::sinc::pessoa::tem_sessao(&st.pool, uid));

    // desligar apaga as sessões e as alterações por enviar
    crate::sinc::pessoa::guardar(&st.pool, uid, "ana@livraria.ao", &tokens, "", agora).await.unwrap();
    rpc(&st, "sinc.desligar", Value::Null).await;
    assert!(!crate::sinc::pessoa::tem_sessao(&st.pool, uid));
    assert_eq!(sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM loja_comandos").fetch_one(&st.pool).await.unwrap(), 0);

    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Uma verificação da base (services/verificacao.rs) pelo nome: `base`, `ligacoes`, `agt`, `auditoria`, `stock`, `caixa`.
fn verificacao_de<'a>(v: &'a Value, id: &str) -> &'a Value {
    v["detalhe"].as_array().and_then(|l| l.iter().find(|x| x["id"] == id)).unwrap_or_else(|| panic!("sem a verificação {id}: {v}"))
}

/// A versão do arranque: numa base por configurar só fica gravada; com a loja configurada, uma versão diferente marca a
/// verificação da base, que corre sem sessão, grava o resultado, tira a marca e fica na auditoria. Desligada à mão, a
/// verificação fica por fazer até ao «Verificar agora».
#[tokio::test]
async fn verificacao_depois_de_actualizar() {
    use super::verificacao;
    let pasta = std::env::temp_dir().join(format!("kigest-verificacao-arranque-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    let versao = |st: &AppState| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, String>("SELECT valor FROM config WHERE chave = ?").bind(verificacao::CHAVE_VERSAO).fetch_optional(&pool).await.unwrap() }
    };

    // primeiro arranque, base nova: fica a versão e não há nada a verificar
    assert!(!verificacao::registar_arranque(&st.pool, "1.4.5").await.unwrap());
    assert_eq!(versao(&st).await.as_deref(), Some("1.4.5"));
    assert!(!verificacao::registar_arranque(&st.pool, "1.4.5").await.unwrap(), "a mesma versão não conta");
    assert!(verificacao::correr_pendente(&st.pool, &pasta).await.unwrap().is_none());

    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Loja", "nif": "5000000003" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Bíblia", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": art, "quantidade": 10, "preco_unitario": 50000 }] })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;

    // o programa foi actualizado: fica marcada a verificação, com a versão de antes
    assert!(verificacao::registar_arranque(&st.pool, "1.4.6").await.unwrap());
    assert_eq!(versao(&st).await.as_deref(), Some("1.4.6"));
    let e = rpc(&st, "verificacao.estado", Value::Null).await;
    assert_eq!(e["pendente"]["de"], "1.4.5", "{e}");
    assert_eq!(e["pendente"]["para"], "1.4.6");
    assert_eq!(e["automatica"], true, "ligada por omissão");
    assert!(e["ultima"].is_null());

    // a verificação corre sem sessão e, numa base sã, não encontra nada
    let v = verificacao::correr_pendente(&st.pool, &pasta).await.unwrap().expect("havia uma verificação por fazer");
    assert_eq!(v["ok"], true, "{v}");
    assert_eq!(v["motivo"], "actualizacao");
    assert_eq!(v["versao_anterior"], "1.4.5");
    assert_eq!((v["graves"].as_i64(), v["avisos"].as_i64()), (Some(0), Some(0)));
    let ids: Vec<&str> = v["detalhe"].as_array().unwrap().iter().map(|x| x["id"].as_str().unwrap()).collect();
    assert_eq!(ids, ["base", "ligacoes", "agt", "auditoria", "stock", "caixa"]);
    assert!(v["detalhe"].as_array().unwrap().iter().all(|x| x["ok"] == true), "{v}");
    assert!(verificacao_de(&v, "agt")["resumo"].as_str().unwrap().contains("conferido"), "{v}");
    let e = rpc(&st, "verificacao.estado", Value::Null).await;
    assert!(e["pendente"].is_null(), "a marca sai depois de verificar");
    assert_eq!(e["ultima"]["id"], v["id"]);
    assert_eq!(e["historico"].as_array().unwrap().len(), 1);
    let aud: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'VERIFICACAO_BASE' AND detalhe LIKE 'Depois da actualização%'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(aud, 1);
    assert!(verificacao::correr_pendente(&st.pool, &pasta).await.unwrap().is_none(), "corre uma vez por actualização");

    // desligada à mão: a próxima actualização fica por verificar até alguém verificar
    rpc(&st, "verificacao.automatica", json!({ "ligada": false })).await;
    assert!(verificacao::registar_arranque(&st.pool, "1.4.7").await.unwrap());
    assert!(verificacao::correr_pendente(&st.pool, &pasta).await.unwrap().is_none());
    let e = rpc(&st, "verificacao.estado", Value::Null).await;
    assert_eq!((e["automatica"].as_bool(), e["pendente"]["de"].as_str()), (Some(false), Some("1.4.6")));
    let uid = st.sessao().unwrap().id;
    let v = verificacao::verificar_base(&st.pool, &pasta, "manual", None, Some(uid)).await.unwrap();
    assert_eq!((v["ok"].as_bool(), v["utilizador"].as_str()), (Some(true), Some("Admin")));
    assert!(rpc(&st, "verificacao.estado", Value::Null).await["pendente"].is_null(), "a verificação à mão também a tira");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// A verificação apanha o stock diferente dos movimentos e o caixa esquecido (avisos) e a protecção da AGT em falta
/// (grave); com problemas graves, oferece a cópia de antes da actualização, que se restaura pelo restauro de sempre.
/// Nunca corrige nada sozinha.
#[tokio::test]
async fn verificacao_encontra_problemas_e_oferece_a_copia() {
    use super::verificacao;
    let (st, pasta) = base_com_admin("verificacao-problemas").await;
    let uid = st.sessao().unwrap().id;
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "Hinário", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": art, "quantidade": 10, "preco_unitario": 50000 }] })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    // a cópia que o instalar da versão anterior deixou, verificada
    let copia = super::sistema::copia_antes_de(&pasta, env!("CARGO_PKG_VERSION"));
    super::sistema::copia_verificada(&st.pool, &copia).await.unwrap();
    assert!(copia.with_extension("verificada").is_file());

    let v = verificacao::verificar_base(&st.pool, &pasta, "manual", None, Some(uid)).await.unwrap();
    assert_eq!(v["ok"], true, "{v}");

    // o stock gravado deixa de bater com os movimentos e o caixa fica esquecido aberto: avisos, não graves
    sqlx::query("UPDATE stock SET quantidade = 99 WHERE artigo_id = ?").bind(art).execute(&st.pool).await.unwrap();
    sqlx::query("UPDATE caixa_sessoes SET aberta_em = '2020-01-06T08:00:00' WHERE estado = 'ABERTA'").execute(&st.pool).await.unwrap();
    let v = verificacao::verificar_base(&st.pool, &pasta, "manual", None, Some(uid)).await.unwrap();
    assert_eq!(v["ok"], false, "{v}");
    assert_eq!((v["graves"].as_i64(), v["avisos"].as_i64()), (Some(0), Some(2)), "{v}");
    let s = verificacao_de(&v, "stock");
    assert_eq!(s["ok"], false);
    assert_eq!(s["detalhe"]["existencias"][0]["gravado"], 99.0, "{s}");
    assert_eq!(s["detalhe"]["existencias"][0]["calculado"], 9.0, "{s}");
    let c = verificacao_de(&v, "caixa");
    assert_eq!(c["ok"], false);
    assert_eq!(c["detalhe"]["abertas_ha_mais_de_um_dia"].as_array().unwrap().len(), 1, "{c}");
    assert!(verificacao_de(&v, "agt")["ok"] == true && verificacao_de(&v, "base")["ok"] == true);
    // só avisa: o stock continua como estava
    assert_eq!(stock(&st, art).await, 99.0);

    // sem a protecção dos documentos assinados: grave, e a cópia de antes fica oferecida
    sqlx::query("DROP TRIGGER trg_doc_assinado_upd").execute(&st.pool).await.unwrap();
    let v = verificacao::verificar_base(&st.pool, &pasta, "manual", None, Some(uid)).await.unwrap();
    assert_eq!(v["graves"], 1, "{v}");
    let agt = verificacao_de(&v, "agt");
    assert_eq!(agt["ok"], false);
    assert_eq!(agt["detalhe"]["em_falta"][0], "trg_doc_assinado_upd", "{agt}");
    assert_eq!(v["copia"], copia.display().to_string());
    assert_eq!((v["copia_existe"].as_bool(), v["copia_verificada"].as_bool()), (Some(true), Some(true)));
    let e = rpc(&st, "verificacao.estado", Value::Null).await;
    assert_eq!(e["ultima"]["graves"], 1);
    assert_eq!(e["historico"].as_array().unwrap().len(), 3);
    assert_eq!(e["copia_antes"]["ficheiro"], copia.display().to_string());
    assert_eq!(e["copia_antes"]["verificada"], true);

    // restaurá-la é à mão, pelo restauro de sempre: no arranque seguinte, a base volta à de antes
    let r = rpc(&st, "sistema.restaurar", json!({ "ficheiro": copia.display().to_string() })).await;
    assert_eq!(r["reiniciar"], true);
    fechar_de_vez(&st.pool).await;
    assert!(super::sistema::aplicar_restauro_pendente(&pasta).unwrap().is_some());
    let pool = db::abrir(&pasta.join("kigest.db")).await.unwrap();
    let q: f64 = sqlx::query_scalar("SELECT quantidade FROM stock WHERE artigo_id = ?").bind(art).fetch_one(&pool).await.unwrap();
    assert_eq!(q, 9.0);
    let v = verificacao::verificar_base(&pool, &pasta, "manual", None, None).await.unwrap();
    assert_eq!(verificacao_de(&v, "agt")["ok"], true, "{v}");
    assert_eq!(verificacao_de(&v, "stock")["ok"], true, "{v}");
    pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Os ajustes de dados entre versões (src/ajustes.rs) correm uma vez, ficam registados (na tabela e na auditoria), com
/// uma cópia antes, e aparecem em Sobre o KanGest. O ajuste da 1.4.5 respeita a escolha de quem já desligou a
/// verificação.
#[tokio::test]
async fn ajustes_de_dados_correm_uma_vez() {
    let (st, pasta) = base_com_admin("ajustes").await;
    let n = crate::ajustes::AJUSTES.len();
    let r = crate::ajustes::aplicar(&st.pool, Some(pasta.as_path())).await.unwrap();
    assert_eq!(r["aplicados"], n, "{r}");
    assert!(r["falhou"].is_null());
    let valor: String = sqlx::query_scalar("SELECT valor FROM config WHERE chave = ?").bind(super::verificacao::CHAVE_AUTOMATICA).fetch_one(&st.pool).await.unwrap();
    assert_eq!(valor, "1");
    let conta = |acao: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM auditoria WHERE acao = ?").bind(acao).fetch_one(&pool).await.unwrap() }
    };
    assert_eq!(conta("AJUSTE_DADOS").await, n as i64);
    let copias: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'COPIA_SEGURANCA' AND detalhe LIKE 'Cópia antes dos ajustes%'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(copias, 1, "uma cópia antes dos ajustes");

    // no arranque seguinte não corre nada (nem se faz outra cópia)
    let r = crate::ajustes::aplicar(&st.pool, Some(pasta.as_path())).await.unwrap();
    assert_eq!((r["aplicados"].as_i64(), r["pendentes"].as_i64()), (Some(0), Some(0)));
    assert_eq!(conta("AJUSTE_DADOS").await, n as i64);
    let e = rpc(&st, "verificacao.estado", Value::Null).await;
    let lista = e["ajustes"].as_array().unwrap();
    assert_eq!(lista.len(), n);
    assert!(lista.iter().all(|a| a["estado"] == "aplicado" && a["tentativas"] == 1 && a["erro"].is_null()), "{e}");
    assert_eq!(lista[0]["nome"], "1.4.5-verificacao-depois-de-actualizar");
    assert_eq!(lista[0]["resultado"], "Ligada, por omissão.");

    // quem já tinha escolhido fica como estava (como se o ajuste viesse numa base com a escolha feita)
    rpc(&st, "verificacao.automatica", json!({ "ligada": false })).await;
    sqlx::query("DELETE FROM ajustes_dados").execute(&st.pool).await.unwrap();
    let r = rpc(&st, "verificacao.ajustesAplicar", Value::Null).await;
    assert_eq!(r["resultado"]["aplicados"], n, "{r}");
    assert_eq!(r["ajustes"][0]["resultado"], "Já estava escolhida: ficou como estava.");
    assert_eq!(rpc(&st, "verificacao.estado", Value::Null).await["automatica"], false);

    // um ajuste que esta versão não conhece (a base passou por uma versão mais recente) aparece à parte
    sqlx::query("INSERT INTO ajustes_dados (nome, versao, aplicado_em, resultado, tentativas) VALUES ('9.9.9-futuro', '9.9.9', '2027-01-01T00:00:00', 'feito', 1)")
        .execute(&st.pool)
        .await
        .unwrap();
    let e = rpc(&st, "verificacao.estado", Value::Null).await;
    let futuro = e["ajustes"].as_array().unwrap().iter().find(|a| a["nome"] == "9.9.9-futuro").cloned().unwrap();
    assert_eq!(futuro["estado"], "desconhecido");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// As actualizações procuram-se sozinhas: sem origem escrita usa-se a oficial; com versão nova avisa-se uma vez e o
/// ecrã mostra-a; desligada à mão, não se procura. A cópia de antes de descarregar fica verificada e fora da rotação.
#[tokio::test]
async fn actualizacoes_procuram_se_sozinhas() {
    use super::atualizacao;
    let (st, pasta) = base_com_admin("actualizacao-sozinha").await;
    let e = rpc(&st, "atualizacao.estado", Value::Null).await;
    assert_eq!(e["fonte"], "");
    assert_eq!(e["fonte_efectiva"], atualizacao::ORIGEM_OFICIAL, "sem origem escrita, a oficial");
    assert_eq!(e["automatica"], true, "procura sozinha por omissão");
    assert!(e["disponivel"].is_null());
    // sem versão nova, a faixa do topo não aparece e o «Actualizar agora» não tem o que instalar
    let a = rpc(&st, "atualizacao.aviso", Value::Null).await;
    assert!(a["disponivel"].is_null() && a["pronta"].as_bool() == Some(false) && a["notas"].is_null());
    assert!(rpc_err(&st, "atualizacao.agora", json!({})).await.contains("Não há versão nova"));

    let origem = pasta.join("origem");
    std::fs::create_dir_all(&origem).unwrap();
    let plat = e["plataforma"].as_str().unwrap().to_string();
    let pacote = b"instalador de teste";
    std::fs::write(origem.join("KanGest_9.9.9.bin"), pacote).unwrap();
    let manifesto = json!({ "versao": "9.9.9", "notas": "• O botão «Actualizar agora» no topo",
        "pacotes": { plat: { "ficheiro": "KanGest_9.9.9.bin", "sha256": atualizacao::sha256_hex(pacote) } } });
    std::fs::write(origem.join("kangest-atualizacao.json"), manifesto.to_string()).unwrap();
    rpc(&st, "atualizacao.guardar", json!({ "fonte": origem.display().to_string() })).await;

    // a primeira procura encontra a versão nova; a seguinte espera pela hora
    assert_eq!(atualizacao::procurar_sozinho(&pasta).await.unwrap().as_deref(), Some("9.9.9"));
    assert!(atualizacao::procurar_sozinho(&pasta).await.unwrap().is_none());
    let e = rpc(&st, "atualizacao.estado", Value::Null).await;
    assert_eq!(e["disponivel"], "9.9.9");
    assert!(e["ultima_verificacao"].is_string());
    // e descarrega-a sozinha, conferida: fica pronta a instalar com um clique (com a chave do produtor embutida, o pacote
    // de ensaio não está assinado e fica para o botão de descarregar)
    assert_eq!(e["descarregar"], true, "descarrega sozinho por omissão");
    if crate::produtor::chave_actualizacoes().is_none() {
        assert_eq!(e["descarregada"]["versao"], "9.9.9");
        assert!(e["descarregada"]["ficheiro"].as_str().unwrap().ends_with("KanGest_9.9.9.bin"));
    }
    // a faixa do topo: a versão nova com as notas do manifesto, pronta quando já está descarregada, e o botão para quem
    // tem a permissão
    let a = rpc(&st, "atualizacao.aviso", Value::Null).await;
    assert_eq!(a["disponivel"], "9.9.9");
    assert_eq!(a["notas"], "• O botão «Actualizar agora» no topo");
    assert_eq!(a["pode_instalar"], true);
    assert_eq!(a["pronta"], crate::produtor::chave_actualizacoes().is_none(), "pronta só quando já está descarregada");
    // o descarregar sozinho desliga-se à parte, e a procura continua
    assert_eq!(rpc(&st, "atualizacao.automatica", json!({ "descarregar": false })).await["descarregar"], false);
    assert_eq!(rpc(&st, "atualizacao.estado", Value::Null).await["automatica"], true);

    // desligada à mão, não procura mesmo com o intervalo passado
    rpc(&st, "atualizacao.automatica", json!({ "ligada": false })).await;
    let cfg = pasta.join("atualizacao.json");
    let mut c: Value = serde_json::from_str(&std::fs::read_to_string(&cfg).unwrap()).unwrap();
    c["ultima_verificacao"] = Value::Null;
    std::fs::write(&cfg, c.to_string()).unwrap();
    assert!(atualizacao::procurar_sozinho(&pasta).await.unwrap().is_none());
    assert_eq!(rpc(&st, "atualizacao.estado", Value::Null).await["automatica"], false);
    // a procura à mão continua
    assert_eq!(rpc(&st, "atualizacao.verificar", Value::Null).await["disponivel"], true);

    // descarregar deixa a cópia de antes da actualização, verificada, que a rotação das automáticas não apaga
    let d = rpc(&st, "atualizacao.descarregar", Value::Null).await;
    let copia = std::path::PathBuf::from(d["copia"].as_str().expect("cópia de antes"));
    assert_eq!(copia, super::sistema::copia_antes_de(&pasta, "9.9.9"));
    assert!(copia.is_file() && copia.with_extension("verificada").is_file());
    super::sistema::verificar_ficheiro(&copia).await.unwrap();
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}


/// O fecho arquivado (migração 0061, services/caixa_fechos.rs): o instantâneo com o selo, que não se altera; um
/// documento anulado depois já não muda o Z; as devoluções abatem os artigos; o ficheiro do fecho na pasta; a
/// reimpressão sai 2.ª via e fica na auditoria; as vendas online à parte, fora do numerário, e cada uma fecha uma vez.
/// A leitura X a meio do dia, a diferença que tem de vir explicada e o resumo de vários fechos (o dono, 1/12:
/// «melhorar os relatórios de fecho de caixa»).
#[tokio::test]
async fn leitura_x_diferenca_explicada_e_resumo_do_periodo() {
    let (st, pasta) = base_com_admin("leitura-x").await;
    let a = rpc(&st, "artigos.guardar", json!({ "descricao": "Livro A", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    rpc(&st, "posto.guardar", json!({ "id": 1, "descricao": "Caixa 1", "armazem_id": 1, "opcoes": {} })).await;
    assert!(rpc_err(&st, "caixa.leituraX", Value::Null).await.contains("Não há caixa aberto"));
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 500000 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;

    // a leitura X: o que o sistema espera agora, numerada e na auditoria, sem fechar o caixa
    let x1 = rpc(&st, "caixa.leituraX", Value::Null).await;
    assert_eq!(
        (x1["leitura_x"]["numero"].as_i64(), x1["numerario_esperado"].as_i64(), x1["sessao"]["estado"].as_str()),
        (Some(1), Some(614000), Some("ABERTA")),
        "{x1}"
    );
    assert_eq!(rpc(&st, "caixa.leituraX", Value::Null).await["leitura_x"]["numero"], 2);
    let leituras: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'LEITURA_X'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(leituras, 2);

    // o diálogo sabe que a diferença tem de vir explicada (por omissão, qualquer uma)
    assert_eq!(rpc(&st, "caixa.estado", Value::Null).await["justificar_acima"], 0);
    // 40 Kz a menos sem explicar não fecha; com a explicação, fecha
    assert!(rpc_err(&st, "caixa.fechar", json!({ "valor_contado": 610000 })).await.contains("Explique a diferença"));
    assert_eq!(rpc(&st, "caixa.estado", Value::Null).await["sessao"]["estado"], "ABERTA", "o caixa continua aberto");
    let z1 = rpc(&st, "caixa.fechar", json!({ "valor_contado": 610000, "observacoes": "Faltam 40 Kz: troco a mais" })).await;
    assert_eq!(z1["sessao"]["numero_z"], 1);

    // a opção do posto: só acima de 50 Kz
    rpc(&st, "posto.guardar", json!({ "id": 1, "descricao": "Caixa 1", "armazem_id": 1, "opcoes": { "fecho_justificar_acima": 5000 } })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 2 }], "pagamentos": [{ "modo": "NU", "valor": 228000 }] })).await;
    assert_eq!(rpc(&st, "caixa.estado", Value::Null).await["justificar_acima"], 5000);
    let z2 = rpc(&st, "caixa.fechar", json!({ "valor_contado": 230000 })).await;
    assert_eq!(z2["sessao"]["numero_z"], 2, "20 Kz a mais, abaixo dos 50, fecha sem explicar");

    // o resumo do período: os dois Z somados a partir do arquivo
    let r = rpc(&st, "caixa.resumoPeriodo", json!({})).await;
    assert_eq!((r["fechos"].as_i64(), r["total_vendido"].as_i64()), (Some(2), Some(342000)), "{r}");
    assert_eq!(
        (r["gaveta"]["faltas"].as_i64(), r["gaveta"]["sobras"].as_i64(), r["gaveta"]["sem_explicacao"].as_i64()),
        (Some(4000), Some(2000), Some(1)),
        "{r}"
    );
    assert_eq!(r["lista"][0]["observacoes"], "Faltam 40 Kz: troco a mais");
    assert_eq!(r["por_operador"][0]["fechos"], 2);
    let _ = std::fs::remove_dir_all(&pasta);
}

#[tokio::test]
async fn fecho_arquivado_com_vendas_online_a_parte() {
    let (st, pasta) = base_com_admin("fecho-arquivado").await;
    let a = rpc(&st, "artigos.guardar", json!({ "descricao": "Livro A", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    // as vendas online são as da loja do posto (o armazém dele)
    rpc(&st, "posto.guardar", json!({ "id": 1, "descricao": "Caixa 1", "armazem_id": 1, "opcoes": {} })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let fr = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 2 }], "pagamentos": [{ "modo": "NU", "valor": 228000 }] })).await;
    let fr_id = fr["documento"]["id"].as_i64().unwrap();
    let fr2 = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    let fr3 = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    // uma devolução de 1 unidade: abate o artigo
    rpc(&st, "documentos.emitir", json!({ "tipo": "NC", "entidade_id": 1, "doc_origem_id": fr_id, "motivo": "Devolução", "linhas": [{ "artigo_id": a, "quantidade": 1 }] })).await;
    // uma venda da loja online (emitida pela API, sem caixa) e uma encomenda paga da cópia local, ainda sem FR
    let agora = db::agora();
    sqlx::query("UPDATE documentos SET api_chave_id = 1, caixa_sessao_id = NULL WHERE id = ?").bind(fr2["documento"]["id"].as_i64().unwrap()).execute(&st.pool).await.unwrap();
    let pago_em = chrono::Local::now().to_rfc3339();
    sqlx::query("INSERT INTO loja_encomendas (id, numero, estado, pagamento, total, cliente, dados) VALUES ('e-1', 'LIV-77', 'processing', 'paid', 2500, 'Rui', ?)")
        .bind(json!({ "pago_em": pago_em, "pago": 2500, "metodo_pagamento": "Pagamento na entrega", "canal": "site" }).to_string())
        .execute(&st.pool)
        .await
        .unwrap();
    let aberto = rpc(&st, "caixa.estado", Value::Null).await;
    assert_eq!(aberto["online"]["quantidade"], 2, "no caixa aberto, o que o fecho incluiria: {}", aberto["online"]);
    assert_eq!(aberto["online"]["incluidas"], true, "a opção do posto vem ligada");

    let z = rpc(&st, "caixa.fechar", json!({ "valor_contado": 228000 })).await;
    assert!(agora.as_str() <= z["sessao"]["fechada_em"].as_str().unwrap());
    assert_eq!(z["arquivo"]["selo_confere"], true, "{}", z["arquivo"]);
    assert_eq!(z["arquivo"]["reconstruido"], false);
    // o numerário: as duas FR do balcão (2 280 + 1 140) menos a devolução em dinheiro (a saída que a NC faz, 1 140);
    // a venda online e a encomenda ficam à parte
    assert_eq!(z["numerario_esperado"], 228000, "{z}");
    assert_eq!(z["total_vendido"], 342000);
    assert_eq!(z["online"]["total"], 114000 + 250000);
    assert_eq!(z["online"]["na_entrega"], 250000);
    let livro = z["artigos"].as_array().unwrap().iter().find(|l| l["descricao"] == "Livro A").cloned().unwrap();
    assert_eq!(livro["quantidade"].as_f64(), Some(2.0), "3 vendidos ao balcão − 1 devolvido: {livro}");
    assert!(z["documentos_lista"].as_array().unwrap().len() >= 2);
    let ficheiro = z["arquivo"]["ficheiro_gravado"].as_str().expect("o ficheiro do fecho fica gravado");
    assert!(ficheiro.contains("Fechos de caixa") && std::fs::read_to_string(ficheiro).unwrap().contains("FECHO DE CAIXA (Z) N.º 1"));

    // o arquivo não se altera nem se apaga
    assert!(sqlx::query("UPDATE caixa_fechos SET selo = 'x'").execute(&st.pool).await.is_err());
    assert!(sqlx::query("DELETE FROM caixa_fechos").execute(&st.pool).await.is_err());
    assert!(sqlx::query("DELETE FROM caixa_fecho_online").execute(&st.pool).await.is_err());
    let sid = z["sessao"]["id"].as_i64().unwrap();
    // um documento anulado depois do fecho já não muda o Z
    rpc(&st, "documentos.anular", json!({ "id": fr3["documento"]["id"], "motivo": "erro de teste" })).await;
    let de_novo = rpc(&st, "caixa.obter", json!({ "id": sid })).await;
    assert_eq!(de_novo["numerario_esperado"], 228000);
    assert_eq!(de_novo["total_vendido"], z["total_vendido"]);

    // a primeira impressão é a do fecho; a seguinte é 2.ª via; as duas na auditoria
    assert_eq!(rpc(&st, "caixa.fechoImpressao", json!({ "id": sid, "formato": "talao80" })).await["segunda_via"], false);
    let i2 = rpc(&st, "caixa.fechoImpressao", json!({ "id": sid, "formato": "a4" })).await;
    assert_eq!((i2["segunda_via"].as_bool(), i2["total"].as_i64()), (Some(true), Some(2)));
    let auditoria: Vec<String> = sqlx::query_scalar("SELECT acao FROM auditoria WHERE acao IN ('ABRIR_CAIXA', 'FECHO_CAIXA', 'FECHO_ONLINE', 'IMPRIMIR_FECHO', 'REIMPRIMIR_FECHO') ORDER BY id")
        .fetch_all(&st.pool)
        .await
        .unwrap();
    assert_eq!(auditoria, ["ABRIR_CAIXA", "FECHO_CAIXA", "FECHO_ONLINE", "FECHO_ONLINE", "IMPRIMIR_FECHO", "REIMPRIMIR_FECHO"]);
    assert!(rpc(&st, "caixa.fechoFicheiro", json!({ "id": sid })).await["conteudo"].as_str().unwrap().contains("Vendas online"));

    // o fecho seguinte não volta a incluir as mesmas vendas online; com a opção desligada neste fecho, não inclui nada
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    assert_eq!(rpc(&st, "caixa.estado", Value::Null).await["online"]["quantidade"], 0);
    let z2 = rpc(&st, "caixa.fechar", json!({ "valor_contado": 0, "incluir_online": false })).await;
    assert_eq!((z2["sessao"]["numero_z"].as_i64(), z2["online"]["incluidas"].as_bool()), (Some(2), Some(false)));
    // o histórico filtra pelo número
    let lista = rpc(&st, "caixa.sessoes", json!({ "numero": 1 })).await;
    assert_eq!(lista.as_array().unwrap().len(), 1);
    assert_eq!(lista[0]["online_total"], 364000);
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Um fecho de antes do arquivo (sem linha em caixa_fechos) arquiva-se ao abrir a base, reconstruído.
#[tokio::test]
async fn fechos_antigos_arquivados_ao_abrir_reconstruidos() {
    let (st, pasta) = base_com_admin("fechos-antigos").await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    sqlx::query("UPDATE caixa_sessoes SET estado = 'FECHADA', fechada_em = ?, numero_z = 1, valor_contado = 0").bind(db::agora()).execute(&st.pool).await.unwrap();
    assert_eq!(super::caixa_fechos::arquivar_antigos(&st.pool).await.unwrap(), 1);
    assert_eq!(super::caixa_fechos::arquivar_antigos(&st.pool).await.unwrap(), 0, "só uma vez");
    let sid: i64 = sqlx::query_scalar("SELECT id FROM caixa_sessoes").fetch_one(&st.pool).await.unwrap();
    let v = rpc(&st, "caixa.obter", json!({ "id": sid })).await;
    assert_eq!((v["arquivo"]["reconstruido"].as_bool(), v["online"]["incluidas"].as_bool()), (Some(true), Some(false)));
    let _ = std::fs::remove_dir_all(&pasta);
}

/// A cópia do fecho de caixa no site (migração 0063, src/sinc/fechos.rs): com a ligação activa, cada fecho arquivado
/// entra na fila e segue sem os nomes dos clientes, com o selo do arquivo; sem ligação, não entra; desligar esvazia.
#[tokio::test]
async fn o_fecho_segue_para_o_site_sem_os_nomes_dos_clientes() {
    let (st, pasta) = base_com_admin("fecho-para-o-site").await;
    let a = rpc(&st, "artigos.guardar", json!({ "descricao": "Livro A", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    let cli = rpc(&st, "entidades.guardar", json!({ "nome": "Ana Silva", "nif": "5417000123" })).await["id"].as_i64().unwrap();
    // sem ligação: o fecho não entra na fila
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    rpc(&st, "caixa.fechar", json!({ "valor_contado": 0 })).await;
    let conta = |sql: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, i64>(sql).fetch_one(&pool).await.unwrap() }
    };
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_fechos").await, 0);
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-11-25T10:00:00')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();
    // com ligação: a venda a um cliente com nome e o fecho, que entra na fila na mesma transacção
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "entidade_id": cli, "linhas": [{ "artigo_id": a, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    let z = rpc(&st, "caixa.fechar", json!({ "valor_contado": 114000 })).await;
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_fechos WHERE estado = 'pendente'").await, 1);
    // os de antes da ligação entram ao enfileirar tudo (como ao emparelhar), uma vez só
    assert_eq!(crate::sinc::fechos::enfileirar_tudo(&st.pool).await.unwrap(), 1);
    assert_eq!(crate::sinc::fechos::enfileirar_tudo(&st.pool).await.unwrap(), 0);
    let (pendentes, itens) = crate::sinc::fechos::devidos(&st.pool, i64::MAX, 20).await.unwrap();
    assert_eq!((pendentes.len(), itens.len()), (2, 2));
    let item = itens.iter().find(|i| i["fecho"]["numero_z"] == z["sessao"]["numero_z"]).unwrap();
    assert_eq!(item["tipo"], "fecho");
    assert_eq!(item["fecho"]["selo"], z["arquivo"]["selo"]);
    assert_eq!(item["fecho"]["valor_contado"], 114000);
    let texto = item.to_string();
    assert!(!texto.contains("Ana Silva"), "o nome do cliente não vai para o site: {texto}");
    assert!(item["fecho"]["resumo"]["documentos_lista"][0]["numero_doc"].is_string());
    // o centro recebeu: ficam feitos (e não voltam a entrar)
    crate::sinc::fechos::concluir(&st.pool, &pendentes, &Default::default(), 0).await.unwrap();
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_fechos WHERE estado = 'feito'").await, 2);
    assert_eq!(crate::sinc::fechos::enfileirar_tudo(&st.pool).await.unwrap(), 0);
    // desligar esvazia a fila
    rpc(&st, "sinc.desligar", Value::Null).await;
    assert_eq!(conta("SELECT COUNT(*) FROM sinc_fechos").await, 0);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// O que faltava importar do KIGEST (migração 0064, services/importar_faltava.rs): as categorias como subfamília, as
/// permissões aproximadas e «para rever» (sem as de administrador), as vendas suspensas prontas a retomar e as
/// prestações sociais pagas. Uma segunda importação não duplica nada, nem traz de volta uma suspensa já retomada, nem
/// mexe em permissões já revistas.
#[tokio::test]
async fn kigest_o_que_faltava() {
    let (st, pasta) = base_com_admin("kigest-o-que-faltava").await;
    let mut t: std::collections::HashMap<String, Vec<Registo>> = std::collections::HashMap::new();
    t.insert("tbzconfigTaxasIva".into(), vec![reg(&[("Id", Val::I(1)), ("Taxa", Val::F(0.0)), ("Descricao", s("Isento"))])]);
    t.insert("tbArtigosFamilia".into(), vec![reg(&[("IdFamilia", Val::I(1)), ("Descricao", s("Livros"))])]);
    t.insert("tbArtigosSubFamilia".into(), vec![reg(&[("Id", Val::I(1)), ("IdFamilia", Val::I(1)), ("Descricao", s("Devocionais"))])]);
    t.insert("tbArtigosCategoria".into(), vec![reg(&[("IdCategoria", Val::I(1)), ("Descricao", s("Produto"))]), reg(&[("IdCategoria", Val::I(2)), ("Descricao", s("Serviço"))])]);
    t.insert(
        "tbArtigos".into(),
        vec![
            reg(&[("IdArtigo", Val::I(77)), ("Referencia", s("00091")), ("Descricao", s("O Desejado")), ("IdFamilia", Val::I(1)), ("IdSubFamilia", Val::I(1)), ("IdCategoria", Val::I(1)), ("IdTaxa", Val::I(1)), ("Preco1", Val::F(28785.0))]),
            reg(&[("IdArtigo", Val::I(78)), ("Referencia", s("00092")), ("Descricao", s("Caminho a Cristo")), ("IdFamilia", Val::I(1)), ("IdCategoria", Val::I(1)), ("IdTaxa", Val::I(1)), ("Preco1", Val::F(18135.0))]),
        ],
    );
    t.insert("tbUsuarioPrivilegio".into(), vec![reg(&[("Id", Val::I(0)), ("Privilegio", s("Vendedor"))]), reg(&[("Id", Val::I(1)), ("Privilegio", s("Admin"))])]);
    t.insert(
        "tbUsuario".into(),
        vec![
            reg(&[("IdUsuario", Val::I(1)), ("Nome", s("Ana Caixa")), ("Usuario", s("ana")), ("Privilegio", Val::I(0)), ("PosDesconto", s("S")), ("PosQuantidade", s("S")),
                  ("FrontFat_Recibo", s("S")), ("FluxoCaixa_Regularizacao", s("N")), ("posLimeteDesconto", Val::F(10.0))]),
            reg(&[("IdUsuario", Val::I(3)), ("Nome", s("Rui Gestor")), ("Usuario", s("rui")), ("Privilegio", Val::I(1)), ("FrontAd_Stock", s("S")), ("ForntCad_User", s("S"))]),
        ],
    );
    t.insert(
        "tbDocsCabessalhoSuspenso".into(),
        vec![
            reg(&[("ID", Val::I(1)), ("RefDocumento", s("FR 2026/407")), ("SiglaDocumento", s("FR")), ("DataEmissao", s("2026-08-27 00:00:00")), ("IdUsuario", Val::I(3)), ("ValTotal", Val::F(47055.0))]),
            reg(&[("ID", Val::I(2)), ("RefDocumento", s("16")), ("SiglaDocumento", s("PP")), ("IdUsuario", Val::I(1))]),
        ],
    );
    t.insert(
        "tbDocsDetalheSuspenso".into(),
        vec![
            reg(&[("RefDocumento", s("FR 2026/407")), ("IdArtigo", Val::I(77)), ("Qtd", Val::F(1.0)), ("ValorUnit", Val::F(28785.0)), ("ValorTotal", Val::F(28785.0))]),
            reg(&[("RefDocumento", s("FR 2026/407")), ("IdArtigo", Val::I(78)), ("Qtd", Val::F(1.0)), ("ValorUnit", Val::F(18135.0)), ("ValorTotal", Val::F(18135.0))]),
            reg(&[("RefDocumento", s("FR 2026/407")), ("IdArtigo", Val::I(999)), ("Qtd", Val::F(1.0)), ("ValorUnit", Val::F(1.0))]),
            reg(&[("RefDocumento", s("16")), ("IdArtigo", Val::I(999)), ("Qtd", Val::F(1.0))]),
        ],
    );
    t.insert("tbRhFuncionarios".into(), vec![reg(&[("Id", s("F001")), ("Nome", s("Maria Kiala")), ("Salario_Base", Val::F(150000.0))])]);
    t.insert("tbzconfigTiposPrestacao".into(), vec![reg(&[("IdTipo", Val::I(1)), ("Descritivo", s("Subsídio de Licença-Maternidade")), ("TempoMensal", Val::I(4))])]);
    t.insert(
        "tbRhFuncSubsidioSocias".into(),
        vec![
            reg(&[("ID", Val::I(5)), ("IdTipoPrestacao", Val::I(1)), ("IDFuncionario", s("F001")), ("DataProcessamento", s("2026-03-31 00:00:00")), ("DataInicial", s("2026-03-01 00:00:00")),
                  ("DataFinal", s("2026-06-30 00:00:00")), ("TotalLiquido", Val::F(300000.0))]),
            reg(&[("ID", Val::I(6)), ("IDFuncionario", s("F999")), ("TotalLiquido", Val::F(1.0))]),
        ],
    );
    t.insert(
        "tbRhFuncSubsidioSociasDetalhes".into(),
        vec![
            reg(&[("IdSubsidiosSociais", Val::I(5)), ("MesReferencia", s("2026-03")), ("DataProcessamento", s("2026-03-31 00:00:00")), ("ValorLiquido", Val::F(150000.0))]),
            reg(&[("IdSubsidiosSociais", Val::I(5)), ("MesReferencia", s("2026-04")), ("DataProcessamento", s("2026-04-30 00:00:00")), ("ValorLiquido", Val::F(150000.0))]),
        ],
    );
    let opcoes = Opcoes { empresa: false, artigos: true, stock: false, clientes: false, fornecedores: false, utilizadores: true, documentos: true, rh: true, lotes: false, oficina: false, tesouraria: false, simular: false };
    let mut fonte = Memoria(t);
    let r = importar_dados(&st, &mut fonte, &opcoes, "teste/o-que-faltava").await.expect("importar");
    let conta = |nome: &str| r["contagens"].as_array().unwrap().iter().find(|c| c["conjunto"] == nome).map(|c| c["registos"].as_i64().unwrap());
    assert_eq!((conta("Vendas suspensas"), conta("Prestações sociais")), (Some(1), Some(1)), "{r}");
    let avisos = r["avisos"].to_string();
    assert!(avisos.contains("para rever") && avisos.contains("vendas suspensas") && avisos.contains("funcionário não veio"), "{avisos}");

    // as categorias: o artigo sem subfamília fica na «Produto» da família dele; o outro mantém a sua
    let sub: Vec<(String, Option<String>)> = sqlx::query_as(
        "SELECT a.referencia, s.descricao FROM artigos a LEFT JOIN subfamilias s ON s.id = a.subfamilia_id WHERE a.referencia IN ('00091', '00092') ORDER BY a.referencia",
    )
    .fetch_all(&st.pool)
    .await
    .unwrap();
    assert_eq!(sub, vec![("00091".to_string(), Some("Devocionais".to_string())), ("00092".to_string(), Some("Produto".to_string()))]);

    // as permissões: aproximadas, «para rever», sem as de administrador, e o ADMIN nunca vem do KIGEST
    let lista = rpc(&st, "utilizadores.listar", Value::Null).await;
    let u = |login: &str| lista.as_array().unwrap().iter().find(|x| x["login"] == login).cloned().unwrap();
    let (ana, rui) = (u("ana"), u("rui"));
    assert_eq!((ana["perfil"].as_str(), rui["perfil"].as_str()), (Some("CAIXA"), Some("GESTOR")));
    assert_eq!(ana["rever_permissoes"], true);
    assert_eq!(ana["limite_desconto"], 10.0);
    let perms = |v: &Value| v["permissoes"].as_array().unwrap().iter().map(|p| p.as_str().unwrap().to_string()).collect::<Vec<_>>();
    assert_eq!(perms(&ana), vec!["pos.desconto", "pos.quantidade", "vendas.fatura_recibo"]);
    assert_eq!(perms(&rui), vec!["stock.entrada"], "a gestão de utilizadores (só de administrador) não vem do KIGEST");

    // a venda suspensa, pronta a retomar no POS, com os artigos de cá e sem a linha do artigo que não veio
    let suspensas = rpc(&st, "suspensos.listar", Value::Null).await;
    assert_eq!(suspensas.as_array().unwrap().len(), 1, "{suspensas}");
    assert!(suspensas[0]["descricao"].as_str().unwrap().contains("FR 2026/407"));
    assert_eq!(suspensas[0]["total"], 4692000);
    let aberta = rpc(&st, "suspensos.abrir", json!({ "id": suspensas[0]["id"] })).await;
    assert_eq!(aberta["dados"]["linhas"].as_array().unwrap().len(), 2);
    assert_eq!(aberta["dados"]["linhas"][0]["preco"], 2878500);

    // a prestação social, com os dois meses pagos
    let (tipo, mensal, meses): (String, i64, i64) = sqlx::query_as("SELECT tipo, liquido_mensal, meses FROM rh_prestacoes WHERE id_origem = '5'").fetch_one(&st.pool).await.unwrap();
    assert_eq!((tipo.as_str(), mensal, meses), ("Subsídio de Licença-Maternidade", 15000000, 2));
    let pagos: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM rh_prestacao_pagamentos").fetch_one(&st.pool).await.unwrap();
    assert_eq!(pagos, 2);

    // o administrador revê a Ana; uma segunda importação não duplica nada, não traz de volta a suspensa já retomada
    // nem mexe nas permissões revistas
    rpc(&st, "utilizadores.guardar", json!({ "id": ana["id"], "nome": "Ana Caixa", "login": "ana", "perfil": "CAIXA", "ativo": true, "permissoes": ["pos.desconto"], "limite_desconto": 5 })).await;
    let r2 = importar_dados(&st, &mut fonte, &opcoes, "teste/o-que-faltava").await.expect("importar outra vez");
    let conta2 = |nome: &str| r2["contagens"].as_array().unwrap().iter().find(|c| c["conjunto"] == nome).map(|c| c["registos"].as_i64().unwrap());
    assert_eq!((conta2("Vendas suspensas"), conta2("Prestações sociais")), (Some(0), Some(0)));
    assert!(rpc(&st, "suspensos.listar", Value::Null).await.as_array().unwrap().is_empty(), "a retomada não volta");
    let ana2 = rpc(&st, "utilizadores.listar", Value::Null).await.as_array().unwrap().iter().find(|x| x["login"] == "ana").cloned().unwrap();
    assert_eq!(ana2["rever_permissoes"], false);
    assert_eq!(ana2["limite_desconto"], 5.0);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// As conciliações do KIGEST (services/importar_conciliar.rs): os documentos um a um e a conta corrente fatura a fatura,
/// na conferência; e a bancária: uma conta de banco do KIGEST (o tipo pelo número, tbFluxoCaixaContasTipo) fica
/// BANCO, e os movimentos dela, com o documento (RefDocs), entram no fluxo que a Conciliação bancária casa.
#[tokio::test]
async fn kigest_conciliacoes() {
    let (st, pasta) = base_com_admin("kigest-conciliacoes").await;
    let mut t: std::collections::HashMap<String, Vec<Registo>> = std::collections::HashMap::new();
    t.insert("tbClientes".into(), vec![reg(&[("IdCliente", Val::I(2)), ("Nome", s("Escola Kianda")), ("NIF", s("5417000123"))])]);
    t.insert(
        "tbDocumentosCabessalho".into(),
        vec![
            reg(&[("RefDocumento", s("FT 2025/1")), ("DataEmissao", s("2025-06-01 00:00:00")), ("IdEntidade", Val::I(2)), ("ValTotal", Val::F(1000.0)), ("ValTaxa", Val::F(0.0))]),
            reg(&[("RefDocumento", s("FR 2025/2")), ("DataEmissao", s("2025-06-02 00:00:00")), ("IdEntidade", Val::I(2)), ("ValTotal", Val::F(500.0)), ("ValTaxa", Val::F(0.0))]),
            // um tipo que o KanGest não conhece: fica de fora, e a conciliação diz qual
            reg(&[("RefDocumento", s("ZZ 2025/1")), ("DataEmissao", s("2025-06-03 00:00:00")), ("ValTotal", Val::F(10.0))]),
        ],
    );
    t.insert(
        "tbContasCorrente".into(),
        vec![
            reg(&[("Documento", s("FT 2025/1")), ("Entidade", s("2")), ("TipoMovimento", s("D")), ("Debito", Val::F(1000.0)), ("ValorFalta", Val::F(400.0))]),
            reg(&[("Documento", s("FR 2025/2")), ("Entidade", s("2")), ("TipoMovimento", s("D")), ("Debito", Val::F(500.0)), ("ValorFalta", Val::F(0.0))]),
            reg(&[("Documento", s("FR 2025/2")), ("Entidade", s("2")), ("TipoMovimento", s("C")), ("Credito", Val::F(500.0))]),
            // uma factura da conta corrente sem o documento: aparece na conciliação
            reg(&[("Documento", s("FT 2024/9")), ("Entidade", s("2")), ("TipoMovimento", s("D")), ("Debito", Val::F(300.0)), ("ValorFalta", Val::F(300.0))]),
        ],
    );
    t.insert("tbFluxoCaixaContasTipo".into(), vec![reg(&[("ID", Val::I(1)), ("Descricao", s("Caixa"))]), reg(&[("ID", Val::I(2)), ("Descricao", s("Banco"))])]);
    t.insert(
        "tbFluxoCaixaContas".into(),
        vec![reg(&[("ID", Val::I(1)), ("Descricao", s("Caixa de Venda(Geral)")), ("Tipo", Val::I(1))]), reg(&[("ID", Val::I(2)), ("Descricao", s("BFA Livraria")), ("Tipo", Val::I(2))])],
    );
    t.insert(
        "tbFlulxoaixaCabessalho".into(),
        vec![
            reg(&[("Id", Val::I(1)), ("IdContaCaixa", Val::I(1)), ("Data", s("2025-06-02")), ("ValorCredito", Val::F(500.0)), ("RefDocs", s("FR 2025/2")), ("Desc_Geral", s("Venda"))]),
            reg(&[("Id", Val::I(2)), ("IdContaCaixa", Val::I(2)), ("Data", s("2025-06-05")), ("ValorCredito", Val::F(600.0)), ("RefDocs", s("RC 2025/1")), ("Desc_Geral", s("Transferência da Escola"))]),
        ],
    );
    let opcoes = Opcoes { empresa: false, artigos: false, stock: false, clientes: true, fornecedores: false, utilizadores: false, documentos: true, rh: false, lotes: false, oficina: false, tesouraria: true, simular: false };
    let mut fonte = Memoria(t);
    let r = importar_dados(&st, &mut fonte, &opcoes, "teste/conciliacoes").await.expect("importar");
    let conf = |nome: &str| r["conferencia"].as_array().unwrap().iter().find(|c| c["item"] == nome).cloned().unwrap_or_else(|| panic!("{nome}: {}", r["conferencia"]));

    // documento a documento: os dois que vieram batem certo; o de tipo desconhecido falta, e diz-se qual
    let docs = conf("Documentos iguais, um a um");
    assert_eq!((docs["kigest"].as_i64(), docs["kigest_novo"].as_i64()), (Some(3), Some(2)), "{docs}");
    assert_eq!(docs["por_documento"].as_array().unwrap().len(), 1);
    assert_eq!((docs["por_documento"][0]["documento"].as_str(), docs["por_documento"][0]["motivo"].as_str()), (Some("ZZ 2025/1"), Some("falta no KanGest")));

    // a conta corrente fatura a fatura: a FT com 400 Kz em falta e a FR saldada batem certo; a FT de 2024 falta
    let cc = conf("Facturas da conta corrente que batem certo");
    assert_eq!((cc["kigest"].as_i64(), cc["kigest_novo"].as_i64()), (Some(3), Some(2)), "{cc}");
    assert_eq!(cc["por_fatura"][0]["documento"], "FT 2024/9");
    assert_eq!(cc["por_fatura"][0]["kigest"]["falta"], 30000);

    // a bancária: a conta do tipo 2 é de banco (a do tipo 1, de caixa), e o movimento dela, com o documento, está no fluxo
    let contas: Vec<(String, String)> = sqlx::query_as("SELECT descricao, tipo FROM contas WHERE descricao IN ('Caixa de Venda(Geral)', 'BFA Livraria') ORDER BY descricao")
        .fetch_all(&st.pool)
        .await
        .unwrap();
    assert_eq!(contas, vec![("BFA Livraria".to_string(), "BANCO".to_string()), ("Caixa de Venda(Geral)".to_string(), "CAIXA".to_string())]);
    let fluxo: Vec<(Option<String>, i64)> = sqlx::query_as(
        "SELECT f.documento, f.valor FROM vw_fluxo f JOIN contas c ON c.id = f.conta_id WHERE c.descricao = 'BFA Livraria' AND f.origem = 'TESOURARIA'",
    )
    .fetch_all(&st.pool)
    .await
    .unwrap();
    assert_eq!(fluxo, vec![(Some("RC 2025/1".to_string()), 60000)]);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Um site falso que responde como o Supabase à entrada com a conta do site: a senha (as contas «certa»), o código dos
/// dois passos («123456», na conta do gestor) e a kangest_eu, pelo token.
fn site_falso_para_entrar() -> u16 {
    use std::io::{Read, Write};
    let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let porta = l.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for f in l.incoming().flatten() {
            let mut f = f;
            let mut dados = Vec::new();
            let mut b = [0u8; 8192];
            loop {
                let n = f.read(&mut b).unwrap_or(0);
                dados.extend_from_slice(&b[..n]);
                let texto = String::from_utf8_lossy(&dados).to_string();
                if let Some((cab, corpo)) = texto.split_once("\r\n\r\n") {
                    let tam: usize = cab.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse().unwrap_or(0))).unwrap_or(0);
                    if corpo.len() >= tam || n == 0 {
                        break;
                    }
                }
                if n == 0 {
                    break;
                }
            }
            let texto = String::from_utf8_lossy(&dados).to_string();
            let caminho = texto.split_whitespace().nth(1).unwrap_or("").to_string();
            let token = texto.lines().find_map(|l| l.strip_prefix("Authorization: Bearer ").or_else(|| l.strip_prefix("authorization: Bearer "))).unwrap_or("").trim().to_string();
            let corpo: Value = serde_json::from_str(texto.split_once("\r\n\r\n").map(|x| x.1).unwrap_or("")).unwrap_or(Value::Null);
            let tokens = |t: &str| json!({ "access_token": t, "refresh_token": format!("r-{t}"), "expires_in": 3600 });
            let (estado, resposta) = match caminho.as_str() {
                "/auth/v1/token?grant_type=password" => match (corpo["email"].as_str().unwrap_or(""), corpo["password"].as_str().unwrap_or("")) {
                    ("caixa@x.ao", "certa") => (200, { let mut t = tokens("tok-caixa"); t["user"] = json!({ "factors": [] }); t }),
                    ("gestor@x.ao", "certa") => (200, { let mut t = tokens("tok-gestor-aal1"); t["user"] = json!({ "factors": [{ "id": "f1", "status": "verified", "factor_type": "totp" }] }); t }),
                    ("semacesso@x.ao", "certa") => (200, tokens("tok-sem")),
                    ("semmfa@x.ao", "certa") => (200, tokens("tok-semmfa")),
                    ("outraloja@x.ao", "certa") => (200, tokens("tok-outraloja")),
                    _ => (400, json!({ "error": "invalid_grant", "error_description": "Invalid login credentials" })),
                },
                // o primeiro arranque (sinc/primeiro.rs): as organizações e a autorização, pelo token de cada conta
                "/app/kangest/organizacoes" => (200, json!({
                    "organizacoes": [{ "id": "livraria", "nome": "Livraria Editora Adventista", "lojas": [{ "id": "l1", "nome": "Livraria — Huambo", "provincia": "Huambo" }] }],
                    "site": "https://livraria.example.org", "auth": { "url": format!("http://127.0.0.1:{porta}"), "apikey": "chave-publica" },
                })),
                "/app/kangest/autorizar" => {
                    let conta = match token.as_str() {
                        "tok-caixa" => Some(("u-caixa", "Ana Caixa", "caixa@x.ao", "CAIXA")),
                        "tok-gestor-aal2" => Some(("u-gestor", "Rui Direcção", "gestor@x.ao", "ADMIN")),
                        _ => None,
                    };
                    match conta {
                        Some((id, nome, email, perfil)) if corpo["store_id"] == "l1" && corpo["chave_publica"].as_str().is_some_and(|c| c.len() == 44) => (200, json!({
                            "posto": { "id": "00000000-0000-4000-8000-0000000000aa", "nome": "Livraria — Huambo — PC", "loja": "Livraria — Huambo" },
                            "centro": { "kid": "1", "chave_publica": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" },
                            "auth": { "url": format!("http://127.0.0.1:{porta}"), "apikey": "chave-publica" }, "tempo_real": { "topico": "t" },
                            "hora": chrono::Utc::now().timestamp(), "site": "https://livraria.example.org",
                            "organizacao": { "nome": "Livraria Editora Adventista", "loja": "Livraria — Huambo" },
                            "empresa": { "nome": "Livraria Editora Adventista, Lda", "nif": "5125004375", "telefone": "923 000 000", "bancos": [{ "banco": "BAI", "iban": "AO06" }], "logo": null },
                            "pessoa": { "id": id, "nome": nome, "email": email, "telefone": null, "perfil": perfil, "posto_na_ficha": true },
                            "autorizacao": { "numero": "KG-2026-00007", "nome": nome, "saudacao": "Bom dia, Ana", "versao": "1.4.17" },
                            "outros_computadores": [],
                        })),
                        Some(_) => (403, json!({ "message": "A sua ficha de funcionário é de outra loja: escolha a sua.", "perfil": "CAIXA", "lojas_permitidas": ["l1"] })),
                        None => (403, json!({ "message": "Esta conta ainda não faz parte da equipa da livraria.", "perfil": null, "lojas_permitidas": [] })),
                    }
                }
                "/auth/v1/factors/f1/challenge" => (200, json!({ "id": "d1" })),
                "/auth/v1/factors/f1/verify" => {
                    if corpo["code"] == "123456" {
                        (200, tokens("tok-gestor-aal2"))
                    } else {
                        (422, json!({ "msg": "Invalid TOTP code entered" }))
                    }
                }
                "/rest/v1/rpc/kangest_eu" => match token.as_str() {
                    "tok-caixa" => (200, json!({ "id": "u-caixa", "nome": "Ana Caixa", "email": "caixa@x.ao", "perfil": "CAIXA", "lojas": [] })),
                    "tok-gestor-aal2" => (200, json!({ "id": "u-gestor", "nome": "Rui Gestor", "email": "gestor@x.ao", "perfil": "GESTOR", "lojas": [] })),
                    "tok-sem" => (200, json!({ "id": "u-sem", "nome": "Sem Acesso", "email": "semacesso@x.ao", "perfil": null, "lojas": [], "mfa": true })),
                    "tok-semmfa" => (200, json!({ "id": "u-semmfa", "nome": "Sem Código", "email": "semmfa@x.ao", "perfil": null, "lojas": [], "mfa": false })),
                    // a kangest_eu recebe o posto deste KanGest e diz que não é da loja da ficha
                    "tok-outraloja" if corpo["p_posto"] == "00000000-0000-4000-8000-000000000001" => {
                        (200, json!({ "id": "u-outra", "nome": "Caixa do Lubango", "email": "outraloja@x.ao", "perfil": "CAIXA", "lojas": ["l2"], "mfa": true, "posto_na_ficha": false }))
                    }
                    _ => (401, json!({ "message": "JWT inválido" })),
                },
                _ => (404, json!({ "message": "não há" })),
            };
            let resposta = resposta.to_string();
            let _ = f.write_all(
                format!("HTTP/1.1 {estado} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{resposta}", resposta.len()).as_bytes(),
            );
        }
    });
    porta
}

/// O primeiro arranque pela livraria (sinc/primeiro.rs; pedido do dono a 22/12): num KanGest vazio escolhe-se a loja e
/// entra-se com a conta do site, e fica tudo montado (a empresa, a ligação, a conta, a autorização) com a sessão aberta.
/// Uma caixa nunca vê a senha da conta de recurso; um administrador vê-a uma vez, e ela entra.
#[tokio::test]
async fn o_primeiro_arranque_pela_livraria() {
    let vazia = |nome: &'static str| async move {
        let pasta = std::env::temp_dir().join(format!("kangest-{nome}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&pasta);
        std::fs::create_dir_all(&pasta).unwrap();
        let mut st = AppState::new(db::abrir(&pasta.join("kigest.db")).await.unwrap());
        st.pasta_dados = pasta.clone();
        st.pasta_exportacao = pasta.clone();
        st.carregar_posto(1).await.unwrap();
        (st, pasta)
    };
    let porta = site_falso_para_entrar();
    let url = format!("http://127.0.0.1:{porta}/app");
    let (st, pasta) = vazia("primeiro-caixa").await;

    let o = rpc(&st, "primeiro.organizacoes", json!({ "url": url })).await;
    assert_eq!(o["organizacoes"][0]["lojas"][0]["nome"], "Livraria — Huambo", "{o}");
    assert!(o.to_string().find("chave-publica").is_none(), "o Auth não precisa de chegar ao ecrã");
    // outro site não serve
    assert!(rpc_err(&st, "primeiro.organizacoes", json!({ "url": "https://outro.example.org/app" })).await.contains("só começa pelo site da livraria"));
    // sem sessão, não há progresso nem autorização para ler
    assert!(st.sessao_opcional().is_none());
    rpc_err(&st, "primeiro.progresso", Value::Null).await;

    let entrar = |loja: &str, email: &str, senha: &str| json!({ "url": url, "store_id": loja, "email": email, "senha": senha });
    assert!(rpc_err(&st, "primeiro.entrar", entrar("l1", "caixa@x.ao", "errada")).await.contains("Email ou senha errados"));
    // uma loja que não é a dela, e uma conta de fora da equipa: o ecrã fica a saber porquê, e nada se grava
    let r = rpc(&st, "primeiro.entrar", entrar("l2", "caixa@x.ao", "certa")).await;
    assert_eq!((r["recusado"].as_str().unwrap().contains("outra loja"), r["lojas_permitidas"][0].as_str()), (true, Some("l1")), "{r}");
    let r = rpc(&st, "primeiro.entrar", entrar("l1", "semacesso@x.ao", "certa")).await;
    assert_eq!((r["perfil"].is_null(), r["lojas_permitidas"].as_array().map(Vec::len)), (true, Some(0)), "{r}");
    assert_eq!(rpc(&st, "setup.estado", Value::Null).await["inicializado"], false);

    // a caixa, na sua loja
    let r = rpc(&st, "primeiro.entrar", entrar("l1", "caixa@x.ao", "certa")).await;
    assert_eq!((r["sessao"]["perfil"].as_str(), r["sessao"]["nome"].as_str()), (Some("CAIXA"), Some("Ana Caixa")), "{r}");
    assert_eq!(r["autorizacao"]["numero"], "KG-2026-00007");
    assert!(r["recurso"].is_null(), "a senha de recurso só se mostra a um administrador: {r}");
    let e = rpc(&st, "setup.estado", Value::Null).await;
    assert_eq!((e["inicializado"].as_bool(), e["empresa"].as_str(), e["ligacao"]["loja"].as_str()), (Some(true), Some("Livraria Editora Adventista, Lda"), Some("Livraria — Huambo")), "{e}");
    let (site, posto): (String, String) = sqlx::query_as("SELECT site_url, posto_id FROM sinc_ligacao WHERE id = 1 AND ativa = 1").fetch_one(&st.pool).await.unwrap();
    assert_eq!((site.as_str(), posto.as_str()), ("https://livraria.example.org", "00000000-0000-4000-8000-0000000000aa"));
    let modo: String = sqlx::query_scalar("SELECT valor FROM config WHERE chave = 'empresa.modo'").fetch_one(&st.pool).await.unwrap();
    let ramo: String = sqlx::query_scalar("SELECT valor FROM config WHERE chave = 'empresa.ramo'").fetch_one(&st.pool).await.unwrap();
    assert_eq!((modo.as_str(), ramo.as_str()), ("loja", "livraria"));
    // a sincronização por fazer: as configurações, os artigos e as entidades
    let p = rpc(&st, "primeiro.progresso", Value::Null).await;
    assert_eq!((p["passos"].as_array().unwrap().len(), p["pronto"].as_bool()), (3, Some(false)), "{p}");
    assert_eq!(rpc(&st, "primeiro.autorizacao", Value::Null).await["autorizacao"]["numero"], "KG-2026-00007");
    // e não se repete
    assert!(rpc_err(&st, "primeiro.entrar", entrar("l1", "caixa@x.ao", "certa")).await.contains("já está configurado"));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);

    // um administrador com os dois passos: pede o código, e no fim mostra a conta de recurso, que entra
    let (st, pasta) = vazia("primeiro-admin").await;
    let com_codigo = |c: Option<&str>| json!({ "url": url, "store_id": "l1", "email": "gestor@x.ao", "senha": "certa", "codigo": c });
    assert_eq!(rpc(&st, "primeiro.entrar", com_codigo(None)).await["dois_passos"], true);
    let r = rpc(&st, "primeiro.entrar", com_codigo(Some("123456"))).await;
    assert_eq!(r["sessao"]["perfil"], "ADMIN", "{r}");
    let (login, senha) = (r["recurso"]["login"].as_str().unwrap().to_string(), r["recurso"]["senha"].as_str().unwrap().to_string());
    rpc(&st, "auth.logout", Value::Null).await;
    assert_eq!(rpc(&st, "auth.login", json!({ "login": login, "senha": senha, "trocar": true })).await["perfil"], "ADMIN");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Entrar com a conta do site (parte J; src/sinc/entrada.rs, migração 0065): o site confirma a senha e o código dos
/// dois passos e diz o perfil (o mesmo papel do site); a sessão do site fica para a Loja online; sem
/// Internet vale a cópia local até 7 dias, com a mesma senha; a conta ADMIN local entra sempre.
#[tokio::test]
async fn entrar_com_a_conta_do_site() {
    let (st, pasta) = base_com_admin("entrada-site").await;
    let porta = site_falso_para_entrar();
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em, auth_url, auth_apikey)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', 'x', '1', 'y', '2026-11-25T10:00:00', ?, 'chave-publica')",
    )
    .bind(format!("http://127.0.0.1:{porta}"))
    .execute(&st.pool)
    .await
    .unwrap();
    let login = |l: &str, s: &str, codigo: Option<&str>| rpc(&st, "auth.login", json!({ "login": l, "senha": s, "codigo": codigo }));
    let erro = |l: &str, s: &str| rpc_err(&st, "auth.login", json!({ "login": l, "senha": s }));

    // a senha errada: o que o site diz
    assert!(erro("caixa@x.ao", "errada").await.contains("Email ou senha errados"));
    // a caixa: entra como Caixa, ligada à conta do site, e a sessão do site fica para a Loja online
    let s = login("caixa@x.ao", "certa", None).await;
    assert_eq!((s["perfil"].as_str(), s["login"].as_str(), s["nome"].as_str()), (Some("CAIXA"), Some("caixa@x.ao"), Some("Ana Caixa")), "{s}");
    let (uid_caixa, conta): (i64, Option<String>) =
        sqlx::query_as("SELECT id, conta_site FROM utilizadores WHERE login = 'caixa@x.ao'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(conta.as_deref(), Some("u-caixa"));
    assert!(crate::sinc::pessoa::tem_sessao(&st.pool, uid_caixa), "a sessão do site fica em memória");
    // a senha é a do site: não se muda aqui
    assert!(rpc_err(&st, "auth.alterarSenha", json!({ "atual": "certa", "nova": "Outra-senha-2026" })).await.contains("senha do site"));

    // o gestor tem os dois passos: primeiro pede o código; com ele, entra como Gestor
    assert_eq!(login("gestor@x.ao", "certa", None).await["dois_passos"], true);
    assert!(rpc_err(&st, "auth.login", json!({ "login": "gestor@x.ao", "senha": "certa", "codigo": "000000" })).await.contains("Código errado"));
    assert_eq!(login("gestor@x.ao", "certa", Some("123456")).await["perfil"], "GESTOR");

    // sem a permissão do KanGest no site: não entra
    assert!(erro("semacesso@x.ao", "certa").await.contains("não tem acesso ao KanGest"));
    // sem os dois passos: diz para os activar no site
    assert!(erro("semmfa@x.ao", "certa").await.contains("dois passos"));
    // como Caixa, num posto que não é da loja da ficha: não entra (o KanGest manda o posto dele à kangest_eu)
    assert!(erro("outraloja@x.ao", "certa").await.contains("outra loja"));

    // sem Internet: a cópia local, com a mesma senha
    sqlx::query("UPDATE sinc_ligacao SET auth_url = 'http://127.0.0.1:9'").execute(&st.pool).await.unwrap();
    assert_eq!(login("caixa@x.ao", "certa", None).await["perfil"], "CAIXA");
    assert!(erro("caixa@x.ao", "errada").await.contains("incorrectos"), "a cópia confere a senha");
    assert!(erro("nunca@x.ao", "certa").await.contains("ainda não entrou neste KanGest"));
    // passados 7 dias desde a última entrada com Internet, a cópia já não vale
    sqlx::query("UPDATE utilizadores SET conta_site_validada_em = '2026-01-01T00:00:00' WHERE login = 'caixa@x.ao'").execute(&st.pool).await.unwrap();
    assert!(erro("caixa@x.ao", "certa").await.contains("já não vale"));

    // a conta ADMIN local de recurso entra sempre
    assert_eq!(login("admin", "1234", None).await["perfil"], "ADMIN");
    let lista = rpc(&st, "utilizadores.listar", Value::Null).await;
    let do_site: Vec<(String, String)> = lista
        .as_array()
        .unwrap()
        .iter()
        .filter(|u| u["conta_site"] == true)
        .map(|u| (u["login"].as_str().unwrap().to_string(), u["perfil"].as_str().unwrap().to_string()))
        .collect();
    assert_eq!(do_site, vec![("caixa@x.ao".to_string(), "CAIXA".to_string()), ("gestor@x.ao".to_string(), "GESTOR".to_string())]);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Um site falso para o editor dos produtos: responde ao PostgREST e guarda (método, caminho, corpo) de cada pedido.
fn site_falso_para_produtos() -> (u16, PedidosRecebidos) {
    use std::io::{Read, Write};
    let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let porta = l.local_addr().unwrap().port();
    let recebidos: PedidosRecebidos = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
    let r = recebidos.clone();
    std::thread::spawn(move || {
        for f in l.incoming().flatten() {
            let mut f = f;
            let mut dados = Vec::new();
            let mut b = [0u8; 8192];
            loop {
                let n = f.read(&mut b).unwrap_or(0);
                dados.extend_from_slice(&b[..n]);
                let texto = String::from_utf8_lossy(&dados).to_string();
                if let Some((cab, corpo)) = texto.split_once("\r\n\r\n") {
                    let tam: usize = cab.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse().unwrap_or(0))).unwrap_or(0);
                    if corpo.len() >= tam || n == 0 {
                        break;
                    }
                }
                if n == 0 {
                    break;
                }
            }
            let texto = String::from_utf8_lossy(&dados).to_string();
            let mut partes = texto.split_whitespace();
            let metodo = partes.next().unwrap_or("").to_string();
            let caminho = partes.next().unwrap_or("").to_string();
            let corpo: Value = serde_json::from_str(texto.split_once("\r\n\r\n").map(|x| x.1).unwrap_or("")).unwrap_or(Value::Null);
            r.lock().unwrap().push((format!("{metodo} {caminho}"), corpo.clone()));
            let resposta = match (metodo.as_str(), caminho.as_str()) {
                ("GET", c) if c.starts_with("/rest/v1/stock_books?id=eq.p1") => json!([{ "id": "p1", "title": "O Desejado", "price": 5700, "stock": 3, "kigest_ref": "LIV-001", "active": true }]),
                ("GET", c) if c.starts_with("/rest/v1/stock_books?id=eq.p2") => json!([{ "id": "p2", "title": "Livro livre", "price": 100, "kigest_ref": "", "active": true }]),
                // a fase D: o produto ligado a um artigo, pela referência
                ("GET", c) if c.starts_with("/rest/v1/stock_books?kigest_ref=eq.LIV-001&") => json!([{ "id": "p1", "title": "O Desejado", "price": 5700, "stock": 3, "active": false, "cover_image": "" }]),
                ("GET", c) if c.starts_with("/rest/v1/stock_books?kigest_ref=eq.LIV-002&") => json!([{ "id": "p3", "title": "Sem preço", "price": 0, "stock": 0, "active": false }]),
                ("PATCH", c) if c.starts_with("/rest/v1/stock_books?id=eq.") => {
                    let mut v = corpo.clone();
                    v["id"] = json!(c.rsplit('.').next().unwrap_or(""));
                    json!([v])
                }
                ("POST", "/rest/v1/stock_books") | ("POST", "/rest/v1/book_collections") => {
                    let mut v = corpo.clone();
                    v["id"] = json!("novo");
                    json!([v])
                }
                ("DELETE", c) if c.starts_with("/rest/v1/stock_books?id=eq.p2") => json!([{ "id": "p2", "title": "Livro livre" }]),
                ("GET", c) if c.starts_with("/rest/v1/book_collections") => json!([{ "id": "c1", "title": "Devocionais", "active": true }]),
                // a saúde do servidor central (KANGEST ONE, fase E)
                ("GET", c) if c.starts_with("/functions/v1/app/api/v1/system/health") => {
                    json!({ "data": { "estado": "aviso", "base": { "estado": "ok", "ms": 12 }, "emails": { "estado": "aviso", "motivo": "2 email(s) falhado(s)" }, "postos": [] } })
                }
                _ => json!([]),
            }
            .to_string();
            let _ = f.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{resposta}", resposta.len()).as_bytes());
        }
    });
    (porta, recebidos)
}

/// O editor dos produtos e das colecções do site (src/sinc/produtos.rs; parte C): tudo vai com a sessão do site da
/// pessoa; num produto ligado a um artigo do KanGest, o preço, a promoção, o stock e a ligação não seguem; um produto
/// novo entra oculto e, se se liga a um artigo de cá, o preço e o stock dele seguem pela sincronização; a cópia fica
/// oculta, sem ligação e sem stock; eliminar pede confirmação e fica na auditoria.
#[tokio::test]
async fn editor_dos_produtos_do_site() {
    let (st, pasta) = base_com_admin("editor-produtos").await;
    let (porta, recebidos) = site_falso_para_produtos();
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em, auth_url, auth_apikey)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', 'x', '1', 'y', '2026-11-25T10:00:00', ?, 'chave-publica')",
    )
    .bind(format!("http://127.0.0.1:{porta}"))
    .execute(&st.pool)
    .await
    .unwrap();
    let artigo = rpc(&st, "artigos.guardar", json!({ "descricao": "O Desejado", "referencia": "LIV-001", "taxa_iva_id": 1, "preco1": 500000 })).await["id"].as_i64().unwrap();
    // a sessão do site da pessoa (como depois de entrar em Livraria → Loja online)
    let agora = chrono::Utc::now().timestamp();
    let tokens = crate::sinc::pessoa::Tokens { access: "tok".into(), refresh: "r".into(), expira: agora + 3600 };
    crate::sinc::pessoa::guardar(&st.pool, 1, "admin@x.ao", &tokens, "", agora).await.unwrap();
    let corpo = |pedido: &str| recebidos.lock().unwrap().iter().rev().find(|(p, _)| p.starts_with(pedido)).map(|x| x.1.clone()).unwrap_or(Value::Null);

    // ligado a um artigo de cá: o preço e o stock vêm do KanGest
    let p = rpc(&st, "loja.produto.obter", json!({ "id": "p1" })).await;
    assert_eq!(p["ligado"], true);
    let g = rpc(&st, "loja.produto.guardar", json!({ "id": "p1", "campos": { "title": "O Desejado (edição nova)", "price": 1, "stock": 99, "kigest_ref": "" } })).await;
    assert_eq!(corpo("PATCH /rest/v1/stock_books?id=eq.p1"), json!({ "title": "O Desejado (edição nova)" }), "o preço, o stock e a ligação não seguem");
    assert_eq!(g["bloqueados"].as_array().unwrap().len(), 3);

    // um produto novo que se liga a um artigo de cá: oculto, sem preço nem stock, e o artigo volta à fila do catálogo
    rpc(&st, "loja.produto.guardar", json!({ "campos": { "title": "O Desejado (capa dura)", "kigest_ref": "LIV-001", "price": 10, "stock": 5 } })).await;
    assert_eq!(corpo("POST /rest/v1/stock_books"), json!({ "title": "O Desejado (capa dura)", "kigest_ref": "LIV-001", "active": false }));
    let fila: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sinc_catalogo WHERE artigo_id = ?").bind(artigo).fetch_one(&st.pool).await.unwrap();
    assert_eq!(fila, 2);
    // um produto novo sem ligação: com o preço, oculto
    rpc(&st, "loja.produto.guardar", json!({ "campos": { "title": "Caderno", "price": 250 } })).await;
    assert_eq!(corpo("POST /rest/v1/stock_books"), json!({ "title": "Caderno", "price": 250, "active": false }));
    assert!(rpc_err(&st, "loja.produto.guardar", json!({ "campos": { "price": 10 } })).await.contains("título"));
    assert!(rpc_err(&st, "loja.produto.guardar", json!({ "id": "p2", "campos": { "price": -5 } })).await.contains("maior que zero"));

    // duplicar: a cópia fica oculta, sem ligação e sem stock
    rpc(&st, "loja.produto.duplicar", json!({ "id": "p1" })).await;
    let c = corpo("POST /rest/v1/stock_books");
    assert_eq!((c["title"].as_str(), c["active"].clone(), c["kigest_ref"].as_str(), c["stock"].clone()), (Some("O Desejado (cópia)"), json!(false), Some(""), json!(0)), "{c}");

    // publicar e ocultar
    rpc(&st, "loja.produto.publicar", json!({ "id": "p2", "activo": false })).await;
    assert_eq!(corpo("PATCH /rest/v1/stock_books?id=eq.p2"), json!({ "active": false }));

    // eliminar: pede confirmação e fica na auditoria
    assert!(rpc_err(&st, "loja.produto.eliminar", json!({ "id": "p2" })).await.contains("Confirme"));
    rpc(&st, "loja.produto.eliminar", json!({ "id": "p2", "confirmar": true })).await;
    let auditoria: String = sqlx::query_scalar("SELECT detalhe FROM auditoria WHERE acao = 'LOJA_PRODUTO_ELIMINADO'").fetch_one(&st.pool).await.unwrap();
    assert!(auditoria.contains("Livro livre"), "{auditoria}");
    // um id que não pode ir num endereço não sai daqui
    assert!(rpc_err(&st, "loja.produto.eliminar", json!({ "id": "p2&id=neq.x", "confirmar": true })).await.contains("desconhecido"));

    // as colecções
    assert_eq!(rpc(&st, "loja.coleccao.listar", Value::Null).await.as_array().unwrap().len(), 1);
    rpc(&st, "loja.coleccao.guardar", json!({ "campos": { "title": "Novidades", "active": true, "outro": "fora" } })).await;
    assert_eq!(corpo("POST /rest/v1/book_collections"), json!({ "title": "Novidades", "active": true }));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// O estado do computador que segue para o painel do site (sinc/estado.rs): só os campos da lista, sem nomes, NIF nem
/// caminhos de pastas, e com os números deste computador.
#[tokio::test]
async fn o_estado_do_computador_so_leva_numeros_e_marcas() {
    let (st, pasta) = base_com_admin("estado-pc").await;
    rpc(&st, "entidades.guardar", json!({ "nome": "Cliente Exemplo Privado", "nif": "5417000099" })).await;
    let e = crate::sinc::estado::do_computador(&st).await;
    let chaves: Vec<&str> = e.as_object().unwrap().keys().map(String::as_str).collect();
    for k in &chaves {
        assert!(
            [
                "versao", "sistema", "nucleos", "memoria", "espaco_livre", "base_bytes", "ultima_copia", "copia_externa_erro", "modo",
                "fe_rejeitados", "por_enviar", "verificacao", "bandeja", "acordado", "endereco_web",
            ]
            .contains(k),
            "campo fora da lista: {k}"
        );
    }
    assert!(e["versao"].as_str().unwrap().ends_with("Livraria"));
    assert!(e["nucleos"].as_u64().unwrap() >= 1);
    assert!(e["base_bytes"].as_u64().unwrap() > 0, "{e}");
    assert_eq!(e["fe_rejeitados"], 0);
    // o endereço do modo web só num servidor com o modo web a correr: aqui (sozinho, sem servidor) não vai nenhum
    assert!(e["endereco_web"].is_null(), "{e}");
    let texto = e.to_string();
    assert!(!texto.contains("Cliente Exemplo") && !texto.contains("5417000099") && !texto.contains(pasta.to_str().unwrap()), "{texto}");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Os clientes da loja online saem da cópia local das encomendas: a mesma pessoa (nome e telefone) junta-se, as
/// canceladas não contam para o total, e as em aberto contam-se à parte.
#[tokio::test]
async fn os_clientes_da_loja_online_saem_das_encomendas() {
    let (st, pasta) = base_com_admin("loja-clientes").await;
    for (id, cliente, telefone, estado, total, quando) in [
        ("e1", "Ana Domingos", "923000001", "delivered", 10000.0, "2026-11-20T10:00:00Z"),
        ("e2", "ana domingos ", "923000001", "pending", 5000.0, "2026-11-25T10:00:00Z"),
        ("e3", "Ana Domingos", "923000001", "cancelled", 9999.0, "2026-11-21T10:00:00Z"),
        ("e4", "Bruno Kiala", "924000002", "confirmed", 2500.0, "2026-11-24T10:00:00Z"),
    ] {
        sqlx::query("INSERT INTO loja_encomendas (id, numero, criada_em, estado, total, cliente, telefone) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .bind(id)
            .bind(format!("ENC-{id}"))
            .bind(quando)
            .bind(estado)
            .bind(total)
            .bind(cliente)
            .bind(telefone)
            .execute(&st.pool)
            .await
            .unwrap();
    }
    let v = rpc(&st, "loja.clientes", json!({})).await;
    let v = v.as_array().unwrap();
    assert_eq!(v.len(), 2, "{v:?}");
    let ana = v.iter().find(|c| c["telefone"] == "923000001").unwrap();
    assert_eq!((ana["encomendas"].as_i64(), ana["em_aberto"].as_i64(), ana["total"].as_f64()), (Some(3), Some(1), Some(15000.0)), "{ana}");
    assert_eq!(v[0]["telefone"], "923000001", "a última encomenda primeiro");
    assert_eq!(rpc(&st, "loja.clientes", json!({ "q": "Kiala" })).await.as_array().unwrap().len(), 1);
    // sem a conta do site, os pagamentos dizem porquê (este KanGest nem está ligado)
    let e = rpc_err(&st, "loja.pagamentos", json!({ "de": "2026-11-01", "ate": "2026-11-26" })).await;
    assert!(e.contains("ligado ao site"), "{e}");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// O Centro de Integrações junta as ligações, a pior primeiro, só a ler a base.
#[tokio::test]
async fn o_centro_de_integracoes_junta_as_ligacoes() {
    let (st, pasta) = base_com_admin("centro-integracoes").await;
    let v = rpc(&st, "integracoes.resumo", Value::Null).await;
    let ids: Vec<&str> = v.as_array().unwrap().iter().map(|c| c["id"].as_str().unwrap()).collect();
    for id in ["site", "api", "avisos", "fe", "kigest", "web"] {
        assert!(ids.contains(&id), "falta {id}: {ids:?}");
    }
    let site = v.as_array().unwrap().iter().find(|c| c["id"] == "site").unwrap();
    assert_eq!(site["estado"], "desligada", "{site}");
    // uma rejeição da AGT põe a facturação electrónica com erro, e à frente das outras
    let doc = rpc(&st, "artigos.guardar", json!({ "descricao": "Encadernação", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let fr = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": doc, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    sqlx::query("INSERT INTO fe_envios (documento_id, estado) VALUES (?, 'INVALIDO') ON CONFLICT(documento_id) DO UPDATE SET estado = 'INVALIDO'").bind(fr["documento"]["id"].as_i64().unwrap()).execute(&st.pool).await.unwrap();
    let v = rpc(&st, "integracoes.resumo", Value::Null).await;
    assert_eq!((v[0]["id"].as_str(), v[0]["estado"].as_str()), (Some("fe"), Some("erro")), "{v}");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// As igrejas do registo da Igreja chegam nas novidades, aparecem na Loja online e ligam-se ao cliente criado a partir
/// delas; uma actualização que chegue depois não desfaz a ligação.
#[tokio::test]
async fn as_igrejas_do_site_chegam_e_ligam_se_ao_cliente() {
    let (st, pasta) = base_com_admin("loja-igrejas").await;
    let igreja = |activa: bool, morada: &str| {
        json!({ "id": "c0ffee00-0000-4000-8000-000000000001", "cn": "101", "nome": "Igreja Central de Exemplo", "tipo": "igreja",
                "distrito": "Distrito Exemplo", "campo": "Campo Exemplo", "provincia": "Huambo", "municipio": "Huambo",
                "morada": morada, "delegado": "Delegado Exemplo", "activa": activa, "actualizada_em": "2026-11-26T10:00:00Z" })
    };
    let novidades = json!({ "igrejas": [igreja(true, "Rua Exemplo")], "cursores": { "igrejas": { "em": "2026-11-26T10:00:00Z", "id": "c0ffee00-0000-4000-8000-000000000001" } } });
    crate::sinc::loja::aplicar(&st.pool, &novidades).await.unwrap();
    let v = rpc(&st, "loja.igrejas", json!({ "q": "Central" })).await;
    assert_eq!(v.as_array().unwrap().len(), 1, "{v}");
    assert_eq!(v[0]["distrito"], "Distrito Exemplo");
    assert!(v[0]["entidade_id"].is_null());
    // o cursor fica guardado para o pedido seguinte
    let c = crate::sinc::loja::ler_cursores(&st.pool).await.unwrap();
    assert_eq!(c["igrejas"]["id"], "c0ffee00-0000-4000-8000-000000000001");
    // «Criar cliente»: grava-se o cliente e liga-se
    let cliente = rpc(&st, "entidades.guardar", json!({ "nome": "Igreja Central de Exemplo", "endereco": "Rua Exemplo" })).await["id"].as_i64().unwrap();
    rpc(&st, "loja.igrejaLigar", json!({ "id": "c0ffee00-0000-4000-8000-000000000001", "entidade_id": cliente })).await;
    assert!(rpc_err(&st, "loja.igrejaLigar", json!({ "id": "c0ffee00-0000-4000-8000-000000000001", "entidade_id": 999999 })).await.contains("não existe"));
    // uma actualização do site (mudou a morada, ficou inactiva) não desfaz a ligação
    crate::sinc::loja::aplicar(&st.pool, &json!({ "igrejas": [igreja(false, "Rua Nova")] })).await.unwrap();
    let todas = rpc(&st, "loja.igrejas", json!({ "filtro": "todas" })).await;
    assert_eq!((todas[0]["entidade_id"].as_i64(), todas[0]["morada"].as_str(), todas[0]["activa"].as_i64()), (Some(cliente), Some("Rua Nova"), Some(0)), "{todas}");
    assert_eq!(rpc(&st, "loja.igrejas", json!({})).await.as_array().unwrap().len(), 0, "inactiva: fora das activas");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// KANGEST ONE (fase A): num KanGest ligado ao site, uma conta local (não ADMIN) entra com um aviso até à data-limite e,
/// depois dela, só consulta; contas locais novas só de administrador. Num KanGest isolado, nada muda.
#[tokio::test]
async fn a_identidade_unica_num_kangest_ligado_ao_site() {
    let (st, pasta) = base_com_admin("identidade-unica").await;
    // isolado: cria-se uma caixa local, e ela entra sem avisos
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Operador", "login": "caixa1", "perfil": "CAIXA", "senha": "caixa123", "mudar_senha": false })).await;
    let s = rpc(&st, "auth.login", json!({ "login": "caixa1", "senha": "caixa123" })).await;
    assert!(s["ligar_ate"].is_null() && s["so_leitura"] == false && s["offline"] == false, "{s}");
    let e = rpc(&st, "setup.estado", Value::Null).await;
    assert_eq!(e["ligacao"]["ligado"], false, "o ecrã de entrada de um KanGest isolado: {e}");
    assert!(e["ligacao"]["versao"].is_string());
    // liga-se ao site
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, ativa, emparelhado_em)
         VALUES (1, 'https://exemplo.ao', 'p', 'c', 'k', 'x', 1, '2026-11-26T10:00:00')",
    )
    .execute(&st.pool)
    .await
    .unwrap();
    let e = rpc(&st, "setup.estado", Value::Null).await;
    assert_eq!((e["ligacao"]["ligado"].as_bool(), e["ligacao"]["em_linha"].as_bool()), (Some(true), Some(false)), "ligado, ainda sem volta: {e}");
    sqlx::query("UPDATE sinc_ligacao SET ultima_sinc = strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime'), loja = 'Loja do Huambo' WHERE id = 1")
        .execute(&st.pool)
        .await
        .unwrap();
    let e = rpc(&st, "setup.estado", Value::Null).await;
    assert_eq!((e["ligacao"]["em_linha"].as_bool(), e["ligacao"]["loja"].as_str()), (Some(true), Some("Loja do Huambo")), "{e}");
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    // contas locais novas: só ADMIN
    assert!(rpc_err(&st, "utilizadores.guardar", json!({ "nome": "Outra", "login": "caixa2", "perfil": "CAIXA", "senha": "caixa123" })).await.contains("conta da pessoa no painel do site"));
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Recurso", "login": "admin2", "perfil": "ADMIN", "senha": "Admin-2026!", "mudar_senha": false })).await;
    // a data-limite (a migração pôs 30 dias à frente): a caixa entra, com o aviso
    let limite = rpc(&st, "utilizadores.contasLocais", Value::Null).await;
    assert_eq!((limite["ligado"].as_bool(), limite["por_ligar"].as_i64()), (Some(true), Some(1)), "{limite}");
    let s = rpc(&st, "auth.login", json!({ "login": "caixa1", "senha": "caixa123" })).await;
    assert!(s["ligar_ate"].is_string() && s["so_leitura"] == false, "{s}");
    assert!(s["permissoes"].as_array().unwrap().iter().any(|p| p == "vendas.fatura_recibo"), "ainda vende: {s}");
    // passou a data: só consulta
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    assert!(rpc_err(&st, "utilizadores.contasLocaisGuardar", json!({ "ate": "ontem" })).await.contains("data válida"));
    rpc(&st, "utilizadores.contasLocaisGuardar", json!({ "ate": "2026-01-01" })).await;
    let s = rpc(&st, "auth.login", json!({ "login": "caixa1", "senha": "caixa123" })).await;
    assert_eq!(s["so_leitura"], true, "{s}");
    let perms: Vec<&str> = s["permissoes"].as_array().unwrap().iter().filter_map(|p| p.as_str()).collect();
    assert!(perms.iter().all(|p| *p == "relatorios.ver"), "só ver relatórios: {s}");
    assert!(!s["permissoes"].as_array().unwrap().iter().any(|p| p == "vendas.fatura_recibo"));
    // o ADMIN de recurso continua sem restrição
    let a = rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    assert!(a["ligar_ate"].is_null() && a["so_leitura"] == false, "{a}");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

#[test]
fn a_regra_das_contas_locais() {
    use crate::services::auth::{conta_local, ContaLocal};
    let n = |c: ContaLocal| match c {
        ContaLocal::Normal => "normal".to_string(),
        ContaLocal::Avisar(d) => format!("avisar {d}"),
        ContaLocal::SoLeitura(d) => format!("ler {d}"),
    };
    assert_eq!(n(conta_local(false, None, "CAIXA", Some("2026-01-01"), "2026-11-26")), "normal", "isolado");
    assert_eq!(n(conta_local(true, None, "ADMIN", Some("2026-01-01"), "2026-11-26")), "normal", "ADMIN de recurso");
    assert_eq!(n(conta_local(true, Some("a@b.ao"), "CAIXA", Some("2026-01-01"), "2026-11-26")), "normal", "já ligada");
    assert_eq!(n(conta_local(true, Some(""), "CAIXA", Some("2026-12-26"), "2026-11-26")), "avisar 2026-12-26");
    assert_eq!(n(conta_local(true, None, "GESTOR", Some("2026-11-26"), "2026-11-26")), "avisar 2026-11-26", "no próprio dia ainda entra");
    assert_eq!(n(conta_local(true, None, "GESTOR", Some("2026-11-25"), "2026-11-26")), "ler 2026-11-25");
    assert_eq!(n(conta_local(true, None, "CAIXA", None, "2026-11-26")), "avisar ");
}

/// KANGEST ONE (fase A3): as sessões abertas seguem para o painel do site (sem tokens), o ADMIN local de recurso vai
/// marcado, e uma sessão terminada no painel acaba aqui, neste computador e num posto em rede.
#[tokio::test]
async fn sessoes_para_o_painel_do_site() {
    use crate::rede::{id_ligacao, ligar_para_teste, sessoes_ligadas};
    use crate::sinc::sessoes;
    let (st, pasta) = base_com_admin("sessoes-painel").await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Operador", "login": "caixa1", "perfil": "CAIXA", "senha": "caixa123", "mudar_senha": false })).await;
    let caixa_id: i64 = sqlx::query_scalar("SELECT id FROM utilizadores WHERE login = 'caixa1'").fetch_one(&st.pool).await.unwrap();
    let mut caixa = st.sessao().unwrap();
    caixa.id = caixa_id;
    caixa.login = "caixa1".into();
    caixa.nome = "Operador".into();
    caixa.perfil = "CAIXA".into();
    let token = format!("teste-sessoes-site-{}", std::process::id());
    ligar_para_teste(&token, Some(caixa), None, "Caixa das sessões", "Rede da loja", false);
    let deste = format!("Programa KanGest ({})", st.posto().descricao);
    let l = sessoes::abertas(&st).await;
    let admin = l.iter().find(|s| s["login"] == "admin" && s["aparelho"] == deste.as_str()).expect("a sessão deste computador").clone();
    assert_eq!((admin["perfil"].as_str(), admin["recurso"].as_bool(), admin["conta_site"].as_bool()), (Some("ADMIN"), Some(true), Some(false)), "{admin}");
    assert!(admin["id"].as_str().is_some_and(|c| c.len() == 16 && c.chars().all(|x| x.is_ascii_hexdigit())), "{admin}");
    assert!(admin["inicio"].as_str().is_some_and(|i| i.len() > 19), "a hora de entrada com o fuso: {admin}");
    let posto = l.iter().find(|s| s["aparelho"] == "Programa KanGest (Caixa das sessões)").expect("o posto em rede").clone();
    assert_eq!((posto["login"].as_str(), posto["recurso"].as_bool()), (Some("caixa1"), Some(false)), "{posto}");
    let texto = serde_json::to_string(&l).unwrap();
    assert!(!texto.contains(&token) && !texto.contains(&id_ligacao(&token)), "nem o token nem o id da ligação");
    // a mesma entrada dá sempre a mesma chave
    let de_novo = sessoes::abertas(&st).await;
    assert!(de_novo.iter().any(|s| s["id"] == admin["id"]));
    // o painel termina a do posto: ela acaba; uma chave desconhecida não faz nada
    assert_eq!(sessoes::revogar(&st, &json!([posto["id"], "0000000000000000"])).await, 1);
    assert!(!sessoes_ligadas().iter().any(|x| x.id == id_ligacao(&token)), "o posto volta ao ecrã de entrada");
    assert!(st.sessao().is_ok(), "este computador continua");
    assert_eq!(sessoes::revogar(&st, &Value::Null).await, 0);
    // e depois a deste computador
    assert_eq!(sessoes::revogar(&st, &json!([admin["id"]])).await, 1);
    assert!(st.sessao().is_err(), "este computador volta ao ecrã de entrada");
    assert!(!sessoes::abertas(&st).await.iter().any(|s| s["id"] == admin["id"]));
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM acessos WHERE evento = 'SESSAO_REVOGADA'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(n, 2, "cada uma fica no registo de acessos");
    crate::rede::terminar_ligacao(&id_ligacao(&token));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// KANGEST ONE (fase B1): o livro único de stock. A abertura com a existência de agora, os movimentos de depois dela (com
/// o tipo e o documento) só depois das aberturas, a fila que só se enche depois da abertura deste posto, a resposta do
/// site (aceite, recusado, ou um site ainda sem o livro) e o voltar a ligar.
#[tokio::test]
async fn livro_de_stock_para_o_site() {
    use crate::sinc::livro;
    let (st, pasta) = base_com_admin("livro-stock").await;
    let contar = |sql: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, i64>(sql).fetch_one(&pool).await.unwrap() }
    };
    let art = rpc(&st, "artigos.guardar", json!({ "descricao": "O Desejado", "referencia": "LIV-001", "taxa_iva_id": 1, "preco1": 570000, "custo": 300000 })).await["id"]
        .as_i64()
        .unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": art, "quantidade": 10, "preco_unitario": 300000 }] })).await;
    // sem ligação ao site, nada entra na fila nem abre
    assert_eq!(contar("SELECT COUNT(*) FROM sinc_stock_livro").await, 0);
    assert!(livro::devidos(&st.pool, 0).await.unwrap().dados.is_null());

    // liga-se: a abertura, uma vez só
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, ativa, emparelhado_em)
         VALUES (1, 'https://exemplo.ao', 'posto-a', 'c', 'k', 'x', 1, '2026-11-26T10:00:00')",
    )
    .execute(&st.pool)
    .await
    .unwrap();
    assert!(livro::abrir_se_preciso(&st.pool, "posto-a").await.unwrap());
    assert!(!livro::abrir_se_preciso(&st.pool, "posto-a").await.unwrap(), "só uma vez");
    let d = livro::devidos(&st.pool, 0).await.unwrap();
    assert_eq!(d.aberturas, vec![(1, art)]);
    assert_eq!((d.dados["aberturas"][0]["referencia"].as_str(), d.dados["aberturas"][0]["quantidade"].as_f64()), (Some("LIV-001"), Some(10.0)), "{}", d.dados);
    assert!(d.dados["epoca"].as_str().is_some_and(|e| e.len() == 15), "{}", d.dados);

    // a venda depois da abertura entra na fila, mas só segue depois das aberturas
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let fr = rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": art, "quantidade": 2 }], "pagamentos": [{ "modo": "NU", "valor": 2000000 }] })).await;
    assert_eq!(contar("SELECT COUNT(*) FROM sinc_stock_livro").await, 1);
    assert!(livro::devidos(&st.pool, 0).await.unwrap().movimentos.is_empty(), "primeiro as aberturas");

    // um site ainda sem o livro: tudo espera meia hora
    livro::concluir(&st.pool, &d, &Value::Null, 1000).await.unwrap();
    assert!(livro::devidos(&st.pool, 1000).await.unwrap().dados.is_null());
    assert_eq!(contar("SELECT COUNT(*) FROM sinc_stock_abertura").await, 1, "a abertura fica");
    // o site aceita a abertura
    let d = livro::devidos(&st.pool, 2801).await.unwrap();
    assert_eq!(d.aberturas.len(), 1);
    livro::concluir(&st.pool, &d, &json!({ "aberturas": 1, "aceites": [], "repetidos": 0, "erros": [] }), 2801).await.unwrap();
    assert_eq!(contar("SELECT COUNT(*) FROM sinc_stock_abertura").await, 0);

    // agora o movimento da venda, com o tipo e o documento
    let d = livro::devidos(&st.pool, 2801).await.unwrap();
    let m = &d.dados["movimentos"][0];
    assert_eq!((m["tipo"].as_str(), m["quantidade"].as_f64(), m["documento"].as_str()), (Some("venda"), Some(-2.0), fr["documento"]["numero_doc"].as_str()), "{m}");
    assert!(m["momento"].as_str().is_some_and(|x| x.len() > 19), "a hora com o fuso: {m}");
    // recusado: fica com o erro e espera
    let mov = d.movimentos[0].0;
    livro::concluir(&st.pool, &d, &json!({ "aceites": [], "erros": [{ "mov_id": mov, "erro": "Movimento incompleto" }] }), 2801).await.unwrap();
    assert!(livro::devidos(&st.pool, 2801).await.unwrap().movimentos.is_empty(), "espera pela tentativa seguinte");
    assert_eq!(livro::contagem(&st.pool).await.unwrap()["com_erro"], 1);
    // aceite: sai da fila
    let d = livro::devidos(&st.pool, 2801 + 3600).await.unwrap();
    assert_eq!(d.movimentos.iter().map(|m| m.0).collect::<Vec<_>>(), vec![mov]);
    livro::concluir(&st.pool, &d, &json!({ "aceites": [mov], "erros": [] }), 2801 + 3600).await.unwrap();
    assert_eq!(contar("SELECT COUNT(*) FROM sinc_stock_livro").await, 0);

    // um movimento de um artigo que o livro não segue (deixou de controlar stock) sai da fila sem seguir
    let outro = rpc(&st, "artigos.guardar", json!({ "descricao": "Serviço", "referencia": "SRV-1", "taxa_iva_id": 1, "preco1": 100, "custo": 50 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": outro, "quantidade": 3, "preco_unitario": 50 }] })).await;
    assert_eq!(contar("SELECT COUNT(*) FROM sinc_stock_livro").await, 1, "a entrada do artigo novo entrou na fila");
    sqlx::query("UPDATE artigos SET controla_stock = 0 WHERE id = ?").bind(outro).execute(&st.pool).await.unwrap();
    let d = livro::devidos(&st.pool, 2801 + 3600).await.unwrap();
    assert!(d.movimentos.is_empty() && d.dados.is_null(), "não segue: {}", d.dados);
    assert_eq!(contar("SELECT COUNT(*) FROM sinc_stock_livro").await, 0, "e saiu da fila");

    // desligar e voltar a ligar: abre outra vez, com a existência de agora
    livro::apagar(&st.pool).await.unwrap();
    assert!(livro::abrir_se_preciso(&st.pool, "posto-a").await.unwrap());
    assert_eq!(livro::devidos(&st.pool, 0).await.unwrap().dados["aberturas"][0]["quantidade"].as_f64(), Some(8.0));

    // o tipo de cada movimento
    assert_eq!(livro::tipo_do_movimento(Some("NC"), Some("VENDA"), 1.0), "devolucao");
    assert_eq!(livro::tipo_do_movimento(Some("FR"), Some("VENDA"), 1.0), "ajuste", "a anulação de uma venda");
    assert_eq!(livro::tipo_do_movimento(Some("FC"), Some("COMPRA"), 3.0), "compra");
    assert_eq!(livro::tipo_do_movimento(Some("TS"), Some("STOCK"), -3.0), "transferencia");
    assert_eq!(livro::tipo_do_movimento(Some("ES"), Some("STOCK"), 5.0), "ajuste");
    assert_eq!(livro::tipo_do_movimento(None, None, -1.0), "ajuste");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// KANGEST ONE (fase D): na ficha do artigo, o produto ligado no site (pela referência), e publicá-lo ou ocultá-lo com a
/// conta do site da pessoa. Nunca a 0 Kz; sem referência ou ainda fora do site, diz o que fazer; fica na auditoria.
#[tokio::test]
async fn o_artigo_no_site_pela_ficha() {
    let (st, pasta) = base_com_admin("artigo-no-site").await;
    let livro = rpc(&st, "artigos.guardar", json!({ "descricao": "O Desejado", "referencia": "LIV-001", "taxa_iva_id": 1, "preco1": 500000 })).await["id"].as_i64().unwrap();
    let sem_preco = rpc(&st, "artigos.guardar", json!({ "descricao": "Sem preço", "referencia": "LIV-002", "taxa_iva_id": 1, "preco1": 100 })).await["id"].as_i64().unwrap();
    let fora = rpc(&st, "artigos.guardar", json!({ "descricao": "Ainda fora", "referencia": "LIV-003", "taxa_iva_id": 1, "preco1": 100 })).await["id"].as_i64().unwrap();
    let sem_ref = rpc(&st, "artigos.guardar", json!({ "descricao": "Sem referência", "taxa_iva_id": 1, "preco1": 100 })).await["id"].as_i64().unwrap();
    // o KanGest dá uma referência a quem não a tem: tira-se à mão, para o caso de um artigo antigo sem ela
    sqlx::query("UPDATE artigos SET referencia = '' WHERE id = ?").bind(sem_ref).execute(&st.pool).await.unwrap();
    // sem ligação ao site, a ficha não mostra nada
    assert_eq!(rpc(&st, "loja.produto.doArtigo", json!({ "artigo_id": livro })).await["ligado"], false);

    let (porta, recebidos) = site_falso_para_produtos();
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em, auth_url, auth_apikey)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', 'x', '1', 'y', '2026-11-25T10:00:00', ?, 'chave-publica')",
    )
    .bind(format!("http://127.0.0.1:{porta}"))
    .execute(&st.pool)
    .await
    .unwrap();
    let agora = chrono::Utc::now().timestamp();
    let tokens = crate::sinc::pessoa::Tokens { access: "tok".into(), refresh: "r".into(), expira: agora + 3600 };
    crate::sinc::pessoa::guardar(&st.pool, 1, "admin@x.ao", &tokens, "", agora).await.unwrap();

    let d = rpc(&st, "loja.produto.doArtigo", json!({ "artigo_id": livro })).await;
    assert_eq!((d["ligado"].as_bool(), d["produto"]["id"].as_str(), d["produto"]["active"].as_bool()), (Some(true), Some("p1"), Some(false)), "{d}");
    // publica: o PATCH só leva o active, para o produto certo
    let r = rpc(&st, "loja.produto.publicarArtigo", json!({ "artigo_id": livro, "activo": true })).await;
    assert_eq!(r["produto"]["active"], true);
    let ultimo = recebidos.lock().unwrap().iter().rev().find(|(p, _)| p.starts_with("PATCH")).cloned().unwrap();
    assert_eq!((ultimo.0.as_str(), ultimo.1.clone()), ("PATCH /rest/v1/stock_books?id=eq.p1", json!({ "active": true })));
    // nunca a 0 Kz; ocultar a 0 Kz pode
    assert!(rpc_err(&st, "loja.produto.publicarArtigo", json!({ "artigo_id": sem_preco, "activo": true })).await.contains("0 Kz"));
    rpc(&st, "loja.produto.publicarArtigo", json!({ "artigo_id": sem_preco, "activo": false })).await;
    // ainda fora do site, e sem referência: diz o que fazer
    assert_eq!(rpc(&st, "loja.produto.doArtigo", json!({ "artigo_id": fora })).await["produto"], Value::Null);
    assert!(rpc_err(&st, "loja.produto.publicarArtigo", json!({ "artigo_id": fora, "activo": true })).await.contains("ainda não está no site"));
    assert!(rpc_err(&st, "loja.produto.publicarArtigo", json!({ "artigo_id": sem_ref, "activo": true })).await.contains("referência"));
    // fica na auditoria
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE detalhe LIKE '%publicou no site o produto «O Desejado»%'").fetch_one(&st.pool).await.unwrap_or(0);
    assert_eq!(n, 1, "a publicação na auditoria");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// KANGEST ONE (fase E): a versão mínima do KanGest que o site aceita. Abaixo dela (num KanGest ligado), cada sessão só
/// consulta e pode actualizar-se, e o Centro de Integrações mostra o «Servidor central» em erro; sem ela, nada muda.
#[tokio::test]
async fn abaixo_da_versao_minima_do_site() {
    use crate::sinc::versao;
    let (st, pasta) = base_com_admin("versao-minima").await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Operador", "login": "caixa1", "perfil": "CAIXA", "senha": "caixa123", "mudar_senha": false })).await;
    // isolado: a versão mínima não vale
    versao::guardar(&st.pool, Some("99.0.0")).await.unwrap();
    let s = rpc(&st, "auth.login", json!({ "login": "caixa1", "senha": "caixa123" })).await;
    assert!(s["desactualizado"].is_null(), "num KanGest isolado nada muda: {s}");
    // ligado ao site
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, ativa, emparelhado_em)
         VALUES (1, 'https://exemplo.ao', 'p', 'c', 'k', 'x', 1, '2026-11-26T10:00:00')",
    )
    .execute(&st.pool)
    .await
    .unwrap();
    let s = rpc(&st, "auth.login", json!({ "login": "caixa1", "senha": "caixa123" })).await;
    assert_eq!(s["desactualizado"], "99.0.0", "{s}");
    let perms: Vec<&str> = s["permissoes"].as_array().unwrap().iter().filter_map(|p| p.as_str()).collect();
    assert!(perms.iter().all(|p| *p == "relatorios.ver" || *p == "sistema.atualizacoes"), "só consultar e actualizar: {perms:?}");
    // o administrador vê o servidor central em erro, e o caminho para actualizar
    let a = rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    assert!(a["permissoes"].as_array().unwrap().iter().any(|p| p == "sistema.atualizacoes"), "pode actualizar-se");
    assert!(!a["permissoes"].as_array().unwrap().iter().any(|p| p == "vendas.fatura_recibo"));
    // o site deixa de pedir (ou pede uma versão já cumprida): tudo volta
    versao::guardar(&st.pool, Some("0.0.1")).await.unwrap();
    let s = rpc(&st, "auth.login", json!({ "login": "caixa1", "senha": "caixa123" })).await;
    assert!(s["desactualizado"].is_null() && s["permissoes"].as_array().unwrap().iter().any(|p| p == "vendas.fatura_recibo"), "{s}");
    versao::guardar(&st.pool, None).await.unwrap();
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM config WHERE chave = 'site.kangest_min_version'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(n, 0);
    // o cartão do servidor central, com a versão cumprida
    versao::guardar(&st.pool, Some("0.0.1")).await.unwrap();
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let r = rpc(&st, "integracoes.resumo", Value::Null).await;
    let cartoes = r.get("cartoes").or_else(|| r.get("integracoes")).cloned().unwrap_or(r.clone());
    let c = cartoes.as_array().unwrap().iter().find(|c| c["id"] == "servidor").cloned().expect("o cartão do servidor central");
    assert_eq!(c["estado"], "ok", "{c}");
    assert!(c["resumo"].as_str().unwrap().contains("o site pede 0.0.1"), "{c}");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// KANGEST ONE (fase G): o ecossistema no painel inicial. Num KanGest isolado, nada; ligado, o servidor central, o que
/// espera para ir para o site, as encomendas do site e o livro de stock.
#[tokio::test]
async fn o_ecossistema_no_painel_inicial() {
    let (st, pasta) = base_com_admin("ecossistema").await;
    assert_eq!(rpc(&st, "dashboard.ecossistema", Value::Null).await, json!({ "ligado": false }));
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, ativa, emparelhado_em, posto_nome, loja)
         VALUES (1, 'https://exemplo.ao', 'p', 'c', 'k', 'x', 1, '2026-11-26T10:00:00', 'Caixa 1', 'Livraria — Huambo')",
    )
    .execute(&st.pool)
    .await
    .unwrap();
    let e = rpc(&st, "dashboard.ecossistema", Value::Null).await;
    assert_eq!((e["ligado"].as_bool(), e["posto"].as_str(), e["em_linha"].as_bool()), (Some(true), Some("Caixa 1"), Some(false)), "ainda sem volta: {e}");
    assert_eq!(e["encomendas"], json!({ "novas": 0, "por_entregar": 0, "levantamento": 0 }));
    assert_eq!(e["livro"]["aberto"], false);
    assert!(e["desactualizado"].is_null() && e["versao"].is_string(), "{e}");
    // com uma volta há pouco e sem erro: em linha
    sqlx::query("UPDATE sinc_ligacao SET ultima_sinc = strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime') WHERE id = 1").execute(&st.pool).await.unwrap();
    assert_eq!(rpc(&st, "dashboard.ecossistema", Value::Null).await["em_linha"], true);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// KANGEST ONE (A2): o prazo das contas locais conta a partir da ligação ao site. Um prazo que já passou (ou que acaba
/// antes de 30 dias) passa para daqui a 30 dias; uma data mais tarde escolhida pelo administrador fica.
#[tokio::test]
async fn o_prazo_das_contas_locais_conta_da_ligacao() {
    use crate::services::auth::prazo_das_contas_locais_ao_ligar;
    let (st, pasta) = base_com_admin("prazo-ao-ligar").await;
    let ate = || {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, String>("SELECT valor FROM config WHERE chave = 'identidade.contas_locais_ate'").fetch_one(&pool).await.unwrap() }
    };
    let daqui_a_30: String = sqlx::query_scalar("SELECT date('now', 'localtime', '+30 days')").fetch_one(&st.pool).await.unwrap();
    // a actualização foi há meses: o prazo já tinha passado
    sqlx::query("UPDATE config SET valor = '2026-01-01' WHERE chave = 'identidade.contas_locais_ate'").execute(&st.pool).await.unwrap();
    prazo_das_contas_locais_ao_ligar(&st.pool).await.unwrap();
    assert_eq!(ate().await, daqui_a_30, "30 dias a partir da ligação");
    // o administrador escolheu uma data mais tarde: fica
    sqlx::query("UPDATE config SET valor = '2099-12-31' WHERE chave = 'identidade.contas_locais_ate'").execute(&st.pool).await.unwrap();
    prazo_das_contas_locais_ao_ligar(&st.pool).await.unwrap();
    assert_eq!(ate().await, "2099-12-31");
    // sem prazo nenhum: fica a 30 dias
    sqlx::query("DELETE FROM config WHERE chave = 'identidade.contas_locais_ate'").execute(&st.pool).await.unwrap();
    prazo_das_contas_locais_ao_ligar(&st.pool).await.unwrap();
    assert_eq!(ate().await, daqui_a_30);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// KANGEST ONE (fase A, o que faltava): «Ligar a uma conta do site». O administrador indica o email da conta do site da
/// pessoa; na primeira entrada com esse email, a conta local passa a ser a dela (o mesmo id, com o histórico), e não se
/// cria um utilizador novo. A conta ADMIN de recurso não se liga, e o email tem de ser um email.
#[tokio::test]
async fn ligar_uma_conta_local_a_conta_do_site() {
    let (st, pasta) = base_com_admin("ligar-conta").await;
    // a conta local criada antes de o KanGest estar ligado ao site
    let caixa = rpc(&st, "utilizadores.guardar", json!({ "nome": "Operadora", "login": "caixa1", "perfil": "CAIXA", "senha": "caixa123", "mudar_senha": false })).await["id"]
        .as_i64()
        .unwrap();
    let porta = site_falso_para_entrar();
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em, auth_url, auth_apikey)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', 'x', '1', 'y', '2026-11-25T10:00:00', ?, 'chave-publica')",
    )
    .bind(format!("http://127.0.0.1:{porta}"))
    .execute(&st.pool)
    .await
    .unwrap();
    // o pedido de ligação: o email da conta do site, em minúsculas; a lista mostra-o
    assert!(rpc_err(&st, "utilizadores.ligarContaSite", json!({ "id": caixa, "email": "não é email" })).await.contains("email"));
    assert!(rpc_err(&st, "utilizadores.ligarContaSite", json!({ "id": 1, "email": "admin@x.ao" })).await.contains("ADMIN"));
    let r = rpc(&st, "utilizadores.ligarContaSite", json!({ "id": caixa, "email": "Caixa@X.ao" })).await;
    let item = r["contas"].as_array().unwrap().iter().find(|c| c["id"] == caixa).cloned().unwrap();
    assert_eq!(item["ligar_conta_site"], "caixa@x.ao", "{r}");
    // a primeira entrada com a conta do site: a conta local fica a ser a da pessoa
    let s = rpc(&st, "auth.login", json!({ "login": "caixa@x.ao", "senha": "certa" })).await;
    assert_eq!((s["id"].as_i64(), s["perfil"].as_str(), s["login"].as_str()), (Some(caixa), Some("CAIXA"), Some("caixa@x.ao")), "o mesmo utilizador: {s}");
    let (conta, pendente): (Option<String>, Option<String>) =
        sqlx::query_as("SELECT conta_site, ligar_conta_site FROM utilizadores WHERE id = ?").bind(caixa).fetch_one(&st.pool).await.unwrap();
    assert_eq!((conta.as_deref(), pendente), (Some("u-caixa"), None));
    let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM utilizadores WHERE conta_site = 'u-caixa'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(n, 1, "nenhum utilizador novo");
    // e já não é uma conta local por ligar
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let r = rpc(&st, "utilizadores.contasLocais", Value::Null).await;
    assert!(!r["contas"].as_array().unwrap().iter().any(|c| c["id"] == caixa), "{r}");
    assert!(rpc_err(&st, "utilizadores.ligarContaSite", json!({ "id": caixa, "email": "outra@x.ao" })).await.contains("já é de uma conta do site"));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// KANGEST ONE (fase E, o que faltava): o «Servidor central» do Centro de Integrações com a saúde do site, pedida com a
/// conta do site da pessoa; sem ela, diz-se porquê; só a quem gere o sistema cá.
#[tokio::test]
async fn a_saude_do_servidor_central_no_kangest() {
    let (st, pasta) = base_com_admin("saude-servidor").await;
    // a caixa local, antes de o KanGest estar ligado (depois, contas locais novas só a do ADMIN)
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Operador", "login": "caixa1", "perfil": "CAIXA", "senha": "caixa123", "mudar_senha": false })).await;
    let (porta, recebidos) = site_falso_para_produtos();
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em, auth_url, auth_apikey)
         VALUES (1, ?, '00000000-0000-4000-8000-000000000001', 'x', '1', 'y', '2026-11-25T10:00:00', ?, 'chave-publica')",
    )
    .bind(format!("http://127.0.0.1:{porta}/functions/v1/app"))
    .bind(format!("http://127.0.0.1:{porta}"))
    .execute(&st.pool)
    .await
    .unwrap();
    // sem a conta do site nesta sessão: diz porquê
    let r = rpc(&st, "integracoes.servidor", Value::Null).await;
    assert!(r["motivo"].as_str().is_some_and(|m| m.contains("conta do site")), "{r}");
    // com ela: a saúde que o site mandou, pedida com o token da pessoa
    let agora = chrono::Utc::now().timestamp();
    let tokens = crate::sinc::pessoa::Tokens { access: "tok".into(), refresh: "r".into(), expira: agora + 3600 };
    crate::sinc::pessoa::guardar(&st.pool, 1, "admin@x.ao", &tokens, "", agora).await.unwrap();
    let r = rpc(&st, "integracoes.servidor", Value::Null).await;
    assert_eq!((r["saude"]["estado"].as_str(), r["saude"]["base"]["ms"].as_i64()), (Some("aviso"), Some(12)), "{r}");
    assert!(recebidos.lock().unwrap().iter().any(|(p, _)| p == "GET /functions/v1/app/api/v1/system/health"));
    // uma caixa não lhe chega (é do administrador cá)
    rpc(&st, "auth.login", json!({ "login": "caixa1", "senha": "caixa123" })).await;
    assert!(rpc_err(&st, "integracoes.servidor", Value::Null).await.to_lowercase().contains("permiss"));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Um servidor falso de capas: uma PNG verdadeira e uma página que não é imagem.
fn servidor_de_capas() -> u16 {
    use std::io::{Read, Write};
    let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let porta = l.local_addr().unwrap().port();
    std::thread::spawn(move || {
        for f in l.incoming().flatten() {
            let mut f = f;
            let mut b = [0u8; 4096];
            let n = f.read(&mut b).unwrap_or(0);
            let pedido = String::from_utf8_lossy(&b[..n]).to_string();
            let caminho = pedido.split_whitespace().nth(1).unwrap_or("").to_string();
            let (tipo, corpo): (&str, Vec<u8>) = if caminho.starts_with("/media/ok.png") {
                // uma PNG de 1×1 (os primeiros bytes são o que conta)
                ("image/png", b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x01\0\0\0\x01\x08\x06\0\0\0\x1f\x15\xc4\x89".to_vec())
            } else {
                ("text/html", b"<html>nao e uma capa</html>".to_vec())
            };
            let cab = format!("HTTP/1.1 200 OK\r\nContent-Type: {tipo}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", corpo.len());
            let _ = f.write_all(cab.as_bytes());
            let _ = f.write_all(&corpo);
        }
    });
    porta
}

/// KANGEST ONE (integração total, pedido do dono a 27/11): as capas dos livros do site como fotografias dos artigos. Os
/// artigos sem fotografia com um produto do site com capa aparecem; a capa descarrega-se só de origens conhecidas e só se
/// for uma imagem; o que falha fica registado e sai da lista; um artigo com fotografia nunca aparece.
#[tokio::test]
async fn as_capas_do_site_nos_artigos() {
    let (st, pasta) = base_com_admin("capas-site").await;
    let porta = servidor_de_capas();
    let artigo = |r: &'static str| {
        let st = &st;
        async move { rpc(st, "artigos.guardar", json!({ "descricao": format!("Livro {r}"), "referencia": r, "taxa_iva_id": 1, "preco1": 100 })).await["id"].as_i64().unwrap() }
    };
    let (a1, a2, a3) = (artigo("LIV-001").await, artigo("LIV-002").await, artigo("LIV-003").await);
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em, auth_url, auth_apikey)
         VALUES (1, ?, '00000000-0000-4000-8000-000000000001', 'x', '1', 'y', '2026-11-25T10:00:00', ?, 'chave-publica')",
    )
    .bind(format!("http://127.0.0.1:{porta}/functions/v1/app"))
    .bind(format!("http://127.0.0.1:{porta}"))
    .execute(&st.pool)
    .await
    .unwrap();
    for (id, r, capa) in [
        ("p1", "LIV-001", format!("http://127.0.0.1:{porta}/media/ok.png")),
        ("p2", "LIV-002", format!("http://127.0.0.1:{porta}/media/pagina")),
        ("p3", "LIV-003", "https://outro.exemplo.com/capa.png".to_string()),
    ] {
        sqlx::query("INSERT INTO loja_produtos (id, titulo, referencia, dados) VALUES (?, ?, ?, ?)")
            .bind(id)
            .bind(format!("Livro {r}"))
            .bind(r)
            .bind(json!({ "id": id, "referencia": r, "capa": capa }).to_string())
            .execute(&st.pool)
            .await
            .unwrap();
    }
    let ids = |v: Value| v["capas"].as_array().unwrap().iter().filter_map(|c| c["artigo_id"].as_i64()).collect::<Vec<_>>();
    let mut p = ids(rpc(&st, "loja.capas.pendentes", Value::Null).await);
    p.sort();
    assert_eq!(p, vec![a1, a2, a3]);

    // a capa boa: uma data URL com a imagem
    let d = rpc(&st, "loja.capas.descarregar", json!({ "artigo_id": a1 })).await;
    assert!(d["dados"].as_str().is_some_and(|x| x.starts_with("data:image/png;base64,")), "{d}");
    // o que não é imagem e a origem desconhecida: recusados e registados
    assert!(rpc_err(&st, "loja.capas.descarregar", json!({ "artigo_id": a2 })).await.contains("não é uma imagem"));
    assert!(rpc_err(&st, "loja.capas.descarregar", json!({ "artigo_id": a3 })).await.contains("não descarrega"));
    let r = rpc(&st, "loja.capas.pendentes", Value::Null).await;
    assert_eq!((ids(r.clone()), r["falhadas"].as_i64()), (vec![a1], Some(2)), "as falhadas saem da lista: {r}");

    // guardada a fotografia (o ecrã reduz e chama fotos.guardar), o artigo sai da lista; nunca se substitui
    let png = d["dados"].as_str().unwrap().to_string();
    rpc(&st, "fotos.guardar", json!({ "artigo_id": a1, "miniatura": png, "imagem": png })).await;
    assert!(ids(rpc(&st, "loja.capas.pendentes", Value::Null).await).is_empty());
    // uma capa que não se pôde reduzir no ecrã fica registada
    sqlx::query("DELETE FROM capas_tentadas").execute(&st.pool).await.unwrap();
    rpc(&st, "loja.capas.falhou", json!({ "artigo_id": a2, "erro": "imagem vazia" })).await;
    let e: String = sqlx::query_scalar("SELECT erro FROM capas_tentadas WHERE artigo_id = ?").bind(a2).fetch_one(&st.pool).await.unwrap();
    assert_eq!(e, "imagem vazia");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Os dados dos livros do site nas fichas dos artigos (KANGEST ONE, sinc/fichas.rs): só o que falta à ficha, o ISBN como
/// código de barras (sem repetir o de outro artigo e sem voltar ao site), e o que já veio uma vez não volta.
#[tokio::test]
async fn os_dados_dos_livros_do_site_nas_fichas() {
    use crate::sinc::fichas;
    let (st, pasta) = base_com_admin("dados-dos-livros").await;
    let artigo = |extra: Value| {
        let st = &st;
        async move {
            let mut a = json!({ "taxa_iva_id": 1, "preco1": 100 });
            for (k, v) in extra.as_object().unwrap() {
                a[k] = v.clone();
            }
            rpc(st, "artigos.guardar", a).await["id"].as_i64().unwrap()
        }
    };
    let a1 = artigo(json!({ "descricao": "Patriarcas e Profetas", "referencia": "FIC-001" })).await;
    let a2 = artigo(json!({ "descricao": "O Desejado", "referencia": "FIC-002", "codigo_barras": "5601234567890", "atributos": { "autor": "Outro" } })).await;
    let a3 = artigo(json!({ "descricao": "Sem livro no site", "referencia": "FIC-003" })).await;
    let a4 = artigo(json!({ "descricao": "Outra edição", "referencia": "FIC-004" })).await;
    // no site: o 1 com tudo (as páginas a null), o 2 com outro autor, o 4 com o mesmo ISBN do 1; o 3 não está
    for (id, r, dados) in [
        ("p1", "FIC-001", json!({ "autor": "Ellen G. White", "editora": "CPB", "idioma": "Português", "ano": 2024, "paginas": null, "isbn": "978-85-345-2077-5" })),
        ("p2", "FIC-002", json!({ "autor": "Ellen G. White", "editora": "CPB", "isbn": "9788534525183" })),
        ("p4", "FIC-004", json!({ "isbn": "9788534520775" })),
    ] {
        let mut d = dados;
        d["id"] = json!(id);
        d["referencia"] = json!(r);
        sqlx::query("INSERT INTO loja_produtos (id, titulo, referencia, dados) VALUES (?, ?, ?, ?)")
            .bind(id)
            .bind(r)
            .bind(r)
            .bind(d.to_string())
            .execute(&st.pool)
            .await
            .unwrap();
    }
    let e = rpc(&st, "loja.fichas.estado", Value::Null).await;
    assert_eq!((e["ligado"].as_bool(), e["por_completar"].as_i64(), e["completadas"].as_i64()), (Some(true), Some(3), Some(0)), "o 1, o 2 e o 4: {e}");

    // com o KanGest ligado ao site, o código de barras que veio do site não volta para lá
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-11-25T10:00:00')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();
    sqlx::query("DELETE FROM sinc_catalogo").execute(&st.pool).await.unwrap();
    let f = fichas::completar(&st.pool).await.unwrap();
    assert_eq!((f.fichas, f.dados, f.codigos), (2, 5, 1), "{f:?}");
    let ficha = |id: i64| {
        let pool = st.pool.clone();
        async move {
            let (atr, cod): (Option<String>, Option<String>) =
                sqlx::query_as("SELECT atributos, codigo_barras FROM artigos WHERE id = ?").bind(id).fetch_one(&pool).await.unwrap();
            (atr.map(|t| serde_json::from_str::<Value>(&t).unwrap()).unwrap_or(Value::Null), cod)
        }
    };
    assert_eq!(
        ficha(a1).await,
        (json!({ "autor": "Ellen G. White", "editora": "CPB", "idioma": "Português", "ano": 2024 }), Some("9788534520775".to_string()))
    );
    assert_eq!(ficha(a2).await, (json!({ "autor": "Outro", "editora": "CPB" }), Some("5601234567890".to_string())), "o autor da ficha fica");
    assert_eq!(ficha(a3).await, (Value::Null, None));
    assert_eq!(ficha(a4).await.1, None, "o ISBN do 1 não se repete no 4");
    let fila: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sinc_catalogo WHERE tipo = 'artigo'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(fila, 0, "o ISBN veio do site: não volta para lá");
    let auditadas: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'FICHA_DO_SITE'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(auditadas, 1);
    sqlx::query("DELETE FROM sinc_ligacao").execute(&st.pool).await.unwrap();

    // o autor apagado à mão não volta; e já não há nada a completar
    sqlx::query("UPDATE artigos SET atributos = json_remove(atributos, '$.autor') WHERE id = ?").bind(a1).execute(&st.pool).await.unwrap();
    assert_eq!(fichas::completar(&st.pool).await.unwrap(), fichas::Completadas::default());
    assert_eq!(ficha(a1).await.0.get("autor"), None);
    let e = rpc(&st, "loja.fichas.estado", Value::Null).await;
    assert_eq!((e["por_completar"].as_i64(), e["completadas"].as_i64()), (Some(0), Some(2)), "{e}");

    // desliga-se e liga-se neste computador
    let e = rpc(&st, "loja.fichas.ligar", json!({ "ligado": false })).await;
    assert_eq!(e["ligado"].as_bool(), Some(false));
    assert!(!fichas::ligado(&st.pool).await);
    rpc(&st, "loja.fichas.ligar", json!({ "ligado": true })).await;
    assert!(fichas::ligado(&st.pool).await);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// O sentido contrário dos dados dos livros (sinc/fichas.rs, migração 0076): o que a ficha tem e o produto do site não
/// vai na volta, com a versão; não volta depois de feito a não ser que a ficha mude; os erros e as recusas esperam; e o
/// envio desliga-se neste computador.
#[tokio::test]
async fn os_dados_das_fichas_para_o_site() {
    use crate::sinc::fichas;
    let (st, pasta) = base_com_admin("dados-para-o-site").await;
    let artigo = |extra: Value| {
        let st = &st;
        async move {
            let mut a = json!({ "taxa_iva_id": 1, "preco1": 100 });
            for (k, v) in extra.as_object().unwrap() {
                a[k] = v.clone();
            }
            rpc(st, "artigos.guardar", a).await["id"].as_i64().unwrap()
        }
    };
    let a1 = artigo(json!({ "descricao": "Patriarcas", "referencia": "FIC-101", "codigo_barras": "9788534520775",
                            "atributos": { "autor": "Ellen G. White", "editora": "CPB", "ano": 2020 } }))
    .await;
    let a2 = artigo(json!({ "descricao": "O Desejado", "referencia": "FIC-102", "atributos": { "autor": "Outro" } })).await;
    let a3 = artigo(json!({ "descricao": "Sem produto", "referencia": "FIC-103", "atributos": { "autor": "Alguém" } })).await;
    for (id, r, dados) in [("p1", "FIC-101", json!({ "autor": null, "editora": "Casa", "isbn": "" })), ("p2", "FIC-102", json!({ "autor": "Alguém" }))] {
        let mut d = dados;
        d["id"] = json!(id);
        d["referencia"] = json!(r);
        sqlx::query("INSERT INTO loja_produtos (id, titulo, referencia, dados) VALUES (?, ?, ?, ?)")
            .bind(id)
            .bind(r)
            .bind(r)
            .bind(d.to_string())
            .execute(&st.pool)
            .await
            .unwrap();
    }
    let agora = 1_800_000_000;
    let ids = |t: i64| {
        let pool = st.pool.clone();
        async move { fichas::livros_para_o_site(&pool, t).await.unwrap().iter().map(|l| l.artigo_id).collect::<Vec<_>>() }
    };
    let l = fichas::livros_para_o_site(&st.pool, agora).await.unwrap();
    assert_eq!(l.len(), 1, "só o 1: o 2 já tem autor no site, o 3 não tem produto");
    assert_eq!(l[0].item, json!({ "artigo_id": a1, "referencia": "FIC-101", "autor": "Ellen G. White", "ano": 2020, "isbn": "9788534520775" }));
    let e = rpc(&st, "loja.fichas.estado", Value::Null).await;
    assert_eq!((e["para_o_site"]["ligado"].as_bool(), e["para_o_site"]["por_enviar"].as_i64()), (Some(true), Some(1)), "{e}");

    // um site sem resposta (antigo): erro, e espera antes de ir outra vez
    fichas::concluir_livros(&st.pool, &l, &Value::Null, agora).await.unwrap();
    assert_eq!(ids(agora).await, Vec::<i64>::new());
    assert_eq!(ids(agora + 3 * 3600).await, vec![a1]);
    // feito: não volta, nem muito depois
    fichas::concluir_livros(&st.pool, &l, &json!([{ "artigo_id": a1, "estado": "feito" }]), agora).await.unwrap();
    assert_eq!(ids(agora + 30 * 86400).await, Vec::<i64>::new());
    // a ficha mudou (as páginas): volta, já com elas
    sqlx::query("UPDATE artigos SET atributos = json_set(atributos, '$.paginas', 300) WHERE id = ?").bind(a1).execute(&st.pool).await.unwrap();
    let l = fichas::livros_para_o_site(&st.pool, agora).await.unwrap();
    assert_eq!(l[0].item["paginas"].as_i64(), Some(300));
    // recusado (este KanGest não manda no catálogo): um dia depois
    fichas::concluir_livros(&st.pool, &l, &json!([{ "artigo_id": a1, "estado": "recusado", "erro": "não manda no catálogo" }]), agora).await.unwrap();
    assert_eq!(ids(agora + 3600).await, Vec::<i64>::new());
    assert_eq!(ids(agora + 25 * 3600).await, vec![a1]);
    let e = rpc(&st, "loja.fichas.estado", Value::Null).await;
    assert_eq!((e["para_o_site"]["recusados"].as_i64(), e["para_o_site"]["ultimo_erro"].as_str()), (Some(1), Some("não manda no catálogo")), "{e}");

    // desligado neste computador: nada vai; o outro sentido fica como estava
    let e = rpc(&st, "loja.fichas.ligar", json!({ "para_o_site": false })).await;
    assert_eq!((e["para_o_site"]["ligado"].as_bool(), e["ligado"].as_bool()), (Some(false), Some(true)), "{e}");
    assert_eq!(ids(agora + 25 * 3600).await, Vec::<i64>::new());
    rpc(&st, "loja.fichas.ligar", json!({ "para_o_site": true })).await;
    assert_eq!(ids(agora + 25 * 3600).await, vec![a1]);
    let _ = (a2, a3);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// As promoções dos artigos no site (sinc/promocoes.rs, migração 0077): só vai a promoção que mudou (ou o PVP); sem
/// promoção só vai depois de ter ido uma, para a retirar; as do painel e as recusas esperam um dia; e desliga-se.
#[tokio::test]
async fn as_promocoes_dos_artigos_para_o_site() {
    use crate::sinc::promocoes;
    let (st, pasta) = base_com_admin("promocoes-para-o-site").await;
    let artigo = |r: &'static str| {
        let st = &st;
        async move { rpc(st, "artigos.guardar", json!({ "descricao": format!("Livro {r}"), "referencia": r, "taxa_iva_id": 1, "preco1": 1000 })).await["id"].as_i64().unwrap() }
    };
    let (a1, a2, a3) = (artigo("PRO-001").await, artigo("PRO-002").await, artigo("PRO-003").await);
    for r in ["PRO-001", "PRO-002"] {
        sqlx::query("INSERT INTO loja_produtos (id, titulo, referencia, dados) VALUES (?, ?, ?, '{}')").bind(r).bind(r).bind(r).execute(&st.pool).await.unwrap();
    }
    // o 1 com promoção até ao fim do ano; o 2 sem nenhuma; o 3 com promoção mas sem produto no site
    sqlx::query("UPDATE artigos SET promo_desconto = 10, promo_inicio = '2026-01-01', promo_fim = '2099-12-31' WHERE id IN (?, ?)")
        .bind(a1)
        .bind(a3)
        .execute(&st.pool)
        .await
        .unwrap();
    let agora = 1_800_000_000;
    let ids = |t: i64| {
        let pool = st.pool.clone();
        async move { promocoes::para_o_site(&pool, t).await.unwrap().iter().map(|p| p.artigo_id).collect::<Vec<_>>() }
    };
    let l = promocoes::para_o_site(&st.pool, agora).await.unwrap();
    assert_eq!(l.len(), 1, "só o 1: o 2 não tem promoção, o 3 não está no site");
    assert_eq!((l[0].artigo_id, l[0].item["desconto"].as_f64(), l[0].item["fim"].as_str(), l[0].item["referencia"].as_str()), (a1, Some(10.0), Some("2099-12-31"), Some("PRO-001")));
    assert!(l[0].item["preco1_iva"].as_i64().unwrap_or(0) >= 1000, "o PVP com IVA: {}", l[0].item);
    let e = rpc(&st, "loja.promocoes.estado", Value::Null).await;
    assert_eq!((e["ligado"].as_bool(), e["por_enviar"].as_i64()), (Some(true), Some(1)), "{e}");

    // sem resposta: erro, e espera; feita: não volta
    promocoes::concluir(&st.pool, &l, &Value::Null, agora).await.unwrap();
    assert_eq!(ids(agora).await, Vec::<i64>::new());
    assert_eq!(ids(agora + 3 * 3600).await, vec![a1]);
    promocoes::concluir(&st.pool, &l, &json!([{ "artigo_id": a1, "estado": "feita" }]), agora).await.unwrap();
    assert_eq!(ids(agora + 30 * 86400).await, Vec::<i64>::new());
    let e = rpc(&st, "loja.promocoes.estado", Value::Null).await;
    assert_eq!(e["no_site"].as_i64(), Some(1), "{e}");

    // o PVP mudou: a promoção volta a ir, com o preço novo
    rpc(&st, "artigos.guardar", json!({ "id": a1, "descricao": "Livro PRO-001", "referencia": "PRO-001", "taxa_iva_id": 1, "preco1": 2000 })).await;
    let l = promocoes::para_o_site(&st.pool, agora).await.unwrap();
    assert_eq!(l.iter().map(|p| p.artigo_id).collect::<Vec<_>>(), vec![a1]);
    // a promoção saiu do KanGest: vai «sem promoção», para o site a retirar
    sqlx::query("UPDATE artigos SET promo_desconto = 0 WHERE id = ?").bind(a1).execute(&st.pool).await.unwrap();
    let l = promocoes::para_o_site(&st.pool, agora).await.unwrap();
    assert_eq!(l[0].item["desconto"].as_f64(), Some(0.0));
    promocoes::concluir(&st.pool, &l, &json!([{ "artigo_id": a1, "estado": "retirada" }]), agora).await.unwrap();
    assert_eq!(ids(agora + 30 * 86400).await, Vec::<i64>::new());

    // o painel tem uma promoção: espera um dia
    sqlx::query("UPDATE artigos SET promo_desconto = 15, promo_inicio = NULL, promo_fim = NULL WHERE id = ?").bind(a1).execute(&st.pool).await.unwrap();
    let l = promocoes::para_o_site(&st.pool, agora).await.unwrap();
    promocoes::concluir(&st.pool, &l, &json!([{ "artigo_id": a1, "estado": "tem_promocao", "erro": "do painel" }]), agora).await.unwrap();
    assert_eq!(ids(agora + 3600).await, Vec::<i64>::new());
    assert_eq!(ids(agora + 25 * 3600).await, vec![a1]);
    let e = rpc(&st, "loja.promocoes.estado", Value::Null).await;
    assert_eq!(e["do_painel"].as_i64(), Some(1), "{e}");

    // desligado neste computador: nada vai
    let e = rpc(&st, "loja.promocoes.ligar", json!({ "ligado": false })).await;
    assert_eq!(e["ligado"].as_bool(), Some(false));
    assert_eq!(ids(agora + 25 * 3600).await, Vec::<i64>::new());
    rpc(&st, "loja.promocoes.ligar", json!({ "ligado": true })).await;
    assert_eq!(ids(agora + 25 * 3600).await, vec![a1]);
    let _ = (a2, a3);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// As famílias do KanGest e os géneros do site (sinc/fichas.rs, migração 0078): a ligação pelo nome ou à mão; o artigo na
/// «Geral» recebe a família do género do produto (uma vez só); o produto em «Catálogo Geral» recebe o género da família.
#[tokio::test]
async fn as_familias_e_os_generos_do_site() {
    use crate::sinc::fichas;
    let (st, pasta) = base_com_admin("familias-e-generos").await;
    let familia = |d: &'static str| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, i64>("INSERT INTO familias (descricao) VALUES (?) RETURNING id").bind(d).fetch_one(&pool).await.unwrap() }
    };
    let (fe, literatura) = (familia("FÉ E DOUTRINA").await, familia("Literatura").await);
    let geral: i64 = sqlx::query_scalar("SELECT id FROM familias WHERE descricao = 'Geral'").fetch_one(&st.pool).await.unwrap();
    let artigo = |r: &'static str, f: i64| {
        let st = &st;
        async move { rpc(st, "artigos.guardar", json!({ "descricao": format!("Livro {r}"), "referencia": r, "taxa_iva_id": 1, "preco1": 100, "familia_id": f })).await["id"].as_i64().unwrap() }
    };
    let (a1, a2, a3) = (artigo("FAM-001", geral).await, artigo("FAM-002", literatura).await, artigo("FAM-003", geral).await);
    for (r, genero) in [("FAM-001", "Fé & Doutrina"), ("FAM-002", "Catálogo Geral"), ("FAM-003", "Bíblias"), ("OUTRO", "Família & Relacionamentos")] {
        sqlx::query("INSERT INTO loja_produtos (id, titulo, referencia, dados) VALUES (?, ?, ?, ?)")
            .bind(r)
            .bind(r)
            .bind(r)
            .bind(json!({ "id": r, "referencia": r, "genero": genero }).to_string())
            .execute(&st.pool)
            .await
            .unwrap();
    }
    // pelo nome: «FÉ E DOUTRINA» liga-se a «Fé & Doutrina»; a «Literatura» liga-se à mão
    let e = rpc(&st, "loja.fichas.ligar_genero", json!({ "familia_id": literatura, "genero": "Família & Relacionamentos" })).await;
    let de = |e: &Value, f: i64| e["familias"].as_array().unwrap().iter().find(|x| x["id"].as_i64() == Some(f)).cloned().unwrap();
    assert_eq!((de(&e, fe)["genero"].as_str(), de(&e, fe)["a_mao"].as_bool()), (Some("Fé & Doutrina"), Some(false)), "{e}");
    assert_eq!((de(&e, literatura)["genero"].as_str(), de(&e, literatura)["a_mao"].as_bool()), (Some("Família & Relacionamentos"), Some(true)));
    assert_eq!(de(&e, geral)["geral"].as_bool(), Some(true));

    // o artigo na «Geral» com o produto em «Fé & Doutrina» passa à família ligada; o do género sem família fica
    let f = fichas::completar(&st.pool).await.unwrap();
    assert_eq!(f.familias, 1, "{f:?}");
    let familia_de = |id: i64| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, Option<i64>>("SELECT familia_id FROM artigos WHERE id = ?").bind(id).fetch_one(&pool).await.unwrap() }
    };
    assert_eq!((familia_de(a1).await, familia_de(a3).await), (Some(fe), Some(geral)));
    // posto de volta na «Geral» à mão, fica lá
    sqlx::query("UPDATE artigos SET familia_id = ? WHERE id = ?").bind(geral).bind(a1).execute(&st.pool).await.unwrap();
    assert_eq!(fichas::completar(&st.pool).await.unwrap().familias, 0);
    assert_eq!(familia_de(a1).await, Some(geral));

    // o produto em «Catálogo Geral» recebe o género da família do artigo
    let l = fichas::livros_para_o_site(&st.pool, 1_800_000_000).await.unwrap();
    assert_eq!(l.iter().map(|x| (x.artigo_id, x.item["genero"].as_str().map(str::to_string))).collect::<Vec<_>>(), vec![(a2, Some("Família & Relacionamentos".to_string()))]);

    // «não ligar» desfaz a ligação pelo nome; null volta a ela
    let e = rpc(&st, "loja.fichas.ligar_genero", json!({ "familia_id": fe, "genero": "" })).await;
    assert!(de(&e, fe)["genero"].is_null(), "{e}");
    let e = rpc(&st, "loja.fichas.ligar_genero", json!({ "familia_id": fe, "genero": null })).await;
    assert_eq!(de(&e, fe)["genero"].as_str(), Some("Fé & Doutrina"));
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// As fichas para a base central (sinc/registos.rs, migração 0079): os gatilhos marcam a ficha que muda, a volta leva o
/// estado de agora (nunca as senhas), o que o site aceitou sai da fila e o que recusou espera.
#[tokio::test]
async fn as_fichas_para_a_base_central() {
    use crate::sinc::registos;
    let (st, pasta) = base_com_admin("fichas-base-central").await;
    let artigo = rpc(&st, "artigos.guardar", json!({ "descricao": "Livro REG-1", "referencia": "REG-1", "taxa_iva_id": 1, "preco1": 100 })).await["id"].as_i64().unwrap();
    let entidade: i64 = sqlx::query_scalar("INSERT INTO entidades (tipo, nome, nif, telefone) VALUES ('C', 'Igreja Central', '5000123456', '923000000') RETURNING id")
        .fetch_one(&st.pool)
        .await
        .unwrap();
    // sem ligação ao site, nada vai para a fila
    let fila = |pool: sqlx::SqlitePool| async move { sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM sinc_registos").fetch_one(&pool).await.unwrap() };
    assert_eq!(fila(st.pool.clone()).await, 0);
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-11-25T10:00:00')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();
    // com a ligação, a ficha que muda entra pelo gatilho; ao ligar, entram todas
    sqlx::query("UPDATE entidades SET telefone = '924000000' WHERE id = ?").bind(entidade).execute(&st.pool).await.unwrap();
    // o `mudou` só tem de existir e subir: o gatilho de `alterado_em` (0025) muda a ficha outra vez dentro do mesmo UPDATE,
    // e a marca conta as duas
    let marcada: Option<i64> = sqlx::query_scalar("SELECT mudou FROM sinc_registos WHERE tipo = 'entidade' AND chave = ?").bind(entidade).fetch_optional(&st.pool).await.unwrap();
    assert!(marcada.is_some_and(|m| m >= 1), "{marcada:?}");
    registos::enfileirar_tudo(&st.pool).await.unwrap();
    let agora = 1_800_000_000;
    let (pendentes, itens) = registos::devidos(&st.pool, agora, registos::LOTE).await.unwrap();
    let de = |tipo: &str, chave: i64| itens.iter().find(|i| i["registo"] == tipo && i["chave"] == chave).cloned().unwrap();
    assert_eq!(de("entidade", entidade)["dados"]["telefone"], "924000000");
    assert_eq!(de("artigo", artigo)["dados"]["referencia"], "REG-1");
    let utilizador = itens.iter().find(|i| i["registo"] == "utilizador").unwrap();
    for proibido in ["senha_hash", "pin_hash", "totp_segredo", "totp_recuperacao"] {
        assert!(utilizador["dados"].get(proibido).is_none(), "{proibido} não pode seguir: {utilizador}");
    }
    assert!(!itens.iter().any(|i| i["registo"] == "entidade" && i["chave"] == 1), "o Consumidor Final não segue");

    // o site aceitou tudo menos o artigo: este espera, o resto sai
    registos::concluir(&st.pool, &pendentes, &json!({ "recebidos": pendentes.len() - 1, "erros": [{ "registo": "artigo", "chave": artigo, "erro": "recusado" }] }), agora)
        .await
        .unwrap();
    let restam: Vec<(String, i64, String)> = sqlx::query_as("SELECT tipo, chave, erro FROM sinc_registos").fetch_all(&st.pool).await.unwrap();
    assert_eq!(restam, vec![("artigo".to_string(), artigo, "recusado".to_string())]);
    assert!(registos::devidos(&st.pool, agora, registos::LOTE).await.unwrap().0.is_empty(), "espera antes de ir outra vez");
    // um site antigo (sem resposta às fichas): conta como erro e espera
    let (p2, _) = registos::devidos(&st.pool, agora + 3600, registos::LOTE).await.unwrap();
    registos::concluir(&st.pool, &p2, &Value::Null, agora + 3600).await.unwrap();
    assert_eq!(fila(st.pool.clone()).await, 1);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Tudo na base central (pedido do dono a 27/11; migração 0080): o histórico importado do KIGEST segue (marcado), e as
/// configurações seguem numa fotografia sem segredos, só quando mudam.
#[tokio::test]
async fn o_historico_importado_e_as_configuracoes_para_a_base_central() {
    use crate::sinc::configuracoes;
    let (st, pasta) = base_com_admin("tudo-na-base-central").await;
    let admin: i64 = sqlx::query_scalar("SELECT id FROM utilizadores ORDER BY id LIMIT 1").fetch_one(&st.pool).await.unwrap();
    let importado = |numero: i64| {
        let pool = st.pool.clone();
        async move {
            sqlx::query_scalar::<_, i64>(
                "INSERT INTO documentos (tipo_codigo, serie, numero, numero_doc, data_emissao, data_hora, entidade_nome, entidade_nif, utilizador_id,
                    estado, total_bruto, total_liquido, total_iva, total, valor_entregue, importado, origem)
                 VALUES ('FR', 'K', ?1, 'FR K/' || ?1, '2025-03-10', '2025-03-10T10:00:00', 'Consumidor Final', '999999999', ?2,
                    'N', 1000, 1000, 140, 1140, 1140, 1, 'I') RETURNING id",
            )
            .bind(numero)
            .bind(admin)
            .fetch_one(&pool)
            .await
            .unwrap()
        }
    };
    // antes de ligar: o histórico do KIGEST já está no computador
    let antigo = importado(1).await;
    sqlx::query("INSERT OR REPLACE INTO config (chave, valor) VALUES ('email.senha', 'segredo-que-nao-sai'), ('vendas.precos_com_iva', '1')")
        .execute(&st.pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-11-25T10:00:00')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();
    // ao ligar, o histórico importado entra na fila, e o que se importar depois também (pelo gatilho)
    assert!(crate::sinc::enfileirar_tudo(&st.pool).await.unwrap() >= 1);
    let novo = importado(2).await;
    for id in [antigo, novo] {
        let n: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sinc_saida WHERE documento_id = ? AND operacao = 'emitido'").bind(id).fetch_one(&st.pool).await.unwrap();
        assert_eq!(n, 1, "o documento importado {id} na fila uma vez");
    }
    // com o que o site precisa para o mostrar como o KanGest o imprime (o tipo, o que se pagou, o certificado do KIGEST)
    sqlx::query("INSERT INTO documento_pagamentos (documento_id, modo_codigo, valor) VALUES (?, 'NU', 1140)").bind(antigo).execute(&st.pool).await.unwrap();
    sqlx::query("INSERT OR REPLACE INTO config (chave, valor) VALUES ('agt.certificado_anterior', '123/AGT/2019')").execute(&st.pool).await.unwrap();
    let item = crate::sinc::item_do_documento(&st.pool, antigo).await.unwrap().unwrap();
    assert_eq!(item["documento"]["importado"], 1, "{item}");
    assert_eq!(item["impressao"]["tipo_desc"], "Factura/Recibo", "{item}");
    assert_eq!(item["impressao"]["classe"], "VENDA");
    assert_eq!(item["impressao"]["pagamentos"][0]["descricao"], "Numerário");
    assert_eq!(item["impressao"]["pagamentos"][0]["valor"], 1140);
    assert_eq!(item["impressao"]["certificado"], "123/AGT/2019");
    assert!(item["impressao"].get("entidade_nome").is_none(), "o cliente não vai na impressão: {}", item["impressao"]);

    // as configurações: a primeira fotografia segue, sem os segredos e sem o que muda sozinho
    sqlx::query("INSERT OR IGNORE INTO series (tipo_codigo, serie, ultimo_numero, ultimo_hash) VALUES ('FR', 'CFG', 7, 'h7')").execute(&st.pool).await.unwrap();
    let agora = 1_800_000_000;
    let (resumo, f) = configuracoes::para_enviar(&st.pool, agora).await.unwrap().expect("a primeira fotografia");
    assert_eq!(f["config"]["vendas.precos_com_iva"], "1");
    assert!(f["config"].get("email.senha").is_none(), "a senha do email não sai: {}", f["config"]);
    assert!(!f.to_string().contains("segredo-que-nao-sai"));
    assert!(f["tabelas"]["series"].as_array().unwrap().iter().all(|x| x.get("ultimo_numero").is_none() && x.get("ultimo_hash").is_none()));
    assert!(f["tabelas"]["taxas_iva"].as_array().is_some_and(|l| !l.is_empty()));
    // guardada no site: não volta a seguir até mudar
    configuracoes::concluir(&st.pool, &resumo, &json!({ "guardadas": true }), agora).await.unwrap();
    assert!(configuracoes::para_enviar(&st.pool, agora).await.unwrap().is_none());
    // uma venda nova muda o último número da série, mas não a fotografia
    sqlx::query("UPDATE series SET ultimo_numero = ultimo_numero + 1, ultimo_hash = 'h8', data_ultimo = '2026-11-27' WHERE serie = 'CFG'")
        .execute(&st.pool)
        .await
        .unwrap();
    assert!(configuracoes::para_enviar(&st.pool, agora).await.unwrap().is_none(), "o último número das séries não conta");
    // mudou uma configuração: segue outra vez; o site recusou: espera
    sqlx::query("UPDATE config SET valor = '0' WHERE chave = 'vendas.precos_com_iva'").execute(&st.pool).await.unwrap();
    let (r2, _) = configuracoes::para_enviar(&st.pool, agora).await.unwrap().expect("a fotografia mudou");
    assert_ne!(r2, resumo);
    configuracoes::concluir(&st.pool, &r2, &Value::Null, agora).await.unwrap();
    assert!(configuracoes::para_enviar(&st.pool, agora).await.unwrap().is_none(), "espera depois do erro");
    assert!(configuracoes::para_enviar(&st.pool, agora + 3600).await.unwrap().is_some());
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// O sentido contrário das capas (KANGEST ONE, integração total; sinc/capas.rs, migração 0074): a fotografia de um
/// artigo segue para o produto do site sem capa, uma por volta, e não volta a seguir depois de o site responder, a não ser
/// que a fotografia mude. Os erros esperam, e o envio desliga-se neste computador.
#[tokio::test]
async fn as_fotos_dos_artigos_para_o_site() {
    use crate::sinc::capas;
    let (st, pasta) = base_com_admin("fotos-para-o-site").await;
    let artigo = |r: &'static str| {
        let st = &st;
        async move { rpc(st, "artigos.guardar", json!({ "descricao": format!("Livro {r}"), "referencia": r, "taxa_iva_id": 1, "preco1": 100 })).await["id"].as_i64().unwrap() }
    };
    let (a1, a2, a3) = (artigo("FOT-001").await, artigo("FOT-002").await, artigo("FOT-003").await);
    // no site: o produto do 1 e o do 3 sem capa, o do 2 com capa
    for (id, r, capa) in [("p1", "FOT-001", ""), ("p2", "FOT-002", "https://site.exemplo/capa.png"), ("p3", "FOT-003", "")] {
        sqlx::query("INSERT INTO loja_produtos (id, titulo, referencia, dados) VALUES (?, ?, ?, ?)")
            .bind(id)
            .bind(format!("Livro {r}"))
            .bind(r)
            .bind(json!({ "id": id, "referencia": r, "capa": capa }).to_string())
            .execute(&st.pool)
            .await
            .unwrap();
    }
    // com fotografia: o 1 e o 2 (o 3 não tem)
    let png = "data:image/png;base64,iVBORw0KGgo=";
    for a in [a1, a2] {
        rpc(&st, "fotos.guardar", json!({ "artigo_id": a, "miniatura": png, "imagem": png })).await;
    }
    let agora = 1_800_000_000;
    let proxima = |t: i64| {
        let pool = st.pool.clone();
        async move { capas::para_o_site(&pool, t).await.unwrap().map(|f| f.artigo_id) }
    };
    let f = capas::para_o_site(&st.pool, agora).await.unwrap().expect("a fotografia do artigo 1");
    assert_eq!((f.artigo_id, f.item["referencia"].as_str(), f.item["imagem"].as_str()), (a1, Some("FOT-001"), Some(png)));
    let e = rpc(&st, "loja.capas.envio", Value::Null).await;
    assert_eq!((e["ligado"].as_bool(), e["por_enviar"].as_i64()), (Some(true), Some(1)), "só o artigo 1: {e}");

    // um site sem resposta para a fotografia (antigo): erro, e espera antes de a mandar outra vez
    capas::concluir_envio(&st.pool, &f, &Value::Null, agora).await.unwrap();
    assert_eq!(proxima(agora).await, None);
    assert_eq!(proxima(agora + 3 * 3600).await, Some(a1), "passada a espera, volta");
    // posta: não volta a seguir, nem muito depois
    capas::concluir_envio(&st.pool, &f, &json!([{ "artigo_id": a1, "estado": "posta", "produto": "p1" }]), agora).await.unwrap();
    assert_eq!(proxima(agora + 30 * 86400).await, None);
    let e = rpc(&st, "loja.capas.envio", Value::Null).await;
    assert_eq!((e["postas"].as_i64(), e["por_enviar"].as_i64()), (Some(1), Some(0)), "{e}");

    // uma fotografia nova do mesmo artigo (outra versão) volta a seguir
    sqlx::query("UPDATE artigo_fotos SET alterado_em = '2099-01-01T00:00:00.000' WHERE artigo_id = ?").bind(a1).execute(&st.pool).await.unwrap();
    assert_eq!(proxima(agora).await, Some(a1));
    // recusada (este KanGest não manda no catálogo): tenta outra vez um dia depois
    let f = capas::para_o_site(&st.pool, agora).await.unwrap().unwrap();
    capas::concluir_envio(&st.pool, &f, &json!([{ "artigo_id": a1, "estado": "recusada", "erro": "não manda no catálogo" }]), agora).await.unwrap();
    assert_eq!(proxima(agora + 3600).await, None);
    assert_eq!(proxima(agora + 25 * 3600).await, Some(a1));
    let e = rpc(&st, "loja.capas.envio", Value::Null).await;
    assert_eq!((e["recusadas"].as_i64(), e["ultimo_erro"].as_str()), (Some(1), Some("não manda no catálogo")), "{e}");

    // desligado neste computador: nenhuma; ligado outra vez, volta
    let e = rpc(&st, "loja.capas.envio_ligar", json!({ "ligado": false })).await;
    assert_eq!(e["ligado"].as_bool(), Some(false));
    assert_eq!(proxima(agora + 25 * 3600).await, None);
    rpc(&st, "loja.capas.envio_ligar", json!({ "ligado": true })).await;
    assert_eq!(proxima(agora + 25 * 3600).await, Some(a1));
    // uma fotografia grande demais para o pedido fica de fora
    let grande = format!("data:image/png;base64,{}", "A".repeat(capas::MAX_DATA_URL as usize));
    sqlx::query("UPDATE artigo_fotos SET imagem = ? WHERE artigo_id = ?").bind(grande).bind(a1).execute(&st.pool).await.unwrap();
    assert_eq!(proxima(agora + 25 * 3600).await, None);
    let _ = (a2, a3);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// O prefixo das séries que o site dá (sinc/series.rs): os postos sem prefixo passam a usá-lo sozinhos, com a
/// auditoria; um posto com outro prefixo (o «N» do KIGEST) só muda com «Usar o prefixo do site»; e a série automática
/// nova sai com ele.
#[tokio::test]
async fn o_prefixo_das_series_vem_do_site_sem_colisoes() {
    let (st, pasta) = base_com_admin("series-da-rede").await;
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-11-28T10:00:00')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();
    let segundo: i64 = sqlx::query_scalar("INSERT INTO postos (descricao, armazem_id, serie_prefixo) VALUES ('Caixa 2', 1, 'N') RETURNING id").fetch_one(&st.pool).await.unwrap();
    sqlx::query("UPDATE postos SET serie_prefixo = '' WHERE id = 1").execute(&st.pool).await.unwrap();
    // um prefixo estragado não faz nada
    assert_eq!(crate::sinc::series::aplicar(&st, &json!({ "serie_prefixo": "hu a" })).await.unwrap(), 0);
    // o do site: o posto sem prefixo passa a usá-lo; o do «N» fica, com o aviso
    assert_eq!(crate::sinc::series::aplicar(&st, &json!({ "serie_prefixo": "HUA" })).await.unwrap(), 1);
    let prefixo = |id: i64| {
        let pool = st.pool.clone();
        async move { sqlx::query_scalar::<_, String>("SELECT serie_prefixo FROM postos WHERE id = ?").bind(id).fetch_one(&pool).await.unwrap() }
    };
    assert_eq!(prefixo(1).await, "HUA");
    assert_eq!(prefixo(segundo).await, "N");
    let e = rpc(&st, "sinc.series", Value::Null).await;
    assert_eq!(e["site"], "HUA", "{e}");
    assert_eq!(e["diferentes"], 1, "{e}");
    let auditoria: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'SERIE_PREFIXO'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(auditoria, 1);
    // o posto desta máquina já usa o prefixo novo nas séries automáticas (documentos.rs, `escolher_serie`)
    assert_eq!(st.posto().serie_prefixo, "HUA");
    // «Usar o prefixo do site»: todos os postos
    let r = rpc(&st, "sinc.series.usar_do_site", Value::Null).await;
    assert_eq!(r["mudados"], 1, "{r}");
    assert_eq!(prefixo(segundo).await, "HUA");
    assert_eq!(rpc(&st, "sinc.series", Value::Null).await["diferentes"], 0);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Um KanGest novo traz as configurações de outra loja (sinc/modelo.rs): pede-as sozinho enquanto não tem documentos;
/// só entra o que falta (nada se muda nem se apaga), sem as opções de cada loja; fica na auditoria; e não se pede outra
/// vez sozinho.
#[tokio::test]
async fn um_kangest_novo_traz_as_configuracoes_de_outra_loja() {
    use crate::sinc::modelo;
    let (st, pasta) = base_com_admin("modelo-de-outra-loja").await;
    assert!(!modelo::deve_pedir(&st).await.unwrap(), "sem ligação, não se pede");
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-11-28T10:00:00')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();
    assert!(modelo::deve_pedir(&st).await.unwrap(), "um KanGest sem documentos pede-as sozinho");
    let nu: String = sqlx::query_scalar("SELECT descricao FROM modos_pagamento WHERE codigo = 'NU'").fetch_one(&st.pool).await.unwrap();
    let dados = json!({
        "config": { "vendas.modelo_teste": "1", "fe.ativo": "1", "email.servidor": "smtp.outra.ao", "logo.grande": "(ficheiro com 900000 bytes)" },
        "tabelas": {
            "modos_pagamento": [{ "codigo": "NU", "descricao": "Outro nome", "ativo": 1, "ordem": 0 }, { "codigo": "XP", "descricao": "Express", "ativo": 1, "ordem": 9 }],
            "taxas_iva": [{ "id": 77, "codigo": "ESP", "descricao": "Especial", "percentagem": 5.0, "ativo": 1 }],
            "familias": [{ "id": 50, "descricao": "Bíblias de Estudo" }],
            "subfamilias": [{ "id": 51, "familia_id": 50, "descricao": "Capa dura" }],
            "unidades": [{ "id": 3, "descricao": "Caixa de 12", "abreviatura": "CX12" }],
        },
    });
    let r = modelo::concluir(&st, &json!({ "posto": "Huambo", "dados": dados })).await.unwrap();
    assert_eq!(r["modos_pagamento"], 1, "{r}");
    assert_eq!(r["taxas_iva"], 1, "{r}");
    assert_eq!(r["familias"], 1, "{r}");
    assert_eq!(r["subfamilias"], 1, "{r}");
    assert_eq!(r["unidades"], 1, "{r}");
    assert_eq!(r["config"], 1, "só a opção que não é de cada loja: {r}");
    // o que já estava não mudou
    let nu_depois: String = sqlx::query_scalar("SELECT descricao FROM modos_pagamento WHERE codigo = 'NU'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(nu_depois, nu);
    let fe: Option<String> = sqlx::query_scalar("SELECT valor FROM config WHERE chave = 'email.servidor'").fetch_optional(&st.pool).await.unwrap();
    assert!(fe.is_none(), "o email é de cada loja");
    let sub: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM subfamilias s JOIN familias f ON f.id = s.familia_id WHERE f.descricao = 'Bíblias de Estudo' AND s.descricao = 'Capa dura'")
        .fetch_one(&st.pool)
        .await
        .unwrap();
    assert_eq!(sub, 1, "a subfamília ficou na família certa daqui");
    let auditoria: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'CONFIG_MODELO'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(auditoria, 1);
    // outra vez: nada entra, e já não se pede sozinho
    let r2 = modelo::aplicar(&st, &dados).await.unwrap();
    assert!(r2.as_object().unwrap().values().all(|v| v == 0), "{r2}");
    assert!(!modelo::deve_pedir(&st).await.unwrap());
    let e = rpc(&st, "sinc.modelo", Value::Null).await;
    assert_eq!(e["origem"], "Huambo", "{e}");
    // sem modelo no site: guarda porquê
    sqlx::query("UPDATE sinc_ligacao SET modelo_pedido = 1 WHERE id = 1").execute(&st.pool).await.unwrap();
    let r3 = modelo::concluir(&st, &json!({ "erro": "Nenhum outro posto está escolhido como modelo." })).await.unwrap();
    assert!(r3["erro"].as_str().unwrap().contains("modelo"));
    assert!(!modelo::deve_pedir(&st).await.unwrap());
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Um KanGest novo traz os dados da livraria da base central (sinc/arranque.rs): pede-os sozinho, uma página de cada
/// vez; os artigos com as famílias e as unidades que faltam e o stock da mesma loja como saldo inicial; as entidades com
/// os dados pessoais; só entra o que falta; e acaba na auditoria, sem pedir outra vez sozinho.
#[tokio::test]
async fn um_kangest_novo_traz_os_dados_da_livraria() {
    use crate::sinc::arranque;
    let (st, pasta) = base_com_admin("arranque-da-livraria").await;
    assert!(arranque::proximo_pedido(&st).await.unwrap().is_none(), "sem ligação, não se pede");
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-12-01T10:00:00')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();
    assert!(arranque::devido(&st).await.unwrap());
    let p1 = arranque::proximo_pedido(&st).await.unwrap().expect("um KanGest sem documentos pede-os sozinho");
    assert_eq!(p1, json!({ "tipo": "artigo", "depois": 0, "origem": null }));
    let origem = "3b1e9a56-fc4a-4572-9590-5e9347a1f0cf";
    let artigo = |chave: i64, referencia: &str, extra: Value| {
        let mut d = json!({
            "referencia": referencia, "descricao": format!("Livro {referencia}"), "tipo": "P", "familia": "Bíblias", "subfamilia": "Capa dura",
            "unidade": "UN", "taxa_iva": 14, "custo": 80000, "preco1": 100000, "controla_stock": 1, "ativo": 1, "stock_total": 12,
        });
        for (k, v) in extra.as_object().unwrap() {
            d[k] = v.clone();
        }
        json!({ "chave": chave, "dados": d })
    };
    let pagina = json!({
        "tipo": "artigo", "origem": "Loja do Huambo", "origem_id": origem, "mesma_loja": true, "seguinte": 3,
        "itens": [
            artigo(1, "L001", json!({})),
            artigo(2, "L002", json!({ "taxa_iva": 99, "stock_total": 4 })),
            artigo(3, "L001", json!({ "descricao": "Repetido" })),
        ],
    });
    assert!(arranque::concluir(&st, &p1, &pagina).await.unwrap(), "há mais páginas");
    let (id, pvp1, familia, unidade): (i64, Option<i64>, String, String) = sqlx::query_as(
        "SELECT a.id, a.pvp1, f.descricao, u.abreviatura FROM artigos a JOIN familias f ON f.id = a.familia_id JOIN unidades u ON u.id = a.unidade_id
          WHERE a.referencia = 'L001'",
    )
    .fetch_one(&st.pool)
    .await
    .unwrap();
    assert_eq!((pvp1, familia.as_str(), unidade.as_str()), (Some(114000), "Bíblias", "UN"));
    let stock: f64 = sqlx::query_scalar("SELECT quantidade FROM stock WHERE artigo_id = ?").bind(id).fetch_one(&st.pool).await.unwrap();
    assert_eq!(stock, 12.0, "o stock da mesma loja entra como saldo inicial");
    let mov: String = sqlx::query_scalar("SELECT descricao FROM movimentos_stock WHERE artigo_id = ?").bind(id).fetch_one(&st.pool).await.unwrap();
    assert!(mov.starts_with("Saldo inicial da livraria"), "{mov}");
    let sem_taxa: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM artigos WHERE referencia = 'L002'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(sem_taxa, 0, "uma taxa que este KanGest não tem fica para depois");
    let p2 = arranque::proximo_pedido(&st).await.unwrap().unwrap();
    assert_eq!(p2["depois"], 3, "{p2}");
    assert_eq!(p2["origem"], origem, "a origem mantém-se");
    // a última página dos artigos (um artigo sem stock)
    let fim = json!({ "tipo": "artigo", "origem": "Loja do Huambo", "origem_id": origem, "mesma_loja": true, "seguinte": null, "itens": [artigo(4, "L004", json!({ "stock_total": 0 }))] });
    assert!(arranque::concluir(&st, &p2, &fim).await.unwrap(), "faltam as entidades");
    // as entidades: uma com NIF, outra sem, e uma repetida pelo NIF
    let p3 = arranque::proximo_pedido(&st).await.unwrap().unwrap();
    assert_eq!(p3["tipo"], "entidade");
    let entidades = json!({
        "tipo": "entidade", "origem": "Loja do Huambo", "origem_id": origem, "mesma_loja": true, "seguinte": null,
        "itens": [
            { "chave": 2, "dados": { "tipo": "C", "nome": "Igreja Central do Huambo", "nif": "5000123456", "telefone": "923000000", "limite_credito": 5000000 } },
            { "chave": 3, "dados": { "tipo": "F", "nome": "Publicadora Servir", "nif": "999999999" } },
            { "chave": 4, "dados": { "tipo": "C", "nome": "Outro nome, o mesmo NIF", "nif": "5000123456" } },
        ],
    });
    assert!(!arranque::concluir(&st, &p3, &entidades).await.unwrap(), "acabou");
    let (tel, limite): (Option<String>, i64) =
        sqlx::query_as("SELECT telefone, limite_credito FROM entidades WHERE nif = '5000123456'").fetch_one(&st.pool).await.unwrap();
    assert_eq!((tel.as_deref(), limite), (Some("923000000"), 5000000));
    let livraria: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM entidades WHERE id_origem LIKE 'livraria:%'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(livraria, 2, "a repetida pelo NIF não entrou");
    let auditoria: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM auditoria WHERE acao = 'ARRANQUE_LIVRARIA'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(auditoria, 1);
    assert!(arranque::proximo_pedido(&st).await.unwrap().is_none(), "não se pede outra vez sozinho");
    assert!(!arranque::devido(&st).await.unwrap());
    let e = rpc(&st, "sinc.arranque", Value::Null).await;
    assert_eq!(e["resultado"]["origem"], "Loja do Huambo", "{e}");
    assert_eq!(e["tipos"][0]["novos"], 2, "{e}");
    assert_eq!(e["tipos"][0]["com_stock"], 1, "{e}");
    // outra vez (como «Trazer os dados da livraria»): nada se repete
    sqlx::query("UPDATE sinc_ligacao SET arranque_pedido = 1 WHERE id = 1").execute(&st.pool).await.unwrap();
    sqlx::query("UPDATE sinc_arranque SET depois = 0, feito_em = NULL, novos = 0, existentes = 0, com_stock = 0").execute(&st.pool).await.unwrap();
    let p4 = arranque::proximo_pedido(&st).await.unwrap().unwrap();
    arranque::concluir(&st, &p4, &fim).await.unwrap();
    let artigos: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM artigos WHERE id_origem LIKE 'livraria:%'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(artigos, 2);
    // um site sem o arranque: acaba, sem perguntar outra vez
    let p5 = arranque::proximo_pedido(&st).await.unwrap().unwrap();
    assert!(!arranque::concluir(&st, &p5, &Value::Null).await.unwrap());
    assert!(arranque::proximo_pedido(&st).await.unwrap().is_none());
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// O próprio define, muda e tira o seu PIN (o dono, 1/12), confirmando com a senha ou com o PIN de agora; os PIN fáceis e
/// os repetidos recusam-se; e as regras do PIN (os dias da sessão guardada, as tentativas e a espera) guardam-se em
/// Segurança.
#[tokio::test]
async fn cada_um_define_o_seu_pin_e_as_regras_mudam_se_em_seguranca() {
    use super::auth::pin_fraco;
    assert_eq!(pin_fraco("12345"), Some("O PIN tem de ter 6 dígitos."));
    assert!(pin_fraco("111111").is_some() && pin_fraco("123456").is_some() && pin_fraco("987654").is_some());
    assert_eq!(pin_fraco("402817"), None);
    let (st, pasta) = base_com_admin("o-meu-pin").await;
    assert_eq!(rpc(&st, "auth.perfil", Value::Null).await["tem_pin"], false);
    let erro = rpc_err(&st, "auth.meuPin", json!({ "senha": "errada", "pin": "402817" })).await;
    assert!(erro.contains("não está certa"), "{erro}");
    let erro = rpc_err(&st, "auth.meuPin", json!({ "senha": "1234", "pin": "123456" })).await;
    assert!(erro.contains("fácil de adivinhar"), "{erro}");
    assert_eq!(rpc(&st, "auth.meuPin", json!({ "senha": "1234", "pin": "402817" })).await["tem_pin"], true);
    assert_eq!(rpc(&st, "auth.perfil", Value::Null).await["tem_pin"], true);
    // mudar com o PIN de agora
    assert_eq!(rpc(&st, "auth.meuPin", json!({ "pin_actual": "402817", "pin": "730591" })).await["tem_pin"], true);
    // um PIN que já é de outro: recusado
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Operador", "login": "caixa1", "perfil": "CAIXA", "senha": "caixa123", "mudar_senha": false, "pin": "518273" })).await;
    let erro = rpc_err(&st, "auth.meuPin", json!({ "senha": "1234", "pin": "518273" })).await;
    assert!(erro.contains("já é usado"), "{erro}");
    // tirar
    assert_eq!(rpc(&st, "auth.meuPin", json!({ "senha": "1234", "pin": "-" })).await["tem_pin"], false);
    let registo: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM acessos WHERE evento = 'PIN'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(registo, 3, "definiu, mudou e tirou: três no registo de acessos");
    // as regras do PIN em Segurança, dentro dos limites
    let p = rpc(&st, "seguranca.obter", Value::Null).await;
    assert_eq!((p["sessao_dias"].as_i64(), p["pin_tentativas"].as_i64(), p["pin_espera_min"].as_i64()), (Some(30), Some(5), Some(5)), "{p}");
    let mut novo = p.clone();
    novo["sessao_dias"] = json!(7);
    novo["pin_tentativas"] = json!(50);
    novo["pin_espera_min"] = json!(0);
    let p2 = rpc(&st, "seguranca.guardar", novo).await;
    assert_eq!((p2["sessao_dias"].as_i64(), p2["pin_tentativas"].as_i64(), p2["pin_espera_min"].as_i64()), (Some(7), Some(10), Some(1)), "{p2}");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// A sessão guardada num posto vale `DIAS_LEMBRADA` dias (e uma data no futuro, de um relógio mexido, não vale).
#[test]
fn a_sessao_guardada_vale_30_dias() {
    let agora = chrono::NaiveDateTime::parse_from_str("2026-12-01T10:00:00", "%Y-%m-%dT%H:%M:%S").unwrap();
    assert!(super::auth::lembrada_valida("2026-11-20T09:00:00", agora, 30));
    assert!(super::auth::lembrada_valida("2026-11-01T10:00:00", agora, 30), "30 dias certos");
    assert!(!super::auth::lembrada_valida("2026-10-31T09:59:00", agora, 30));
    assert!(!super::auth::lembrada_valida("2026-12-05T10:00:00", agora, 30), "no futuro");
    assert!(!super::auth::lembrada_valida("lixo", agora, 30));
    assert!(!super::auth::lembrada_valida("2026-11-30T10:00:00", agora, 0), "0 dias: a sessão nunca fica");
    assert!(super::auth::lembrada_valida("2026-11-25T10:00:00", agora, 7) && !super::auth::lembrada_valida("2026-11-20T10:00:00", agora, 7));
}

/// O tamanho do pedido ao site (sinc::montar_lote): logo depois de ligar um KanGest com histórico, as filas estão todas
/// cheias e o pedido nunca passa `MAX_ITENS_LOTE`. A 3/12 a 1.4.13 juntava até 270 itens, o site (que aceitava 200)
/// recusava o pedido inteiro, e o KanGest mostrava «Sem ligação».
#[tokio::test]
async fn sinc_o_pedido_cabe_no_que_o_site_aceita() {
    use crate::sinc::{self, catalogo, financeiro, MAX_ITENS_LOTE};
    let pasta = std::env::temp_dir().join(format!("kigest-sinc-lote-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.expect("posto 1");
    rpc(
        &st,
        "setup.inicializar",
        json!({ "empresa": { "nome": "Livraria Teste, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } }),
    )
    .await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let agora = chrono::Local::now().timestamp();
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-11-25T10:00:00')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();

    // com pouco na fila, tudo cabe e a volta não pede outra
    let lote = sinc::montar_lote(&st.pool, agora).await.unwrap();
    assert!((lote.itens.len() as i64) < MAX_ITENS_LOTE && !lote.cheio, "{}", lote.itens.len());

    // o histórico de uma loja: 60 artigos (o artigo e o stock: 120 no catálogo), 70 entradas de stock e 60 movimentos
    let mut artigos = Vec::new();
    for i in 0..60 {
        let a = rpc(&st, "artigos.guardar", json!({ "descricao": format!("Livro {i}"), "referencia": format!("LIV-{i:03}"), "taxa_iva_id": 1, "preco1": 250000 })).await;
        artigos.push(a["id"].as_i64().unwrap());
    }
    for i in 0..70 {
        rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": artigos[i % 60], "quantidade": 1, "preco_unitario": 120000 }] })).await;
    }
    let conta: i64 = sqlx::query_scalar("INSERT INTO contas (descricao, tipo) VALUES ('Caixa do teste', 'CAIXA') RETURNING id").fetch_one(&st.pool).await.unwrap();
    for _ in 0..60 {
        sqlx::query(
            "INSERT INTO movimentos_tesouraria (data, data_hora, conta_id, tipo, valor, descricao, documento, utilizador_id)
             VALUES ('2026-12-03', '2026-12-03T10:00:00', ?, 'ENTRADA', 1000, 'Venda', '', (SELECT MIN(id) FROM utilizadores))",
        )
        .bind(conta)
        .execute(&st.pool)
        .await
        .unwrap();
    }
    // como ao emparelhar: tudo entra na fila uma vez
    sinc::enfileirar_tudo(&st.pool).await.unwrap();
    catalogo::enfileirar_tudo(&st.pool).await.unwrap();
    financeiro::enfileirar_tudo(&st.pool).await.unwrap();
    let documentos: i64 = sqlx::query_scalar("SELECT COUNT(DISTINCT documento_id) FROM sinc_saida WHERE estado = 'pendente'").fetch_one(&st.pool).await.unwrap();
    assert!((70..100).contains(&documentos), "{documentos}");

    // 70 documentos + 100 do catálogo + 50 movimentos seriam 220: os movimentos levam só o que sobra (30)
    let lote = sinc::montar_lote(&st.pool, agora).await.unwrap();
    assert_eq!(lote.itens.len() as i64, MAX_ITENS_LOTE, "o pedido enche, mas não passa");
    assert_eq!(lote.ids.len() as i64, documentos);
    assert_eq!(lote.catalogo.len() as i64, catalogo::LOTE);
    let sobra = MAX_ITENS_LOTE - documentos - catalogo::LOTE;
    assert_eq!(lote.financeiro.len() as i64, sobra);
    assert!(lote.fechos.is_empty());
    assert!(lote.cheio, "o resto segue na volta seguinte, logo a seguir");
    assert_eq!(lote.itens.iter().filter(|i| i["tipo"] == "movimento").count() as i64, sobra);
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// As guias do colportor emitidas na loja (sinc/pessoa.rs, `colportor_guia`): tudo o que se confirma antes de ir ao site
/// (a permissão de stock, o tipo, o colportor, as linhas e a existência na loja) e, sem a sessão do site, nada sai.
#[tokio::test]
async fn guias_do_colportor_antes_do_site() {
    let pasta = std::env::temp_dir().join(format!("kangest-guias-colportor-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let pool = db::abrir(&pasta.join("kigest.db")).await.expect("abrir base");
    let mut st = AppState::new(pool);
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.expect("posto 1");
    rpc(
        &st,
        "setup.inicializar",
        json!({ "empresa": { "nome": "Livraria Teste, Lda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" } }),
    )
    .await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    // um operador sem permissões de stock (criado antes da ligação: ligado ao site, as contas vêm do site)
    rpc(&st, "perfis.guardar", json!({ "descricao": "Vitrine", "nivel": 1, "permissoes": ["vendas.fatura_recibo"] })).await;
    rpc(&st, "utilizadores.guardar", json!({ "nome": "Balcão", "login": "balcao", "perfil": "VITRINE", "senha": "balcao123", "mudar_senha": false })).await;
    sqlx::query(
        "INSERT INTO sinc_ligacao (id, url, posto_id, chave_assinatura, centro_kid, centro_chave, emparelhado_em, auth_url, auth_apikey, loja)
         VALUES (1, 'http://127.0.0.1:9/functions/v1/app', '00000000-0000-4000-8000-000000000001', ?, '1', ?, '2026-12-19T10:00:00',
                 'http://127.0.0.1:9', 'chave-publica', 'Livraria Adventista — Huambo')",
    )
    .bind(B64.encode([0x11u8; 32]))
    .bind(B64.encode([0x80u8; 32]))
    .execute(&st.pool)
    .await
    .unwrap();
    let livro = rpc(&st, "artigos.guardar", json!({ "descricao": "O Grande Conflito", "taxa_iva_id": 1, "preco1": 500000 })).await["id"].as_i64().unwrap();
    let servico = rpc(&st, "artigos.guardar", json!({ "descricao": "Portes", "tipo": "S", "taxa_iva_id": 1, "preco1": 100000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": livro, "quantidade": 5, "preco_unitario": 300000 }] })).await;
    let colportor = "3f2b8c1e-5d4a-4e6b-9c7d-1a2b3c4d5e6f";
    let guia = |tipo: &str, linhas: Value| json!({ "colportor": colportor, "tipo": tipo, "linhas": linhas, "codigo": "CPT-0007", "nome": "Ana" });

    // sem a sessão do site: a lista diz porquê, sem erro
    let lista = rpc(&st, "loja.conta.colportores", Value::Null).await;
    assert_eq!(lista["sem_sessao"], true, "{lista}");
    assert!(lista["erro"].as_str().unwrap().contains("Entre com a sua conta do site"), "{lista}");
    assert_eq!(rpc(&st, "loja.conta.colportor.em_mao", json!({ "colportor": colportor })).await["sem_sessao"], true);
    assert!(rpc_err(&st, "loja.conta.colportor.em_mao", json!({ "colportor": "x" })).await.contains("Colportor inválido"));

    // o que se confirma antes de ir ao site
    assert!(rpc_err(&st, "loja.conta.colportor.guia", guia("venda", json!([{ "artigo_id": livro, "quantidade": 1 }]))).await.contains("Tipo de guia inválido"));
    let mut sem_colportor = guia("entrega", json!([{ "artigo_id": livro, "quantidade": 1 }]));
    sem_colportor["colportor"] = json!("");
    assert!(rpc_err(&st, "loja.conta.colportor.guia", sem_colportor).await.contains("Escolha o colportor"));
    assert!(rpc_err(&st, "loja.conta.colportor.guia", guia("entrega", json!([]))).await.contains("não tem livros"));
    assert!(rpc_err(&st, "loja.conta.colportor.guia", guia("entrega", json!([{ "artigo_id": livro, "quantidade": 1.5 }]))).await.contains("inteiros"));
    assert!(rpc_err(&st, "loja.conta.colportor.guia", guia("entrega", json!([{ "artigo_id": livro, "quantidade": 1 }, { "artigo_id": livro, "quantidade": 2 }])))
        .await
        .contains("duas vezes"));
    assert!(rpc_err(&st, "loja.conta.colportor.guia", guia("entrega", json!([{ "artigo_id": servico, "quantidade": 1 }]))).await.contains("não é um artigo de stock"));
    assert!(rpc_err(&st, "loja.conta.colportor.guia", guia("entrega", json!([{ "artigo_id": 99999, "quantidade": 1 }]))).await.contains("já não existe"));
    let e = rpc_err(&st, "loja.conta.colportor.guia", guia("entrega", json!([{ "artigo_id": livro, "quantidade": 6 }]))).await;
    assert!(e.contains("Stock insuficiente") && e.contains("existência 5"), "{e}");
    // a devolução não olha à existência (os livros voltam)
    assert!(rpc_err(&st, "loja.conta.colportor.guia", guia("devolucao", json!([{ "artigo_id": livro, "quantidade": 50 }]))).await.contains("Entre com a sua conta do site"));
    // tudo certo, mas sem a sessão do site nada sai: nem a guia, nem o documento de stock
    assert!(rpc_err(&st, "loja.conta.colportor.guia", guia("entrega", json!([{ "artigo_id": livro, "quantidade": 5 }]))).await.contains("Entre com a sua conta do site"));
    let ss: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM documentos WHERE tipo_codigo IN ('SS', 'ES') AND observacoes LIKE 'Guia %'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(ss, 0);
    assert_eq!(stock(&st, livro).await, 5.0);

    // quem não mexe no stock não emite guias (a permissão confere-se antes do site)
    rpc(&st, "auth.logout", json!({})).await;
    rpc(&st, "auth.login", json!({ "login": "balcao", "senha": "balcao123" })).await;
    assert!(rpc_err(&st, "loja.conta.colportor.guia", guia("entrega", json!([{ "artigo_id": livro, "quantidade": 1 }]))).await.contains("Sem permissão"));
    assert!(rpc_err(&st, "loja.conta.colportor.guia", guia("devolucao", json!([{ "artigo_id": livro, "quantidade": 1 }]))).await.contains("Sem permissão"));

    let _ = std::fs::remove_dir_all(&pasta);
}

/// O balcão procura depressa: sem acentos, por qualquer ordem, pelo ISBN ou o telefone sem traços; e «Mais vendidos»
/// traz só o que saiu nesta loja, do que mais sai para o que menos sai.
#[tokio::test]
async fn pesquisa_do_balcao_e_mais_vendidos() {
    let (st, pasta) = base_com_admin("pesquisa-balcao").await;
    let artigo = |d: &str, cb: &str, atributos: Value| json!({ "descricao": d, "taxa_iva_id": 1, "preco1": 100000, "custo": 40000, "codigo_barras": cb, "atributos": atributos });
    let conflito = rpc(&st, "artigos.guardar", artigo("O Grande Conflito", "9788534517843", json!({ "autor": "Ellen G. White" }))).await["id"].as_i64().unwrap();
    let educacao = rpc(&st, "artigos.guardar", artigo("Educação", "9788534500111", json!({ "autor": "Ellen G. White" }))).await["id"].as_i64().unwrap();
    let guia = rpc(&st, "artigos.guardar", artigo("Guia da Educação Cristã", "", json!({ "autor": "José Conceição" }))).await["id"].as_i64().unwrap();
    let ids = |v: Value| v.as_array().unwrap().iter().map(|a| a["id"].as_i64().unwrap()).collect::<Vec<_>>();
    let procurar = |q: &str| rpc(&st, "artigos.listar", json!({ "q": q }));

    assert_eq!(ids(procurar("conflito grande").await), [conflito]);
    // o nome que começa pela pesquisa vem antes do que a tem a meio
    assert_eq!(ids(procurar("EDUCACAO").await), [educacao, guia]);
    assert_eq!(ids(procurar("conceicao guia").await), [guia]);
    assert_eq!(ids(procurar("978-85-345-1784-3").await), [conflito]);
    assert_eq!(ids(procurar("conflito pequeno").await), [] as [i64; 0]);
    assert_eq!(ids(procurar("").await).len(), 3);
    assert_eq!(ids(rpc(&st, "stock.listar", json!({ "q": "educacao" })).await), [educacao, guia]);

    let ana = rpc(&st, "entidades.guardar", json!({ "nome": "Maria da Conceição", "nif": "004567812LA045", "telefone": "+244 923 456 789" })).await["id"].as_i64().unwrap();
    assert_eq!(ids(rpc(&st, "entidades.listar", json!({ "tipo": "C", "q": "conceicao maria" })).await), [ana]);
    assert_eq!(ids(rpc(&st, "entidades.listar", json!({ "q": "923456789" })).await), [ana]);

    // sem vendas não há mais vendidos; depois, por quantidade, e a nota de crédito desconta
    assert_eq!(ids(rpc(&st, "artigos.listar", json!({ "mais_vendidos": true })).await), [] as [i64; 0]);
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": conflito, "quantidade": 10 }, { "artigo_id": educacao, "quantidade": 10 }, { "artigo_id": guia, "quantidade": 10 }] })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let vender = |a: i64, q: i64| rpc(&st, "documentos.emitir", json!({ "tipo": "FR", "linhas": [{ "artigo_id": a, "quantidade": q }], "pagamentos": [{ "modo": "NU", "valor": 114000 * q }] }));
    vender(conflito, 2).await;
    vender(educacao, 5).await;
    let fr = vender(guia, 1).await["documento"]["id"].as_i64().unwrap();
    assert_eq!(ids(rpc(&st, "artigos.listar", json!({ "mais_vendidos": true })).await), [educacao, conflito, guia]);
    // com pesquisa, procura-se em tudo
    assert_eq!(ids(rpc(&st, "artigos.listar", json!({ "mais_vendidos": true, "q": "conflito" })).await), [conflito]);
    rpc(&st, "documentos.emitir", json!({ "tipo": "NC", "doc_origem_id": fr, "motivo": "Devolução", "linhas": [{ "artigo_id": guia, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    assert_eq!(ids(rpc(&st, "artigos.listar", json!({ "mais_vendidos": true })).await), [educacao, conflito]);

    let _ = std::fs::remove_dir_all(&pasta);
}

/// Anular uma factura num passo (1.4.20): antes de anular, diz-se o que acontece; os recibos que a pagaram anulam-se
/// na mesma operação; o administrador dá a permissão a quem quiser; e por cima de uma nota de crédito não se anula.
#[tokio::test]
async fn anular_factura_num_passo() {
    let (st, pasta) = base_com_admin("anular-facil").await;
    let livro = rpc(&st, "artigos.guardar", json!({ "descricao": "O Grande Conflito", "taxa_iva_id": 1, "preco1": 100000, "custo": 50000 })).await["id"].as_i64().unwrap();
    rpc(&st, "documentos.emitir", json!({ "tipo": "ES", "linhas": [{ "artigo_id": livro, "quantidade": 20, "preco_unitario": 50000 }] })).await;
    rpc(&st, "caixa.abrir", json!({ "valor_inicial": 0 })).await;
    let cli = rpc(&st, "entidades.guardar", json!({ "tipo": "C", "nome": "Cliente Lda", "nif": "5417000000" })).await["id"].as_i64().unwrap();
    let ft = |q: f64| json!({ "tipo": "FT", "entidade_id": cli, "linhas": [{ "artigo_id": livro, "quantidade": q }] });
    let id = |d: &Value| d["documento"]["id"].as_i64().unwrap();
    let pendente = |id: i64| {
        let st = &st;
        async move { rpc(st, "documentos.obter", json!({ "id": id })).await["documento"]["valor_pendente"].as_i64().unwrap() }
    };
    let (ft1, ft2) = (rpc(&st, "documentos.emitir", ft(2.0)).await, rpc(&st, "documentos.emitir", ft(1.0)).await);
    // um recibo que pagou as duas facturas
    let rc = rpc(
        &st,
        "documentos.emitir",
        json!({ "tipo": "RC", "entidade_id": cli, "liquidar": [{ "documento_id": id(&ft1), "valor": 228000 }, { "documento_id": id(&ft2), "valor": 114000 }], "pagamentos": [{ "modo": "NU", "valor": 342000 }] }),
    )
    .await;
    assert_eq!(stock(&st, livro).await, 17.0);

    // o que vai acontecer, sem mudar nada
    let p = rpc(&st, "documentos.anulacao", json!({ "id": id(&ft1) })).await;
    assert_eq!((p["pode"].as_bool(), p["impedimento"].is_null()), (Some(true), true), "{p}");
    assert_eq!(p["recibos"][0]["numero_doc"], rc["documento"]["numero_doc"]);
    assert_eq!(p["recibos"][0]["outros"], json!([{ "numero_doc": ft2["documento"]["numero_doc"], "valor": 114000 }]), "a outra factura volta a ficar em dívida");
    assert_eq!(p["stock"], json!([{ "descricao": "O Grande Conflito", "quantidade": 2.0 }]));
    assert_eq!(p["dinheiro"][0]["valor"], 342000);
    assert_eq!((p["documento"]["grupo"].as_str(), p["documento"]["numero_doc"].as_str()), (Some("VENDAS"), ft1["documento"]["numero_doc"].as_str()), "o ecrã diz «sai do caixa» só nas vendas");
    assert_eq!(stock(&st, livro).await, 17.0);

    // sem pedir os recibos, continua a recusar (a API e os postos antigos); pedindo-os, tudo ou nada numa operação
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": id(&ft1), "motivo": "Factura em duplicado" })).await.contains("recibos associados"));
    let r = rpc(&st, "documentos.anular", json!({ "id": id(&ft1), "motivo": "Factura em duplicado", "com_recibos": true })).await;
    assert_eq!(r["recibos"], json!([rc["documento"]["numero_doc"]]));
    assert_eq!(stock(&st, livro).await, 19.0);
    assert_eq!((pendente(id(&ft1)).await, pendente(id(&ft2)).await), (0, 114000));
    let rc_d = rpc(&st, "documentos.obter", json!({ "id": id(&rc) })).await;
    assert_eq!(rc_d["documento"]["estado"], "A");
    assert!(rc_d["documento"]["motivo_anulacao"].as_str().unwrap().contains(ft1["documento"]["numero_doc"].as_str().unwrap()), "o recibo diz com que factura se anulou");
    let p = rpc(&st, "documentos.anulacao", json!({ "id": id(&ft1) })).await;
    assert_eq!(p["pode"], false);
    assert!(p["impedimento"].as_str().unwrap().contains("já está anulado"));

    // um recibo que já não se anula (mês fechado) trava tudo: a factura fica como estava
    let rc2 = rpc(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": cli, "liquidar": [{ "documento_id": id(&ft2), "valor": 114000 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] })).await;
    sqlx::query("DROP TRIGGER trg_doc_assinado_upd").execute(&st.pool).await.unwrap();
    sqlx::query("UPDATE documentos SET data_emissao = '2020-01-15' WHERE id = ?").bind(id(&rc2)).execute(&st.pool).await.unwrap();
    sqlx::query("INSERT INTO periodos_fechados (mes, descricao, fechado_em, utilizador_id) VALUES ('2020-01', 'janeiro de 2020', '2020-02-01T09:00:00', 1)").execute(&st.pool).await.unwrap();
    let p = rpc(&st, "documentos.anulacao", json!({ "id": id(&ft2) })).await;
    assert_eq!((p["pode"].as_bool(), p["nota_credito"].as_bool()), (Some(false), Some(true)), "resta a nota de crédito: {p}");
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": id(&ft2), "motivo": "Factura em duplicado", "com_recibos": true })).await.contains("fechado"));
    assert_eq!(rpc(&st, "documentos.obter", json!({ "id": id(&ft2) })).await["documento"]["estado"], "N");

    // devolvida com nota de crédito em dinheiro: anular por cima repunha o stock e o dinheiro duas vezes
    let venda = || json!({ "tipo": "FR", "linhas": [{ "artigo_id": livro, "quantidade": 1 }], "pagamentos": [{ "modo": "NU", "valor": 114000 }] });
    let fr1 = rpc(&st, "documentos.emitir", venda()).await;
    let nc = rpc(&st, "documentos.emitir", json!({ "tipo": "NC", "entidade_id": 1, "doc_origem_id": id(&fr1), "motivo": "Devolução", "linhas": [{ "artigo_id": livro, "quantidade": 1 }] })).await;
    let antes = stock(&st, livro).await;
    let e = rpc_err(&st, "documentos.anular", json!({ "id": id(&fr1), "motivo": "Venda por engano", "com_recibos": true })).await;
    assert!(e.contains(nc["documento"]["numero_doc"].as_str().unwrap()), "{e}");
    assert_eq!(stock(&st, livro).await, antes);

    // a permissão própria: sem ela, nem quem anula os outros documentos; com ela, anula facturas (e só facturas)
    let fr2 = rpc(&st, "documentos.emitir", venda()).await;
    let ne = rpc(&st, "documentos.emitir", json!({ "tipo": "NE", "entidade_id": cli, "linhas": [{ "artigo_id": livro, "quantidade": 1 }] })).await;
    let pessoa = |login: &str, perms: Value| json!({ "nome": login, "login": login, "perfil": "CAIXA", "senha": "caixa123", "mudar_senha": false, "permissoes": perms });
    rpc(&st, "utilizadores.guardar", pessoa("sem", json!(["vendas.fatura_recibo"]))).await;
    rpc(&st, "utilizadores.guardar", pessoa("outros", json!(["documentos.anular"]))).await;
    rpc(&st, "utilizadores.guardar", pessoa("facturas", json!(["documentos.anular_facturas"]))).await;
    rpc(&st, "auth.login", json!({ "login": "sem", "senha": "caixa123" })).await;
    assert!(rpc_err(&st, "documentos.anulacao", json!({ "id": id(&fr2) })).await.contains("Sem permissão"));
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": id(&fr2), "motivo": "Venda por engano" })).await.contains("Sem permissão"));
    rpc(&st, "auth.login", json!({ "login": "outros", "senha": "caixa123" })).await;
    let p = rpc(&st, "documentos.anulacao", json!({ "id": id(&fr2) })).await;
    assert!(p["impedimento"].as_str().unwrap().contains("quem ele autorizar"), "diz a quem pedir: {p}");
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": id(&fr2), "motivo": "Venda por engano" })).await.contains("Só o administrador"));
    rpc(&st, "auth.login", json!({ "login": "facturas", "senha": "caixa123" })).await;
    rpc(&st, "documentos.anular", json!({ "id": id(&fr2), "motivo": "Venda por engano" })).await;
    assert!(rpc_err(&st, "documentos.anular", json!({ "id": id(&ne), "motivo": "Encomenda por engano" })).await.contains("só para facturas"));
    // nem os perfis de origem a trazem, só o administrador
    assert!(!crate::state::permissoes_perfil("GESTOR").iter().any(|p| p == "documentos.anular_facturas"));
    assert!(crate::state::permissoes_perfil("ADMIN").iter().any(|p| p == "documentos.anular_facturas"));
    let _ = std::fs::remove_dir_all(&pasta);
}
