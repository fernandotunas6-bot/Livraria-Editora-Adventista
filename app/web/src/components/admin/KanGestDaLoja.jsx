// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { toast } from 'sonner';
import { MonitorSmartphone, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { kangestPostoCriar } from '@/api/PlatformApi';
import { CodigoNovo } from './KanGestPostos';

const quando = (v) => (v ? new Date(v).toLocaleString('pt-PT', { timeZone: 'Africa/Luanda', dateStyle: 'short', timeStyle: 'short' }) : 'nunca');

/** O nome do posto novo de uma loja: o da loja e, se ela já tiver postos, o número a seguir. */
export function nomeDoPostoNovo(loja, postosDaLoja = []) {
  const base = String(loja?.name || 'Loja').trim().slice(0, 74);
  return postosDaLoja.length ? `${base} ${postosDaLoja.length + 1}` : base;
}

/**
 * O KanGest de uma loja, no cartão dela em *Lojas* (docs/LOJAS.md, «Criar uma loja nova, passo a passo»): os postos,
 * o prefixo das séries de cada um (único na rede) e a última sincronização, e «Criar o posto do KanGest». O posto novo
 * recebe o prefixo sozinho, e o código para o ligar aparece logo, como em *Ligação ao KanGest*. Os pormenores de cada
 * posto (o endereço, o modelo das configurações, as encomendas) ficam lá.
 */
export default function KanGestDaLoja({ loja, postos = [], configurado = true, onMudou }) {
  const [codigo, setCodigo] = useState(null);
  const [aCriar, setACriar] = useState(false);
  const daLoja = postos.filter((p) => p.store_id === loja.id && p.estado !== 'revogado');
  async function criar() {
    setACriar(true);
    try {
      setCodigo(await kangestPostoCriar({ nome: nomeDoPostoNovo(loja, daLoja), store_id: loja.id }));
      onMudou?.();
    } catch (e) {
      toast.error(e?.message || 'Não foi possível criar o posto.');
    } finally {
      setACriar(false);
    }
  }
  return (
    <div className="space-y-1.5 rounded-lg bg-muted/40 p-2 text-xs">
      <p className="flex items-center gap-1.5 font-medium"><MonitorSmartphone className="h-3.5 w-3.5" aria-hidden="true" />KanGest da loja</p>
      {daLoja.length ? (
        <ul className="space-y-0.5">
          {daLoja.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
              <span className="font-medium text-foreground">{p.nome}</span>
              {p.serie_prefixo && <span>séries {p.serie_prefixo}</span>}
              <span>{p.estado === 'activo' ? `sincronizou ${quando(p.ultima_sinc)}` : 'por ligar'}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Ainda sem posto: o KanGest da loja liga-se ao site com um código.</p>
      )}
      {codigo ? (
        <CodigoNovo codigo={codigo.codigo} endereco={codigo.endereco} expira={codigo.expira_em} onFechar={() => setCodigo(null)} />
      ) : (
        <Button
          size="sm"
          variant="outline"
          className="h-7"
          onClick={criar}
          disabled={aCriar || !configurado}
          title={configurado ? 'Cria o posto com o prefixo das séries da loja e mostra o código para o KanGest' : 'Falta configurar as chaves da sincronização'}
        >
          <Plus className="mr-1 h-3.5 w-3.5" />{daLoja.length ? 'Outro posto do KanGest' : 'Criar o posto do KanGest'}
        </Button>
      )}
    </div>
  );
}
