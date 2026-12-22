// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A lição da Escola Sabatina, em PDF: o serviço aberto da Adventech, que publica as lições oficiais da igreja em todas as
 * línguas. Três edições em português: adultos (Brasil), adultos (Portugal, a mais próxima da de Angola) e jovens.
 * O navegador de quem lê pede tudo directamente à fonte; a loja não guarda cópia.
 */
const API = 'https://sabbath-school.adventech.io/api/v2/pt/quarterlies';

export const EDICOES = [
  { id: '-pt', nome: 'Adultos', nota: 'Português europeu' },
  { id: '', nome: 'Adultos (Brasil)', nota: 'Português do Brasil' },
  { id: '-cq', nome: 'Jovens', nota: 'Português do Brasil' },
];
const CHAVE_DA_EDICAO = 'livraria:edicao-da-licao';
export function lerEdicao() {
  try { const v = localStorage.getItem(CHAVE_DA_EDICAO); return EDICOES.some((e) => e.id === v) ? v : EDICOES[0].id; } catch { return EDICOES[0].id; }
}
export function guardarEdicao(id) { try { localStorage.setItem(CHAVE_DA_EDICAO, id); } catch { /* sem armazenamento */ } }

/** «26/09/2026» → «2026-09-26». */
export const paraIso = (d) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(d || '')); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };

/** O trimestre desta edição que inclui o dia; se ainda não saiu, o mais recente que já começou. */
export function trimestreDoDia(lista, edicao, hoje) {
  const dela = (lista || []).filter((q) => new RegExp(`^\\d{4}-\\d{2}${edicao}$`).test(q.id))
    .map((q) => ({ ...q, de: paraIso(q.start_date), ate: paraIso(q.end_date) })).sort((a, b) => (a.de < b.de ? 1 : -1));
  return dela.find((q) => q.de <= hoje && hoje <= q.ate) || dela.find((q) => q.de <= hoje) || null;
}
/** A lição da semana: a que inclui o dia, ou a última do trimestre se o dia já passou. */
export function licaoDoDia(licoes, hoje) {
  const l = (licoes || []).map((x) => ({ ...x, de: paraIso(x.start_date), ate: paraIso(x.end_date) }));
  return l.find((x) => x.de <= hoje && hoje <= x.ate) || [...l].reverse().find((x) => x.de && x.de <= hoje) || l[0] || null;
}

async function pedir(caminho) {
  const res = await fetch(`${API}/${caminho}`, { signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(15_000) : undefined });
  if (!res.ok) throw new Error('A lição não está disponível agora.');
  return res.json();
}
let indice = null;
const trimestres = new Map();

/** O trimestre com as treze lições: `{ id, title, cover, credits, licoes }`. */
export async function abrirTrimestre(id) {
  if (!/^\d{4}-\d{2}(-pt|-cq)?$/.test(id)) throw new Error('Trimestre desconhecido.');
  if (!trimestres.has(id)) {
    trimestres.set(id, pedir(`${id}/index.json`).then((d) => ({ ...d.quarterly, licoes: d.lessons || [] })).catch((e) => { trimestres.delete(id); throw e; }));
  }
  return trimestres.get(id);
}
/** O trimestre e a lição desta semana, na edição escolhida. */
export async function licaoDaSemana(edicao, hoje) {
  indice ||= pedir('index.json').catch((e) => { indice = null; throw e; });
  const q = trimestreDoDia(await indice, edicao, hoje);
  if (!q) return null;
  const trimestre = await abrirTrimestre(q.id);
  return { trimestre, licao: licaoDoDia(trimestre.licoes, hoje) };
}

/** «licao-2026-04-pt-13»: a chave do leitor para uma lição. */
export const chaveDaLicao = (trimestre, licao) => `licao-${trimestre}-${String(licao).padStart(2, '0')}`;
export function lerChaveDaLicao(chave) {
  const m = /^licao-(\d{4}-\d{2}(?:-pt|-cq)?)-(\d{2})$/.exec(String(chave || ''));
  return m ? { trimestre: m[1], licao: m[2] } : null;
}
/** A lição como um livro que o leitor sabe abrir. */
export async function licaoComoLivro(chave) {
  const c = lerChaveDaLicao(chave);
  if (!c) return null;
  const [q, d] = await Promise.all([abrirTrimestre(c.trimestre), pedir(`${c.trimestre}/lessons/${c.licao}/index.json`)]);
  const pdf = (d.pdfs || [])[0]?.src || '';
  if (!pdf.startsWith('https://sabbath-school-pdf.adventech.io/')) throw new Error('Esta lição ainda não tem PDF.');
  return {
    id: '', slug: chave, kind: 'licao', access: 'free', language: 'pt', area: '', can_download: true, external_url: pdf,
    title: `Lição ${Number(c.licao)}: ${d.lesson.title}`, author: q.title, source: 'Escola Sabatina · Adventech', collection: 'Escola Sabatina',
    cover: d.lesson.cover || q.cover || '', de: paraIso(d.lesson.start_date), ate: paraIso(d.lesson.end_date),
  };
}
