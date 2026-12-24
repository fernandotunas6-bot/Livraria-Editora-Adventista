// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! A gestão escolar completa (migração 0083), de ponta a ponta numa base temporária: o encarregado e os irmãos, os
//! emolumentos, o vencimento e as multas, os avisos, a secretaria (processo, declarações, transferência), a pedagógica
//! (plano, notas, exames, pautas, faltas, horários), a passagem de ano, o portal dos encarregados e a importação das
//! listas de alunos e de turmas.

use chrono::Datelike;
use serde_json::{json, Value};

use super::dispatch;
use crate::db;
use crate::state::AppState;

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

/// A configuração da escola com os valores de base e o que o teste muda.
fn configuracao(extra: Value) -> Value {
    let mut c = json!({
        "dia_limite": 10, "multa_tipo": "PERCENTAGEM", "multa_valor": 10, "multa_automatica": false,
        "desconto_irmao2": 10, "desconto_irmao3": 20, "declaracoes_devedores": "AVISAR", "director": "Dra. Rosa Neto",
    });
    if let (Some(c), Some(e)) = (c.as_object_mut(), extra.as_object()) {
        for (k, v) in e {
            c.insert(k.clone(), v.clone());
        }
    }
    c
}

async fn escalar(st: &AppState, sql: &str) -> i64 {
    sqlx::query_scalar::<_, i64>(sql).fetch_one(&st.pool).await.unwrap()
}

#[tokio::test]
async fn escola_completa_de_ponta_a_ponta() {
    let pasta = std::env::temp_dir().join(format!("kangest-escola-completa-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let mut st = AppState::new(db::abrir(&pasta.join("kigest.db")).await.unwrap());
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Colégio Kianda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" },
        "modo": "escola", "ramo": "servicos",
        "base": { "familias": ["Propinas e emolumentos"], "artigos": [
            { "referencia": "PROP", "descricao": "Propina mensal", "familia": "Propinas e emolumentos", "preco": 2500000, "unidade": "MES", "motivo_isencao": "M21" },
            { "referencia": "MATR", "descricao": "Matrícula", "familia": "Propinas e emolumentos", "preco": 1500000, "motivo_isencao": "M21" }
        ] } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let hoje = chrono::Local::now().date_naive();
    let hoje_txt = hoje.format("%Y-%m-%d").to_string();
    let m1 = |n: i32| {
        let d = hoje.with_day(1).unwrap();
        let d = if n >= 0 { d.checked_add_months(chrono::Months::new(n as u32)) } else { d.checked_sub_months(chrono::Months::new((-n) as u32)) };
        d.unwrap().format("%Y-%m").to_string()
    };

    // ---------------------------------------------------------------- configuração, ano e turmas
    let cfg = rpc(&st, "escola.configGuardar", configuracao(json!({}))).await;
    assert_eq!(cfg["emolumentos"].as_array().unwrap().len(), 1, "a matrícula é um emolumento; a propina não");
    assert!(rpc_err(&st, "escola.configGuardar", configuracao(json!({ "dia_limite": 31 }))).await.contains("dia-limite"));
    let ano = rpc(&st, "escola.anoGuardar", json!({ "designacao": "2026/2027", "inicio": m1(-2), "fim": m1(7) })).await["id"].as_i64().unwrap();
    let t7 = rpc(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano, "classe": "7.ª classe", "turma": "A", "propina": 3000000, "turno": "Manhã" })).await["id"].as_i64().unwrap();
    let t8 = rpc(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano, "classe": "8.ª classe", "turma": "A" })).await["id"].as_i64().unwrap();
    let t3 = rpc(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano, "classe": "3.ª classe", "turma": "A", "propina": 2000000 })).await["id"].as_i64().unwrap();
    let (escala, minima): (i64, f64) = sqlx::query_as("SELECT escala_max, nota_minima FROM turmas WHERE id = ?").bind(t3).fetch_one(&st.pool).await.unwrap();
    assert_eq!((escala, minima), (10, 5.0), "o ensino primário em 0 a 10, com a positiva a 5");
    assert!(rpc_err(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano, "classe": "9.ª classe", "turno": "Madrugada" })).await.contains("turno"));
    let matr: i64 = escalar(&st, "SELECT id FROM artigos WHERE referencia = 'MATR'").await;

    // ---------------------------------------------------------------- matrículas: encarregado, irmãos, emolumentos
    let ana = rpc(&st, "escola.matricular", json!({
        "aluno": { "nome": "Ana Silva", "sexo": "F", "data_nascimento": "2014-03-12" },
        "encarregado": { "nome": "Maria Silva", "telefone": "923000111", "email": "maria@exemplo.ao" },
        "turma_id": t7, "primeiro_mes": m1(-2), "emolumentos": [{ "artigo_id": matr }] })).await;
    let maria = ana["entidade_id"].as_i64().unwrap();
    let ana_id = ana["aluno_id"].as_i64().unwrap();
    assert!(ana["emolumentos"]["documento_id"].as_i64().is_some(), "{ana}");
    assert_eq!(ana["emolumentos"]["total"], 1500000, "a matrícula, isenta");
    assert_eq!(ana["desconto"], 0.0);
    let rui = rpc(&st, "escola.matricular", json!({ "aluno": { "nome": "Rui Silva", "sexo": "M" }, "encarregado_id": maria, "turma_id": t7, "primeiro_mes": m1(-2) })).await;
    assert_eq!((rui["desconto"].as_f64(), rui["desconto_irmaos"].as_bool()), (Some(10.0), Some(true)), "o 2.º irmão tem o desconto sozinho");
    let bia = rpc(&st, "escola.matricular", json!({ "aluno": { "nome": "Bia Silva" }, "encarregado_id": maria, "turma_id": t8 })).await;
    assert_eq!(bia["desconto"], 20.0, "do 3.º em diante");
    assert_eq!(rpc(&st, "escola.sugerirDesconto", json!({ "encarregado_id": maria })).await["desconto"], 20.0);
    // como antes da 0083: sem encarregado, o aluno paga as suas propinas
    let bruno = rpc(&st, "escola.matricular", json!({ "aluno": { "nome": "Bruno Costa" }, "turma_id": t7, "primeiro_mes": m1(-2) })).await;
    let bruno_id = bruno["aluno_id"].as_i64().unwrap();
    let carla = rpc(&st, "escola.matricular", json!({ "aluno": { "nome": "Carla Mendes" }, "encarregado": { "nome": "Pedro Mendes" }, "turma_id": t8, "desconto": 100 })).await;
    assert!(carla["avenca_id"].is_null(), "bolsa integral");
    let pedro = carla["entidade_id"].as_i64().unwrap();
    assert!(rpc_err(&st, "escola.matricular", json!({ "aluno_id": ana_id, "turma_id": t8 })).await.contains("já está matriculado"));
    // a turma cheia
    rpc(&st, "escola.turmaGuardar", json!({ "id": t8, "ano_lectivo_id": ano, "classe": "8.ª classe", "turma": "A", "capacidade": 2 })).await;
    assert!(rpc_err(&st, "escola.matricular", json!({ "aluno": { "nome": "Zé" }, "turma_id": t8 })).await.contains("cheia"));
    assert_eq!(escalar(&st, "SELECT COUNT(*) FROM alunos WHERE nome = 'Zé'").await, 0, "a matrícula recusada não deixa o aluno a meio");

    // ---------------------------------------------------------------- propinas: o vencimento no dia-limite
    let p = rpc(&st, "escola.propinas", json!({})).await;
    let ids = p["avencas_por_facturar"].clone();
    let e = rpc(&st, "avencas.emitir", json!({ "ids": ids })).await;
    assert!(e["erros"].as_array().unwrap().is_empty(), "{e}");
    let vence: String = sqlx::query_scalar("SELECT MIN(d.data_vencimento) FROM documentos d JOIN avenca_emissoes x ON x.documento_id = d.id").fetch_one(&st.pool).await.unwrap();
    assert!(vence >= hoje_txt, "as propinas facturadas hoje vencem no dia-limite ou hoje, nunca antes ({vence})");
    let p = rpc(&st, "escola.propinas", json!({})).await;
    let linha = |p: &Value, nome: &str| p["linhas"].as_array().unwrap().iter().find(|l| l["nome"] == nome).unwrap().clone();
    let a = linha(&p, "Ana Silva");
    assert_eq!((a["encarregado"].as_str(), a["processo"].as_str().map(|x| x.len())), (Some("Maria Silva"), Some(5)));
    let doc_de = |l: &Value, k: usize| l["celulas"][k]["documento_id"].as_i64().unwrap();
    let (ana_doc, rui_doc, bruno_doc) = (doc_de(&a, 0), doc_de(&linha(&p, "Rui Silva"), 0), doc_de(&linha(&p, "Bruno Costa"), 0));
    assert_eq!(linha(&p, "Rui Silva")["valor_mes"], 2700000, "30 000 Kz com 10% de irmão");

    // ---------------------------------------------------------------- multas: à mão, dispensadas e automáticas
    sqlx::query("UPDATE escola_config SET multas_desde = '2000-01-01'").execute(&st.pool).await.unwrap();
    let vencer = |id: i64| sqlx::query("UPDATE documentos SET data_vencimento = date('now', '-20 days') WHERE id = ?").bind(id);
    vencer(ana_doc).execute(&st.pool).await.unwrap();
    let m = rpc(&st, "escola.multas", Value::Null).await;
    assert_eq!(m["por_aplicar"].as_array().unwrap().len(), 1, "{m}");
    assert_eq!(m["por_aplicar"][0]["valor_multa"], 300000, "10% de 30 000 Kz");
    let r = rpc(&st, "escola.multasAplicar", json!({})).await;
    assert_eq!(r["aplicadas"].as_array().unwrap().len(), 1, "{r}");
    let (total, iva): (i64, i64) = sqlx::query_as("SELECT d.total, d.total_iva FROM escola_multas em JOIN documentos d ON d.id = em.multa_documento_id WHERE em.propina_documento_id = ?")
        .bind(ana_doc)
        .fetch_one(&st.pool)
        .await
        .unwrap();
    assert_eq!((total, iva), (300000, 0), "a multa sai isenta, como o ensino");
    assert_eq!(rpc(&st, "escola.multasAplicar", json!({})).await["aplicadas"].as_array().unwrap().len(), 0, "nunca duas multas na mesma propina");
    assert!(rpc_err(&st, "escola.multaDispensar", json!({ "documento_id": ana_doc, "motivo": "Engano" })).await.contains("nota de crédito"));
    vencer(rui_doc).execute(&st.pool).await.unwrap();
    rpc(&st, "escola.multaDispensar", json!({ "documento_id": rui_doc, "motivo": "Pagou a tempo no banco" })).await;
    assert_eq!(rpc(&st, "escola.multas", Value::Null).await["por_aplicar"].as_array().unwrap().len(), 0);
    rpc(&st, "escola.configGuardar", configuracao(json!({ "multa_automatica": true }))).await;
    vencer(bruno_doc).execute(&st.pool).await.unwrap();
    assert_eq!(rpc(&st, "escola.propinas", json!({})).await["multas_aplicadas_agora"], 1, "a multa automática, ao abrir a Escola");
    assert_eq!(rpc(&st, "escola.propinas", json!({})).await["multas_aplicadas_agora"], 0, "uma vez por dia");
    let p = rpc(&st, "escola.propinas", json!({})).await;
    assert_eq!(linha(&p, "Ana Silva")["celulas"][0]["multa"], "APLICADA");
    assert!(linha(&p, "Ana Silva")["vencido"].as_i64().unwrap() > 0);

    // ---------------------------------------------------------------- avisos e o mapa de cobrança
    let avisos = rpc(&st, "escola.avisos", json!({})).await;
    let aviso = avisos.as_array().unwrap().iter().find(|a| a["entidade_id"] == maria).unwrap().clone();
    assert_eq!(aviso["alunos"].as_array().unwrap().len(), 2, "a Ana e o Rui, no mesmo aviso: {aviso}");
    assert!(aviso["whatsapp"].as_str().unwrap().starts_with("https://wa.me/244923000111?text="));
    assert!(aviso["mensagem"].as_str().unwrap().contains("Maria Silva"));
    let c = rpc(&st, "escola.cobranca", json!({})).await;
    assert!(c["totais"]["facturado"].as_i64().unwrap() > 0, "{c}");
    // as turmas pela mesma ordem do mapa de propinas (por classe: a 4.ª antes da 10.ª), e não pela alfabética
    let mut ordem: Vec<String> = Vec::new();
    for l in rpc(&st, "escola.propinas", json!({})).await["linhas"].as_array().unwrap() {
        let turma = l["turma"].as_str().unwrap().to_string();
        if !ordem.contains(&turma) {
            ordem.push(turma);
        }
    }
    let do_mapa: Vec<String> = c["turmas"].as_array().unwrap().iter().map(|t| t["turma"].as_str().unwrap().to_string()).collect();
    assert_eq!(do_mapa, ordem.into_iter().filter(|t| do_mapa.contains(t)).collect::<Vec<_>>());
    assert!(c["extras"].as_array().unwrap().iter().any(|x| x["tipo"] == "MULTA"), "{c}");

    // ---------------------------------------------------------------- secretaria: o processo do aluno
    assert_eq!(rpc(&st, "escola.alunos", json!({})).await.as_array().unwrap().len(), 5);
    let f = rpc(&st, "escola.aluno", json!({ "id": ana_id })).await;
    assert_eq!((f["encarregado"]["nome"].as_str(), f["irmaos"].as_array().map(Vec::len)), (Some("Maria Silva"), Some(2)));
    let tipos: Vec<&str> = f["documentos"].as_array().unwrap().iter().filter_map(|d| d["tipo"].as_str()).collect();
    assert!(tipos.contains(&"PROPINA") && tipos.contains(&"EMOLUMENTO") && tipos.contains(&"MULTA"), "{tipos:?}");
    assert!(f["divida"].as_i64().unwrap() > 0);
    rpc(&st, "escola.alunoGuardar", json!({ "id": ana_id, "nome": "Ana Silva", "sexo": "F", "data_nascimento": "2014-03-12", "documento_numero": "001234567LA041", "mae": "Maria Silva" })).await;
    let rui_id = rui["aluno_id"].as_i64().unwrap();
    assert!(rpc_err(&st, "escola.alunoGuardar", json!({ "id": rui_id, "nome": "Rui Silva", "documento_numero": "001234567la041" })).await.contains("já é de Ana Silva"));
    assert!(rpc_err(&st, "escola.alunoGuardar", json!({ "id": rui_id, "nome": "Rui Silva", "data_nascimento": "2999-01-01" })).await.contains("futuro"));
    // o encarregado muda: as propinas que vão sair passam a ser dele
    rpc(&st, "escola.alunoGuardar", json!({ "id": bruno_id, "nome": "Bruno Costa", "encarregado_id": pedro })).await;
    let (pagador, avenca): (i64, i64) = sqlx::query_as("SELECT m.entidade_id, v.entidade_id FROM matriculas m JOIN avencas v ON v.id = m.avenca_id WHERE m.aluno_id = ?")
        .bind(bruno_id)
        .fetch_one(&st.pool)
        .await
        .unwrap();
    assert_eq!((pagador, avenca), (pedro, pedro));
    rpc(&st, "escola.alunoFoto", json!({ "aluno_id": ana_id, "tipo": "image/png", "dados": "data:image/png;base64,iVBORw0KGgo=" })).await;
    assert_eq!(rpc(&st, "escola.alunoFotoObter", json!({ "aluno_id": ana_id })).await["dados"], "iVBORw0KGgo=");

    // declarações: com a dívida, a configuração «avisar» pede a confirmação; «recusar» não emite
    let d = rpc(&st, "escola.declaracao", json!({ "aluno_id": ana_id, "tipo": "FREQUENCIA" })).await;
    assert!(d["aviso_divida"].as_i64().unwrap() > 0, "{d}");
    let d = rpc(&st, "escola.declaracao", json!({ "aluno_id": ana_id, "tipo": "FREQUENCIA", "finalidade": "Abono de família", "confirmar_divida": true })).await;
    assert_eq!((d["numero"].as_i64(), d["aluno"]["nome"].as_str(), d["matricula"]["classe"].as_str(), d["director"].as_str()), (Some(1), Some("Ana Silva"), Some("7.ª classe"), Some("Dra. Rosa Neto")));
    assert_eq!(rpc(&st, "escola.declaracaoObter", json!({ "id": d["id"] })).await["numero"], 1, "reimprime-se igual");
    rpc(&st, "escola.configGuardar", configuracao(json!({ "multa_automatica": true, "declaracoes_devedores": "BLOQUEAR" }))).await;
    assert!(rpc_err(&st, "escola.declaracao", json!({ "aluno_id": ana_id, "tipo": "MATRICULA", "confirmar_divida": true })).await.contains("não emite"));
    rpc(&st, "escola.configGuardar", configuracao(json!({ "multa_automatica": true }))).await;
    // a transferência: a matrícula acaba, as propinas deixam de sair e a declaração de transferência emite-se
    let carla_id = carla["aluno_id"].as_i64().unwrap();
    rpc(&st, "escola.transferir", json!({ "matricula_id": carla["id"], "escola_destino": "Escola n.º 123 do Lubango" })).await;
    assert_eq!(escalar(&st, &format!("SELECT COUNT(*) FROM alunos WHERE id = {carla_id} AND estado = 'TRANSFERIDO'")).await, 1);
    assert!(rpc_err(&st, "escola.declaracao", json!({ "aluno_id": carla_id, "tipo": "MATRICULA" })).await.contains("não está matriculado"));
    assert_eq!(rpc(&st, "escola.declaracao", json!({ "aluno_id": carla_id, "tipo": "TRANSFERENCIA" })).await["numero"], 2);
    assert!(rpc_err(&st, "escola.matricular", json!({ "aluno_id": carla_id, "turma_id": t8 })).await.contains("readmita"));
    rpc(&st, "escola.readmitir", json!({ "aluno_id": carla_id })).await;

    // ---------------------------------------------------------------- pedagógica: plano, notas, exames e pautas
    assert_eq!(rpc(&st, "escola.disciplinasHabituais", json!({ "nivel": "ciclo1" })).await["novas"], 12);
    assert_eq!(rpc(&st, "escola.disciplinasHabituais", json!({ "nivel": "ciclo1" })).await["novas"], 0, "não se repetem");
    let lp = escalar(&st, "SELECT id FROM disciplinas WHERE nome = 'Língua Portuguesa'").await;
    let mat = escalar(&st, "SELECT id FROM disciplinas WHERE nome = 'Matemática'").await;
    sqlx::query("INSERT INTO funcionarios (nome) VALUES ('Prof. João Lunda')").execute(&st.pool).await.unwrap();
    let prof = escalar(&st, "SELECT id FROM funcionarios WHERE nome = 'Prof. João Lunda'").await;
    rpc(&st, "escola.planoGuardar", json!({ "turma_id": t7, "linhas": [
        { "disciplina_id": lp, "professor_id": prof, "carga_semanal": 5, "exame": true, "obrigatoria_positiva": true },
        { "disciplina_id": mat, "carga_semanal": 5 }
    ] })).await;
    let professores = rpc(&st, "escola.professores", Value::Null).await;
    assert_eq!(professores["professores"].as_array().unwrap().iter().find(|p| p["id"] == prof).unwrap()["disciplinas"], 1);
    let eu = rpc(&st, "auth.sessao", Value::Null).await["id"].as_i64().unwrap();
    rpc(&st, "escola.professorGuardar", json!({ "funcionario_id": prof, "utilizador_id": eu })).await;
    let ana_m = ana["id"].as_i64().unwrap();
    for (t, lp_notas, mat_notas) in [(1, [12, 14, 10], [8, 8, 8]), (2, [13, 13, 13], [9, 9, 9]), (3, [14, 14, 14], [7, 7, 7])] {
        rpc(&st, "escola.notasGuardar", json!({ "turma_id": t7, "disciplina_id": lp, "trimestre": t, "notas": [{ "matricula_id": ana_m, "mac": lp_notas[0], "npp": lp_notas[1], "npt": lp_notas[2] }] })).await;
        rpc(&st, "escola.notasGuardar", json!({ "turma_id": t7, "disciplina_id": mat, "trimestre": t, "notas": [{ "matricula_id": ana_m, "mac": mat_notas[0], "npp": mat_notas[1], "npt": mat_notas[2] }] })).await;
    }
    assert!(rpc_err(&st, "escola.notasGuardar", json!({ "turma_id": t7, "disciplina_id": lp, "trimestre": 1, "notas": [{ "matricula_id": ana_m, "mac": 25 }] })).await.contains("entre 0 e 20"));
    let fis = escalar(&st, "SELECT id FROM disciplinas WHERE nome = 'Física'").await;
    assert!(rpc_err(&st, "escola.notasGuardar", json!({ "turma_id": t7, "disciplina_id": fis, "trimestre": 1, "notas": [] })).await.contains("plano"));
    assert!(rpc_err(&st, "escola.examesGuardar", json!({ "turma_id": t7, "disciplina_id": mat, "notas": [{ "matricula_id": ana_m, "nota": 10 }] })).await.contains("não tem exame"));
    rpc(&st, "escola.examesGuardar", json!({ "turma_id": t7, "disciplina_id": lp, "notas": [{ "matricula_id": ana_m, "nota": 11 }] })).await;
    let n = rpc(&st, "escola.notas", json!({ "turma_id": t7, "disciplina_id": lp, "trimestre": 3 })).await;
    let na = n["alunos"].as_array().unwrap().iter().find(|a| a["matricula_id"] == ana_m).unwrap().clone();
    assert_eq!((na["mt"].as_f64(), na["mfd"].as_f64(), na["cf"].as_f64()), (Some(14.0), Some(13.0), Some(12.0)), "13 × 0,6 + 11 × 0,4 = 12,2 → 12: {na}");
    let pauta = rpc(&st, "escola.pauta", json!({ "turma_id": t7 })).await;
    let pa = pauta["alunos"].as_array().unwrap().iter().find(|a| a["matricula_id"] == ana_m).unwrap().clone();
    assert_eq!((pa["valores"][lp.to_string()]["cf"].as_f64(), pa["valores"][mat.to_string()]["cf"].as_f64()), (Some(12.0), Some(8.0)));
    assert_eq!((pa["negativas"].as_i64(), pa["resultado"].as_str()), (Some(1), Some("TRANSITA")), "uma negativa, e não na disciplina que não a admite: {pa}");
    let t1 = rpc(&st, "escola.pauta", json!({ "turma_id": t7, "trimestre": 1 })).await;
    assert_eq!(t1["alunos"].as_array().unwrap().iter().find(|a| a["matricula_id"] == ana_m).unwrap()["valores"][lp.to_string()]["mt"], 12.0);
    // as faltas: acima do limite, não transita; o resultado decide-se à mão
    let r = rpc(&st, "escola.faltasGuardar", json!({ "turma_id": t7, "data": hoje_txt, "disciplina_id": mat, "faltas": [{ "matricula_id": ana_m, "tipo": "INJUSTIFICADA" }] })).await;
    assert_eq!(r["marcadas"], 1);
    let chamada = rpc(&st, "escola.faltas", json!({ "turma_id": t7, "data": hoje_txt, "disciplina_id": mat })).await;
    assert_eq!(chamada["alunos"].as_array().unwrap().iter().find(|a| a["matricula_id"] == ana_m).unwrap()["tipo"], "INJUSTIFICADA");
    let amanha = (hoje + chrono::Duration::days(1)).format("%Y-%m-%d").to_string();
    assert!(rpc_err(&st, "escola.faltasGuardar", json!({ "turma_id": t7, "data": amanha, "faltas": [] })).await.contains("ainda não chegaram"));
    rpc(&st, "escola.configGuardar", configuracao(json!({ "multa_automatica": true, "faltas_limite": 1 }))).await;
    let pa = rpc(&st, "escola.pauta", json!({ "turma_id": t7 })).await["alunos"].as_array().unwrap().iter().find(|a| a["matricula_id"] == ana_m).unwrap().clone();
    assert_eq!(pa["resultado"], "NAO_TRANSITA", "faltas injustificadas acima do limite");
    rpc(&st, "escola.resultadoGuardar", json!({ "matricula_id": ana_m, "resultado": "TRANSITA" })).await;
    let pa = rpc(&st, "escola.pauta", json!({ "turma_id": t7 })).await["alunos"].as_array().unwrap().iter().find(|a| a["matricula_id"] == ana_m).unwrap().clone();
    assert_eq!((pa["resultado"].as_str(), pa["resultado_manual"].as_bool()), (Some("TRANSITA"), Some(true)));
    let fechar = rpc(&st, "escola.resultadosFechar", json!({ "turma_id": t7 })).await;
    assert_eq!(fechar["por_decidir"], 2, "o Rui e o Bruno ainda sem notas: {fechar}");
    let b = rpc(&st, "escola.boletim", json!({ "matricula_id": ana_m })).await;
    assert_eq!((b["disciplinas"].as_array().map(Vec::len), b["resultado"].as_str()), (Some(2), Some("TRANSITA")));
    let resumo = rpc(&st, "escola.faltasResumo", json!({ "turma_id": t7 })).await;
    assert_eq!(resumo["alunos"].as_array().unwrap().iter().find(|a| a["matricula_id"] == ana_m).unwrap()["excedeu"], true);
    assert!(rpc_err(&st, "escola.planoGuardar", json!({ "turma_id": t7, "linhas": [{ "disciplina_id": mat }] })).await.contains("já tem notas"));

    // horários: nem a turma, nem o professor, nem a sala em dois sítios à mesma hora
    rpc(&st, "escola.horarioGuardar", json!({ "turma_id": t7, "dia": 1, "inicio": "7:30", "fim": "08:15", "disciplina_id": lp, "sala": "Sala 1" })).await;
    assert!(rpc_err(&st, "escola.horarioGuardar", json!({ "turma_id": t7, "dia": 1, "inicio": "08:00", "fim": "08:45", "disciplina_id": mat })).await.contains("A turma já tem"));
    assert!(rpc_err(&st, "escola.horarioGuardar", json!({ "turma_id": t8, "dia": 1, "inicio": "07:45", "fim": "08:30", "disciplina_id": mat, "sala": "Sala 1" })).await.contains("sala"));
    assert!(rpc_err(&st, "escola.horarioGuardar", json!({ "turma_id": t8, "dia": 1, "inicio": "07:30", "fim": "08:00", "disciplina_id": mat, "professor_id": prof })).await.contains("professor"));
    rpc(&st, "escola.horarioGuardar", json!({ "turma_id": t7, "dia": 1, "inicio": "08:15", "fim": "09:00", "disciplina_id": mat })).await;
    let h = rpc(&st, "escola.horario", json!({ "turma_id": t7 })).await;
    assert_eq!((h.as_array().map(Vec::len), h[0]["professor"].as_str()), (Some(2), Some("Prof. João Lunda")), "o professor da disciplina, quando não se diz outro");
    let ap = rpc(&st, "escola.aproveitamento", json!({})).await;
    let setima = ap["classes"].as_array().unwrap().iter().find(|c| c["classe"] == "7.ª classe").unwrap().clone();
    assert_eq!((setima["matriculados"]["total"].as_i64(), setima["aprovados"]["f"].as_i64()), (Some(3), Some(1)), "{setima}");

    // ---------------------------------------------------------------- passagem de ano
    let ano2 = rpc(&st, "escola.anoGuardar", json!({ "designacao": "2027/2028", "inicio": m1(8), "fim": m1(17) })).await["id"].as_i64().unwrap();
    let t8b = rpc(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano2, "classe": "8.ª classe", "turma": "A", "propina": 3200000 })).await["id"].as_i64().unwrap();
    let t7b = rpc(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano2, "classe": "7.ª classe", "turma": "A", "propina": 3200000 })).await["id"].as_i64().unwrap();
    let s = rpc(&st, "escola.passagemSugestao", json!({ "de_ano_id": ano, "para_ano_id": ano2 })).await;
    let sete = s["de"].as_array().unwrap().iter().find(|t| t["id"] == t7).unwrap().clone();
    assert_eq!((sete["para_turma_id"].as_i64(), sete["repetir_turma_id"].as_i64(), sete["transitam"].as_i64()), (Some(t8b), Some(t7b), Some(1)), "{sete}");
    let r = rpc(&st, "escola.passagemAno", json!({ "de_ano_id": ano, "para_ano_id": ano2, "primeiro_mes": m1(8),
        "mapa": [{ "de_turma_id": t7, "para_turma_id": t8b, "repetir_turma_id": t7b }] })).await;
    assert_eq!(r["matriculados"], 3, "{r}");
    let desconto_rui: f64 = sqlx::query_scalar("SELECT desconto FROM matriculas WHERE aluno_id = ? AND ano_lectivo_id = ?").bind(rui_id).bind(ano2).fetch_one(&st.pool).await.unwrap();
    assert_eq!(desconto_rui, 10.0, "o desconto de irmãos volta a calcular-se no ano novo");
    assert_eq!(rpc(&st, "escola.passagemAno", json!({ "de_ano_id": ano, "para_ano_id": ano2, "mapa": [{ "de_turma_id": t7, "para_turma_id": t8b }] })).await["matriculados"], 0, "repetir não duplica");

    // ---------------------------------------------------------------- o portal dos encarregados
    let portal = |caminho: &'static str, corpo: Value| {
        let st = &st;
        async move { super::escola_portal::api(st, caminho, &corpo.to_string(), "10.0.0.7").await }
    };
    assert_eq!(portal("/portal/api/entrar", json!({ "codigo": "E-0001", "pin": "123456" })).await.0, 404, "o portal começa desligado");
    rpc(&st, "escola.configGuardar", configuracao(json!({ "multa_automatica": true, "portal_activo": true, "portal_texto": "Reuniões de pais na sexta-feira." }))).await;
    let acesso = rpc(&st, "escola.portalAcessoCriar", json!({ "encarregado_id": maria })).await;
    let (codigo, pin) = (acesso["codigo"].as_str().unwrap().to_string(), acesso["pin"].as_str().unwrap().to_string());
    assert!(acesso["whatsapp"].as_str().unwrap().starts_with("https://wa.me/244923000111"));
    let errado = if pin == "000000" { "111111" } else { "000000" };
    assert_eq!(portal("/portal/api/entrar", json!({ "codigo": codigo, "pin": errado })).await.0, 401);
    let (estado, v) = portal("/portal/api/entrar", json!({ "codigo": codigo.to_lowercase(), "pin": pin })).await;
    assert_eq!(estado, 200, "{v}");
    let token = v["token"].as_str().unwrap().to_string();
    let (estado, dados) = portal("/portal/api/dados", json!({ "token": token })).await;
    assert_eq!(estado, 200, "{dados}");
    let nomes: Vec<&str> = dados["alunos"].as_array().unwrap().iter().filter_map(|a| a["nome"].as_str()).collect();
    assert_eq!(nomes, vec!["Ana Silva", "Bia Silva", "Rui Silva"], "só os educandos da Maria");
    assert!(dados["em_divida"].as_i64().unwrap() > 0 && !dados["documentos"].as_array().unwrap().is_empty());
    assert_eq!(dados["texto"], "Reuniões de pais na sexta-feira.");
    assert_eq!(portal("/portal/api/dados", json!({ "token": "inventado" })).await.0, 401);
    rpc(&st, "escola.portalAcessoActivo", json!({ "encarregado_id": maria, "ativo": false })).await;
    assert_eq!(portal("/portal/api/dados", json!({ "token": token })).await.0, 401, "desligar o acesso termina a sessão");
    assert_eq!(portal("/portal/api/entrar", json!({ "codigo": codigo, "pin": pin })).await.0, 403);

    // ---------------------------------------------------------------- importar a lista da turma e a das turmas
    let csv = "LISTA NOMINAL DA 7.ª CLASSE - TURMA A\n\
Nº;Nome do Aluno;Data de Nascimento;Sexo;Encarregado de Educação;Contacto\n\
1;Daniel Neto;05/06/2014;M;Joana Neto;923 111 222\n\
2;Eva Neto;14-02-2016;F;Joana Neto;+244 923111222\n\
3;Fábio Lopes;2013-09-30;Masculino;;924 000 000\n\
4;Gina Sá;ontem;F;Pedro Sá;925 555 555\n\
;Total: 4 alunos\n";
    let f = pasta.join("lista-7a.csv");
    std::fs::write(&f, csv).unwrap();
    let caminho = f.display().to_string();
    let a = rpc(&st, "importar.analisarFolha", json!({ "caminho": caminho })).await;
    let folha = &a["folhas"][0];
    assert_eq!(folha["tipo"], "alunos", "{folha}");
    let r = &folha["resumo_alunos"];
    assert_eq!((r["alunos"].as_i64(), r["rapazes"].as_i64(), r["raparigas"].as_i64(), r["datas"].as_i64(), r["datas_nao_lidas_total"].as_i64()), (Some(4), Some(2), Some(2), Some(3), Some(1)), "{r}");
    assert_eq!((r["classe"].as_i64(), r["turma"].as_str()), (Some(7), Some("A")));
    let pedido = json!({ "caminho": caminho, "tipo": "alunos", "colunas": folha["colunas"]["alunos"], "simular": true, "matricular": true, "ano_lectivo_id": ano });
    let s = rpc(&st, "importar.executarFolha", pedido.clone()).await;
    assert_eq!((s["novos"].as_i64(), s["matriculados"].as_i64(), s["encarregados_novos"].as_i64()), (Some(4), Some(4), Some(2)), "{s}");
    assert_eq!(escalar(&st, "SELECT COUNT(*) FROM alunos").await, 5, "a simulação não grava");
    let mut real = pedido.clone();
    real["simular"] = json!(false);
    let r = rpc(&st, "importar.executarFolha", real.clone()).await;
    assert_eq!((r["novos"].as_i64(), r["matriculados"].as_i64()), (Some(4), Some(4)), "{r}");
    let avisos = r["avisos"].to_string();
    assert!(avisos.contains("não se leu") && avisos.contains("próprio aluno"), "{avisos}");
    let (daniel, eva): (Option<i64>, Option<i64>) = sqlx::query_as(
        "SELECT (SELECT encarregado_id FROM alunos WHERE nome = 'Daniel Neto'), (SELECT encarregado_id FROM alunos WHERE nome = 'Eva Neto')",
    )
    .fetch_one(&st.pool)
    .await
    .unwrap();
    assert!(daniel.is_some() && daniel == eva, "os irmãos ficam com o mesmo encarregado (o mesmo telefone)");
    let eva_desconto: f64 = sqlx::query_scalar("SELECT m.desconto FROM matriculas m JOIN alunos a ON a.id = m.aluno_id WHERE a.nome = 'Eva Neto'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(eva_desconto, 10.0, "e o desconto de irmãos");
    let nascimento: Option<String> = sqlx::query_scalar("SELECT data_nascimento FROM alunos WHERE nome = 'Eva Neto'").fetch_one(&st.pool).await.unwrap();
    assert_eq!(nascimento.as_deref(), Some("2016-02-14"));
    let repetidos = escalar(&st, &format!("SELECT COUNT(*) FROM (SELECT numero FROM matriculas WHERE turma_id = {t7} AND estado = 'ACTIVA' GROUP BY numero HAVING COUNT(*) > 1)")).await;
    assert_eq!(repetidos, 0, "os números da folha não repetem os da turma");
    let outra = rpc(&st, "importar.executarFolha", real).await;
    assert_eq!((outra["novos"].as_i64(), outra["existentes"].as_i64(), outra["matriculados"].as_i64()), (Some(0), Some(4), Some(0)), "outra vez: nada se duplica: {outra}");

    let csv = "Classe;Turma;Propina;Turno;Sala\n9;A;35 000,00;Manhã;Sala 9\n9;B;35000;tarde;\n";
    let f = pasta.join("turmas.csv");
    std::fs::write(&f, csv).unwrap();
    let caminho = f.display().to_string();
    let a = rpc(&st, "importar.analisarFolha", json!({ "caminho": caminho })).await;
    assert_eq!(a["folhas"][0]["tipo"], "turmas");
    let r = rpc(&st, "importar.executarFolha", json!({ "caminho": caminho, "tipo": "turmas", "colunas": a["folhas"][0]["colunas"]["turmas"], "ano_lectivo_id": ano2 })).await;
    assert_eq!(r["novos"], 2, "{r}");
    let (propina, turno): (i64, String) = sqlx::query_as("SELECT propina, turno FROM turmas WHERE ano_lectivo_id = ? AND classe = '9.ª classe' AND turma = 'A'").bind(ano2).fetch_one(&st.pool).await.unwrap();
    assert_eq!((propina, turno.as_str()), (3500000, "Manhã"));

    let auditoria = escalar(&st, "SELECT COUNT(*) FROM auditoria WHERE acao = 'ESCOLA'").await;
    assert!(auditoria >= 30, "tudo fica na auditoria ({auditoria})");
    st.pool.close().await;
    let _ = std::fs::remove_dir_all(&pasta);
}

/// O calendário escolar (migração 0085): marcar, corrigir, ver por intervalo e só os próximos, as validações e
/// apagar.
#[tokio::test]
async fn calendario_escolar() {
    let pasta = std::env::temp_dir().join(format!("kangest-calendario-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let mut st = AppState::new(db::abrir(&pasta.join("kigest.db")).await.unwrap());
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Colégio Kianda", "nif": "5000000000" }, "admin": { "nome": "Admin", "login": "admin", "senha": "1234" },
        "modo": "escola", "ramo": "servicos" })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let ano = rpc(&st, "escola.anoGuardar", json!({ "designacao": "2026/2027", "inicio": "2026-09", "fim": "2027-06", "corrente": true })).await["id"].as_i64().unwrap();
    let turma = rpc(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano, "classe": "7.ª classe", "turma": "A", "propina": 2500000 })).await["id"].as_i64().unwrap();

    let provas = rpc(&st, "escola.eventoGuardar", json!({ "titulo": "Provas do 1.º trimestre", "tipo": "PROVA", "inicio": "2026-11-23", "fim": "2026-11-27" })).await["id"].as_i64().unwrap();
    rpc(&st, "escola.eventoGuardar", json!({ "titulo": "Reunião de pais", "tipo": "reuniao", "inicio": "2026-10-10", "turma_id": turma, "descricao": "Às 15h, na sala 3" })).await;
    rpc(&st, "escola.eventoGuardar", json!({ "titulo": "Dia da Independência", "tipo": "FERIADO", "inicio": "2026-11-11" })).await;

    let todos = rpc(&st, "escola.eventos", json!({})).await;
    let todos = todos.as_array().unwrap();
    assert_eq!(todos.len(), 3, "os do ano corrente (a data diz o ano)");
    assert_eq!(todos[0]["titulo"], "Reunião de pais", "por ordem de data");
    assert_eq!(todos[0]["tipo"], "REUNIAO");
    assert_eq!(todos[0]["fim"], "2026-10-10", "num dia, o fim é o início");
    assert_eq!(todos[0]["turma"], "7.ª classe A");
    assert_eq!(todos[0]["ano_lectivo_id"], ano);

    let novembro = rpc(&st, "escola.eventos", json!({ "de": "2026-11-12", "ate": "2026-11-30" })).await;
    assert_eq!(novembro.as_array().unwrap().len(), 1, "as provas tocam o intervalo; o feriado do dia 11 não");
    let proximo = rpc(&st, "escola.eventos", json!({ "de": "2026-11-01", "limite": 1 })).await;
    assert_eq!(proximo[0]["titulo"], "Dia da Independência");

    rpc(&st, "escola.eventoGuardar", json!({ "id": provas, "titulo": "Provas do 1.º trimestre", "tipo": "PROVA", "inicio": "2026-11-24", "fim": "2026-11-28" })).await;
    let p = rpc(&st, "escola.eventos", json!({ "de": "2026-11-24", "ate": "2026-11-24" })).await;
    assert_eq!(p[0]["fim"], "2026-11-28", "corrigido");

    assert!(rpc_err(&st, "escola.eventoGuardar", json!({ "titulo": "  ", "inicio": "2026-11-24" })).await.contains("Escreva"));
    assert!(rpc_err(&st, "escola.eventoGuardar", json!({ "titulo": "X", "inicio": "2026-11-24", "fim": "2026-11-20" })).await.contains("fim"));
    assert!(rpc_err(&st, "escola.eventoGuardar", json!({ "titulo": "X", "inicio": "2026-11-24", "tipo": "FESTA" })).await.contains("desconhecido"));
    assert!(rpc_err(&st, "escola.eventoGuardar", json!({ "titulo": "X", "inicio": "24/11/2026" })).await.contains("data inválida"));

    rpc(&st, "escola.eventoApagar", json!({ "id": provas })).await;
    assert_eq!(rpc(&st, "escola.eventos", json!({})).await.as_array().unwrap().len(), 2);
    assert!(!rpc_err(&st, "escola.eventoApagar", json!({ "id": provas })).await.is_empty(), "já não existe");
    let _ = std::fs::remove_dir_all(&pasta);
}

/// Servidor de demonstração da escola, para a auditoria visual (corre com
/// `cargo test servidor_demo_escola -- --ignored --nocapture`): um colégio com seis turmas e trinta alunos, as
/// propinas de quatro meses (a maioria paga, algumas vencidas), o plano, notas do 1.º trimestre, faltas, um horário e
/// o portal ligado. Servidor de rede na porta 7799 (chave `auditoria123`), como o `servidor_demo` da loja, e o posto
/// com token `auditoria` já autenticado.
#[tokio::test(flavor = "multi_thread")]

#[ignore]
async fn servidor_demo_escola() {
    let pasta = std::env::temp_dir().join("kigest-auditoria-escola");
    let _ = std::fs::remove_dir_all(&pasta);
    std::fs::create_dir_all(&pasta).unwrap();
    let mut st = AppState::new(db::abrir(&pasta.join("kigest.db")).await.unwrap());
    st.pasta_dados = pasta.clone();
    st.pasta_exportacao = pasta.clone();
    st.carregar_posto(1).await.unwrap();
    rpc(&st, "setup.inicializar", json!({ "empresa": { "nome": "Colégio Esperança", "nif": "5417000123", "endereco": "Rua da Missão, 12", "localidade": "Huambo", "telefone": "923 000 456" },
        "admin": { "nome": "Direcção", "login": "admin", "senha": "1234" }, "modo": "escola", "ramo": "servicos",
        "base": { "familias": ["Propinas e emolumentos"], "artigos": [
            { "referencia": "PROP", "descricao": "Propina mensal", "familia": "Propinas e emolumentos", "preco": 2500000, "unidade": "MES", "motivo_isencao": "M21" },
            { "referencia": "MATR", "descricao": "Matrícula", "familia": "Propinas e emolumentos", "preco": 1500000, "motivo_isencao": "M21" }
        ] } })).await;
    rpc(&st, "auth.login", json!({ "login": "admin", "senha": "1234" })).await;
    let hoje = chrono::Local::now().date_naive();
    let m1 = |n: i32| {
        let d = hoje.with_day(1).unwrap();
        let d = if n >= 0 { d.checked_add_months(chrono::Months::new(n as u32)) } else { d.checked_sub_months(chrono::Months::new((-n) as u32)) };
        d.unwrap().format("%Y-%m").to_string()
    };
    let dia = |n: i64| (hoje - chrono::Duration::days(n)).format("%Y-%m-%d").to_string();
    rpc(&st, "escola.configGuardar", configuracao(json!({ "portal_activo": true, "portal_texto": "Reunião de pais no sábado, às 9h." }))).await;
    let ano = rpc(&st, "escola.anoGuardar", json!({ "designacao": format!("{}/{}", hoje.year(), hoje.year() + 1), "inicio": m1(-3), "fim": m1(6) })).await["id"].as_i64().unwrap();
    let matr = escalar(&st, "SELECT id FROM artigos WHERE referencia = 'MATR'").await;

    // as turmas, do primário ao II ciclo
    let mut turmas = Vec::new();
    for (classe, turma, propina, turno) in [
        ("1.ª classe", "A", 2500000, "Manhã"),
        ("4.ª classe", "A", 2500000, "Manhã"),
        ("7.ª classe", "A", 3500000, "Manhã"),
        ("7.ª classe", "B", 3500000, "Tarde"),
        ("9.ª classe", "A", 3500000, "Tarde"),
        ("10.ª classe", "Ciências", 4500000, "Manhã"),
    ] {
        let id = rpc(&st, "escola.turmaGuardar", json!({ "ano_lectivo_id": ano, "classe": classe, "turma": turma, "propina": propina, "turno": turno, "capacidade": 35 })).await["id"].as_i64().unwrap();
        turmas.push(id);
    }

    // trinta alunos, com encarregados (há irmãos) e uma bolsa
    let nomes = [
        ("Ana Kiluange", "F"), ("Bruno Ndala", "M"), ("Carla Muhongo", "F"), ("Daniel Tchiyevo", "M"), ("Elsa Kaputo", "F"), ("Filipe Sacuvaia", "M"),
        ("Graça Chilombo", "F"), ("Hélder Lussati", "M"), ("Inês Tchipilica", "F"), ("João Kassoma", "M"), ("Laura Ngueve", "F"), ("Mário Kalandula", "M"),
        ("Nádia Cassoma", "F"), ("Osvaldo Chimuku", "M"), ("Paula Sapalo", "F"), ("Quintino Ndembo", "M"), ("Rosa Ekuikui", "F"), ("Sérgio Tchikaya", "M"),
        ("Teresa Bundo", "F"), ("Ulisses Mbandi", "M"), ("Vânia Katanha", "F"), ("Wilson Chitumba", "M"), ("Yolanda Nambi", "F"), ("Zacarias Kambundo", "M"),
        ("Alice Tchinhama", "F"), ("Bento Kalueyo", "M"), ("Celeste Huvi", "F"), ("Domingos Chipango", "M"), ("Eunice Lumbo", "F"), ("Fausto Chilala", "M"),
    ];
    let mut matriculas: Vec<(i64, i64)> = Vec::new(); // (turma, matrícula)
    let mut encarregado_anterior: Option<i64> = None;
    for (k, (nome, sexo)) in nomes.iter().enumerate() {
        let turma = turmas[k % turmas.len()];
        let apelido = nome.split(' ').nth(1).unwrap_or("Silva");
        // de cinco em cinco alunos, um irmão do anterior (o mesmo encarregado)
        let encarregado = match (k % 5 == 4, encarregado_anterior) {
            (true, Some(e)) => json!({ "encarregado_id": e }),
            _ => json!({ "encarregado": { "nome": format!("{} {apelido}", if k % 2 == 0 { "Maria" } else { "José" }), "telefone": format!("92{:07}", 3000100 + k), "email": format!("encarregado{k}@exemplo.ao") } }),
        };
        let mut pedido = json!({ "aluno": { "nome": nome, "sexo": sexo, "data_nascimento": format!("{}-0{}-1{}", 2008 + (k % 12), 1 + k % 9, k % 9) },
            "turma_id": turma, "primeiro_mes": m1(-3), "emolumentos": [{ "artigo_id": matr }] });
        for (c, v) in encarregado.as_object().unwrap() {
            pedido[c] = v.clone();
        }
        if k == 7 {
            pedido["desconto"] = json!(100);
        }
        let r = rpc(&st, "escola.matricular", pedido).await;
        encarregado_anterior = r["entidade_id"].as_i64();
        matriculas.push((turma, r["id"].as_i64().unwrap()));
    }

    // as propinas: facturadas, a maioria paga, algumas já vencidas
    let p = rpc(&st, "escola.propinas", json!({})).await;
    let e = rpc(&st, "avencas.emitir", json!({ "ids": p["avencas_por_facturar"].clone() })).await;
    assert!(e["erros"].as_array().unwrap().is_empty(), "{e}");
    let docs: Vec<(i64, i64, i64)> = sqlx::query_as(
        "SELECT d.id, d.entidade_id, d.total FROM documentos d WHERE d.tipo_codigo IN ('FT', 'FR') AND d.estado = 'N' AND d.total > 0 ORDER BY d.id",
    )
    .fetch_all(&st.pool)
    .await
    .unwrap();
    for (k, (id, entidade, total)) in docs.iter().enumerate() {
        if k % 10 < 7 {
            let modo = if k % 3 == 0 { "NU" } else { "TB" };
            rpc(&st, "documentos.emitir", json!({ "tipo": "RC", "entidade_id": entidade, "liquidar": [{ "documento_id": id, "valor": total }], "pagamentos": [{ "modo": modo, "valor": total }] })).await;
        } else if k % 10 == 7 {
            sqlx::query("UPDATE documentos SET data_vencimento = date('now', '-25 days') WHERE id = ?").bind(id).execute(&st.pool).await.unwrap();
        }
    }

    // o calendário escolar: o que vem aí (o painel mostra os próximos) e uma reunião que já passou
    let daqui = |n: i64| (hoje + chrono::Duration::days(n)).format("%Y-%m-%d").to_string();
    for (titulo, tipo, de, ate, turma, notas) in [
        ("Reunião de pais e encarregados", "REUNIAO", daqui(-12), daqui(-12), None, "Às 15h, no salão"),
        ("Entrega dos boletins do 1.º trimestre", "EVENTO", daqui(3), daqui(3), None, "Das 8h às 12h, na secretaria"),
        ("Interrupção lectiva do Natal", "INTERRUPCAO", daqui(5), daqui(19), None, ""),
        ("Provas do 2.º trimestre", "PROVA", daqui(45), daqui(49), None, ""),
        ("Visita de estudo ao Museu da Escravatura", "EVENTO", daqui(30), daqui(30), Some(turmas[3]), "Autorização assinada pelo encarregado"),
    ] {
        rpc(&st, "escola.eventoGuardar", json!({ "titulo": titulo, "tipo": tipo, "inicio": de, "fim": ate, "turma_id": turma, "descricao": notas })).await;
    }

    // a parte pedagógica: disciplinas, professores, plano, notas, faltas e um horário
    for nivel in ["primario", "ciclo1", "ciclo2"] {
        rpc(&st, "escola.disciplinasHabituais", json!({ "nivel": nivel })).await;
    }
    for prof in ["Prof.ª Luísa Ngola", "Prof. Abel Tchissola", "Prof.ª Marta Kandimba"] {
        sqlx::query("INSERT INTO funcionarios (nome) VALUES (?)").bind(prof).execute(&st.pool).await.unwrap();
    }
    let profs: Vec<i64> = sqlx::query_scalar("SELECT id FROM funcionarios ORDER BY id").fetch_all(&st.pool).await.unwrap();
    let lp = escalar(&st, "SELECT id FROM disciplinas WHERE nome = 'Língua Portuguesa'").await;
    let mat = escalar(&st, "SELECT id FROM disciplinas WHERE nome = 'Matemática'").await;
    let fis = escalar(&st, "SELECT id FROM disciplinas WHERE nome = 'Física'").await;
    for &t in &turmas[2..] {
        rpc(&st, "escola.planoGuardar", json!({ "turma_id": t, "linhas": [
            { "disciplina_id": lp, "professor_id": profs[0], "carga_semanal": 5, "exame": true, "obrigatoria_positiva": true },
            { "disciplina_id": mat, "professor_id": profs[1], "carga_semanal": 5, "obrigatoria_positiva": true },
            { "disciplina_id": fis, "professor_id": profs[2], "carga_semanal": 3 }
        ] })).await;
    }
    for &t in &turmas[2..4] {
        let da_turma: Vec<i64> = matriculas.iter().filter(|(x, _)| *x == t).map(|(_, m)| *m).collect();
        for (d, base) in [(lp, 12), (mat, 10), (fis, 11)] {
            let notas: Vec<Value> = da_turma.iter().enumerate().map(|(k, m)| {
                let n = (base + (k as i64 * 3) % 8 - 2).clamp(5, 19);
                json!({ "matricula_id": m, "mac": n, "npp": (n + 1).min(20), "npt": n })
            }).collect();
            rpc(&st, "escola.notasGuardar", json!({ "turma_id": t, "disciplina_id": d, "trimestre": 1, "notas": notas })).await;
        }
        for (n, k) in [(1, 0usize), (2, 2), (6, 1)] {
            if let Some(m) = da_turma.get(k) {
                rpc(&st, "escola.faltasGuardar", json!({ "turma_id": t, "data": dia(n), "disciplina_id": mat, "faltas": [{ "matricula_id": m, "tipo": if n == 6 { "JUSTIFICADA" } else { "INJUSTIFICADA" } }] })).await;
            }
        }
    }
    for (d, inicio, fim, disciplina, sala) in [(1, "07:30", "08:15", lp, "Sala 3"), (1, "08:15", "09:00", mat, "Sala 3"), (2, "07:30", "08:15", fis, "Laboratório"), (3, "07:30", "08:15", mat, "Sala 3")] {
        rpc(&st, "escola.horarioGuardar", json!({ "turma_id": turmas[2], "dia": d, "inicio": inicio, "fim": fim, "disciplina_id": disciplina, "sala": sala })).await;
    }

    // servidor de rede + posto da auditoria já autenticado
    let arc = std::sync::Arc::new(st);
    crate::rede::registar_estado(arc.clone());
    let cfg = crate::rede::Config { modo: "servidor".into(), porta: 7799, servidor: String::new(), chave: "auditoria123".into(), sal: String::new(), web: true };
    crate::rede::iniciar_servidor(arc.clone(), &cfg).expect("servidor");
    let cliente = crate::rede::Config { modo: "cliente".into(), servidor: "127.0.0.1:7799".into(), ..cfg.clone() };
    crate::rede::pedir_com_token(&cliente, "auditoria", "auth.login", json!({ "login": "admin", "senha": "1234" }), 1, "Auditoria").expect("entrar");
    eprintln!("SERVIDOR-DEMO-ESCOLA-PRONTO porta 7799");
    tokio::time::sleep(std::time::Duration::from_secs(3 * 3600)).await;
}
