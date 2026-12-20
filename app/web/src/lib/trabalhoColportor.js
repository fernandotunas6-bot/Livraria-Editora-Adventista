// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * O trabalho do colportor na aplicação (migração colportagem_missoes_horas_e_fotos): «Começar o trabalho» conta o tempo
 * (sem as pausas) e o que ele vai registando (visitas, orações, literatura oferecida, estudos bíblicos, interessados).
 * Tudo fica no telemóvel com as horas de início e de pausa (não com um contador a correr): fechar a aplicação, ficar
 * sem bateria ou sem Internet não perde nada. Ao terminar, a sessão vai para uma fila que segue para o servidor quando
 * houver Internet (public.colporteur_work_save; o client_id não a deixa duplicar).
 */

export const CONTADORES = [
  ['visits', 'Visitas', 'casas / famílias'],
  ['prayers', 'Orações', ''],
  ['free_literature', 'Literatura', 'oferecida'],
  ['bible_studies', 'Estudos bíblicos', 'inscrições'],
  ['interests', 'Interessados', 'para o pastor'],
];

const vazio = () => Object.fromEntries(CONTADORES.map(([k]) => [k, 0]));

/** Um identificador para a sessão (letras, algarismos e hífen; o servidor aceita 8 a 64). */
export function novoClientId(agora = Date.now(), acaso = Math.random) {
  const r = () => Math.floor(acaso() * 36 ** 6).toString(36).padStart(6, '0');
  return `t-${agora.toString(36)}-${r()}${r()}`;
}

/** Começar: a hora de início, sem pausas, com os contadores a zero. */
export function comecar(agora = Date.now(), clientId = novoClientId(agora)) {
  return { client_id: clientId, inicio: agora, pausas: [], contadores: vazio(), place: '', notes: '' };
}

export const emPausa = (s) => !!s && s.pausas.length > 0 && !s.pausas.at(-1).fim;

export function pausar(s, agora = Date.now()) {
  if (!s || emPausa(s)) return s;
  return { ...s, pausas: [...s.pausas, { inicio: agora }] };
}

export function continuar(s, agora = Date.now()) {
  if (!emPausa(s)) return s;
  return { ...s, pausas: [...s.pausas.slice(0, -1), { ...s.pausas.at(-1), fim: agora }] };
}

/** Os milissegundos trabalhados até `agora`, sem as pausas. */
export function msTrabalhados(s, agora = Date.now()) {
  if (!s) return 0;
  const pausado = s.pausas.reduce((t, p) => t + Math.max(0, (p.fim ?? agora) - p.inicio), 0);
  return Math.max(0, agora - s.inicio - pausado);
}

/** «1:05:09» */
export function relogio(ms) {
  const t = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const seg = t % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
}

export function contar(s, chave, delta) {
  if (!s || !(chave in s.contadores)) return s;
  return { ...s, contadores: { ...s.contadores, [chave]: Math.max(0, (s.contadores[chave] || 0) + delta) } };
}

/**
 * Terminar: a sessão como o servidor a recebe. Uma sessão não passa de 24 horas (o servidor recusa): quem se esqueceu
 * de terminar fica com as primeiras 24 horas, e pode corrigir à mão.
 */
export function terminar(s, agora = Date.now()) {
  const fecho = emPausa(s) ? s.pausas.at(-1).inicio : agora;
  const fim = Math.min(fecho, s.inicio + 24 * 3600000);
  const minutos = Math.round(msTrabalhados(s, fim) / 60000);
  return {
    client_id: s.client_id,
    started_at: new Date(s.inicio).toISOString(),
    ended_at: new Date(fim).toISOString(),
    minutes: minutos,
    ...s.contadores,
    place: String(s.place || '').trim().slice(0, 120),
    notes: String(s.notes || '').trim().slice(0, 500),
    source: 'cronometro',
  };
}

/**
 * Uma sessão escrita à mão (quem se esqueceu de carregar em «Começar»): o dia e as horas de Angola (UTC+1), sem pausas.
 * Devolve { sessao } ou { erro }.
 */
export function sessaoAMao({ dia, inicio, fim, contadores = {}, place = '' }, agora = Date.now(), clientId = novoClientId(agora)) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia || '') || !/^\d{2}:\d{2}$/.test(inicio || '') || !/^\d{2}:\d{2}$/.test(fim || '')) {
    return { erro: 'Indique o dia e as horas de início e de fim.' };
  }
  const a = Date.parse(`${dia}T${inicio}:00+01:00`);
  const b = Date.parse(`${dia}T${fim}:00+01:00`);
  if (!(b > a)) return { erro: 'O fim tem de ser depois do início.' };
  if (a > agora) return { erro: 'Esse dia ainda não chegou.' };
  return {
    sessao: {
      client_id: clientId,
      started_at: new Date(a).toISOString(),
      ended_at: new Date(Math.min(b, agora)).toISOString(),
      minutes: Math.round((Math.min(b, agora) - a) / 60000),
      ...vazio(),
      ...Object.fromEntries(CONTADORES.map(([k]) => [k, Math.max(0, Math.round(Number(contadores[k]) || 0))])),
      place: String(place || '').trim().slice(0, 120),
      notes: '',
      source: 'manual',
    },
  };
}

// --- No telemóvel ------------------------------------------------------------------------------------------------

const chaveSessao = (id) => `livraria_colportor_trabalho_${id}`;
const chaveFila = (id) => `livraria_colportor_fila_trabalho_${id}`;
const ler = (k, padrao) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v ?? padrao; } catch { return padrao; } };
const gravar = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };

export const lerSessao = (colporteurId) => ler(chaveSessao(colporteurId), null);
export const gravarSessao = (colporteurId, s) => gravar(chaveSessao(colporteurId), s);
export const lerFila = (colporteurId) => {
  const f = ler(chaveFila(colporteurId), []);
  return Array.isArray(f) ? f : [];
};
export const gravarFila = (colporteurId, f) => gravar(chaveFila(colporteurId), f.length ? f : null);

/** Junta (ou substitui, pelo client_id) uma sessão na fila. */
export function porNaFila(fila, sessao) {
  return [...fila.filter((x) => x.client_id !== sessao.client_id), { ...sessao, erro: '' }];
}

/** O erro é de rede (tenta-se mais tarde) ou do servidor (a sessão fica na fila com a mensagem)? */
export const erroDeRede = (err) => /failed to fetch|networkerror|network request failed|load failed|internet|timeout|tempo/i.test(String(err?.message || err || ''));

/**
 * Envia a fila, uma sessão de cada vez. As que passam saem; uma recusada pelo servidor fica com a mensagem (para o
 * colportor corrigir ou apagar); sem rede, pára e fica tudo para a próxima vez. Devolve { fila, enviadas }.
 */
export async function enviarFila(fila, enviar) {
  let resto = [...fila];
  let enviadas = 0;
  for (const s of fila) {
    try {
      const { erro, ...corpo } = s;
      await enviar(corpo);
      resto = resto.filter((x) => x.client_id !== s.client_id);
      enviadas++;
    } catch (err) {
      if (erroDeRede(err)) break;
      resto = resto.map((x) => (x.client_id === s.client_id ? { ...x, erro: String(err?.message || err) } : x));
    }
  }
  return { fila: resto, enviadas };
}
