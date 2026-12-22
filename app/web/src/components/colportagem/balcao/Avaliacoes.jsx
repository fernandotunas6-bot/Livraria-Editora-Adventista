// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Star } from 'lucide-react';
import { FilterChip } from '@/components/ui/filter-chip';
import { colporteurReviews } from '@/lib/colporteurApi';
import { Estrelas } from '@/components/admin/colportagem/ColporteurExtras';
import { Lista, Vazio } from './pecas';

const nota = (v) => Number(v || 0).toFixed(1).replace('.', ',');
const ORIGEM = { mao: 'Venda em mão', entrega: 'Entrega', venda: 'Venda com o seu código' };

/** As avaliações das vendas em mão e as do site, numa lista só, da mais recente para a mais antiga. */
export function juntarAvaliacoes(r) {
  const site = (r?.items || []).map((x) => ({ id: `s-${x.id || x.created}`, origem: x.kind === 'entrega' ? 'entrega' : 'venda', estrelas: x.rating, texto: x.comment || '', em: x.updated || x.created }));
  const mao = (r?.directas?.items || []).map((x) => ({ id: `m-${x.id || x.created}`, origem: 'mao', estrelas: x.rating, texto: x.comment || '', em: x.created }));
  return [...site, ...mao].sort((a, b) => String(b.em).localeCompare(String(a.em)));
}

/** «Avaliações»: a média, quantas de cada estrela e o que os clientes escreveram. */
export default function Avaliacoes() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [filtro, setFiltro] = useState('todas');
  useEffect(() => {
    let vivo = true;
    colporteurReviews().then((r) => { if (vivo) setDados(r || {}); }).catch((e) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, []);
  const todas = useMemo(() => juntarAvaliacoes(dados), [dados]);
  if (erro) return <p className="text-sm text-muted-foreground">{erro}</p>;
  if (!dados) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (!todas.length) return <Vazio icone={Star} titulo="Ainda sem avaliações" texto="Envie o recibo de cada venda por WhatsApp: o cliente abre-o e dá-lhe as estrelas. As entregas e as vendas do site também contam." />;
  const media = todas.reduce((t, a) => t + Number(a.estrelas), 0) / todas.length;
  const lista = todas.filter((a) => filtro === 'todas' || (filtro === 'mao' ? a.origem === 'mao' : a.origem !== 'mao'));
  const temAsDuas = todas.some((a) => a.origem === 'mao') && todas.some((a) => a.origem !== 'mao');
  return (
    <div className="space-y-5" data-avaliacoes={todas.length}>
      <section className="flex flex-wrap items-center gap-6 rounded-2xl border border-border bg-card p-5" aria-label="A sua média">
        <div className="text-center"><p className="text-4xl font-bold tabular-nums">{nota(media)}</p><Estrelas value={media} /><p className="mt-1 text-xs text-muted-foreground">{todas.length} {todas.length === 1 ? 'avaliação' : 'avaliações'}</p></div>
        <ul className="min-w-48 flex-1 space-y-1.5" aria-label="Quantas de cada estrela">
          {[5, 4, 3, 2, 1].map((n) => {
            const q = todas.filter((a) => Math.round(a.estrelas) === n).length;
            return (
              <li key={n} className="flex items-center gap-2 text-xs tabular-nums">
                <span className="w-3 text-right">{n}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${(q / todas.length) * 100}%` }} /></span>
                <span className="w-6 text-right text-muted-foreground">{q}</span>
              </li>
            );
          })}
        </ul>
      </section>
      {temAsDuas && (
        <div className="flex gap-2">
          <FilterChip active={filtro === 'todas'} onClick={() => setFiltro('todas')}>Todas</FilterChip>
          <FilterChip active={filtro === 'mao'} onClick={() => setFiltro('mao')}>Em mão</FilterChip>
          <FilterChip active={filtro === 'site'} onClick={() => setFiltro('site')}>Do site</FilterChip>
        </div>
      )}
      <Lista>
        {lista.map((a) => (
          <li key={a.id} className="px-4 py-3">
            <div className="flex items-center justify-between gap-3"><Estrelas value={a.estrelas} size="h-3.5 w-3.5" /><span className="text-xs text-muted-foreground">{ORIGEM[a.origem]} · {new Date(a.em).toLocaleDateString('pt-AO')}</span></div>
            {a.texto && <p className="mt-1.5 text-sm">{a.texto}</p>}
          </li>
        ))}
      </Lista>
    </div>
  );
}
