// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * «Aberta agora · fecha às 17h30»: o estado de uma loja a partir do horário escrito na ficha dela («Seg–Qui 8h–17h30 · Sex,
 * Dom e feriados 8h–13h»). Lê-se só o que se percebe por inteiro: com uma palavra que não se conhece, não se diz nada (o
 * horário continua à vista). Nos feriados vale o que o horário disser deles; se não disser, também não se adivinha.
 */
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
const NOMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const FERIADO = 7;

const semAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function lerDia(palavra) {
  const p = palavra.trim().replace(/-?feiras?$/, '').replace(/\.$/, '');
  if (/^feriados?$/.test(p)) return FERIADO;
  return DIAS.findIndex((d) => p === d || ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'][DIAS.indexOf(d)] === p.replace(/s$/, ''));
}

function lerDias(texto) {
  const dias = [];
  for (const parte of texto.split(/,|\s+e\s+/).map((x) => x.trim()).filter(Boolean)) {
    const [de, ate, sobra] = parte.split('-').map(lerDia);
    if (sobra !== undefined || de < 0) return null;
    if (ate === undefined) { dias.push(de); continue; }
    if (ate < 0 || de === FERIADO || ate === FERIADO) return null;
    for (let d = de; ; d = (d + 1) % 7) {
      dias.push(d);
      if (d === ate) break;
    }
  }
  return dias.length ? dias : null;
}

const HORA = '(\\d{1,2})(?:\\s*[h:]\\s*(\\d{2})?)\\s*h?';
const TROCO = new RegExp(`${HORA}\\s*-\\s*${HORA}`, 'g');

/** O horário por dia: { 0..6 e 7 (feriados): [[abre, fecha], …] em minutos }, ou `null` se não se percebe tudo. */
export function lerHorario(texto) {
  const limpo = semAcentos(texto).replace(/\u2060/g, '').replace(/\s*[–—]\s*/g, '-').replace(/-feiras?/g, '').replace(/\s+(?:as|a|ate)\s+/g, '-');
  const horario = {};
  for (const segmento of limpo.split(/[·;|\n]/).map((x) => x.trim()).filter(Boolean)) {
    const fechado = /\b(?:encerrad|fechad)[oa]s?$/.test(segmento);
    const inicio = fechado ? segmento.search(/:?\s*(?:encerrad|fechad)/) : segmento.search(/\d/);
    if (inicio < 1) return null;
    const dias = lerDias(segmento.slice(0, inicio).replace(/:\s*$/, ''));
    const trocos = [...segmento.slice(inicio).matchAll(TROCO)].map((m) => [Number(m[1]) * 60 + Number(m[2] || 0), Number(m[3]) * 60 + Number(m[4] || 0)]);
    const sobra = fechado ? '' : segmento.slice(inicio).replace(TROCO, '').replace(/\be\b|[,\s]/g, '');
    if (!dias || sobra || (!fechado && !trocos.length) || trocos.some(([a, b]) => b <= a || b > 24 * 60)) return null;
    for (const d of dias) horario[d] = [...(horario[d] || []), ...trocos].sort((x, y) => x[0] - y[0]);
  }
  return Object.keys(horario).length ? horario : null;
}

/** O domingo de Páscoa de um ano (algoritmo de Meeus), em milissegundos UTC. */
function pascoa(ano) {
  const a = ano % 19; const b = Math.floor(ano / 100); const c = ano % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(ano, Math.floor(n / 31) - 1, (n % 31) + 1);
}

const FIXOS = new Set(['1-1', '2-4', '3-8', '3-23', '4-4', '5-1', '9-17', '11-2', '11-11', '12-25']);
const DIA_MS = 24 * 60 * 60 * 1000;

/** Os feriados nacionais de Angola (os de data fixa, o Carnaval e a Sexta-Feira Santa). `dia`: uma data em UTC. */
export function eFeriado(dia) {
  if (FIXOS.has(`${dia.getUTCMonth() + 1}-${dia.getUTCDate()}`)) return true;
  const distancia = Math.round((Date.UTC(dia.getUTCFullYear(), dia.getUTCMonth(), dia.getUTCDate()) - pascoa(dia.getUTCFullYear())) / DIA_MS);
  return distancia === -47 || distancia === -2;
}

const hora = (min) => `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;

/**
 * O estado agora: `{ aberta: true, texto: 'Aberta agora', nota: 'fecha às 17h30' }`, `{ aberta: false, texto: 'Fechada
 * agora', nota: 'abre domingo às 8h' }`, ou `null` quando o horário não se percebe. As horas são as de Angola (UTC+1).
 */
export function estadoDaLoja(texto, agora = new Date()) {
  const horario = lerHorario(texto);
  if (!horario) return null;
  const local = new Date(agora.getTime() + 60 * 60 * 1000);
  const trocosDe = (n) => {
    const dia = new Date(local.getTime() + n * DIA_MS);
    if (eFeriado(dia)) return horario[FERIADO] || null;
    return horario[dia.getUTCDay()] || [];
  };
  const minutos = local.getUTCHours() * 60 + local.getUTCMinutes();
  const hoje = trocosDe(0);
  if (!hoje) return null;
  const dentro = hoje.find(([a, b]) => minutos >= a && minutos < b);
  if (dentro) return { aberta: true, texto: 'Aberta agora', nota: `fecha às ${hora(dentro[1])}` };
  const depois = hoje.find(([a]) => a > minutos);
  if (depois) return { aberta: false, texto: 'Fechada agora', nota: `abre às ${hora(depois[0])}` };
  for (let n = 1; n <= 7; n += 1) {
    const trocos = trocosDe(n);
    if (!trocos) break;
    if (trocos.length) {
      const nome = n === 1 ? 'amanhã' : NOMES[new Date(local.getTime() + n * DIA_MS).getUTCDay()];
      return { aberta: false, texto: 'Fechada agora', nota: `abre ${nome} às ${hora(trocos[0][0])}` };
    }
  }
  return { aberta: false, texto: 'Fechada agora', nota: '' };
}
