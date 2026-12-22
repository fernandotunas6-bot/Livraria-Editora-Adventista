// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Planos de leitura: a conta de cada dia. O que falta reparte-se pelos dias de leitura que faltam até à data final; quem se
 * atrasa não perde o plano, porque a conta refaz-se com o que falta. A mesma regra está na base de dados
 * (private.reading_plan_part, migração 20261222120000) e no calendário (supabase/functions/app/readingPlan.ts).
 *
 * As datas são «AAAA-MM-DD» no fuso de Luanda; as contas fazem-se ao meio-dia UTC, para a hora não mexer no dia.
 */
export const DIAS = [
  { n: 1, letra: 'S', nome: 'Segunda' }, { n: 2, letra: 'T', nome: 'Terça' }, { n: 3, letra: 'Q', nome: 'Quarta' },
  { n: 4, letra: 'Q', nome: 'Quinta' }, { n: 5, letra: 'S', nome: 'Sexta' }, { n: 6, letra: 'S', nome: 'Sábado' }, { n: 0, letra: 'D', nome: 'Domingo' },
];
export const TODOS_OS_DIAS = [0, 1, 2, 3, 4, 5, 6];

const paraData = (iso) => new Date(`${iso}T12:00:00Z`);
export const somarDias = (iso, n) => { const d = paraData(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const diaDaSemana = (iso) => paraData(iso).getUTCDay();
export const diasEntre = (a, b) => Math.round((paraData(b) - paraData(a)) / 86_400_000);
export function hojeEmLuanda(agora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Luanda', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
}

/** Quantos dias de leitura há de `de` a `ate`, contando os dois. */
export function contarDias(de, ate, semana = TODOS_OS_DIAS) {
  let n = 0;
  for (let d = de; d <= ate; d = somarDias(d, 1)) if (semana.includes(diaDaSemana(d))) n += 1;
  return n;
}

/** A parte de um dia: `{ de, ate, paginas }`, `{ minutos }`, ou `null` se não é dia de ler. */
export function parteDoDia(plano, dia) {
  if (!plano || dia < plano.start_date || !plano.weekdays.includes(diaDaSemana(dia))) return null;
  if (plano.unit === 'minutos') return dia <= plano.end_date ? { minutos: plano.total } : null;
  const falta = plano.total - plano.progress;
  if (falta <= 0) return null;
  const dias = Math.max(contarDias(dia, plano.end_date > dia ? plano.end_date : dia, plano.weekdays), 1);
  const quanto = Math.ceil(falta / dias);
  return { de: plano.progress + 1, ate: plano.progress + quanto, paginas: quanto };
}

/** O calendário do plano, de `desde` até ao fim: `[{ dia, de, ate } | { dia, minutos }]`. */
export function calendarioDoPlano(plano, desde, maximo = 400) {
  const linhas = [];
  let atual = { ...plano };
  let dia = desde > plano.start_date ? desde : plano.start_date;
  const fim = plano.end_date > dia ? plano.end_date : dia;
  while (dia <= fim && linhas.length < maximo) {
    const p = parteDoDia(atual, dia);
    if (p) {
      linhas.push({ dia, ...p });
      if (p.ate) atual = { ...atual, progress: p.ate };
    }
    dia = somarDias(dia, 1);
  }
  return linhas;
}

/** A data em que acaba quem ler `porDia` páginas em cada dia de leitura. */
export function dataFinal({ paginas, porDia, inicio, semana = TODOS_OS_DIAS }) {
  const precisa = Math.max(Math.ceil(Math.max(paginas, 1) / Math.max(porDia, 1)), 1);
  let dia = inicio;
  let n = 0;
  for (let i = 0; i < 1100; i += 1) {
    if (semana.includes(diaDaSemana(dia))) { n += 1; if (n >= precisa) return dia; }
    dia = somarDias(dia, 1);
  }
  return somarDias(inicio, 1100);
}

/** Dias seguidos de leitura até hoje (hoje ainda por ler não quebra a série; os dias de folga também não). */
export function diasSeguidos(feitos, semana, hoje) {
  const lidos = new Set(feitos);
  let n = 0;
  let dia = hoje;
  if (!lidos.has(dia)) dia = somarDias(dia, -1);
  for (let i = 0; i < 1100; i += 1) {
    if (lidos.has(dia)) n += 1;
    else if (semana.includes(diaDaSemana(dia))) break;
    dia = somarDias(dia, -1);
  }
  return n;
}

export function textoDaParte(p) {
  if (!p) return '';
  if (p.minutos) return `${p.minutos} minutos`;
  return p.de === p.ate ? `Página ${p.de}` : `Páginas ${p.de} a ${p.ate}`;
}

/** Ritmo do plano em relação ao dia: 'adiantado', 'em-dia' ou 'atrasado' (só para planos por páginas). */
export function ritmo(plano, hoje, lidoHoje = false) {
  if (plano.unit !== 'paginas' || hoje < plano.start_date) return 'em-dia';
  const total = contarDias(plano.start_date, plano.end_date, plano.weekdays);
  const ontem = somarDias(hoje, lidoHoje ? 0 : -1);
  const passados = ontem < plano.start_date ? 0 : contarDias(plano.start_date, ontem < plano.end_date ? ontem : plano.end_date, plano.weekdays);
  const devia = Math.floor((plano.total * passados) / Math.max(total, 1));
  const porDia = plano.total / Math.max(total, 1);
  if (plano.progress + porDia < devia) return 'atrasado';
  if (plano.progress > devia + porDia * 1.5) return 'adiantado';
  return 'em-dia';
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const dataCurta = (iso) => { const d = paraData(iso); return `${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`; };
export function dataPorExtenso(iso) {
  return paraData(iso).toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/** As semanas de um mês, de segunda a domingo: `[[iso|null × 7]…]`. `mes`: «AAAA-MM». */
export function grelhaDoMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const primeiro = (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7;
  const casas = [...Array(primeiro).fill(null), ...Array.from({ length: n }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`)];
  while (casas.length % 7) casas.push(null);
  return Array.from({ length: casas.length / 7 }, (_, i) => casas.slice(i * 7, i * 7 + 7));
}
export const mesSeguinte = (mes, n = 1) => { const [a, m] = mes.split('-').map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
export const nomeDoMes = (mes) => { const t = paraData(`${mes}-01`).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric', timeZone: 'UTC' }); return t[0].toUpperCase() + t.slice(1); };

// ── Google Calendar ──────────────────────────────────────────────────────────────

/** O endereço que abre no Google Calendar um evento diário com este plano (sem dar acesso à conta de ninguém). */
export function ligacaoGoogle(plano, site) {
  const compacto = (iso) => iso.replace(/-/g, '');
  const hora = String(plano.remind_at || '06:00').slice(0, 5).replace(':', '');
  const fim = `${String((Number(hora.slice(0, 2)) + (hora.slice(2) >= '30' ? 1 : 0)) % 24).padStart(2, '0')}${String((Number(hora.slice(2)) + 30) % 60).padStart(2, '0')}`;
  const letras = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  let inicio = plano.start_date;
  while (!plano.weekdays.includes(diaDaSemana(inicio))) inicio = somarDias(inicio, 1);
  const p = new URLSearchParams({
    action: 'TEMPLATE', text: `Ler: ${plano.title}`, dates: `${compacto(inicio)}T${hora}00/${compacto(inicio)}T${fim}00`, ctz: 'Africa/Luanda',
    details: `Plano de leitura da Livraria Adventista: ${site}/leitura`,
    recur: `RRULE:FREQ=WEEKLY;BYDAY=${plano.weekdays.map((d) => letras[d]).join(',')};UNTIL=${compacto(plano.end_date)}T225959Z`,
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}
