// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { BookMarked, Loader2, Trophy } from 'lucide-react';
import { carregarClassificacao, lugar, proximaEstrela } from '@/lib/pontuacao';
import { carregarLivrosProprios } from '@/lib/livrosProprios';
import { DetalheDosPontos, Estrelas, InsigniasDoColportor } from '@/components/colportagem/Pontuacao';
import { ResumoDosProprios } from '@/components/colportagem/LivrosProprios';

/**
 * Na ficha do colportor (painel): os pontos do mês, as estrelas, o lugar, de onde vêm os pontos, as insígnias e os
 * livros próprios. Cada parte carrega à parte; sem a migração (ou sem dados), essa parte não aparece.
 */
export default function DesempenhoDoColportor({ colporteurId }) {
  const [pontos, setPontos] = useState(undefined);
  const [proprios, setProprios] = useState(undefined);
  useEffect(() => {
    let vivo = true;
    carregarClassificacao('mes')
      .then((d) => {
        if (!vivo) return;
        const linha = (d?.lista || []).find((l) => l.id === colporteurId);
        setPontos(linha ? { linha, dados: d, total: d.lista.length } : null);
      })
      .catch(() => { if (vivo) setPontos(null); });
    carregarLivrosProprios(colporteurId)
      .then((d) => { if (vivo) setProprios(d || null); })
      .catch(() => { if (vivo) setProprios(null); });
    return () => { vivo = false; };
  }, [colporteurId]);

  if (pontos === null && proprios === null) return null;
  const aCarregar = pontos === undefined || proprios === undefined;
  const linha = pontos?.linha;
  const prox = linha ? proximaEstrela(linha.pontos, pontos.dados.limiares) : null;
  return (
    <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="ficha-desempenho" data-desempenho-do-colportor>
      <h3 id="ficha-desempenho" className="flex items-center gap-2 font-semibold">
        Desempenho {aCarregar && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="A carregar" />}
      </h3>
      {linha && (
        <div className="space-y-3" data-pontos-do-mes>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 px-3 py-2.5">
            <div>
              <p className="text-xs text-muted-foreground">Pontos deste mês</p>
              <p className="text-2xl font-bold leading-tight tabular-nums">{Number(linha.pontos || 0).toLocaleString('pt-AO')}</p>
              <Estrelas n={linha.estrelas} />
            </div>
            <div className="text-right">
              <p className="flex items-center justify-end gap-1.5 text-lg font-bold tabular-nums"><Trophy className="h-4 w-4 text-amber-500" aria-hidden="true" />{lugar(linha.posicao)}</p>
              <p className="text-xs text-muted-foreground">de {pontos.total} colportores</p>
              {prox?.proxima !== null && prox && <p className="text-xs text-muted-foreground">faltam {prox.faltam} para a {prox.estrelas + 1}.ª estrela</p>}
            </div>
          </div>
          <DetalheDosPontos linha={linha} />
          <div>
            <h4 className="mb-2 text-sm font-semibold">Insígnias</h4>
            <InsigniasDoColportor linha={linha} metas={pontos.dados.metas} />
          </div>
        </div>
      )}
      {proprios && (
        <div>
          <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold"><BookMarked className="h-4 w-4 text-primary" aria-hidden="true" />Livros próprios</h4>
          <ResumoDosProprios dados={proprios} />
        </div>
      )}
    </section>
  );
}
