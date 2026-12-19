// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Os livros próprios do colportor (migração 20261219130000: os comprados à livraria com desconto) e os relatórios
 * arrumados por mês, com as vendas à consignação e as dos livros próprios à parte. As contas são puras, com testes.
 */
import { supabase } from '@/lib/supabaseClient';

const MIGRACAO = 'Os livros próprios ainda não estão na base de dados (migração 20261219130000 por aplicar).';

/** Os livros próprios de um colportor (sem id: os da conta). */
export async function carregarLivrosProprios(colporteurId = null) {
  const { data, error } = await supabase.rpc('colporteur_livros_proprios', { p_colporteur: colporteurId });
  if (error) throw new Error(/colporteur_livros_proprios|PGRST202|does not exist/i.test(error.message || '') ? MIGRACAO : error.message);
  return data;
}

/**
 * Quantos de cada livro próprio pode pôr no relatório desta semana: os que tem em mão, mais os que este relatório já
 * tinha se foi enviado ou devolvido (a base de dados já os conta como «por validar»). Map book_id → número.
 */
export function disponiveisNoRelatorio(livros, relatorioGuardado = null) {
  const daSemana = new Map();
  if (relatorioGuardado && ['enviado', 'devolvido'].includes(relatorioGuardado.status)) {
    for (const s of relatorioGuardado.sales || []) {
      if (s.source === 'proprio') daSemana.set(s.book_id, (daSemana.get(s.book_id) || 0) + (Number(s.qty) || 0));
    }
  }
  const out = new Map();
  for (const l of livros || []) out.set(l.book_id, (Number(l.em_mao) || 0) + (daSemana.get(l.book_id) || 0));
  return out;
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
/** O mês de um relatório: o mês em que a semana acaba (domingo), como na pontuação. «2026-12». */
export function mesDoRelatorio(weekStart) {
  const d = new Date(Date.parse(`${weekStart}T12:00:00Z`) + 6 * 86400000);
  return d.toISOString().slice(0, 7);
}
export const nomeDoMes = (chave) => {
  const [a, m] = String(chave).split('-').map(Number);
  return `${MESES[m - 1]} de ${a}`;
};

/**
 * Os relatórios por mês, do mais recente para o mais antigo: [{ mes, nome, relatorios, totais }]. Os totais somam as
 * horas, as visitas, os estudos, os baptismos e as vendas (quantidades sempre; valores e comissão só nos validados,
 * que é quando a livraria os fixa), com a consignação e os livros próprios à parte.
 */
export function relatoriosPorMes(reports) {
  const meses = new Map();
  for (const r of [...(reports || [])].sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)))) {
    const mes = mesDoRelatorio(r.week_start);
    if (!meses.has(mes)) {
      meses.set(mes, {
        mes, nome: nomeDoMes(mes), relatorios: [],
        totais: {
          horas: 0, visitas: 0, estudos: 0, baptismos: 0, validados: 0, porValidar: 0, comissao: 0,
          consignacao: { qtd: 0, valor: 0 }, proprios: { qtd: 0, valor: 0 },
        },
      });
    }
    const g = meses.get(mes);
    g.relatorios.push(r);
    const t = g.totais;
    t.horas += Number(r.hours) || 0;
    t.visitas += Number(r.visits) || 0;
    t.estudos += Number(r.bible_studies) || 0;
    t.baptismos += Number(r.baptisms) || 0;
    if (r.status === 'validado') {
      t.validados += 1;
      t.comissao += Number(r.commission_value) || 0;
    } else if (r.status === 'enviado' || r.status === 'devolvido') {
      t.porValidar += 1;
    }
    for (const s of r.sales || []) {
      const lado = s.source === 'proprio' ? t.proprios : t.consignacao;
      lado.qtd += Number(s.qty) || 0;
      if (r.status === 'validado') lado.valor += (Number(s.qty) || 0) * (Number(s.unit_price) || 0);
    }
  }
  for (const g of meses.values()) g.totais.horas = Math.round(g.totais.horas * 10) / 10;
  return [...meses.values()];
}

/** As vendas de um relatório, à consignação e próprias: { consignacao, proprios } em exemplares. */
export function vendasDoRelatorio(r) {
  const out = { consignacao: 0, proprios: 0 };
  for (const s of r?.sales || []) {
    if (s.source === 'proprio') out.proprios += Number(s.qty) || 0;
    else out.consignacao += Number(s.qty) || 0;
  }
  return out;
}
