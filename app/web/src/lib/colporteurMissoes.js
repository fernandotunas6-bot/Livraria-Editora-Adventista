// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * As missões na colportagem (migração colportagem_missoes_horas_e_fotos): a missão de cada colportor, a equipa que
 * confirma os relatórios, as horas contadas no telemóvel e o relatório individual.
 */
import { weekStart } from '@/lib/colporteurReports';

/**
 * A missão do colportor, com a mesma regra que private.missao_do_colportor na base de dados: a da igreja; senão, a do
 * distrito da igreja; senão, a que tem mais distritos na província do colportor. `idx` é o de indexRegistry().
 */
export function missaoDoColportor(c, idx) {
  if (!c || !idx) return '';
  const igreja = idx.churchesById?.get(c.church_id);
  if (igreja?.field_id) return igreja.field_id;
  const distrito = igreja?.district_id ? idx.districts?.get(igreja.district_id) : null;
  if (distrito?.field_id) return distrito.field_id;
  if (!c.province_id) return '';
  const conta = new Map();
  for (const d of idx.districts?.values() || []) {
    if (d.province_id === c.province_id && d.field_id) conta.set(d.field_id, (conta.get(d.field_id) || 0) + 1);
  }
  return [...conta.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0]?.[0] || '';
}

export const PAPEIS_DA_MISSAO = {
  director: 'Director de publicações',
  secretario: 'Secretário',
  auxiliar: 'Auxiliar',
};

/**
 * O relatório espera pela missão? Com a regra ligada (colporteur_settings.missao_confirma_antes, ligada por omissão) e a
 * missão do colportor com equipa, a livraria só valida depois de a missão confirmar (o gatilho
 * colporteur_reports_missao também o recusa).
 */
export function esperaPelaMissao({ report, missaoId, equipa = [], regra = true }) {
  if (!report || report.status !== 'enviado' || report.missao_confirmado_em) return false;
  if (regra === false || !missaoId) return false;
  return equipa.some((e) => e.field_id === missaoId);
}

/** O estado da missão num relatório, para a etiqueta: confirmado, à espera, ou nada (sem equipa na missão). */
export function estadoDaMissao({ report, missaoId, equipa = [] }) {
  if (report?.missao_confirmado_em) return { tone: 'green', label: 'Confirmado pela missão' };
  if (report?.status === 'enviado' && missaoId && equipa.some((e) => e.field_id === missaoId)) return { tone: 'amber', label: 'Por confirmar pela missão' };
  return null;
}

const NUMEROS = ['visits', 'prayers', 'free_literature', 'bible_studies', 'interests'];

/** A segunda-feira da semana de uma sessão, em hora de Angola (UTC+1). */
export function semanaDaSessao(sessao) {
  const t = Date.parse(sessao?.started_at);
  if (!Number.isFinite(t)) return '';
  return weekStart(new Date(t + 3600000).toISOString().slice(0, 10));
}

/**
 * O que as sessões de trabalho de uma semana somam, para pré-preencher o relatório: as horas (arredondadas à meia
 * hora, como o relatório as pede) e os números que o colportor foi contando.
 */
export function somaDasSessoes(sessoes, semana) {
  const da = (sessoes || []).filter((s) => semanaDaSessao(s) === semana);
  const minutos = da.reduce((t, s) => t + Math.max(0, Number(s.minutes) || 0), 0);
  const soma = { sessoes: da.length, minutos, hours: Math.round((minutos / 60) * 2) / 2 };
  for (const k of NUMEROS) soma[k] = da.reduce((t, s) => t + Math.max(0, Number(s[k]) || 0), 0);
  soma.dias = new Set(da.map((s) => new Date(Date.parse(s.started_at) + 3600000).toISOString().slice(0, 10))).size;
  return soma;
}

/** «3 h 25 min», «45 min». */
export function duracao(minutos) {
  const m = Math.max(0, Math.round(Number(minutos) || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${String(r).padStart(2, '0')} min` : `${h} h`;
}

/**
 * O relatório individual de um colportor num período (semanas de `from` a `to`, segundas-feiras; vazio = sem
 * limite): uma linha por semana com relatório e os totais. Contam os validados; os outros aparecem com o estado.
 */
export function relatorioIndividual({ reports = [], colporteurId, from = '', to = '' }) {
  const dentro = (w) => (!from || w >= from) && (!to || w <= to);
  const linhas = reports
    .filter((r) => r.colporteur_id === colporteurId && dentro(String(r.week_start)) && r.status !== 'rascunho')
    .sort((a, b) => String(a.week_start).localeCompare(String(b.week_start)));
  const validados = linhas.filter((r) => r.status === 'validado');
  const soma = (k) => validados.reduce((t, r) => t + (Number(r[k]) || 0), 0);
  return {
    linhas,
    totais: {
      relatorios: validados.length,
      hours: soma('hours'), visits: soma('visits'), prayers: soma('prayers'), free_literature: soma('free_literature'),
      bible_studies: soma('bible_studies'), interests: soma('interests'), baptisms: soma('baptisms'), sales_value: soma('sales_value'),
    },
    porValidar: linhas.length - validados.length,
  };
}
