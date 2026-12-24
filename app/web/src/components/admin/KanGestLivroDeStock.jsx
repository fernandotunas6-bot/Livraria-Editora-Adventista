// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, BookCheck, RefreshCw } from '@/icones';
import { Button } from '@/components/ui/button';
import { Carregando } from '@/components/ui/carregando';
import { supabase } from '@/lib/supabaseClient';
import TabelaEmCartoes from '@/components/ui/tabela-em-cartoes';

const num = (v) => Number(v || 0).toLocaleString('pt-PT', { maximumFractionDigits: 0 });

/** Bate certo numa loja: nenhuma referência diferente nem só de um lado. */
export const lojaBateCerto = (l) => Number(l.diferentes) === 0 && Number(l.so_no_livro) === 0 && Number(l.so_nas_fotografias) === 0;

/** A conclusão da conferência, numa frase. */
export function conclusaoDaConferencia(lojas) {
  if (!lojas?.length) return { ok: false, texto: 'Ainda não há lojas com o KanGest a mandar o livro e as fotografias.' };
  const falham = lojas.filter((l) => !lojaBateCerto(l));
  if (!falham.length) {
    return {
      ok: true,
      texto: lojas.length === 1
        ? `O livro bate certo com o posto na única loja com o KanGest (${lojas[0].loja || 'sem nome'}).`
        : `O livro bate certo com os postos nas ${lojas.length} lojas com o KanGest.`,
    };
  }
  const refs = falham.reduce((s, l) => s + Number(l.diferentes) + Number(l.so_no_livro) + Number(l.so_nas_fotografias), 0);
  return { ok: false, texto: `Ainda não bate certo: ${refs} referência${refs === 1 ? '' : 's'} por acertar em ${falham.map((l) => l.loja || 'uma loja').join(', ')}.` };
}

/**
 * O livro de stock (KANGEST ONE, fase B3; docs/KANGEST-SINCRONIZACAO.md §21): de onde sai hoje o stock à venda, e a
 * conferência loja a loja do livro com as fotografias dos postos, para decidir quando ligar o livro. Só leitura: a fonte
 * muda-se pelo servidor (stock_livro_mudar_fonte). Sem a migração, não aparece.
 */
export default function KanGestLivroDeStock() {
  const [estado, setEstado] = useState(null);

  const carregar = useCallback(async () => {
    setEstado((e) => (e ? { ...e, aCarregar: true } : null));
    const [f, c] = await Promise.all([supabase.rpc('stock_livro_fonte_actual'), supabase.rpc('stock_livro_conferencia')]);
    if (f.error || c.error) { setEstado({ falta: true }); return; }
    setEstado({ fonte: f.data, lojas: c.data || [], aCarregar: false });
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  if (estado === null) return <Carregando tamanho="sm" texto="A conferir o livro de stock…" />;
  if (estado.falta) return null;
  const conclusao = conclusaoDaConferencia(estado.lojas);
  const livro = estado.fonte === 'livro';

  return (
    <section className="space-y-3" aria-labelledby="kangest-livro">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="kangest-livro" className="font-semibold">O livro de stock</h3>
        <Button variant="outline" size="sm" onClick={carregar} disabled={estado.aCarregar}>
          <RefreshCw className={`h-4 w-4 ${estado.aCarregar ? 'animate-spin' : ''}`} aria-hidden="true" /> Conferir outra vez
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {livro
          ? 'O stock à venda e o de cada loja saem do livro único de stock (os movimentos dos postos e as reservas do site).'
          : 'O stock à venda sai hoje das fotografias que cada posto manda. O livro único de stock corre ao lado: quando bater certo em todas as lojas, pode passar a ser ele a fonte (peça-o a quem gere o sistema).'}
      </p>
      <p className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${conclusao.ok ? 'border-emerald-600/25 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100' : 'border-amber-600/25 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100'}`} role="status">
        {conclusao.ok ? <BookCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
        <span>{conclusao.texto}</span>
      </p>
      {estado.lojas.length > 0 && (
        <div className="overflow-x-auto rounded-xl border">
          <TabelaEmCartoes className="sm:min-w-[640px]">
            <caption className="sr-only">Conferência do livro de stock com as fotografias dos postos, por loja</caption>
            <thead className="bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">Loja</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Referências</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Iguais</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Diferentes</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Só num lado</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Unidades no livro</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Nas fotografias</th>
                <th scope="col" className="px-3 py-2 text-right font-medium" title="Encomendas do site ainda por emitir no posto">Reservas do site</th>
              </tr>
            </thead>
            <tbody>
              {estado.lojas.map((l) => (
                <tr key={l.store_id} className="border-t">
                  <th scope="row" className="px-3 py-2 text-left font-medium">{l.loja || 'Loja sem nome'}</th>
                  <td className="px-3 py-2 text-right tabular-nums">{num(l.referencias)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{num(l.iguais)}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${Number(l.diferentes) ? 'font-semibold text-amber-700' : ''}`}>{num(l.diferentes)}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${Number(l.so_no_livro) + Number(l.so_nas_fotografias) ? 'font-semibold text-amber-700' : ''}`}>
                    {num(Number(l.so_no_livro) + Number(l.so_nas_fotografias))}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{num(l.soma_livro)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{num(l.soma_fotografias)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{num(l.reservas_do_site)}</td>
                </tr>
              ))}
            </tbody>
          </TabelaEmCartoes>
        </div>
      )}
    </section>
  );
}
