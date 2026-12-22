// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
/**
 * O «Início» da área do colportor (InicioDoColportor.jsx): as contas da semana, as últimas semanas para o gráfico e o
 * que falta fazer. Tudo a partir do que a área já carrega (relatórios, sessões de trabalho, vendas no site, livros):
 * nenhuma ida nova à base de dados.
 */
import { somaDasSessoes } from '@/lib/colporteurMissoes';
import { prontidao, totalDasLinhas } from '@/lib/balcaoColportor';
import { recentWeeks, weekLabel, weekStart } from '@/lib/colporteurReports';

const HORA = 3600000;
/** O dia em Angola (UTC+1) de um instante ISO. */
const diaDeAngola = (iso) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t + HORA).toISOString().slice(0, 10) : '';
};
/** «24/11», o início da semana, para o eixo do gráfico. */
export const rotuloCurto = (semana) => `${semana.slice(8, 10)}/${semana.slice(5, 7)}`;

const ANULADA = /cancel|anulad/i;

/**
 * O valor das vendas de um relatório: o que a livraria validou ou, antes disso, a previsão pelos preços de capa dos livros
 * (o mesmo cálculo da pré-visualização da comissão). `precos`: Map id do livro → preço.
 */
export function valorDoRelatorio(relatorio, precos = new Map()) {
  if (!relatorio) return 0;
  if (relatorio.status === 'validado' && Number(relatorio.sales_value) > 0) return Number(relatorio.sales_value);
  return (relatorio.sales || []).reduce((t, l) => t + Number(precos.get(l.book_id) || 0) * Math.max(0, Number(l.qty) || 0), 0);
}

/**
 * As últimas `n` semanas, da mais antiga para a mais recente: { semana, rotulo, horas, vendas, site, livros, estado }.
 * - horas: as do relatório; sem relatório, as contadas no «Trabalho» (sessões enviadas e as que esperam pela Internet);
 * - vendas: o valor dos livros do relatório (ou do rascunho desta semana, `rascunho`);
 * - as vendas registadas no balcão (`vendas`) contam logo, antes de o relatório da semana existir;
 * - site: as encomendas do site com o código do colportor, feitas nessa semana e não anuladas.
 */
export function semanasDoPainel({ reports = [], sessoes = [], siteSales = [], books = [], rascunho = null, vendas = [], hoje, n = 8 } = {}) {
  const precos = new Map(books.map((b) => [b.id, Number(b.price || 0)]));
  return recentWeeks(n, hoje).reverse().map((semana) => {
    const guardado = reports.find((r) => r.week_start === semana);
    // O rascunho deste telemóvel conta enquanto o relatório da semana não foi enviado.
    const relatorio = rascunho?.week_start === semana && (!guardado || ['rascunho', 'devolvido'].includes(guardado.status))
      ? { ...guardado, ...rascunho, status: guardado?.status || 'rascunho' }
      : guardado;
    const contadas = somaDasSessoes(sessoes, semana);
    const doBalcao = ['enviado', 'validado'].includes(guardado?.status) ? []
      : (vendas || []).filter((v) => v.estado === 'feita' && v.semana === semana).flatMap((v) => v.linhas);
    const horasDoRelatorio = Number(relatorio?.hours || 0);
    const doSite = siteSales.filter((s) => !ANULADA.test(String(s.status || '')) && !s.cancelled_commission
      && weekStart(diaDeAngola(s.created) || semana) === semana);
    return {
      semana,
      rotulo: rotuloCurto(semana),
      horas: horasDoRelatorio > 0 ? horasDoRelatorio : contadas.hours,
      vendas: Math.max(valorDoRelatorio(relatorio, precos), totalDasLinhas(doBalcao)),
      livros: Math.max((relatorio?.sales || []).reduce((t, l) => t + Math.max(0, Number(l.qty) || 0), 0), doBalcao.reduce((t, l) => t + l.qty, 0)),
      site: doSite.reduce((t, s) => t + Number(s.products_value || 0), 0),
      encomendas: doSite.length,
      estado: guardado?.status || '',
    };
  });
}

/**
 * Quanto a semana de agora já leva da semana passada, em percentagem (73 = 73 %), ou null sem semana passada. A meio da
 * semana, «menos 40 %» desanimava sem razão: o que interessa é quanto falta para igualar (ou passar) a anterior.
 */
export function daSemanaPassada(atual, anterior) {
  const b = Number(anterior) || 0;
  if (b <= 0) return null;
  return Math.max(0, Math.round(((Number(atual) || 0) / b) * 100));
}

/**
 * O que o colportor tem por fazer, do mais urgente para o menos: { id, tom, titulo, texto, separador, semana }.
 * - um relatório devolvido pela equipa (com a razão);
 * - uma venda que a livraria não aceitou (com a fila deste telemóvel);
 * - o relatório da semana passada por enviar;
 * - as encomendas dos clientes atrasadas, ou com os livros todos à mão;
 * - as mensagens por ler.
 */
export function pendenciasDoColportor({ reports = [], hoje, naoLidas = 0, balcao = null } = {}) {
  const out = [];
  const recusadas = (balcao?.fila || []).filter((x) => x.tipo === 'venda' && x.erro).length;
  if (recusadas) {
    out.push({
      id: 'vendas-por-corrigir', tom: 'vermelho', separador: 'vendas',
      titulo: recusadas === 1 ? '1 venda por corrigir' : `${recusadas} vendas por corrigir`, texto: 'A livraria não as aceitou. Abra e veja a razão.',
    });
  }
  const semanas = recentWeeks(6, hoje);
  for (const r of reports.filter((x) => x.status === 'devolvido' && semanas.includes(x.week_start))) {
    out.push({
      id: `devolvido-${r.week_start}`, tom: 'vermelho', separador: 'relatorio', semana: r.week_start,
      titulo: `A equipa devolveu o relatório de ${weekLabel(r.week_start)}`,
      texto: r.return_reason ? `«${r.return_reason}» Corrija e envie outra vez.` : 'Corrija e envie outra vez.',
    });
  }
  const passada = semanas[1];
  const relatorio = reports.find((r) => r.week_start === passada);
  if (!relatorio || relatorio.status === 'rascunho') {
    out.push({
      id: `por-enviar-${passada}`, tom: 'ambar', separador: 'relatorio', semana: passada,
      titulo: `Falta enviar o relatório de ${weekLabel(passada)}`,
      texto: 'As horas que contou no «Trabalho» já lá estão: confira as vendas e envie.',
    });
  }
  const abertas = (balcao?.encomendas || []).filter((e) => e.estado === 'aberta');
  const atrasadas = abertas.filter((e) => e.para && hoje && e.para < hoje).length;
  const prontas = abertas.filter((e) => prontidao(e.linhas, balcao.livros).pronta).length;
  if (atrasadas || prontas) {
    const um = (q, s, p) => (q === 1 ? `1 encomenda ${s}` : `${q} encomendas ${p}`);
    out.push({
      id: 'encomendas', tom: atrasadas ? 'ambar' : 'azul', separador: 'encomendas',
      titulo: atrasadas ? um(atrasadas, 'atrasada', 'atrasadas') : um(prontas, 'pronta para entregar', 'prontas para entregar'),
      texto: atrasadas && prontas ? `${prontas === 1 ? 'Tem os livros de uma delas' : `Tem os livros de ${prontas}`}: já pode entregar.` : prontas ? 'Tem consigo todos os livros.' : 'O dia combinado já passou. Veja o que falta e fale com o cliente.',
    });
  }
  const n = Math.max(0, Number(naoLidas) || 0);
  if (n > 0) {
    out.push({
      id: 'conversas', tom: 'azul', separador: 'conversas',
      titulo: n === 1 ? '1 mensagem por ler' : `${n} mensagens por ler`,
      texto: 'Do seu grupo, da missão ou da livraria.',
    });
  }
  return out;
}

/** «Bom dia», «Boa tarde» ou «Boa noite», pela hora de Angola. */
export function saudacao(agora = Date.now()) {
  const h = new Date(agora + HORA).getUTCHours();
  if (h >= 5 && h < 12) return 'Bom dia';
  if (h >= 12 && h < 19) return 'Boa tarde';
  return 'Boa noite';
}

export const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || '';

/** Kwanzas curtos para os eixos e os números grandes: 950 Kz, 12,5 mil Kz, 1,2 M Kz. */
export function kzCurto(valor) {
  const v = Math.round(Number(valor) || 0);
  const f = (x) => x.toLocaleString('pt-AO', { maximumFractionDigits: 1 });
  if (Math.abs(v) >= 1e6) return `${f(v / 1e6)} M Kz`;
  if (Math.abs(v) >= 1e4) return `${f(v / 1e3)} mil Kz`;
  return `${v.toLocaleString('pt-AO')} Kz`;
}
