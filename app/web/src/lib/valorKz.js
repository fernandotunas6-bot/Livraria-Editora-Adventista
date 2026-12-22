// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Valores em kwanzas como as pessoas os escrevem. `Number('25.000')` é 25: um preço ou um pagamento de vinte e cinco mil
// gravava-se como vinte e cinco. O Kz não tem três casas decimais, por isso três algarismos a seguir ao ponto ou à vírgula
// são milhares.

const cent = (n) => Math.round(n * 100) / 100;

/** «25 000», «25.000», «25000», «25.000,50», «25 000 Kz» → número. Vazio → null. O que não é um valor → NaN. */
export function lerKz(texto) {
  if (typeof texto === 'number') return Number.isFinite(texto) ? cent(texto) : NaN;
  const s = String(texto ?? '').replace(/\s/g, '').replace(/^(kz|aoa)/i, '').replace(/(kz|aoa)$/i, '').replace(/^[−–]/, '-').replace(/^\+/, '');
  if (!s) return null;
  // Uma conta feita pelo computador (1234.560000001), e não alguém a escrever.
  if (/^-?\d+\.\d{4,}$/.test(s)) return cent(Number(s));
  const m = /^(-?)(\d[\d.,]*)$/.exec(s);
  if (!m) return NaN;
  const sinal = m[1] ? -1 : 1;
  const corpo = m[2];
  if (/^\d+$/.test(corpo)) return sinal * Number(corpo);
  if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(corpo) || /^[1-9]\d{0,2}(,\d{3})+$/.test(corpo)) return sinal * Number(corpo.replace(/[.,]/g, ''));
  // O último separador é o das casas decimais (até duas); antes dele, só algarismos ou milhares com o outro separador.
  const d = /^(\d+|[1-9]\d{0,2}(?:\.\d{3})+)(,)(\d{0,2})$/.exec(corpo) || /^(\d+|[1-9]\d{0,2}(?:,\d{3})+)(\.)(\d{0,2})$/.exec(corpo);
  if (!d) return NaN;
  return sinal * cent(Number(`${d[1].replace(/[.,]/g, '')}.${d[3] || 0}`));
}

/** Um valor para se ler num campo: 25000 → «25 000»; 1234.5 → «1 234,50». Vazio ou inválido → ''. */
export function escreverKz(valor) {
  const n = lerKz(valor);
  if (n === null || Number.isNaN(n)) return '';
  const [inteiro, casas] = Math.abs(n).toFixed(Number.isInteger(n) ? 0 : 2).split('.');
  return `${n < 0 ? '-' : ''}${inteiro.replace(/\B(?=(\d{3})+$)/g, ' ')}${casas ? `,${casas}` : ''}`;
}
