// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! A importação das listas da escola, a partir da folha de cálculo (importar_folha.rs lê o ficheiro, encontra os
//! títulos e sugere as colunas; aqui grava-se, na mesma transacção, para a simulação desfazer tudo):
//!
//! - **lista de alunos** (a lista da turma): cada aluno ganha a ficha (o processo) ou completa a que já tinha — pelo n.º
//!   de processo, pelo documento, pelo nome e a data de nascimento, ou só pelo nome quando é o único. O encarregado
//!   encontra-se pelo telefone (dois irmãos na folha, com o mesmo contacto, ficam com o mesmo encarregado) ou pelo nome,
//!   e cria-se se não existe. Com «matricular», cada um vai para a sua turma: a da coluna, a do título de cima («7.ª
//!   Classe — Turma B»), a do nome da folha («7B»), ou a escolhida no ecrã; as que faltam criam-se, se se pedir;
//! - **lista de turmas**: a classe, a letra, a propina, o turno, a sala e a capacidade, no ano lectivo escolhido.

use std::collections::{HashMap, HashSet};

use serde_json::{json, Value};
use sqlx::{Row, Sqlite, SqliteConnection, Transaction};

use super::escola::{self, EncarregadoNovoIn, PedidoMatricula};
use super::importar_folha::{centimos, classe_turma_de, data_de, normalizar, numero, sexo_da_linha, valor, ExecutarIn, Ignoradas};
use crate::error::{AppError, AppResult};

/// A classe e a letra da turma de uma linha: as colunas «Classe» e «Turma» (ou só «Turma» com «7A»).
fn classe_turma_da_linha(l: &[String], c: &HashMap<String, usize>) -> (Option<i64>, Option<String>) {
    let classe = valor(l, c, "classe");
    let turma = valor(l, c, "turma");
    let mut n = classe.and_then(escola::numero_da_classe);
    let mut letra = None;
    if let Some(t) = turma {
        let so_letra = t.chars().count() <= 3 && t.chars().all(char::is_alphanumeric) && !t.chars().all(|c| c.is_ascii_digit());
        if so_letra && !t.chars().next().is_some_and(|c| c.is_ascii_digit()) {
            letra = Some(t.to_uppercase());
        } else {
            let lido = classe_turma_de(t);
            n = n.or(lido.0);
            letra = lido.1;
        }
    }
    (n, letra)
}

/// O nome com que se cria uma classe: «7.ª classe» («Iniciação» para a 0).
fn rotulo_da_classe(n: i64) -> String {
    if n == 0 {
        "Iniciação".into()
    } else {
        format!("{n}.ª classe")
    }
}

/// Só os algarismos de um telefone, sem o indicativo (os 9 últimos), para encontrar o mesmo contacto escrito de outra
/// maneira («923 000 111», «+244923000111»).
fn telefone_chave(t: &str) -> String {
    let d: String = t.chars().filter(char::is_ascii_digit).collect();
    d.chars().rev().take(9).collect::<Vec<_>>().into_iter().rev().collect()
}

struct TurmaDoAno {
    id: i64,
    classe: Option<i64>,
    letra: String,
}

async fn turmas_do_ano(c: &mut SqliteConnection, ano: i64) -> AppResult<Vec<TurmaDoAno>> {
    Ok(sqlx::query("SELECT id, classe, turma FROM turmas WHERE ano_lectivo_id = ? AND ativo = 1")
        .bind(ano)
        .fetch_all(&mut *c)
        .await?
        .iter()
        .map(|r| TurmaDoAno { id: r.get("id"), classe: escola::numero_da_classe(&r.get::<String, _>("classe")), letra: r.get::<String, _>("turma").to_uppercase() })
        .collect())
}

/// A turma de uma classe e letra (sem letra: a única turma da classe).
fn encontrar<'a>(turmas: &'a [TurmaDoAno], classe: i64, letra: Option<&str>) -> Option<&'a TurmaDoAno> {
    let da_classe: Vec<&TurmaDoAno> = turmas.iter().filter(|t| t.classe == Some(classe)).collect();
    match letra {
        Some(l) => da_classe.into_iter().find(|t| t.letra.eq_ignore_ascii_case(l)),
        None if da_classe.len() == 1 => da_classe.first().copied(),
        None => None,
    }
}

/// O encarregado de uma linha: o da mesma folha (pelo nome e o telefone), um cliente com o mesmo telefone ou o mesmo
/// nome, ou um novo. Devolve o id e se foi criado agora.
async fn encarregado_da_linha(c: &mut SqliteConnection, cache: &mut HashMap<String, i64>, nome: &str, telefone: Option<&str>) -> AppResult<(i64, bool)> {
    let tel = telefone.map(telefone_chave).filter(|t| t.len() >= 9);
    let chave = format!("{}|{}", normalizar(nome), tel.clone().unwrap_or_default());
    if let Some(id) = cache.get(&chave) {
        return Ok((*id, false));
    }
    let mut id: Option<i64> = None;
    if let Some(t) = &tel {
        id = sqlx::query_scalar(
            "SELECT id FROM entidades WHERE id <> 1 AND tipo IN ('C', 'A') AND telefone IS NOT NULL
               AND substr(replace(replace(replace(replace(telefone, ' ', ''), '-', ''), '+', ''), '.', ''), -9) = ? ORDER BY id LIMIT 1",
        )
        .bind(t)
        .fetch_optional(&mut *c)
        .await?;
    }
    if id.is_none() {
        id = sqlx::query_scalar("SELECT id FROM entidades WHERE id <> 1 AND tipo IN ('C', 'A') AND nome = ? COLLATE NOCASE ORDER BY id LIMIT 1").bind(nome).fetch_optional(&mut *c).await?;
    }
    let (id, novo) = match id {
        Some(id) => (id, false),
        None => {
            let e = EncarregadoNovoIn { nome: nome.to_string(), nif: None, telefone: telefone.map(str::to_string), email: None, endereco: None };
            (escola::criar_encarregado(c, &e).await?, true)
        }
    };
    cache.insert(chave, id);
    Ok((id, novo))
}

/// A ficha do aluno que já existe: pelo n.º de processo, pelo documento, pelo nome e a data de nascimento, ou só pelo
/// nome quando é o único com esse nome (e a folha não traz a data).
async fn aluno_existente(c: &mut SqliteConnection, processo: Option<&str>, documento: Option<&str>, nome: &str, nascimento: Option<&str>) -> AppResult<Option<i64>> {
    if let Some(p) = processo {
        if let Some(id) = sqlx::query_scalar::<_, i64>("SELECT id FROM alunos WHERE processo = ?").bind(p).fetch_optional(&mut *c).await? {
            return Ok(Some(id));
        }
    }
    if let Some(d) = documento {
        if let Some(id) = sqlx::query_scalar::<_, i64>("SELECT id FROM alunos WHERE documento_numero = ?").bind(d).fetch_optional(&mut *c).await? {
            return Ok(Some(id));
        }
    }
    match nascimento {
        Some(n) => Ok(sqlx::query_scalar("SELECT id FROM alunos WHERE nome = ? COLLATE NOCASE AND data_nascimento = ? ORDER BY id LIMIT 1").bind(nome).bind(n).fetch_optional(&mut *c).await?),
        None => {
            let ids: Vec<i64> = sqlx::query_scalar("SELECT id FROM alunos WHERE nome = ? COLLATE NOCASE LIMIT 2").bind(nome).fetch_all(&mut *c).await?;
            Ok(if ids.len() == 1 { ids.first().copied() } else { None })
        }
    }
}

/// As linhas que ficaram com um aviso (mas entraram), agrupadas como as de fora.
fn linhas_de(lista: &[usize]) -> String {
    let mostrar = lista.iter().take(10).map(|n| n.to_string()).collect::<Vec<_>>().join(", ");
    if lista.len() > 10 {
        format!("{mostrar} e mais {}", lista.len() - 10)
    } else {
        mostrar
    }
}

pub(super) async fn alunos(tx: &mut Transaction<'_, Sqlite>, utilizador: i64, i: &ExecutarIn, linhas: &[Vec<String>], base: usize, da_folha: (Option<i64>, Option<String>)) -> AppResult<Value> {
    let c = &i.colunas;
    let cfg = escola::config(&mut **tx).await?;
    // o ano das matrículas: o escolhido, ou o da turma escolhida
    let ano: Option<i64> = match (i.ano_lectivo_id, i.turma_id) {
        (Some(a), _) => Some(a),
        (None, Some(t)) => sqlx::query_scalar("SELECT ano_lectivo_id FROM turmas WHERE id = ?").bind(t).fetch_optional(&mut **tx).await?,
        _ => None,
    };
    if let Some(t) = i.turma_id {
        let ok: Option<i64> = sqlx::query_scalar("SELECT id FROM turmas WHERE id = ? AND ano_lectivo_id = ?").bind(t).bind(ano).fetch_optional(&mut **tx).await?;
        if ok.is_none() {
            return Err(AppError::msg("A turma escolhida não é do ano lectivo escolhido."));
        }
    }
    let mut turmas = match ano {
        Some(a) => turmas_do_ano(tx, a).await?,
        None => Vec::new(),
    };
    let primeiro_mes = i.primeiro_mes.as_deref().map(str::trim).filter(|m| !m.is_empty());
    let mut encarregados: HashMap<String, i64> = HashMap::new();
    let (mut novos, mut existentes, mut actualizados, mut matriculados, mut turmas_novas, mut encarregados_novos, mut rapazes, mut raparigas) = (0, 0, 0, 0, 0, 0, 0, 0);
    let mut datas_por_ler: Vec<usize> = Vec::new();
    let mut o_proprio: Vec<usize> = Vec::new();
    let mut sem_turma: HashMap<String, Vec<usize>> = HashMap::new();
    let mut ja_matriculados: Vec<usize> = Vec::new();
    let mut ign = Ignoradas::default();
    let mut vistos: HashSet<String> = HashSet::new();
    for (n, l) in linhas.iter().enumerate() {
        let linha = base + n;
        let Some(nome) = valor(l, c, "nome") else {
            if l.iter().any(|x| !x.is_empty()) {
                ign.junta("sem nome", linha);
            }
            continue;
        };
        // a linha dos totais no fim da lista («Total: 32 alunos»)
        if normalizar(nome).starts_with("total") {
            continue;
        }
        if nome.chars().count() > 200 {
            ign.junta("o nome tem mais de 200 caracteres", linha);
            continue;
        }
        let escrito = valor(l, c, "data_nascimento");
        let nascimento = escrito.and_then(data_de);
        if escrito.is_some() && nascimento.is_none() {
            datas_por_ler.push(linha);
        }
        if !vistos.insert(format!("{}|{}", normalizar(nome), nascimento.clone().unwrap_or_default())) {
            ign.junta("repetida(s) na folha", linha);
            continue;
        }
        let sexo = sexo_da_linha(|campo| valor(l, c, campo));
        match sexo {
            Some("M") => rapazes += 1,
            Some("F") => raparigas += 1,
            _ => {}
        }
        let processo = valor(l, c, "processo");
        let documento = valor(l, c, "documento").map(|d| d.chars().filter(|c| !c.is_whitespace()).collect::<String>().to_uppercase());
        let telefone = valor(l, c, "telefone");
        let (pai, mae, morada, email, naturalidade) = (valor(l, c, "pai"), valor(l, c, "mae"), valor(l, c, "morada"), valor(l, c, "email"), valor(l, c, "naturalidade"));
        // um documento que já é de outro aluno não se repete
        let documento = match &documento {
            Some(d) => {
                let dono: Option<String> = sqlx::query_scalar("SELECT nome FROM alunos WHERE documento_numero = ?").bind(d).fetch_optional(&mut **tx).await?;
                match dono {
                    Some(outro) if normalizar(&outro) != normalizar(nome) => {
                        ign.junta("o documento já é de outro aluno", linha);
                        continue;
                    }
                    _ => Some(d.clone()),
                }
            }
            None => None,
        };
        let existente = aluno_existente(tx, processo, documento.as_deref(), nome, nascimento.as_deref()).await?;
        let aluno_id = match existente {
            Some(id) => {
                existentes += 1;
                // só se preenche o que falta
                let r = sqlx::query(
                    "UPDATE alunos SET sexo = COALESCE(sexo, ?1), data_nascimento = COALESCE(data_nascimento, ?2), documento_numero = COALESCE(documento_numero, ?3),
                         pai = COALESCE(pai, ?4), mae = COALESCE(mae, ?5), morada = COALESCE(morada, ?6), email = COALESCE(email, ?7),
                         naturalidade = COALESCE(naturalidade, ?8), alterado_em = datetime('now','localtime')
                     WHERE id = ?9 AND ((sexo IS NULL AND ?1 IS NOT NULL) OR (data_nascimento IS NULL AND ?2 IS NOT NULL) OR (documento_numero IS NULL AND ?3 IS NOT NULL)
                        OR (pai IS NULL AND ?4 IS NOT NULL) OR (mae IS NULL AND ?5 IS NOT NULL) OR (morada IS NULL AND ?6 IS NOT NULL) OR (email IS NULL AND ?7 IS NOT NULL)
                        OR (naturalidade IS NULL AND ?8 IS NOT NULL))",
                )
                .bind(sexo)
                .bind(&nascimento)
                .bind(&documento)
                .bind(pai)
                .bind(mae)
                .bind(morada)
                .bind(email)
                .bind(naturalidade)
                .bind(id)
                .execute(&mut **tx)
                .await?;
                if r.rows_affected() > 0 {
                    actualizados += 1;
                }
                id
            }
            None => {
                let livre = match processo {
                    Some(p) => sqlx::query_scalar::<_, i64>("SELECT id FROM alunos WHERE processo = ?").bind(p).fetch_optional(&mut **tx).await?.is_none().then(|| p.to_string()),
                    None => None,
                };
                let processo = match livre {
                    Some(p) => p,
                    None => escola::proximo_processo(tx).await?,
                };
                novos += 1;
                sqlx::query(
                    "INSERT INTO alunos (processo, nome, sexo, data_nascimento, documento_numero, pai, mae, morada, email, naturalidade, telefone)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                )
                .bind(&processo)
                .bind(nome)
                .bind(sexo)
                .bind(&nascimento)
                .bind(&documento)
                .bind(pai)
                .bind(mae)
                .bind(morada)
                .bind(email)
                .bind(naturalidade)
                // sem a coluna do encarregado, o contacto da linha é o do aluno
                .bind(if valor(l, c, "encarregado").is_none() { telefone } else { None })
                .execute(&mut **tx)
                .await?
                .last_insert_rowid()
            }
        };
        // o encarregado: o da coluna (com o telefone da linha)
        let encarregado = match valor(l, c, "encarregado") {
            Some(e) if e.chars().count() <= 200 => {
                let (id, novo) = encarregado_da_linha(tx, &mut encarregados, e, telefone).await?;
                if novo {
                    encarregados_novos += 1;
                }
                sqlx::query("UPDATE alunos SET encarregado_id = COALESCE(encarregado_id, ?) WHERE id = ?").bind(id).bind(aluno_id).execute(&mut **tx).await?;
                Some(id)
            }
            _ => sqlx::query_scalar::<_, Option<i64>>("SELECT encarregado_id FROM alunos WHERE id = ?").bind(aluno_id).fetch_one(&mut **tx).await?,
        };
        if !i.matricular {
            continue;
        }
        let Some(ano) = ano else { continue };
        // a turma: a escolhida no ecrã, a da linha, a do título de cima ou a do nome da folha
        let turma_id = match i.turma_id {
            Some(t) => Some(t),
            None => {
                let (cl, letra) = classe_turma_da_linha(l, c);
                let classe = cl.or(da_folha.0);
                let letra = letra.or_else(|| da_folha.1.clone());
                match classe {
                    None => None,
                    Some(k) => match encontrar(&turmas, k, letra.as_deref()) {
                        Some(t) => Some(t.id),
                        None if i.criar_turmas => {
                            let letra = letra.unwrap_or_else(|| "A".into());
                            let rotulo = rotulo_da_classe(k);
                            let (escala, minima) = escola::escala_por_omissao(&rotulo);
                            let id = sqlx::query("INSERT INTO turmas (ano_lectivo_id, classe, turma, propina, escala_max, nota_minima) VALUES (?, ?, ?, 0, ?, ?)")
                                .bind(ano)
                                .bind(&rotulo)
                                .bind(&letra)
                                .bind(escala)
                                .bind(minima)
                                .execute(&mut **tx)
                                .await?
                                .last_insert_rowid();
                            turmas.push(TurmaDoAno { id, classe: Some(k), letra: letra.to_uppercase() });
                            turmas_novas += 1;
                            Some(id)
                        }
                        None => {
                            sem_turma.entry(format!("{} {}", rotulo_da_classe(k), letra.unwrap_or_default()).trim().to_string()).or_default().push(linha);
                            continue;
                        }
                    },
                }
            }
        };
        let Some(turma_id) = turma_id else {
            sem_turma.entry("sem classe nem turma".into()).or_default().push(linha);
            continue;
        };
        let ja: Option<i64> = sqlx::query_scalar("SELECT id FROM matriculas WHERE aluno_id = ? AND ano_lectivo_id = ? AND estado = 'ACTIVA'").bind(aluno_id).bind(ano).fetch_optional(&mut **tx).await?;
        if ja.is_some() {
            ja_matriculados.push(linha);
            continue;
        }
        // quem paga: o encarregado; sem ele, o próprio aluno (escolhe-se depois no processo)
        let pagador = match encarregado {
            Some(e) => e,
            None => {
                let e = EncarregadoNovoIn { nome: nome.to_string(), nif: None, telefone: telefone.map(str::to_string), email: None, endereco: None };
                let id = escola::criar_encarregado(tx, &e).await?;
                sqlx::query("UPDATE alunos SET encarregado_id = ?, parentesco = 'O próprio' WHERE id = ?").bind(id).bind(aluno_id).execute(&mut **tx).await?;
                o_proprio.push(linha);
                id
            }
        };
        let pedido = PedidoMatricula { aluno_id, nome, encarregado: pagador, turma_id, desconto: None, primeiro_mes, forcar_capacidade: true };
        match escola::matricular_em(tx, &cfg, &pedido).await {
            Ok(feita) => {
                // o n.º da folha é o da lista da turma, se ainda ninguém da turma o tem
                if let Some(nr) = valor(l, c, "numero").and_then(numero).filter(|v| (1.0..1000.0).contains(v)) {
                    sqlx::query(
                        "UPDATE matriculas SET numero = ?1 WHERE id = ?2
                           AND NOT EXISTS (SELECT 1 FROM matriculas o WHERE o.turma_id = ?3 AND o.numero = ?1 AND o.estado = 'ACTIVA' AND o.id <> ?2)",
                    )
                    .bind(nr as i64)
                    .bind(feita.id)
                    .bind(turma_id)
                    .execute(&mut **tx)
                    .await?;
                }
                matriculados += 1;
            }
            Err(e) => ign.junta(&format!("não matriculado: {e}"), linha),
        }
    }
    let mut avisos = Vec::new();
    ign.avisos(&mut avisos);
    if !datas_por_ler.is_empty() {
        avisos.push(format!("Linhas {}: a data de nascimento não se leu (escreva-a como 12/03/2015); os alunos entraram sem ela.", linhas_de(&datas_por_ler)));
    }
    for (turma, lista) in &sem_turma {
        avisos.push(format!("Linhas {}: a turma «{turma}» não existe no ano lectivo; os alunos ficaram com o processo, sem matrícula (crie a turma, ou ligue «Criar as turmas que faltam»).", linhas_de(lista)));
    }
    if !ja_matriculados.is_empty() {
        avisos.push(format!("Linhas {}: já estavam matriculados neste ano lectivo (ficou a matrícula que tinham).", linhas_de(&ja_matriculados)));
    }
    if !o_proprio.is_empty() {
        avisos.push(format!(
            "Linhas {}: sem encarregado na folha; as propinas ficaram no nome do próprio aluno. Escolha o encarregado no processo de cada um.",
            linhas_de(&o_proprio)
        ));
    }
    escola::auditar(tx, utilizador, format!("Lista de alunos importada: {novos} novo(s), {existentes} já existiam, {matriculados} matriculado(s)")).await?;
    Ok(json!({
        "linhas": linhas.iter().filter(|l| !l.is_empty()).count(),
        "novos": novos, "existentes": existentes, "actualizados": actualizados, "matriculados": matriculados, "turmas_novas": turmas_novas,
        "encarregados_novos": encarregados_novos, "rapazes": rapazes, "raparigas": raparigas, "ignoradas": ign.total(), "avisos": avisos,
    }))
}

/// «manhã», «MANHA», «M» → «Manhã»; o resto, vazio.
fn turno_de(s: &str) -> &'static str {
    match normalizar(s).as_str() {
        "manha" | "m" | "matutino" | "1 turno" => "Manhã",
        "tarde" | "t" | "vespertino" | "2 turno" => "Tarde",
        "noite" | "n" | "nocturno" | "noturno" | "3 turno" => "Noite",
        _ => "",
    }
}

pub(super) async fn turmas(tx: &mut Transaction<'_, Sqlite>, utilizador: i64, i: &ExecutarIn, linhas: &[Vec<String>], base: usize) -> AppResult<Value> {
    let c = &i.colunas;
    let ano = i.ano_lectivo_id.ok_or_else(|| AppError::msg("Escolha o ano lectivo das turmas."))?;
    let existe: Option<i64> = sqlx::query_scalar("SELECT id FROM anos_lectivos WHERE id = ?").bind(ano).fetch_optional(&mut **tx).await?;
    if existe.is_none() {
        return Err(AppError::msg("O ano lectivo escolhido não existe."));
    }
    let (mut novas, mut existentes, mut actualizadas) = (0, 0, 0);
    let mut ign = Ignoradas::default();
    let mut vistas: HashSet<String> = HashSet::new();
    for (n, l) in linhas.iter().enumerate() {
        let linha = base + n;
        let Some(classe_escrita) = valor(l, c, "classe") else {
            if l.iter().any(|x| !x.is_empty()) {
                ign.junta("sem classe", linha);
            }
            continue;
        };
        if normalizar(classe_escrita).starts_with("total") {
            continue;
        }
        // «7» → «7.ª classe»; «7.ª Classe» e «Iniciação» ficam como estão escritas
        let classe = match classe_escrita.parse::<i64>() {
            Ok(k) if (0..=13).contains(&k) => rotulo_da_classe(k),
            _ => classe_escrita.to_string(),
        };
        if classe.chars().count() > 40 {
            ign.junta("a classe tem mais de 40 caracteres", linha);
            continue;
        }
        let letra = match valor(l, c, "turma") {
            Some(t) if t.chars().count() <= 3 && t.chars().all(char::is_alphanumeric) => t.to_uppercase(),
            Some(t) => classe_turma_de(t).1.unwrap_or_else(|| "A".into()),
            None => "A".into(),
        };
        if !vistas.insert(format!("{}|{letra}", normalizar(&classe))) {
            ign.junta("repetida(s) na folha", linha);
            continue;
        }
        let propina = valor(l, c, "propina").and_then(centimos).filter(|p| *p >= 0);
        let turno = valor(l, c, "turno").map(turno_de).unwrap_or("");
        let sala = valor(l, c, "sala").unwrap_or("");
        let capacidade = valor(l, c, "capacidade").and_then(numero).map(|v| v.round() as i64).filter(|v| (0..=500).contains(v)).unwrap_or(0);
        let ja: Option<i64> = sqlx::query_scalar("SELECT id FROM turmas WHERE ano_lectivo_id = ? AND classe = ? COLLATE NOCASE AND turma = ? COLLATE NOCASE").bind(ano).bind(&classe).bind(&letra).fetch_optional(&mut **tx).await?;
        match ja {
            Some(id) => {
                existentes += 1;
                let r = sqlx::query(
                    "UPDATE turmas SET turno = CASE WHEN turno = '' THEN ?1 ELSE turno END, sala = CASE WHEN sala = '' THEN ?2 ELSE sala END,
                         capacidade = CASE WHEN capacidade = 0 THEN ?3 ELSE capacidade END,
                         propina = CASE WHEN ?4 IS NOT NULL AND (?5 OR propina = 0) THEN ?4 ELSE propina END
                     WHERE id = ?6 AND ((turno = '' AND ?1 <> '') OR (sala = '' AND ?2 <> '') OR (capacidade = 0 AND ?3 > 0)
                        OR (?4 IS NOT NULL AND (?5 OR propina = 0) AND propina <> ?4))",
                )
                .bind(turno)
                .bind(sala)
                .bind(capacidade)
                .bind(propina)
                .bind(i.actualizar_precos)
                .bind(id)
                .execute(&mut **tx)
                .await?;
                if r.rows_affected() > 0 {
                    actualizadas += 1;
                }
            }
            None => {
                let (escala, minima) = escola::escala_por_omissao(&classe);
                sqlx::query("INSERT INTO turmas (ano_lectivo_id, classe, turma, propina, turno, sala, capacidade, escala_max, nota_minima) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
                    .bind(ano)
                    .bind(&classe)
                    .bind(&letra)
                    .bind(propina.unwrap_or(0))
                    .bind(turno)
                    .bind(sala)
                    .bind(capacidade)
                    .bind(escala)
                    .bind(minima)
                    .execute(&mut **tx)
                    .await?;
                novas += 1;
            }
        }
    }
    let mut avisos = Vec::new();
    ign.avisos(&mut avisos);
    escola::auditar(tx, utilizador, format!("Lista de turmas importada: {novas} nova(s), {existentes} já existiam")).await?;
    Ok(json!({ "linhas": linhas.iter().filter(|l| !l.is_empty()).count(), "novos": novas, "existentes": existentes, "actualizados": actualizadas,
               "ignoradas": ign.total(), "avisos": avisos }))
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn telefones_e_turnos() {
        assert_eq!(telefone_chave("+244 923 000 111"), "923000111");
        assert_eq!(telefone_chave("923-000-111"), "923000111");
        assert_eq!(turno_de("MANHÃ"), "Manhã");
        assert_eq!(turno_de("Tarde"), "Tarde");
        assert_eq!(turno_de("x"), "");
        assert_eq!(rotulo_da_classe(7), "7.ª classe");
        assert_eq!(rotulo_da_classe(0), "Iniciação");
    }

    #[test]
    fn turma_pela_classe_e_letra() {
        let t = vec![
            TurmaDoAno { id: 1, classe: Some(7), letra: "A".into() },
            TurmaDoAno { id: 2, classe: Some(7), letra: "B".into() },
            TurmaDoAno { id: 3, classe: Some(8), letra: "A".into() },
        ];
        assert_eq!(encontrar(&t, 7, Some("b")).map(|x| x.id), Some(2));
        assert_eq!(encontrar(&t, 8, None).map(|x| x.id), Some(3), "sem letra, a única da classe");
        assert!(encontrar(&t, 7, None).is_none(), "duas turmas da 7.ª: sem a letra não se escolhe");
        assert!(encontrar(&t, 9, Some("A")).is_none());
    }
}
