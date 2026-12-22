// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, ArrowRightLeft, MonitorUp, RotateCcw } from '@/icones';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabaseClient';
import { kangestEnderecosWeb, kangestRepetir } from '@/api/PlatformApi';
import { destinoDaEncomenda, ligacaoDoPrograma, ligacaoPeloServidor, postoDaLoja, postoParaAbrir } from '@/lib/kangestServidor';
import { cn } from '@/lib/utils';

const NOMES = { ne: 'Nota de encomenda', fr: 'Factura/Recibo', anular: 'Anulação da NE', nc: 'Nota de crédito' };
const ESTADOS = {
  feito: ['Feito', 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'],
  pendente: ['Na fila', 'bg-amber-500/10 text-amber-700 dark:text-amber-400'],
  erro: ['Erro', 'bg-red-500/10 text-red-700 dark:text-red-400'],
  ignorado: ['Não vai', 'bg-muted text-muted-foreground'],
};

// os KanGest das lojas: pedidos uma vez por página (mudam pouco); um erro deixa a ligação kangest://.
// `lojas` (as que têm um KanGest activo) só vem depois da página da encomenda (2/12): sem ela, não se sabe.
let rede = null;
const kangestDasLojas = () => {
  rede ??= kangestEnderecosWeb()
    .then((r) => ({ postos: r?.postos || [], lojas: Array.isArray(r?.lojas) ? r.lojas : null }))
    .catch(() => { rede = null; return { postos: [], lojas: null }; });
  return rede;
};

/**
 * Os documentos do KanGest de uma encomenda (public.kangest_da_encomenda): a NE, a FR, a anulação e a nota de
 * crédito, com o número e o estado; um documento com erro repete-se daqui (docs/KANGEST.md).
 *
 * «Abrir no KanGest» (para quem entra no KanGest: «KanGest: caixa» ou «gestor») abre a encomenda na Loja online do
 * KanGest **da loja da encomenda**: cada KanGest só recebe as encomendas da sua loja (kangest_novidades), e abrir a do
 * Bié no KanGest do Huambo dava «não encontrada» (o dono, 2/12: «não dá para direcionar ao KanGest»).
 * - pelo servidor dessa loja (o modo web do KanGest, http://IP-DA-LOJA:7799), quando o tem;
 * - senão, «no programa»: a ligação kangest:// abre o KanGest deste computador (tem de ser o dessa loja);
 * - a loja sem KanGest (ou a encomenda sem loja): diz-se, e oferece-se passar a encomenda para outra loja.
 * A ligação só leva ao ecrã, não faz nada sozinha, e o KanGest pede a entrada.
 */
export default function OrderKanGest({
  orderId, lojaId = null, lojaNome = '', loja = null, podeRepetir = false, podeAbrir = false, onTemKanGest, onPassarLoja,
}) {
  const [docs, setDocs] = useState(null);
  const [kangest, setKangest] = useState(null);
  const [aRepetir, setARepetir] = useState(false);
  useEffect(() => {
    if (!podeAbrir) return undefined;
    let vivo = true;
    kangestDasLojas().then((r) => { if (vivo) setKangest(r); });
    return () => { vivo = false; };
  }, [podeAbrir]);
  // a loja tem um KanGest? null: ainda não se sabe (ou o servidor ainda não o diz)
  const temKanGest = !kangest || kangest.lojas === null ? null : !!lojaId && kangest.lojas.some((l) => l.store_id === lojaId);
  useEffect(() => { onTemKanGest?.(temKanGest); }, [temKanGest, onTemKanGest]);
  const posto = !kangest ? null : lojaId ? postoDaLoja(kangest.postos, lojaId) : postoParaAbrir(kangest.postos, loja);
  const destino = destinoDaEncomenda(orderId);
  const pelaLoja = posto ? ligacaoPeloServidor(posto.endereco, destino) : '';
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('kangest_da_encomenda', { p_order_id: orderId });
    if (!error) setDocs(data || {});
  }, [orderId]);
  useEffect(() => { carregar(); }, [carregar]);
  const ordem = ['ne', 'fr', 'anular', 'nc'].filter((k) => docs?.[k]);
  if (!ordem.length && !podeAbrir) return null;
  const nomeDaLoja = lojaNome || 'loja desta encomenda';
  async function repetir(id) {
    if (aRepetir) return;
    setARepetir(true);
    try {
      await kangestRepetir(id);
      toast.success('Volta a ir para o KanGest no próximo ciclo (até 5 minutos).');
      carregar();
    } catch (e) {
      toast.error(e?.message || 'Não foi possível repetir.');
    } finally {
      setARepetir(false);
    }
  }
  return (
    <section className="rounded-xl border bg-card" aria-labelledby={`kangest-${orderId}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h2 id={`kangest-${orderId}`} className="flex items-center gap-2 text-sm font-semibold">
          <MonitorUp className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> KanGest
        </h2>
        {podeAbrir && temKanGest !== false && pelaLoja && (
          <span className="inline-flex items-center gap-2 text-xs">
            <a
              href={pelaLoja}
              target="_blank"
              rel="noopener noreferrer"
              title={`Abre esta encomenda no KanGest da ${nomeDaLoja}, pelo servidor da loja (${posto.nome}, ${posto.endereco}). Funciona na rede da loja.`}
              className="font-medium text-primary hover:underline"
            >
              Abrir no KanGest
            </a>
            <a href={ligacaoDoPrograma(destino)} title={`Abre no KanGest deste computador (tem de ser o KanGest da ${nomeDaLoja})`} className="text-muted-foreground hover:underline">no programa</a>
          </span>
        )}
        {podeAbrir && temKanGest !== false && !pelaLoja && lojaId && (
          <a
            href={ligacaoDoPrograma(destino)}
            title={`Abre esta encomenda no KanGest deste computador: tem de ser o KanGest da ${nomeDaLoja} (cada KanGest só tem as encomendas da sua loja)`}
            className="text-xs font-medium text-primary hover:underline"
          >
            Abrir no KanGest
          </a>
        )}
      </header>
      <div className="space-y-3 p-4 text-sm">
        {podeAbrir && temKanGest === false && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {lojaId
                  ? <>A <strong>{nomeDaLoja}</strong> ainda não tem KanGest: nenhum KanGest recebe esta encomenda (cada um só recebe as da sua loja).</>
                  : <>Esta encomenda <strong>não tem loja</strong>: nenhum KanGest a recebe.</>}
              </span>
            </p>
            {onPassarLoja && (
              <Button size="sm" variant="outline" className="mt-2 h-8 bg-background" onClick={onPassarLoja}>
                <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />Passar para uma loja com KanGest
              </Button>
            )}
          </div>
        )}
        {!ordem.length && <p className="text-muted-foreground">Ainda sem documentos do KanGest.</p>}
        {ordem.length > 0 && (
          <ul className="space-y-1.5">
            {ordem.map((k) => {
              const d = docs[k];
              const [rot, cor] = ESTADOS[d.estado] || ESTADOS.pendente;
              return (
                <li key={k} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="w-32 text-muted-foreground">{NOMES[k]}</span>
                  <span className={cn('rounded-full px-2 py-0.5 font-semibold', cor)}>{rot}</span>
                  {d.resultado?.numero && <span className="font-mono font-semibold">{d.resultado.numero}</span>}
                  {d.resultado?.fe?.url_consulta && (
                    <a href={d.resultado.fe.url_consulta} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">AGT</a>
                  )}
                  {d.estado === 'erro' && <span className="w-full text-red-700 dark:text-red-400">{d.erro}</span>}
                  {d.estado === 'erro' && podeRepetir && d.id && (
                    <Button size="sm" variant="outline" className="h-7 text-xs" disabled={aRepetir} onClick={() => repetir(d.id)}><RotateCcw className="h-3 w-3" />Repetir</Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
