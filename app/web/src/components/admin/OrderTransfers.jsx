// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { ArrowRight, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { Carregando } from '@/components/ui/carregando';
import { supabase } from '@/lib/supabaseClient';
import { getPhysicalStores } from '@/api/PlatformApi';
import { cidadeDaLoja } from '@/lib/stores';

/** O texto de cada estado, e o passo seguinte que a equipa marca. */
export const ESTADOS_DA_TRANSFERENCIA = {
  pedida: { rotulo: 'Pedida', seguinte: 'enviada', botao: 'Marcar enviada' },
  enviada: { rotulo: 'A caminho', seguinte: 'recebida', botao: 'Marcar recebida' },
  recebida: { rotulo: 'Recebida', seguinte: null, botao: null },
  cancelada: { rotulo: 'Cancelada', seguinte: null, botao: null },
};

/** «3 × O Grande Conflito: Catumbela → Huambo». */
export function linhaDaTransferencia(t, nomes) {
  const de = nomes.get(t.de_loja) || 'outra loja';
  const para = nomes.get(t.para_loja) || 'outra loja';
  return `${t.quantidade} × ${t.titulo || 'livro'}: ${de} → ${para}`;
}

/**
 * As transferências entre lojas de uma encomenda (migração 20261128170000; docs/STOCK-POR-LOJA.md): quando a loja da
 * encomenda não tinha tudo, os livros que faltam vêm de outra loja, num só envio ao cliente. A loja de onde saem marca
 * «enviada» (e regista a saída no KanGest); a que os recebe marca «recebida» (e regista a entrada). Sem transferências,
 * não mostra nada.
 */
export default function OrderTransfers({ orderId }) {
  const { toast } = useToast();
  const [lista, setLista] = React.useState(null);
  const [nomes, setNomes] = React.useState(new Map());
  const [aFazer, setAFazer] = React.useState('');

  const carregar = React.useCallback(async () => {
    const { data, error } = await supabase
      .from('stock_transferencias')
      .select('id, book_id, titulo, quantidade, de_loja, para_loja, estado, enviado_em, recebido_em')
      .eq('order_id', orderId)
      .order('criado');
    setLista(error ? [] : data || []);
  }, [orderId]);

  React.useEffect(() => {
    let vivo = true;
    carregar();
    getPhysicalStores()
      .then((lojas) => { if (vivo) setNomes(new Map((lojas || []).map((l) => [l.id, cidadeDaLoja(l) || l.name]))); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [carregar]);

  if (lista === null) return <Carregando tamanho="sm" texto="A ver as transferências…" />;
  if (!lista.length) return null;

  const marcar = async (t, estado) => {
    setAFazer(t.id);
    const { error } = await supabase.rpc('stock_transferencia_marcar', { p_id: t.id, p_estado: estado });
    setAFazer('');
    if (error) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: error.message });
      return;
    }
    toast({ title: estado === 'enviada' ? 'Marcada como enviada' : estado === 'recebida' ? 'Marcada como recebida' : 'Transferência cancelada' });
    carregar();
  };

  return (
    <section aria-label="Transferências entre lojas" className="space-y-2 rounded-lg border border-border p-3 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        <Truck className="h-4 w-4 text-primary" aria-hidden="true" /> Transferências entre lojas
      </p>
      <p className="text-xs text-muted-foreground">
        A loja da encomenda não tinha tudo: estes livros vêm de outra loja, e o cliente recebe tudo num só envio. Ao marcar, registe também a saída e a entrada no KanGest.
      </p>
      <ul className="space-y-2">
        {lista.map((t) => {
          const e = ESTADOS_DA_TRANSFERENCIA[t.estado] || ESTADOS_DA_TRANSFERENCIA.pedida;
          return (
            <li key={t.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1">
                {linhaDaTransferencia(t, nomes)}
                <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{e.rotulo}</span>
              </span>
              {e.seguinte && (
                <Button size="sm" variant="outline" className="h-8" disabled={aFazer === t.id} onClick={() => marcar(t, e.seguinte)}>
                  <ArrowRight className="mr-1 h-3.5 w-3.5" aria-hidden="true" /> {e.botao}
                </Button>
              )}
              {t.estado === 'pedida' && (
                <Button size="sm" variant="ghost" className="h-8" disabled={aFazer === t.id} onClick={() => marcar(t, 'cancelada')}>
                  Cancelar
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
