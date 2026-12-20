// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { kz } from '@/lib/kangestRecibo';

const plural = (n, um, varios) => (n === 1 ? um : varios);
const quando = (iso) => (iso ? new Date(iso).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca');

/**
 * O que precisa de atenção nas lojas, para o «Precisa de atenção» do Início (GET /admin/inicio/lojas), com a forma dos
 * avisos de lib/editoraAttention.js: `{ id, severity, title, detail, action }`. Só chega a cada pessoa o que ela vê
 * (o servidor já escolheu: as séries e os postos para quem gere as configurações; os fechos e as dívidas para quem vê
 * os relatórios, e para o gerente só os da sua loja).
 */
export function lojasAttention(d = {}) {
  const items = [];
  const series = d.series_repetidas || [];
  if (series.length) {
    const s = series[0];
    items.push({
      id: 'lojas-series-repetidas',
      severity: 'critical',
      title: `${series.length} ${plural(series.length, 'série repetida', 'séries repetidas')} entre postos do KanGest`,
      detail: `${s.tipo_codigo} ${s.serie} em ${(s.postos || []).join(' e ')}: os números repetem-se para a AGT. Em cada KanGest, «Usar o prefixo do site».`,
      action: { section: 'kangest' },
    });
  }
  const parados = d.postos_parados || [];
  if (parados.length) {
    items.push({
      id: 'lojas-postos-parados',
      severity: 'warning',
      title: `${parados.length} ${plural(parados.length, 'posto do KanGest sem sincronizar', 'postos do KanGest sem sincronizar')} há mais de um dia`,
      detail: parados.slice(0, 3).map((p) => `${p.nome}${p.loja ? ` (${p.loja})` : ''}: ${quando(p.ultima_sinc)}`).join(' · '),
      action: { section: 'kangest' },
    });
  }
  const comErro = d.postos_com_erro || [];
  if (comErro.length) {
    items.push({
      id: 'lojas-postos-com-erro',
      severity: 'warning',
      title: `${comErro.length} ${plural(comErro.length, 'posto do KanGest com erro', 'postos do KanGest com erro')} na última volta`,
      detail: `${comErro[0].nome}: ${comErro[0].erro}`,
      action: { section: 'kangest' },
    });
  }
  const fechos = d.fechos_com_diferenca || [];
  if (fechos.length) {
    const pior = [...fechos].sort((a, b) => Math.abs(b.diferenca) - Math.abs(a.diferenca))[0];
    items.push({
      id: 'lojas-fechos-com-diferenca',
      severity: Math.abs(pior.diferenca) >= 1_000_000 ? 'warning' : 'info',
      title: `${fechos.length} ${plural(fechos.length, 'fecho de caixa com diferença', 'fechos de caixa com diferença')} nos últimos 7 dias`,
      detail: `O maior: Z n.º ${pior.numero_z ?? '—'}${pior.loja ? ` da ${pior.loja}` : ''} (${pior.posto || 'posto'}), ${pior.diferenca < 0 ? 'falta' : 'sobra'} ${kz(Math.abs(pior.diferenca))}.`,
      action: { section: 'documentos-kangest', view: 'fechos' },
    });
  }
  const dv = d.dividas_vencidas;
  if (dv?.quantidade) {
    items.push({
      id: 'lojas-dividas-vencidas',
      severity: 'info',
      title: `${dv.quantidade} ${plural(dv.quantidade, 'dívida vencida', 'dívidas vencidas')}: ${kz(Math.round(Number(dv.total || 0) * 100))} por receber`,
      detail: (dv.lojas || []).length ? `Em ${(dv.lojas || []).join(', ')}.` : '',
      action: { section: 'documentos-kangest', view: 'dividas' },
    });
  }
  return items;
}
