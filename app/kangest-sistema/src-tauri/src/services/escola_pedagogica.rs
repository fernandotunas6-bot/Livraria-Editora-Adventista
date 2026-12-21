// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

//! A parte pedagógica da escola: disciplinas, o plano de cada turma, horários, notas, exames, faltas, pautas, o
//! boletim e o mapa de aproveitamento.
//!
//! **As notas** seguem o sistema de cá, com tudo configurável (`escola_config`, a confirmar com a secretaria):
//! - em cada trimestre, a MAC (média das avaliações contínuas), a NPP (prova do professor) e a NPT (prova trimestral);
//!   a média trimestral (MT) é a média delas com os pesos da configuração (por omissão iguais), com as que houver;
//! - a média final da disciplina (MFD) é a média das três MT;
//! - nas disciplinas com exame, a classificação final (CF) é MFD × (100 − p)% + exame × p% (p = 40 por omissão; o exame
//!   de recurso, se o houve, conta no lugar do exame); nas outras, a CF é a MFD. A CF arredonda às unidades;
//! - a escala é a da turma: 0 a 20, ou 0 a 10 no ensino primário, com a nota mínima da positiva.
//!
//! **O resultado** (transita ou não) sai sozinho: não transita quem tem mais negativas do que a configuração deixa, uma
//! negativa numa disciplina que não a admite, ou faltas injustificadas acima do limite. Pode sempre decidir-se à mão.
//!
//! **Os professores** (só com «escola.pedagogica») lançam as notas e as faltas das disciplinas que dão; o director de
//! turma vê a pauta da sua turma. Quem tem «escola» faz tudo.

use std::collections::{BTreeMap, HashMap};

use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{Row, SqliteConnection};

use super::escola::{self, auditar, config, data_valida, hoje, limpo, txt, PEDAGOGICA, PERMISSAO};
use crate::db;
use crate::error::{AppError, AppResult};
use crate::state::{AppState, Sessao};

pub(super) const METODOS: &[&str] = &[
    "disciplinas",
    "disciplinaGuardar",
    "disciplinasHabituais",
    "plano",
    "planoGuardar",
    "planoCopiar",
    "horario",
    "horarioGuardar",
    "horarioApagar",
    "notas",
    "notasGuardar",
    "examesGuardar",
    "pauta",
    "resultadoGuardar",
    "resultadosFechar",
    "boletim",
    "faltas",
    "faltasGuardar",
    "faltasResumo",
    "aproveitamento",
    "eventos",
    "eventoGuardar",
    "eventoApagar",
];

pub(super) async fn despachar(st: &AppState, metodo: &str, params: Value) -> AppResult<Value> {
    use super::p;
    match metodo {
        "disciplinas" => disciplinas(st).await,
        "disciplinaGuardar" => disciplina_guardar(st, p(params)?).await,
        "disciplinasHabituais" => disciplinas_habituais(st, p(params)?).await,
        "plano" => plano(st, p(params)?).await,
        "planoGuardar" => plano_guardar(st, p(params)?).await,
        "planoCopiar" => plano_copiar(st, p(params)?).await,
        "horario" => horario(st, p(params)?).await,
        "horarioGuardar" => horario_guardar(st, p(params)?).await,
        "horarioApagar" => horario_apagar(st, p(params)?).await,
        "notas" => Box::pin(notas(st, p(params)?)).await,
        "notasGuardar" => notas_guardar(st, p(params)?).await,
        "examesGuardar" => exames_guardar(st, p(params)?).await,
        "pauta" => Box::pin(pauta(st, p(params)?)).await,
        "resultadoGuardar" => resultado_guardar(st, p(params)?).await,
        "resultadosFechar" => Box::pin(resultados_fechar(st, p(params)?)).await,
        "boletim" => Box::pin(boletim(st, p(params)?)).await,
        "faltas" => faltas(st, p(params)?).await,
        "faltasGuardar" => faltas_guardar(st, p(params)?).await,
        "faltasResumo" => faltas_resumo(st, p(params)?).await,
        "aproveitamento" => aproveitamento(st, p(params)?).await,
        "eventos" => eventos(st, p(params)?).await,
        "eventoGuardar" => evento_guardar(st, p(params)?).await,
        "eventoApagar" => evento_apagar(st, p(params)?).await,
        _ => Err(AppError::msg(format!("Método desconhecido: escola.{metodo}"))),
    }
}

// ------------------------------------------------------------------ as contas das notas (funções puras)

#[derive(Debug, Clone, Copy)]
pub(super) struct Pesos {
    pub mac: f64,
    pub npp: f64,
    pub npt: f64,
    /// % do exame na classificação final
    pub exame: f64,
}

fn uma_casa(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

/// A média trimestral: a média pesada das componentes que houver (uma casa decimal), ou nada sem nenhuma.
pub(super) fn media_trimestral(mac: Option<f64>, npp: Option<f64>, npt: Option<f64>, p: &Pesos) -> Option<f64> {
    let partes: Vec<(f64, f64)> = [(mac, p.mac), (npp, p.npp), (npt, p.npt)].into_iter().filter_map(|(v, w)| v.map(|v| (v, w))).filter(|(_, w)| *w > 0.0).collect();
    let peso: f64 = partes.iter().map(|(_, w)| w).sum();
    (peso > 0.0).then(|| uma_casa(partes.iter().map(|(v, w)| v * w).sum::<f64>() / peso))
}

/// A média final da disciplina: a média das três médias trimestrais (uma casa). Só com as três.
pub(super) fn media_final(mts: [Option<f64>; 3]) -> Option<f64> {
    let [a, b, c] = mts;
    Some(uma_casa((a? + b? + c?) / 3.0))
}

/// A classificação final, às unidades: com exame, MFD e exame pesados (o recurso no lugar do exame); sem exame, a MFD.
/// Numa disciplina com exame, sem a nota do exame ainda não há classificação.
pub(super) fn classificacao_final(mfd: Option<f64>, exame: Option<f64>, recurso: Option<f64>, tem_exame: bool, peso_exame: f64) -> Option<f64> {
    let mfd = mfd?;
    if !tem_exame {
        return Some(mfd.round());
    }
    let nota = recurso.or(exame)?;
    let p = peso_exame.clamp(0.0, 100.0) / 100.0;
    Some((mfd * (1.0 - p) + nota * p).round())
}

/// O resultado do ano pelas classificações finais: `None` enquanto faltar alguma.
pub(super) fn resultado_automatico(finais: &[(Option<f64>, bool)], nota_minima: f64, max_negativas: i64, faltas_a_mais: bool) -> Option<&'static str> {
    if finais.is_empty() || finais.iter().any(|(cf, _)| cf.is_none()) {
        return None;
    }
    if faltas_a_mais {
        return Some("NAO_TRANSITA");
    }
    let negativas: Vec<bool> = finais.iter().filter(|(cf, _)| cf.is_some_and(|v| v < nota_minima)).map(|(_, obrigatoria)| *obrigatoria).collect();
    if negativas.iter().any(|o| *o) || negativas.len() as i64 > max_negativas {
        Some("NAO_TRANSITA")
    } else {
        Some("TRANSITA")
    }
}

// ------------------------------------------------------------------ quem pode o quê

/// A ficha de funcionário (professor) ligada à conta do KanGest.
pub(super) async fn professor_da_conta(c: &mut SqliteConnection, utilizador: i64) -> AppResult<Option<i64>> {
    Ok(sqlx::query_scalar("SELECT funcionario_id FROM escola_professores WHERE utilizador_id = ? AND ativo = 1").bind(utilizador).fetch_optional(&mut *c).await?)
}

/// As turmas onde o professor da conta dá aulas ou é director de turma.
pub(super) async fn turmas_do_professor(c: &mut SqliteConnection, utilizador: i64) -> AppResult<Vec<i64>> {
    let Some(f) = professor_da_conta(c, utilizador).await? else { return Ok(Vec::new()) };
    Ok(sqlx::query_scalar("SELECT turma_id FROM turma_disciplinas WHERE professor_id = ?1 UNION SELECT id FROM turmas WHERE director_id = ?1")
        .bind(f)
        .fetch_all(&mut *c)
        .await?)
}

/// Quem lê (pautas, faltas) uma turma: a escola toda, ou o professor dela.
async fn pode_ver_turma(c: &mut SqliteConnection, s: &Sessao, turma: i64) -> AppResult<()> {
    if s.tem(PERMISSAO) {
        return Ok(());
    }
    if s.tem(PEDAGOGICA) && turmas_do_professor(c, s.id).await?.contains(&turma) {
        return Ok(());
    }
    Err(AppError::msg("Esta turma não é das suas (só lança e vê as turmas onde dá aulas ou é director de turma)."))
}

/// Quem lança as notas e as faltas de uma disciplina: a escola toda, o professor dela ou o director da turma.
async fn pode_lancar(c: &mut SqliteConnection, s: &Sessao, turma: i64, disciplina: Option<i64>) -> AppResult<()> {
    if s.tem(PERMISSAO) {
        return Ok(());
    }
    if !s.tem(PEDAGOGICA) {
        return Err(AppError::SemPermissao);
    }
    let Some(f) = professor_da_conta(c, s.id).await? else {
        return Err(AppError::msg("A sua conta não está ligada a um professor (Escola › Professores)."));
    };
    let director: Option<i64> = sqlx::query_scalar("SELECT id FROM turmas WHERE id = ? AND director_id = ?").bind(turma).bind(f).fetch_optional(&mut *c).await?;
    if director.is_some() {
        return Ok(());
    }
    let dele: Option<i64> = match disciplina {
        Some(d) => sqlx::query_scalar("SELECT id FROM turma_disciplinas WHERE turma_id = ? AND disciplina_id = ? AND professor_id = ?").bind(turma).bind(d).bind(f).fetch_optional(&mut *c).await?,
        None => sqlx::query_scalar("SELECT id FROM turma_disciplinas WHERE turma_id = ? AND professor_id = ? LIMIT 1").bind(turma).bind(f).fetch_optional(&mut *c).await?,
    };
    dele.map(|_| ()).ok_or_else(|| AppError::msg("Esta disciplina não é sua nesta turma."))
}

fn exigir_escola_ou_pedagogica(st: &AppState) -> AppResult<Sessao> {
    let s = st.sessao()?;
    if !s.tem(PERMISSAO) && !s.tem(PEDAGOGICA) {
        return Err(AppError::SemPermissao);
    }
    Ok(s)
}

// ------------------------------------------------------------------ disciplinas e plano

pub async fn disciplinas(st: &AppState) -> AppResult<Value> {
    exigir_escola_ou_pedagogica(st)?;
    db::query_json(
        &st.pool,
        "SELECT d.*, (SELECT COUNT(*) FROM turma_disciplinas t WHERE t.disciplina_id = d.id) AS turmas FROM disciplinas d ORDER BY d.ativo DESC, d.ordem, d.nome",
    )
    .await
}

#[derive(Deserialize)]
pub struct DisciplinaIn {
    #[serde(default)]
    id: Option<i64>,
    nome: String,
    #[serde(default)]
    sigla: Option<String>,
    #[serde(default)]
    ordem: i64,
    #[serde(default, deserialize_with = "super::bool_flexivel")]
    ativo: Option<bool>,
}

pub async fn disciplina_guardar(st: &AppState, d: DisciplinaIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let nome = d.nome.trim();
    if nome.is_empty() || nome.chars().count() > 80 {
        return Err(AppError::msg("Indique o nome da disciplina (até 80 caracteres)."));
    }
    let sigla = limpo(&d.sigla).map(str::to_uppercase).unwrap_or_else(|| sigla_de(nome));
    let mut tx = db::transacao(&st.pool).await?;
    let outra: Option<i64> = sqlx::query_scalar("SELECT id FROM disciplinas WHERE nome = ? COLLATE NOCASE AND id <> ?").bind(nome).bind(d.id.unwrap_or(0)).fetch_optional(&mut *tx).await?;
    if outra.is_some() {
        return Err(AppError::msg(format!("A disciplina {nome} já existe.")));
    }
    let id = match d.id {
        Some(id) => {
            sqlx::query("UPDATE disciplinas SET nome = ?, sigla = ?, ordem = ?, ativo = ? WHERE id = ?").bind(nome).bind(&sigla).bind(d.ordem).bind(d.ativo.unwrap_or(true) as i64).bind(id).execute(&mut *tx).await?;
            id
        }
        None => sqlx::query("INSERT INTO disciplinas (nome, sigla, ordem, ativo) VALUES (?, ?, ?, ?)").bind(nome).bind(&sigla).bind(d.ordem).bind(d.ativo.unwrap_or(true) as i64).execute(&mut *tx).await?.last_insert_rowid(),
    };
    auditar(&mut tx, s.id, format!("Disciplina {nome}")).await?;
    tx.commit().await?;
    Ok(json!({ "id": id }))
}

/// A sigla de uma disciplina: as iniciais das palavras com mais de duas letras («Língua Portuguesa» → «LP»). Numa só
/// palavra, as três primeiras letras sem acentos («Física» → «FIS», «Filosofia» → «FIL»), e uma sigla já escrita em
/// maiúsculas («TIC») fica como está.
pub(super) fn sigla_de(nome: &str) -> String {
    let maiusculas = |p: &str, n: usize| -> String {
        super::importar_folha::normalizar(p).chars().filter(|c| c.is_alphanumeric()).take(n).flat_map(char::to_uppercase).collect()
    };
    let palavras: Vec<&str> = nome.split_whitespace().filter(|p| p.chars().count() > 2).collect();
    match palavras.as_slice() {
        [] => maiusculas(nome, 3),
        [so] if so.chars().all(|c| !c.is_alphabetic() || c.is_uppercase()) => so.chars().take(5).collect(),
        [so] => maiusculas(so, 3),
        varias => varias.iter().map(|p| maiusculas(p, 1)).collect::<String>().chars().take(5).collect(),
    }
}

/// As disciplinas habituais de cada nível (para começar; confirme com o plano curricular da escola).
fn habituais(nivel: &str) -> &'static [&'static str] {
    match nivel {
        "primario" => &[
            "Língua Portuguesa", "Matemática", "Estudo do Meio", "Ciências da Natureza", "História", "Geografia", "Educação Moral e Cívica",
            "Educação Manual e Plástica", "Educação Musical", "Educação Física",
        ],
        "ciclo1" => &[
            "Língua Portuguesa", "Língua Estrangeira", "Matemática", "Física", "Química", "Biologia", "Geografia", "História", "Educação Moral e Cívica",
            "Educação Visual e Plástica", "Educação Laboral", "Educação Física",
        ],
        "ciclo2" => &[
            "Língua Portuguesa", "Língua Estrangeira", "Matemática", "Física", "Química", "Biologia", "Geologia", "Informática", "Filosofia",
            "Empreendedorismo", "Educação Física",
        ],
        _ => &[],
    }
}

#[derive(Deserialize)]
pub struct HabituaisIn {
    /// primario, ciclo1 ou ciclo2
    nivel: String,
}

pub async fn disciplinas_habituais(st: &AppState, i: HabituaisIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let lista = habituais(i.nivel.trim());
    if lista.is_empty() {
        return Err(AppError::msg("Escolha o nível: ensino primário, I ciclo ou II ciclo."));
    }
    let mut tx = db::transacao(&st.pool).await?;
    let mut novas = 0;
    for (n, nome) in lista.iter().enumerate() {
        let r = sqlx::query("INSERT OR IGNORE INTO disciplinas (nome, sigla, ordem) VALUES (?, ?, ?)").bind(nome).bind(sigla_de(nome)).bind(n as i64 + 1).execute(&mut *tx).await?;
        novas += r.rows_affected();
    }
    auditar(&mut tx, s.id, format!("Disciplinas habituais ({}): {novas} nova(s)", i.nivel)).await?;
    tx.commit().await?;
    Ok(json!({ "novas": novas }))
}

#[derive(Deserialize)]
pub struct TurmaIn {
    turma_id: i64,
}

pub async fn plano(st: &AppState, i: TurmaIn) -> AppResult<Value> {
    let s = exigir_escola_ou_pedagogica(st)?;
    let mut c = st.pool.acquire().await?;
    pode_ver_turma(&mut c, &s, i.turma_id).await?;
    let rows = sqlx::query(
        "SELECT td.*, d.nome AS disciplina, d.sigla, f.nome AS professor
         FROM turma_disciplinas td JOIN disciplinas d ON d.id = td.disciplina_id LEFT JOIN funcionarios f ON f.id = td.professor_id
         WHERE td.turma_id = ? ORDER BY d.ordem, d.nome",
    )
    .bind(i.turma_id)
    .fetch_all(&mut *c)
    .await?;
    Ok(db::rows_json(&rows))
}

#[derive(Deserialize)]
pub struct PlanoLinhaIn {
    disciplina_id: i64,
    #[serde(default)]
    professor_id: Option<i64>,
    #[serde(default)]
    carga_semanal: i64,
    #[serde(default, deserialize_with = "super::bool_flexivel")]
    exame: Option<bool>,
    #[serde(default, deserialize_with = "super::bool_flexivel")]
    obrigatoria_positiva: Option<bool>,
}

#[derive(Deserialize)]
pub struct PlanoIn {
    turma_id: i64,
    linhas: Vec<PlanoLinhaIn>,
}

/// O plano da turma, todo de uma vez. Uma disciplina com notas lançadas não sai do plano.
pub async fn plano_guardar(st: &AppState, p: PlanoIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut tx = db::transacao(&st.pool).await?;
    let rotulo: Option<String> = sqlx::query_scalar("SELECT classe || ' ' || turma FROM turmas WHERE id = ?").bind(p.turma_id).fetch_optional(&mut *tx).await?;
    let rotulo = rotulo.ok_or(AppError::NaoEncontrado)?;
    let mut vistas = Vec::new();
    for l in &p.linhas {
        if vistas.contains(&l.disciplina_id) {
            return Err(AppError::msg("Uma disciplina aparece duas vezes no plano."));
        }
        vistas.push(l.disciplina_id);
        if !(0..=40).contains(&l.carga_semanal) {
            return Err(AppError::msg("Os tempos por semana vão de 0 a 40."));
        }
        let existe: Option<i64> = sqlx::query_scalar("SELECT id FROM disciplinas WHERE id = ?").bind(l.disciplina_id).fetch_optional(&mut *tx).await?;
        if existe.is_none() {
            return Err(AppError::msg("Uma das disciplinas não existe."));
        }
        if let Some(f) = l.professor_id {
            let ok: Option<i64> = sqlx::query_scalar("SELECT id FROM funcionarios WHERE id = ?").bind(f).fetch_optional(&mut *tx).await?;
            if ok.is_none() {
                return Err(AppError::msg("O professor tem de ter ficha de funcionário (Recursos Humanos)."));
            }
        }
    }
    // as que saem: só sem notas lançadas
    let actuais: Vec<(i64, String)> = sqlx::query_as("SELECT td.disciplina_id, d.nome FROM turma_disciplinas td JOIN disciplinas d ON d.id = td.disciplina_id WHERE td.turma_id = ?")
        .bind(p.turma_id)
        .fetch_all(&mut *tx)
        .await?;
    for (d, nome) in actuais.iter().filter(|(d, _)| !vistas.contains(d)) {
        let notas: i64 = sqlx::query_scalar(
            "SELECT (SELECT COUNT(*) FROM avaliacoes a JOIN matriculas m ON m.id = a.matricula_id WHERE m.turma_id = ?1 AND a.disciplina_id = ?2)
                  + (SELECT COUNT(*) FROM exames e JOIN matriculas m ON m.id = e.matricula_id WHERE m.turma_id = ?1 AND e.disciplina_id = ?2)",
        )
        .bind(p.turma_id)
        .bind(d)
        .fetch_one(&mut *tx)
        .await?;
        if notas > 0 {
            return Err(AppError::msg(format!("{nome} já tem notas lançadas nesta turma: não sai do plano.")));
        }
        sqlx::query("DELETE FROM turma_disciplinas WHERE turma_id = ? AND disciplina_id = ?").bind(p.turma_id).bind(d).execute(&mut *tx).await?;
    }
    for l in &p.linhas {
        sqlx::query(
            "INSERT INTO turma_disciplinas (turma_id, disciplina_id, professor_id, carga_semanal, exame, obrigatoria_positiva) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(turma_id, disciplina_id) DO UPDATE SET professor_id = excluded.professor_id, carga_semanal = excluded.carga_semanal,
                 exame = excluded.exame, obrigatoria_positiva = excluded.obrigatoria_positiva",
        )
        .bind(p.turma_id)
        .bind(l.disciplina_id)
        .bind(l.professor_id)
        .bind(l.carga_semanal)
        .bind(l.exame.unwrap_or(false) as i64)
        .bind(l.obrigatoria_positiva.unwrap_or(false) as i64)
        .execute(&mut *tx)
        .await?;
    }
    auditar(&mut tx, s.id, format!("Plano da turma {rotulo}: {} disciplina(s)", p.linhas.len())).await?;
    tx.commit().await?;
    Ok(json!({ "disciplinas": p.linhas.len() }))
}

#[derive(Deserialize)]
pub struct CopiarIn {
    de_turma_id: i64,
    para_turma_ids: Vec<i64>,
}

/// Copia o plano de uma turma para outras (sem os professores, que mudam de turma para turma); o que já lá está fica.
pub async fn plano_copiar(st: &AppState, i: CopiarIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut tx = db::transacao(&st.pool).await?;
    let mut copiadas = 0;
    for t in i.para_turma_ids.iter().filter(|t| **t != i.de_turma_id) {
        copiadas += sqlx::query(
            "INSERT OR IGNORE INTO turma_disciplinas (turma_id, disciplina_id, carga_semanal, exame, obrigatoria_positiva)
             SELECT ?, disciplina_id, carga_semanal, exame, obrigatoria_positiva FROM turma_disciplinas WHERE turma_id = ?",
        )
        .bind(t)
        .bind(i.de_turma_id)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    }
    auditar(&mut tx, s.id, format!("Plano da turma {} copiado para {} turma(s)", i.de_turma_id, i.para_turma_ids.len())).await?;
    tx.commit().await?;
    Ok(json!({ "copiadas": copiadas }))
}

// ------------------------------------------------------------------ horários

#[derive(Deserialize, Default)]
pub struct HorarioFiltro {
    #[serde(default)]
    turma_id: Option<i64>,
    #[serde(default)]
    professor_id: Option<i64>,
}

pub async fn horario(st: &AppState, f: HorarioFiltro) -> AppResult<Value> {
    let s = exigir_escola_ou_pedagogica(st)?;
    let mut c = st.pool.acquire().await?;
    if let Some(t) = f.turma_id {
        pode_ver_turma(&mut c, &s, t).await?;
    }
    // um professor sem turma escolhida vê o seu horário
    let professor = match (f.turma_id, f.professor_id) {
        (None, None) if !s.tem(PERMISSAO) => professor_da_conta(&mut c, s.id).await?,
        (_, p) => p,
    };
    if f.turma_id.is_none() && professor.is_none() {
        return Err(AppError::msg("Escolha a turma ou o professor."));
    }
    let rows = sqlx::query(
        "SELECT h.*, d.nome AS disciplina, d.sigla, f.nome AS professor, t.classe || ' ' || t.turma AS turma
         FROM horarios h JOIN disciplinas d ON d.id = h.disciplina_id JOIN turmas t ON t.id = h.turma_id LEFT JOIN funcionarios f ON f.id = h.professor_id
         WHERE (?1 IS NULL OR h.turma_id = ?1) AND (?2 IS NULL OR h.professor_id = ?2) ORDER BY h.dia, h.inicio",
    )
    .bind(f.turma_id)
    .bind(professor)
    .fetch_all(&mut *c)
    .await?;
    Ok(db::rows_json(&rows))
}

/// «7:30» ou «07:30» → «07:30»; nada mais.
pub(super) fn hora(s: &str) -> AppResult<String> {
    let (h, m) = s.trim().split_once(':').ok_or_else(|| AppError::msg(format!("Hora inválida: {s} (escreva HH:MM).")))?;
    let (h, m): (u32, u32) = (h.trim().parse().map_err(|_| AppError::msg(format!("Hora inválida: {s}.")))?, m.trim().parse().map_err(|_| AppError::msg(format!("Hora inválida: {s}.")))?);
    if h > 23 || m > 59 {
        return Err(AppError::msg(format!("Hora inválida: {s}.")));
    }
    Ok(format!("{h:02}:{m:02}"))
}

#[derive(Deserialize)]
pub struct HorarioIn {
    #[serde(default)]
    id: Option<i64>,
    turma_id: i64,
    dia: i64,
    inicio: String,
    fim: String,
    disciplina_id: i64,
    #[serde(default)]
    professor_id: Option<i64>,
    #[serde(default)]
    sala: Option<String>,
}

const DIAS: [&str; 6] = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/// Um tempo do horário. Não deixa a mesma turma, o mesmo professor ou a mesma sala em dois sítios à mesma hora.
pub async fn horario_guardar(st: &AppState, h: HorarioIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    if !(1..=6).contains(&h.dia) {
        return Err(AppError::msg("O dia vai de segunda-feira a sábado."));
    }
    let (inicio, fim) = (hora(&h.inicio)?, hora(&h.fim)?);
    if fim <= inicio {
        return Err(AppError::msg("A hora do fim tem de ser depois da do início."));
    }
    let sala = limpo(&h.sala).unwrap_or("").to_string();
    let mut tx = db::transacao(&st.pool).await?;
    let ano: Option<i64> = sqlx::query_scalar("SELECT ano_lectivo_id FROM turmas WHERE id = ?").bind(h.turma_id).fetch_optional(&mut *tx).await?;
    let ano = ano.ok_or(AppError::NaoEncontrado)?;
    // o professor da disciplina na turma, se não se diz outro
    let professor = match h.professor_id {
        Some(p) => Some(p),
        None => sqlx::query_scalar::<_, Option<i64>>("SELECT professor_id FROM turma_disciplinas WHERE turma_id = ? AND disciplina_id = ?").bind(h.turma_id).bind(h.disciplina_id).fetch_optional(&mut *tx).await?.flatten(),
    };
    let choque = |onde: &str| format!("Choca com outro tempo {onde} à mesma hora ({}, {inicio}–{fim}).", DIAS[(h.dia - 1) as usize]);
    let sobrepoe = "h.dia = ?1 AND h.inicio < ?3 AND h.fim > ?2 AND h.id <> ?4";
    let mesma_turma: Option<String> = sqlx::query_scalar(&format!("SELECT d.nome FROM horarios h JOIN disciplinas d ON d.id = h.disciplina_id WHERE {sobrepoe} AND h.turma_id = ?5"))
        .bind(h.dia)
        .bind(&inicio)
        .bind(&fim)
        .bind(h.id.unwrap_or(0))
        .bind(h.turma_id)
        .fetch_optional(&mut *tx)
        .await?;
    if let Some(d) = mesma_turma {
        return Err(AppError::msg(format!("{} A turma já tem {d}.", choque("desta turma"))));
    }
    if let Some(p) = professor {
        let outra: Option<String> = sqlx::query_scalar(&format!(
            "SELECT t.classe || ' ' || t.turma FROM horarios h JOIN turmas t ON t.id = h.turma_id WHERE {sobrepoe} AND h.professor_id = ?5 AND t.ano_lectivo_id = ?6"
        ))
        .bind(h.dia)
        .bind(&inicio)
        .bind(&fim)
        .bind(h.id.unwrap_or(0))
        .bind(p)
        .bind(ano)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some(t) = outra {
            return Err(AppError::msg(format!("{} O professor está na turma {t}.", choque("do professor"))));
        }
    }
    if !sala.is_empty() {
        let outra: Option<String> = sqlx::query_scalar(&format!(
            "SELECT t.classe || ' ' || t.turma FROM horarios h JOIN turmas t ON t.id = h.turma_id WHERE {sobrepoe} AND h.sala = ?5 AND t.ano_lectivo_id = ?6"
        ))
        .bind(h.dia)
        .bind(&inicio)
        .bind(&fim)
        .bind(h.id.unwrap_or(0))
        .bind(&sala)
        .bind(ano)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some(t) = outra {
            return Err(AppError::msg(format!("{} A sala {sala} está com a turma {t}.", choque("na sala"))));
        }
    }
    let id = match h.id {
        Some(id) => {
            sqlx::query("UPDATE horarios SET turma_id = ?, dia = ?, inicio = ?, fim = ?, disciplina_id = ?, professor_id = ?, sala = ? WHERE id = ?")
                .bind(h.turma_id)
                .bind(h.dia)
                .bind(&inicio)
                .bind(&fim)
                .bind(h.disciplina_id)
                .bind(professor)
                .bind(&sala)
                .bind(id)
                .execute(&mut *tx)
                .await?;
            id
        }
        None => sqlx::query("INSERT INTO horarios (turma_id, dia, inicio, fim, disciplina_id, professor_id, sala) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .bind(h.turma_id)
            .bind(h.dia)
            .bind(&inicio)
            .bind(&fim)
            .bind(h.disciplina_id)
            .bind(professor)
            .bind(&sala)
            .execute(&mut *tx)
            .await?
            .last_insert_rowid(),
    };
    auditar(&mut tx, s.id, format!("Horário da turma {}: {} {inicio}–{fim}", h.turma_id, DIAS[(h.dia - 1) as usize])).await?;
    tx.commit().await?;
    Ok(json!({ "id": id }))
}

#[derive(Deserialize)]
pub struct IdIn {
    id: i64,
}

pub async fn horario_apagar(st: &AppState, i: IdIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut tx = db::transacao(&st.pool).await?;
    sqlx::query("DELETE FROM horarios WHERE id = ?").bind(i.id).execute(&mut *tx).await?;
    auditar(&mut tx, s.id, format!("Tempo {} do horário apagado", i.id)).await?;
    tx.commit().await?;
    Ok(Value::Null)
}

// ------------------------------------------------------------------ notas e exames

struct TurmaNotas {
    rotulo: String,
    ano: String,
    escala: f64,
    minima: f64,
}

async fn turma_notas(c: &mut SqliteConnection, turma: i64) -> AppResult<TurmaNotas> {
    let r = sqlx::query("SELECT t.classe || ' ' || t.turma AS rotulo, t.escala_max, t.nota_minima, y.designacao FROM turmas t JOIN anos_lectivos y ON y.id = t.ano_lectivo_id WHERE t.id = ?")
        .bind(turma)
        .fetch_optional(&mut *c)
        .await?
        .ok_or(AppError::NaoEncontrado)?;
    Ok(TurmaNotas { rotulo: r.get("rotulo"), ano: r.get("designacao"), escala: r.get::<i64, _>("escala_max") as f64, minima: r.get("nota_minima") })
}

fn pesos(cfg: &escola::Config) -> Pesos {
    Pesos { mac: cfg.peso_mac, npp: cfg.peso_npp, npt: cfg.peso_npt, exame: cfg.peso_exame }
}

#[derive(Deserialize)]
pub struct NotasIn {
    turma_id: i64,
    disciplina_id: i64,
    trimestre: i64,
}

/// As notas de uma disciplina num trimestre, aluno a aluno (no 3.º trimestre, também o exame e a classificação final).
pub async fn notas(st: &AppState, i: NotasIn) -> AppResult<Value> {
    let s = exigir_escola_ou_pedagogica(st)?;
    if !(1..=3).contains(&i.trimestre) {
        return Err(AppError::msg("O trimestre é o 1.º, o 2.º ou o 3.º."));
    }
    let cfg = config(&st.pool).await?;
    let p = pesos(&cfg);
    let mut c = st.pool.acquire().await?;
    pode_lancar(&mut c, &s, i.turma_id, Some(i.disciplina_id)).await?;
    let t = turma_notas(&mut c, i.turma_id).await?;
    let disc = sqlx::query("SELECT d.nome, td.exame FROM turma_disciplinas td JOIN disciplinas d ON d.id = td.disciplina_id WHERE td.turma_id = ? AND td.disciplina_id = ?")
        .bind(i.turma_id)
        .bind(i.disciplina_id)
        .fetch_optional(&mut *c)
        .await?
        .ok_or_else(|| AppError::msg("Essa disciplina não está no plano da turma."))?;
    let tem_exame = disc.get::<i64, _>("exame") != 0;
    let rows = sqlx::query(
        "SELECT m.id AS matricula_id, m.numero, a.nome, a.sexo,
                (SELECT json_group_array(json_array(v.trimestre, v.mac, v.npp, v.npt)) FROM avaliacoes v WHERE v.matricula_id = m.id AND v.disciplina_id = ?2) AS notas,
                e.nota AS exame, e.recurso
         FROM matriculas m JOIN alunos a ON a.id = m.aluno_id LEFT JOIN exames e ON e.matricula_id = m.id AND e.disciplina_id = ?2
         WHERE m.turma_id = ?1 AND m.estado = 'ACTIVA' ORDER BY m.numero, a.nome",
    )
    .bind(i.turma_id)
    .bind(i.disciplina_id)
    .fetch_all(&mut *c)
    .await?;
    let alunos: Vec<Value> = rows
        .iter()
        .map(|r| {
            let trimestres = trimestres_de(r.get::<Option<String>, _>("notas").as_deref());
            let mts: [Option<f64>; 3] = std::array::from_fn(|k| trimestres[k].and_then(|(a, b, c)| media_trimestral(a, b, c, &p)));
            let este = trimestres[(i.trimestre - 1) as usize];
            let mfd = media_final(mts);
            let (exame, recurso): (Option<f64>, Option<f64>) = (r.get("exame"), r.get("recurso"));
            json!({
                "matricula_id": r.get::<i64, _>("matricula_id"), "numero": r.get::<Option<i64>, _>("numero"), "nome": r.get::<String, _>("nome"),
                "mac": este.and_then(|x| x.0), "npp": este.and_then(|x| x.1), "npt": este.and_then(|x| x.2), "mt": mts[(i.trimestre - 1) as usize],
                "mts": mts, "mfd": mfd, "exame": exame, "recurso": recurso, "cf": classificacao_final(mfd, exame, recurso, tem_exame, p.exame),
            })
        })
        .collect();
    Ok(json!({ "turma": t.rotulo, "ano": t.ano, "disciplina": disc.get::<String, _>("nome"), "tem_exame": tem_exame, "trimestre": i.trimestre,
               "escala_max": t.escala, "nota_minima": t.minima, "alunos": alunos }))
}

type Componentes = (Option<f64>, Option<f64>, Option<f64>);

/// As notas dos três trimestres, a partir do `json_group_array` da consulta (`[[trimestre, mac, npp, npt], …]`).
fn trimestres_de(json: Option<&str>) -> [Option<Componentes>; 3] {
    let mut r: [Option<Componentes>; 3] = [None, None, None];
    let lista: Vec<Vec<Value>> = json.and_then(|j| serde_json::from_str(j).ok()).unwrap_or_default();
    for v in lista {
        let t = v.first().and_then(Value::as_i64).unwrap_or(0);
        if (1..=3).contains(&t) {
            let n = |k: usize| v.get(k).and_then(Value::as_f64);
            r[(t - 1) as usize] = Some((n(1), n(2), n(3)));
        }
    }
    r
}

#[derive(Deserialize)]
pub struct NotaIn {
    matricula_id: i64,
    #[serde(default)]
    mac: Option<f64>,
    #[serde(default)]
    npp: Option<f64>,
    #[serde(default)]
    npt: Option<f64>,
}

#[derive(Deserialize)]
pub struct NotasGuardarIn {
    turma_id: i64,
    disciplina_id: i64,
    trimestre: i64,
    notas: Vec<NotaIn>,
}

fn nota_valida(v: Option<f64>, escala: f64, quem: &str) -> AppResult<Option<f64>> {
    match v {
        Some(n) if !n.is_finite() || !(0.0..=escala).contains(&n) => Err(AppError::msg(format!("{quem}: a nota tem de estar entre 0 e {escala}."))),
        Some(n) => Ok(Some(uma_casa(n))),
        None => Ok(None),
    }
}

async fn matricula_da_turma(c: &mut SqliteConnection, matricula: i64, turma: i64) -> AppResult<String> {
    let nome: Option<String> = sqlx::query_scalar("SELECT a.nome FROM matriculas m JOIN alunos a ON a.id = m.aluno_id WHERE m.id = ? AND m.turma_id = ? AND m.estado = 'ACTIVA'")
        .bind(matricula)
        .bind(turma)
        .fetch_optional(&mut *c)
        .await?;
    nome.ok_or_else(|| AppError::msg("Um dos alunos já não está nesta turma: recarregue a lista."))
}

pub async fn notas_guardar(st: &AppState, n: NotasGuardarIn) -> AppResult<Value> {
    let s = exigir_escola_ou_pedagogica(st)?;
    if !(1..=3).contains(&n.trimestre) {
        return Err(AppError::msg("O trimestre é o 1.º, o 2.º ou o 3.º."));
    }
    let mut tx = db::transacao(&st.pool).await?;
    pode_lancar(&mut tx, &s, n.turma_id, Some(n.disciplina_id)).await?;
    let t = turma_notas(&mut tx, n.turma_id).await?;
    let disc: Option<String> = sqlx::query_scalar("SELECT d.nome FROM turma_disciplinas td JOIN disciplinas d ON d.id = td.disciplina_id WHERE td.turma_id = ? AND td.disciplina_id = ?")
        .bind(n.turma_id)
        .bind(n.disciplina_id)
        .fetch_optional(&mut *tx)
        .await?;
    let disc = disc.ok_or_else(|| AppError::msg("Essa disciplina não está no plano da turma."))?;
    let mut gravadas = 0;
    for x in &n.notas {
        let nome = matricula_da_turma(&mut tx, x.matricula_id, n.turma_id).await?;
        let (mac, npp, npt) = (nota_valida(x.mac, t.escala, &nome)?, nota_valida(x.npp, t.escala, &nome)?, nota_valida(x.npt, t.escala, &nome)?);
        if mac.is_none() && npp.is_none() && npt.is_none() {
            sqlx::query("DELETE FROM avaliacoes WHERE matricula_id = ? AND disciplina_id = ? AND trimestre = ?").bind(x.matricula_id).bind(n.disciplina_id).bind(n.trimestre).execute(&mut *tx).await?;
            continue;
        }
        sqlx::query(
            "INSERT INTO avaliacoes (matricula_id, disciplina_id, trimestre, mac, npp, npt, utilizador_id) VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(matricula_id, disciplina_id, trimestre) DO UPDATE SET mac = excluded.mac, npp = excluded.npp, npt = excluded.npt,
                 utilizador_id = excluded.utilizador_id, alterado_em = datetime('now','localtime')",
        )
        .bind(x.matricula_id)
        .bind(n.disciplina_id)
        .bind(n.trimestre)
        .bind(mac)
        .bind(npp)
        .bind(npt)
        .bind(s.id)
        .execute(&mut *tx)
        .await?;
        gravadas += 1;
    }
    auditar(&mut tx, s.id, format!("Notas do {}.º trimestre de {disc}, turma {}: {gravadas} aluno(s)", n.trimestre, t.rotulo)).await?;
    tx.commit().await?;
    Ok(json!({ "gravadas": gravadas }))
}

#[derive(Deserialize)]
pub struct ExameIn {
    matricula_id: i64,
    #[serde(default)]
    nota: Option<f64>,
    #[serde(default)]
    recurso: Option<f64>,
}

#[derive(Deserialize)]
pub struct ExamesIn {
    turma_id: i64,
    disciplina_id: i64,
    notas: Vec<ExameIn>,
}

pub async fn exames_guardar(st: &AppState, e: ExamesIn) -> AppResult<Value> {
    let s = exigir_escola_ou_pedagogica(st)?;
    let mut tx = db::transacao(&st.pool).await?;
    pode_lancar(&mut tx, &s, e.turma_id, Some(e.disciplina_id)).await?;
    let t = turma_notas(&mut tx, e.turma_id).await?;
    let disc: Option<(String, i64)> = sqlx::query_as("SELECT d.nome, td.exame FROM turma_disciplinas td JOIN disciplinas d ON d.id = td.disciplina_id WHERE td.turma_id = ? AND td.disciplina_id = ?")
        .bind(e.turma_id)
        .bind(e.disciplina_id)
        .fetch_optional(&mut *tx)
        .await?;
    let (disc, tem) = disc.ok_or_else(|| AppError::msg("Essa disciplina não está no plano da turma."))?;
    if tem == 0 {
        return Err(AppError::msg(format!("{disc} não tem exame nesta turma (Plano da turma).")));
    }
    for x in &e.notas {
        let nome = matricula_da_turma(&mut tx, x.matricula_id, e.turma_id).await?;
        let (nota, recurso) = (nota_valida(x.nota, t.escala, &nome)?, nota_valida(x.recurso, t.escala, &nome)?);
        if nota.is_none() && recurso.is_none() {
            sqlx::query("DELETE FROM exames WHERE matricula_id = ? AND disciplina_id = ?").bind(x.matricula_id).bind(e.disciplina_id).execute(&mut *tx).await?;
            continue;
        }
        sqlx::query(
            "INSERT INTO exames (matricula_id, disciplina_id, nota, recurso, utilizador_id) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(matricula_id, disciplina_id) DO UPDATE SET nota = excluded.nota, recurso = excluded.recurso, utilizador_id = excluded.utilizador_id,
                 alterado_em = datetime('now','localtime')",
        )
        .bind(x.matricula_id)
        .bind(e.disciplina_id)
        .bind(nota)
        .bind(recurso)
        .bind(s.id)
        .execute(&mut *tx)
        .await?;
    }
    auditar(&mut tx, s.id, format!("Exames de {disc}, turma {}: {} aluno(s)", t.rotulo, e.notas.len())).await?;
    tx.commit().await?;
    Ok(json!({ "gravadas": e.notas.len() }))
}

// ------------------------------------------------------------------ pautas, resultados e boletim

struct Disciplina {
    id: i64,
    nome: String,
    sigla: String,
    exame: bool,
    obrigatoria: bool,
}

/// Uma turma inteira, com as notas, os exames e as faltas de todos (quatro consultas), pronta para a pauta.
struct Pauta {
    turma: TurmaNotas,
    disciplinas: Vec<Disciplina>,
    alunos: Vec<sqlx::sqlite::SqliteRow>,
    notas: HashMap<(i64, i64, i64), Componentes>,
    exames: HashMap<(i64, i64), (Option<f64>, Option<f64>)>,
    /// (matrícula, disciplina; 0 = o dia inteiro) → (injustificadas, justificadas)
    faltas: HashMap<(i64, i64), (i64, i64)>,
    cfg: escola::Config,
}

async fn carregar_pauta(st: &AppState, turma: i64, so_matricula: Option<i64>) -> AppResult<Pauta> {
    let cfg = config(&st.pool).await?;
    let mut c = st.pool.acquire().await?;
    let t = turma_notas(&mut c, turma).await?;
    let disciplinas: Vec<Disciplina> = sqlx::query(
        "SELECT d.id, d.nome, d.sigla, td.exame, td.obrigatoria_positiva FROM turma_disciplinas td JOIN disciplinas d ON d.id = td.disciplina_id WHERE td.turma_id = ? ORDER BY d.ordem, d.nome",
    )
    .bind(turma)
    .fetch_all(&mut *c)
    .await?
    .iter()
    .map(|r| Disciplina { id: r.get("id"), nome: r.get("nome"), sigla: r.get("sigla"), exame: r.get::<i64, _>("exame") != 0, obrigatoria: r.get::<i64, _>("obrigatoria_positiva") != 0 })
    .collect();
    let alunos = sqlx::query(
        "SELECT m.id AS matricula_id, m.numero, m.resultado, m.resultado_manual, a.id AS aluno_id, a.processo, a.nome, a.sexo
         FROM matriculas m JOIN alunos a ON a.id = m.aluno_id WHERE m.turma_id = ?1 AND (?2 IS NULL AND m.estado = 'ACTIVA' OR m.id = ?2) ORDER BY m.numero, a.nome",
    )
    .bind(turma)
    .bind(so_matricula)
    .fetch_all(&mut *c)
    .await?;
    let das_matriculas = "(SELECT id FROM matriculas WHERE turma_id = ?1 AND (?2 IS NULL AND estado = 'ACTIVA' OR id = ?2))";
    let notas: HashMap<(i64, i64, i64), Componentes> = sqlx::query(&format!("SELECT matricula_id, disciplina_id, trimestre, mac, npp, npt FROM avaliacoes WHERE matricula_id IN {das_matriculas}"))
        .bind(turma)
        .bind(so_matricula)
        .fetch_all(&mut *c)
        .await?
        .iter()
        .map(|r| ((r.get("matricula_id"), r.get("disciplina_id"), r.get("trimestre")), (r.get("mac"), r.get("npp"), r.get("npt"))))
        .collect();
    let exames: HashMap<(i64, i64), (Option<f64>, Option<f64>)> = sqlx::query(&format!("SELECT matricula_id, disciplina_id, nota, recurso FROM exames WHERE matricula_id IN {das_matriculas}"))
        .bind(turma)
        .bind(so_matricula)
        .fetch_all(&mut *c)
        .await?
        .iter()
        .map(|r| ((r.get("matricula_id"), r.get("disciplina_id")), (r.get("nota"), r.get("recurso"))))
        .collect();
    let faltas: HashMap<(i64, i64), (i64, i64)> = sqlx::query(&format!(
        "SELECT matricula_id, COALESCE(disciplina_id, 0) AS disciplina_id, SUM(tipo = 'INJUSTIFICADA') AS i, SUM(tipo = 'JUSTIFICADA') AS j
         FROM faltas WHERE matricula_id IN {das_matriculas} GROUP BY matricula_id, COALESCE(disciplina_id, 0)"
    ))
    .bind(turma)
    .bind(so_matricula)
    .fetch_all(&mut *c)
    .await?
    .iter()
    .map(|r| ((r.get("matricula_id"), r.get("disciplina_id")), (r.get::<Option<i64>, _>("i").unwrap_or(0), r.get::<Option<i64>, _>("j").unwrap_or(0))))
    .collect();
    Ok(Pauta { turma: t, disciplinas, alunos, notas, exames, faltas, cfg })
}

/// As contas de um aluno numa disciplina: as três MT, a MFD, o exame, o recurso e a CF.
struct Celula {
    mts: [Option<f64>; 3],
    mfd: Option<f64>,
    exame: Option<f64>,
    recurso: Option<f64>,
    cf: Option<f64>,
    faltas_i: i64,
    faltas_j: i64,
}

impl Pauta {
    fn celula(&self, matricula: i64, d: &Disciplina) -> Celula {
        let p = pesos(&self.cfg);
        let mts: [Option<f64>; 3] = std::array::from_fn(|k| self.notas.get(&(matricula, d.id, k as i64 + 1)).and_then(|(a, b, c)| media_trimestral(*a, *b, *c, &p)));
        let mfd = media_final(mts);
        let (exame, recurso) = self.exames.get(&(matricula, d.id)).copied().unwrap_or((None, None));
        let (fi, fj) = self.faltas.get(&(matricula, d.id)).copied().unwrap_or((0, 0));
        Celula { mts, mfd, exame, recurso, cf: classificacao_final(mfd, exame, recurso, d.exame, p.exame), faltas_i: fi, faltas_j: fj }
    }

    /// O resultado automático do aluno (pelas CF, as negativas e as faltas).
    fn resultado(&self, matricula: i64) -> Option<&'static str> {
        let celulas: Vec<(Celula, bool)> = self.disciplinas.iter().map(|d| (self.celula(matricula, d), d.obrigatoria)).collect();
        let limite = self.cfg.faltas_limite;
        let faltas_a_mais = limite > 0 && celulas.iter().any(|(c, _)| c.faltas_i >= limite);
        let finais: Vec<(Option<f64>, bool)> = celulas.iter().map(|(c, o)| (c.cf, *o)).collect();
        resultado_automatico(&finais, self.turma.minima, self.cfg.max_negativas, faltas_a_mais)
    }
}

#[derive(Deserialize)]
pub struct PautaIn {
    turma_id: i64,
    /// 1, 2 ou 3: a pauta do trimestre (as MT); vazio: a pauta final (MFD, exame e CF)
    #[serde(default)]
    trimestre: Option<i64>,
}

pub async fn pauta(st: &AppState, i: PautaIn) -> AppResult<Value> {
    let s = exigir_escola_ou_pedagogica(st)?;
    if i.trimestre.is_some_and(|t| !(1..=3).contains(&t)) {
        return Err(AppError::msg("O trimestre é o 1.º, o 2.º ou o 3.º."));
    }
    {
        let mut c = st.pool.acquire().await?;
        pode_ver_turma(&mut c, &s, i.turma_id).await?;
    }
    let p = carregar_pauta(st, i.turma_id, None).await?;
    let disciplinas: Vec<Value> = p.disciplinas.iter().map(|d| json!({ "id": d.id, "nome": d.nome, "sigla": d.sigla, "exame": d.exame, "obrigatoria_positiva": d.obrigatoria })).collect();
    let alunos: Vec<Value> = p
        .alunos
        .iter()
        .map(|a| {
            let m: i64 = a.get("matricula_id");
            let mut valores = serde_json::Map::new();
            let (mut soma, mut n, mut negativas, mut fi, mut fj) = (0.0, 0, 0, 0, 0);
            for d in &p.disciplinas {
                let c = p.celula(m, d);
                fi += c.faltas_i;
                fj += c.faltas_j;
                let nota = match i.trimestre {
                    Some(t) => c.mts[(t - 1) as usize],
                    None => c.cf,
                };
                if let Some(v) = nota {
                    soma += v;
                    n += 1;
                    if v < p.turma.minima {
                        negativas += 1;
                    }
                }
                valores.insert(
                    d.id.to_string(),
                    match i.trimestre {
                        Some(t) => json!({ "mt": c.mts[(t - 1) as usize] }),
                        None => json!({ "mts": c.mts, "mfd": c.mfd, "exame": c.exame, "recurso": c.recurso, "cf": c.cf }),
                    },
                );
            }
            // as faltas do dia inteiro também contam no total
            let (di, dj) = p.faltas.get(&(m, 0)).copied().unwrap_or((0, 0));
            let automatico = p.resultado(m);
            let manual = a.get::<i64, _>("resultado_manual") != 0;
            json!({
                "matricula_id": m, "aluno_id": a.get::<i64, _>("aluno_id"), "numero": a.get::<Option<i64>, _>("numero"), "processo": a.get::<String, _>("processo"),
                "nome": a.get::<String, _>("nome"), "sexo": a.get::<Option<String>, _>("sexo"), "valores": valores,
                "media": (n > 0).then(|| uma_casa(soma / n as f64)), "negativas": negativas, "faltas_injustificadas": fi + di, "faltas_justificadas": fj + dj,
                "resultado_automatico": automatico,
                "resultado": if manual { a.get::<Option<String>, _>("resultado") } else { automatico.map(str::to_string) },
                "resultado_manual": manual,
            })
        })
        .collect();
    Ok(json!({ "turma": p.turma.rotulo, "ano": p.turma.ano, "trimestre": i.trimestre, "escala_max": p.turma.escala, "nota_minima": p.turma.minima,
               "max_negativas": p.cfg.max_negativas, "faltas_limite": p.cfg.faltas_limite, "disciplinas": disciplinas, "alunos": alunos }))
}

#[derive(Deserialize)]
pub struct ResultadoIn {
    matricula_id: i64,
    /// TRANSITA, NAO_TRANSITA, ou vazio para voltar ao automático
    #[serde(default)]
    resultado: Option<String>,
}

pub async fn resultado_guardar(st: &AppState, r: ResultadoIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let resultado = limpo(&r.resultado).map(str::to_uppercase);
    if resultado.as_deref().is_some_and(|x| x != "TRANSITA" && x != "NAO_TRANSITA") {
        return Err(AppError::msg("O resultado é «transita» ou «não transita»."));
    }
    let mut tx = db::transacao(&st.pool).await?;
    let nome: Option<String> = sqlx::query_scalar("SELECT a.nome FROM matriculas m JOIN alunos a ON a.id = m.aluno_id WHERE m.id = ?").bind(r.matricula_id).fetch_optional(&mut *tx).await?;
    let nome = nome.ok_or(AppError::NaoEncontrado)?;
    sqlx::query("UPDATE matriculas SET resultado = ?, resultado_manual = ? WHERE id = ?").bind(&resultado).bind(resultado.is_some() as i64).bind(r.matricula_id).execute(&mut *tx).await?;
    auditar(&mut tx, s.id, format!("{nome}: resultado {}", resultado.as_deref().unwrap_or("automático"))).await?;
    tx.commit().await?;
    Ok(Value::Null)
}

/// Grava o resultado automático de cada aluno da turma (o que a passagem de ano usa). Os decididos à mão ficam.
pub async fn resultados_fechar(st: &AppState, i: TurmaIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let p = carregar_pauta(st, i.turma_id, None).await?;
    let mut tx = db::transacao(&st.pool).await?;
    let (mut gravados, mut por_decidir) = (0, 0);
    for a in &p.alunos {
        if a.get::<i64, _>("resultado_manual") != 0 {
            continue;
        }
        let m: i64 = a.get("matricula_id");
        match p.resultado(m) {
            Some(r) => {
                sqlx::query("UPDATE matriculas SET resultado = ? WHERE id = ?").bind(r).bind(m).execute(&mut *tx).await?;
                gravados += 1;
            }
            None => por_decidir += 1,
        }
    }
    auditar(&mut tx, s.id, format!("Resultados da turma {}: {gravados} gravado(s), {por_decidir} por decidir", p.turma.rotulo)).await?;
    tx.commit().await?;
    Ok(json!({ "gravados": gravados, "por_decidir": por_decidir }))
}

#[derive(Deserialize)]
pub struct MatriculaIn {
    matricula_id: i64,
}

/// O boletim de um aluno: as notas de cada trimestre, a média final, o exame, a classificação e as faltas.
pub async fn boletim(st: &AppState, i: MatriculaIn) -> AppResult<Value> {
    let s = exigir_escola_ou_pedagogica(st)?;
    let turma: Option<i64> = sqlx::query_scalar("SELECT turma_id FROM matriculas WHERE id = ?").bind(i.matricula_id).fetch_optional(&st.pool).await?;
    let turma = turma.ok_or(AppError::NaoEncontrado)?;
    {
        let mut c = st.pool.acquire().await?;
        pode_ver_turma(&mut c, &s, turma).await?;
    }
    boletim_de(st, i.matricula_id, turma).await
}

/// O boletim sem conferir quem pede (o portal dos encarregados confere à sua maneira).
pub(super) async fn boletim_de(st: &AppState, matricula: i64, turma: i64) -> AppResult<Value> {
    let p = carregar_pauta(st, turma, Some(matricula)).await?;
    let a = p.alunos.first().ok_or(AppError::NaoEncontrado)?;
    let linhas: Vec<Value> = p
        .disciplinas
        .iter()
        .map(|d| {
            let c = p.celula(matricula, d);
            json!({ "disciplina": d.nome, "sigla": d.sigla, "tem_exame": d.exame, "mt1": c.mts[0], "mt2": c.mts[1], "mt3": c.mts[2], "mfd": c.mfd,
                    "exame": c.exame, "recurso": c.recurso, "cf": c.cf, "faltas_injustificadas": c.faltas_i, "faltas_justificadas": c.faltas_j })
        })
        .collect();
    let (di, dj) = p.faltas.get(&(matricula, 0)).copied().unwrap_or((0, 0));
    let manual = a.get::<i64, _>("resultado_manual") != 0;
    let automatico = p.resultado(matricula);
    Ok(json!({
        "matricula_id": matricula, "aluno": a.get::<String, _>("nome"), "processo": a.get::<String, _>("processo"), "numero": a.get::<Option<i64>, _>("numero"),
        "turma": p.turma.rotulo, "ano": p.turma.ano, "escala_max": p.turma.escala, "nota_minima": p.turma.minima, "disciplinas": linhas,
        "faltas_dia_injustificadas": di, "faltas_dia_justificadas": dj,
        "resultado": if manual { a.get::<Option<String>, _>("resultado") } else { automatico.map(str::to_string) },
    }))
}

/// As classificações finais de uma matrícula, para as declarações (habilitações, conclusão, transferência).
pub(super) async fn classificacoes_finais(st: &AppState, matricula: i64) -> AppResult<Value> {
    let turma: Option<i64> = sqlx::query_scalar("SELECT turma_id FROM matriculas WHERE id = ?").bind(matricula).fetch_optional(&st.pool).await?;
    let Some(turma) = turma else { return Ok(json!([])) };
    let b = boletim_de(st, matricula, turma).await?;
    Ok(json!({ "disciplinas": b["disciplinas"], "resultado": b["resultado"], "escala_max": b["escala_max"] }))
}

// ------------------------------------------------------------------ faltas

#[derive(Deserialize)]
pub struct FaltasIn {
    turma_id: i64,
    data: String,
    #[serde(default)]
    disciplina_id: Option<i64>,
}

/// A chamada de um dia (e de uma disciplina, ou do dia inteiro): os alunos e quem faltou.
pub async fn faltas(st: &AppState, i: FaltasIn) -> AppResult<Value> {
    let s = exigir_escola_ou_pedagogica(st)?;
    let data = data_valida(&i.data, "Data")?;
    let mut c = st.pool.acquire().await?;
    pode_lancar(&mut c, &s, i.turma_id, i.disciplina_id).await?;
    let rows = sqlx::query(
        "SELECT m.id AS matricula_id, m.numero, a.nome, f.tipo, f.motivo
         FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
         LEFT JOIN faltas f ON f.matricula_id = m.id AND f.data = ?2 AND COALESCE(f.disciplina_id, 0) = COALESCE(?3, 0)
         WHERE m.turma_id = ?1 AND m.estado = 'ACTIVA' ORDER BY m.numero, a.nome",
    )
    .bind(i.turma_id)
    .bind(&data)
    .bind(i.disciplina_id)
    .fetch_all(&mut *c)
    .await?;
    Ok(json!({ "data": data, "disciplina_id": i.disciplina_id, "alunos": db::rows_json(&rows) }))
}

#[derive(Deserialize)]
pub struct FaltaIn {
    matricula_id: i64,
    /// INJUSTIFICADA, JUSTIFICADA, ou vazio (esteve presente)
    #[serde(default)]
    tipo: Option<String>,
    #[serde(default)]
    motivo: Option<String>,
}

#[derive(Deserialize)]
pub struct FaltasGuardarIn {
    turma_id: i64,
    data: String,
    #[serde(default)]
    disciplina_id: Option<i64>,
    faltas: Vec<FaltaIn>,
}

pub async fn faltas_guardar(st: &AppState, f: FaltasGuardarIn) -> AppResult<Value> {
    let s = exigir_escola_ou_pedagogica(st)?;
    let data = data_valida(&f.data, "Data")?;
    if data > txt(hoje()) {
        return Err(AppError::msg("Não se marcam faltas de dias que ainda não chegaram."));
    }
    let mut tx = db::transacao(&st.pool).await?;
    pode_lancar(&mut tx, &s, f.turma_id, f.disciplina_id).await?;
    if let Some(d) = f.disciplina_id {
        let no_plano: Option<i64> = sqlx::query_scalar("SELECT id FROM turma_disciplinas WHERE turma_id = ? AND disciplina_id = ?").bind(f.turma_id).bind(d).fetch_optional(&mut *tx).await?;
        if no_plano.is_none() {
            return Err(AppError::msg("Essa disciplina não está no plano da turma."));
        }
    }
    let (mut marcadas, mut tiradas) = (0, 0);
    for x in &f.faltas {
        matricula_da_turma(&mut tx, x.matricula_id, f.turma_id).await?;
        // a falta deste dia e desta disciplina (ou do dia inteiro), se já havia
        sqlx::query("DELETE FROM faltas WHERE matricula_id = ? AND data = ? AND COALESCE(disciplina_id, 0) = COALESCE(?, 0)")
            .bind(x.matricula_id)
            .bind(&data)
            .bind(f.disciplina_id)
            .execute(&mut *tx)
            .await?;
        match limpo(&x.tipo).map(str::to_uppercase) {
            None => tiradas += 1,
            Some(t) if t == "INJUSTIFICADA" || t == "JUSTIFICADA" => {
                sqlx::query("INSERT INTO faltas (matricula_id, disciplina_id, data, tipo, motivo, utilizador_id) VALUES (?, ?, ?, ?, ?, ?)")
                    .bind(x.matricula_id)
                    .bind(f.disciplina_id)
                    .bind(&data)
                    .bind(&t)
                    .bind(limpo(&x.motivo))
                    .bind(s.id)
                    .execute(&mut *tx)
                    .await?;
                marcadas += 1;
            }
            Some(_) => return Err(AppError::msg("A falta é justificada ou injustificada.")),
        }
    }
    auditar(&mut tx, s.id, format!("Faltas da turma {} a {data}: {marcadas} marcada(s)", f.turma_id)).await?;
    tx.commit().await?;
    Ok(json!({ "marcadas": marcadas, "presentes": tiradas }))
}

pub async fn faltas_resumo(st: &AppState, i: TurmaIn) -> AppResult<Value> {
    let s = exigir_escola_ou_pedagogica(st)?;
    {
        let mut c = st.pool.acquire().await?;
        pode_ver_turma(&mut c, &s, i.turma_id).await?;
    }
    let p = carregar_pauta(st, i.turma_id, None).await?;
    let limite = p.cfg.faltas_limite;
    let alunos: Vec<Value> = p
        .alunos
        .iter()
        .map(|a| {
            let m: i64 = a.get("matricula_id");
            let mut por = serde_json::Map::new();
            let (mut ti, mut tj, mut excedeu) = (0, 0, false);
            for d in &p.disciplinas {
                let (fi, fj) = p.faltas.get(&(m, d.id)).copied().unwrap_or((0, 0));
                ti += fi;
                tj += fj;
                excedeu |= limite > 0 && fi >= limite;
                por.insert(d.id.to_string(), json!({ "injustificadas": fi, "justificadas": fj }));
            }
            let (di, dj) = p.faltas.get(&(m, 0)).copied().unwrap_or((0, 0));
            json!({ "matricula_id": m, "numero": a.get::<Option<i64>, _>("numero"), "nome": a.get::<String, _>("nome"), "por_disciplina": por,
                    "injustificadas": ti + di, "justificadas": tj + dj, "dia_inteiro": di + dj, "excedeu": excedeu })
        })
        .collect();
    let disciplinas: Vec<Value> = p.disciplinas.iter().map(|d| json!({ "id": d.id, "nome": d.nome, "sigla": d.sigla })).collect();
    Ok(json!({ "turma": p.turma.rotulo, "limite": limite, "disciplinas": disciplinas, "alunos": alunos }))
}

// ------------------------------------------------------------------ mapa de aproveitamento

/// Os números de uma classe no mapa de aproveitamento: campo → (M, F, sem sexo).
type Campos = BTreeMap<&'static str, [i64; 3]>;

#[derive(Deserialize, Default)]
pub struct AnoIn {
    #[serde(default)]
    ano_lectivo_id: Option<i64>,
}

/// O mapa de aproveitamento do ano, por classe e por sexo (como os que se entregam à educação): matriculados, saídas,
/// avaliados, aprovados, reprovados e por decidir.
pub async fn aproveitamento(st: &AppState, i: AnoIn) -> AppResult<Value> {
    st.exigir_perm(PERMISSAO)?;
    let mut c = st.pool.acquire().await?;
    let Some(ano) = escola::ano_ou_corrente(&mut c, i.ano_lectivo_id).await? else { return Ok(json!({ "classes": [] })) };
    let rows = sqlx::query(
        "SELECT t.classe, COALESCE(a.sexo, '') AS sexo, m.estado, COALESCE(m.motivo_fim, '') AS motivo_fim, COALESCE(m.resultado, '') AS resultado, COUNT(*) AS n
         FROM matriculas m JOIN turmas t ON t.id = m.turma_id JOIN alunos a ON a.id = m.aluno_id
         WHERE m.ano_lectivo_id = ? AND NOT (m.estado = 'ANULADA' AND m.motivo_fim = 'ANULADA')
         GROUP BY t.classe, a.sexo, m.estado, m.motivo_fim, m.resultado",
    )
    .bind(ano)
    .fetch_all(&mut *c)
    .await?;
    // classe → campo → (M, F, sem sexo)
    let mut classes: BTreeMap<(i64, String), Campos> = BTreeMap::new();
    for r in &rows {
        let classe: String = r.get("classe");
        let k = (escola::numero_da_classe(&classe).unwrap_or(99), classe);
        let sexo = match r.get::<String, _>("sexo").as_str() {
            "M" => 0,
            "F" => 1,
            _ => 2,
        };
        let n: i64 = r.get("n");
        let e = classes.entry(k).or_default();
        let mut soma = |campo: &'static str| e.entry(campo).or_insert([0; 3])[sexo] += n;
        soma("matriculados");
        match (r.get::<String, _>("estado").as_str(), r.get::<String, _>("motivo_fim").as_str(), r.get::<String, _>("resultado").as_str()) {
            ("ANULADA", "TRANSFERIDO", _) => soma("transferidos"),
            ("ANULADA", "DESISTIU", _) => soma("desistentes"),
            (_, _, "TRANSITA") => {
                soma("avaliados");
                soma("aprovados");
            }
            (_, _, "NAO_TRANSITA") => {
                soma("avaliados");
                soma("reprovados");
            }
            _ => soma("por_decidir"),
        }
    }
    let lista: Vec<Value> = classes
        .into_iter()
        .map(|((_, classe), campos)| {
            let mut v = json!({ "classe": classe });
            for campo in ["matriculados", "transferidos", "desistentes", "avaliados", "aprovados", "reprovados", "por_decidir"] {
                let [m, f, x] = campos.get(campo).copied().unwrap_or([0; 3]);
                v[campo] = json!({ "m": m, "f": f, "total": m + f + x });
            }
            v
        })
        .collect();
    let designacao: Option<String> = sqlx::query_scalar("SELECT designacao FROM anos_lectivos WHERE id = ?").bind(ano).fetch_optional(&mut *c).await?;
    Ok(json!({ "ano_lectivo_id": ano, "ano": designacao, "classes": lista }))
}

// ------------------------------------------------------------------ calendário escolar

const TIPOS_EVENTO: [&str; 5] = ["PROVA", "REUNIAO", "FERIADO", "INTERRUPCAO", "EVENTO"];

#[derive(Deserialize, Default)]
pub struct EventosFiltro {
    #[serde(default)]
    ano_lectivo_id: Option<i64>,
    #[serde(default)]
    de: Option<String>,
    #[serde(default)]
    ate: Option<String>,
    #[serde(default)]
    limite: Option<i64>,
}

/// Os eventos do calendário escolar que tocam o intervalo [de, ate] (por omissão, o ano lectivo pedido ou o corrente),
/// por ordem de data. Com `limite`, só os primeiros (o painel pede os próximos a partir de hoje).
pub async fn eventos(st: &AppState, f: EventosFiltro) -> AppResult<Value> {
    exigir_escola_ou_pedagogica(st)?;
    let mut c = st.pool.acquire().await?;
    let de = match limpo(&f.de) {
        Some(d) => Some(data_valida(d, "Desde")?),
        None => None,
    };
    let ate = match limpo(&f.ate) {
        Some(d) => Some(data_valida(d, "Até")?),
        None => None,
    };
    let ano = if de.is_some() || ate.is_some() { f.ano_lectivo_id } else { escola::ano_ou_corrente(&mut c, f.ano_lectivo_id).await? };
    let rows = sqlx::query(
        "SELECT e.id, e.ano_lectivo_id, e.titulo, e.tipo, e.inicio, e.fim, e.turma_id, e.descricao,
                CASE WHEN t.id IS NULL THEN NULL ELSE t.classe || ' ' || t.turma END AS turma
         FROM escola_eventos e LEFT JOIN turmas t ON t.id = e.turma_id
         WHERE (?1 IS NULL OR e.ano_lectivo_id = ?1 OR e.ano_lectivo_id IS NULL)
           AND (?2 IS NULL OR e.fim >= ?2) AND (?3 IS NULL OR e.inicio <= ?3)
         ORDER BY e.inicio, e.fim, e.id
         LIMIT ?4",
    )
    .bind(ano)
    .bind(&de)
    .bind(&ate)
    .bind(f.limite.filter(|l| *l > 0).unwrap_or(-1))
    .fetch_all(&mut *c)
    .await?;
    let lista: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "id": r.get::<i64, _>("id"), "ano_lectivo_id": r.get::<Option<i64>, _>("ano_lectivo_id"), "titulo": r.get::<String, _>("titulo"),
                "tipo": r.get::<String, _>("tipo"), "inicio": r.get::<String, _>("inicio"), "fim": r.get::<String, _>("fim"),
                "turma_id": r.get::<Option<i64>, _>("turma_id"), "turma": r.get::<Option<String>, _>("turma"), "descricao": r.get::<String, _>("descricao"),
            })
        })
        .collect();
    Ok(json!(lista))
}

#[derive(Deserialize)]
pub struct EventoIn {
    #[serde(default)]
    id: Option<i64>,
    #[serde(default)]
    ano_lectivo_id: Option<i64>,
    titulo: String,
    #[serde(default)]
    tipo: Option<String>,
    inicio: String,
    #[serde(default)]
    fim: Option<String>,
    #[serde(default)]
    turma_id: Option<i64>,
    #[serde(default)]
    descricao: Option<String>,
}

/// Marca (ou corrige) um evento do calendário. Só a secretaria («escola»).
pub async fn evento_guardar(st: &AppState, e: EventoIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let titulo = e.titulo.trim();
    if titulo.is_empty() {
        return Err(AppError::msg("Escreva o que é o evento (por exemplo, «Provas do 1.º trimestre»)."));
    }
    let tipo = e.tipo.as_deref().map(str::trim).filter(|t| !t.is_empty()).unwrap_or("EVENTO").to_uppercase();
    if !TIPOS_EVENTO.contains(&tipo.as_str()) {
        return Err(AppError::msg(format!("Tipo de evento desconhecido: {tipo}.")));
    }
    let inicio = data_valida(&e.inicio, "Início")?;
    let fim = match limpo(&e.fim) {
        Some(f) => data_valida(f, "Fim")?,
        None => inicio.clone(),
    };
    if fim < inicio {
        return Err(AppError::msg("O fim do evento tem de ser no mesmo dia do início ou depois."));
    }
    let descricao = limpo(&e.descricao).unwrap_or("").to_string();
    let mut tx = db::transacao(&st.pool).await?;
    // o ano lectivo: o da turma, o pedido, ou o que contém a data
    let ano = match e.turma_id {
        Some(t) => Some(sqlx::query_scalar::<_, i64>("SELECT ano_lectivo_id FROM turmas WHERE id = ?").bind(t).fetch_optional(&mut *tx).await?.ok_or(AppError::NaoEncontrado)?),
        None => match e.ano_lectivo_id {
            Some(a) => Some(a),
            None => sqlx::query_scalar("SELECT id FROM anos_lectivos WHERE substr(?1, 1, 7) BETWEEN substr(inicio, 1, 7) AND substr(fim, 1, 7) ORDER BY corrente DESC, id DESC LIMIT 1").bind(&inicio).fetch_optional(&mut *tx).await?,
        },
    };
    let id = match e.id {
        Some(id) => {
            let n = sqlx::query("UPDATE escola_eventos SET ano_lectivo_id = ?, titulo = ?, tipo = ?, inicio = ?, fim = ?, turma_id = ?, descricao = ? WHERE id = ?")
                .bind(ano)
                .bind(titulo)
                .bind(&tipo)
                .bind(&inicio)
                .bind(&fim)
                .bind(e.turma_id)
                .bind(&descricao)
                .bind(id)
                .execute(&mut *tx)
                .await?
                .rows_affected();
            if n == 0 {
                return Err(AppError::NaoEncontrado);
            }
            id
        }
        None => sqlx::query("INSERT INTO escola_eventos (ano_lectivo_id, titulo, tipo, inicio, fim, turma_id, descricao) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .bind(ano)
            .bind(titulo)
            .bind(&tipo)
            .bind(&inicio)
            .bind(&fim)
            .bind(e.turma_id)
            .bind(&descricao)
            .execute(&mut *tx)
            .await?
            .last_insert_rowid(),
    };
    auditar(&mut tx, s.id, format!("Calendário escolar: «{titulo}» ({inicio}{})", if fim != inicio { format!(" a {fim}") } else { String::new() })).await?;
    tx.commit().await?;
    Ok(json!({ "id": id }))
}

/// Tira um evento do calendário. Só a secretaria.
pub async fn evento_apagar(st: &AppState, i: IdIn) -> AppResult<Value> {
    let s = st.exigir_perm(PERMISSAO)?;
    let mut tx = db::transacao(&st.pool).await?;
    let titulo: Option<String> = sqlx::query_scalar("SELECT titulo FROM escola_eventos WHERE id = ?").bind(i.id).fetch_optional(&mut *tx).await?;
    let titulo = titulo.ok_or(AppError::NaoEncontrado)?;
    sqlx::query("DELETE FROM escola_eventos WHERE id = ?").bind(i.id).execute(&mut *tx).await?;
    auditar(&mut tx, s.id, format!("Calendário escolar: «{titulo}» apagado")).await?;
    tx.commit().await?;
    Ok(Value::Null)
}

#[cfg(test)]
mod testes {
    use super::*;

    const P: Pesos = Pesos { mac: 1.0, npp: 1.0, npt: 1.0, exame: 40.0 };

    #[test]
    fn medias_trimestrais_e_finais() {
        assert_eq!(media_trimestral(Some(12.0), Some(14.0), Some(10.0), &P), Some(12.0));
        assert_eq!(media_trimestral(Some(11.0), Some(12.0), None, &P), Some(11.5), "só com as que houver");
        assert_eq!(media_trimestral(None, None, None, &P), None);
        let pesada = Pesos { mac: 2.0, npp: 1.0, npt: 1.0, exame: 40.0 };
        assert_eq!(media_trimestral(Some(14.0), Some(10.0), Some(10.0), &pesada), Some(12.0));
        assert_eq!(media_final([Some(12.0), Some(13.0), Some(14.5)]), Some(13.2));
        assert_eq!(media_final([Some(12.0), None, Some(14.5)]), None, "só com as três");
    }

    #[test]
    fn classificacao_final_com_e_sem_exame() {
        assert_eq!(classificacao_final(Some(12.4), None, None, false, 40.0), Some(12.0));
        assert_eq!(classificacao_final(Some(9.5), None, None, false, 40.0), Some(10.0), "arredonda às unidades");
        assert_eq!(classificacao_final(Some(12.0), Some(8.0), None, true, 40.0), Some(10.0), "12 × 0,6 + 8 × 0,4 = 10,4");
        assert_eq!(classificacao_final(Some(12.0), None, None, true, 40.0), None, "falta o exame");
        assert_eq!(classificacao_final(Some(8.0), Some(5.0), Some(14.0), true, 40.0), Some(10.0), "o recurso conta no lugar do exame");
    }

    #[test]
    fn resultado_pelas_negativas_e_faltas() {
        let cf = |v: f64| (Some(v), false);
        assert_eq!(resultado_automatico(&[cf(12.0), cf(9.0), cf(8.0)], 10.0, 2, false), Some("TRANSITA"));
        assert_eq!(resultado_automatico(&[cf(9.0), cf(9.0), cf(8.0)], 10.0, 2, false), Some("NAO_TRANSITA"));
        assert_eq!(resultado_automatico(&[cf(15.0), (Some(9.0), true)], 10.0, 2, false), Some("NAO_TRANSITA"), "negativa numa disciplina que não a admite");
        assert_eq!(resultado_automatico(&[cf(15.0), cf(16.0)], 10.0, 2, true), Some("NAO_TRANSITA"), "faltas a mais");
        assert_eq!(resultado_automatico(&[cf(15.0), (None, false)], 10.0, 2, false), None, "falta uma nota");
        assert_eq!(resultado_automatico(&[cf(5.0)], 5.0, 0, false), Some("TRANSITA"), "0 a 10: a positiva é 5");
    }

    #[test]
    fn siglas_horas_e_trimestres() {
        assert_eq!(sigla_de("Língua Portuguesa"), "LP");
        assert_eq!(sigla_de("Educação Moral e Cívica"), "EMC");
        assert_eq!(sigla_de("TIC"), "TIC");
        assert_eq!(sigla_de("Física"), "FIS");
        assert_eq!(sigla_de("Filosofia"), "FIL", "não colide com Física");
        assert_eq!(sigla_de("Ética"), "ETI");
        assert_eq!(sigla_de("EF"), "EF");
        assert_eq!(hora("7:30").unwrap(), "07:30");
        assert!(hora("25:00").is_err() && hora("8h").is_err());
        let t = trimestres_de(Some("[[1, 12, 13.5, null], [3, 10, 10, 10]]"));
        assert_eq!(t[0], Some((Some(12.0), Some(13.5), None)));
        assert_eq!(t[1], None);
        assert_eq!(t[2], Some((Some(10.0), Some(10.0), Some(10.0))));
    }
}
