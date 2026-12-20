// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { cn } from '@/lib/utils';
import { actividadeEmCurso, marcarActividade, subscreverActividade } from '@/lib/actividade';

/*
 * Os carregamentos do painel, pequenos e dentro da área que espera (pedido do dono de 28/11; SPEC-COMPONENTES §7c).
 * Depois do arranque, nada tapa o painel inteiro: a barra do topo, o menu e o cabeçalho da secção ficam, e espera só a
 * parte que ainda não tem os dados. A mesma linguagem do KanGest (app/kangest-sistema/src/components/Carregamentos.tsx),
 * com a barra fina partilhada em packages/marca/tokens.css.
 */

/** A roda de 12 a 14 px e uma frase curta, no sítio onde os dados vão aparecer. */
export function Carregando({ texto = 'A carregar…', tamanho = 'md', className }) {
  return (
    <span role="status" className={cn('inline-flex items-center gap-2 align-middle text-muted-foreground', tamanho === 'sm' ? 'text-xs' : 'text-sm', className)}>
      <span
        aria-hidden="true"
        className={cn('shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent opacity-80', tamanho === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5')}
      />
      <span>{texto}</span>
    </span>
  );
}

/** Uma parte de uma secção à espera (um cartão, uma lista): a roda pequena ao centro, sem ocupar o ecrã. */
export function AreaCarregando({ texto, className }) {
  return (
    <div className={cn('flex justify-center py-6', className)}>
      <Carregando texto={texto} />
    </div>
  );
}

/** Uma secção do painel a abrir: a forma dela (os cartões e as linhas) no lugar dela, e a barra fina do topo. */
export function SeccaoCarregando({ texto = 'A abrir a secção…' }) {
  React.useEffect(() => marcarActividade(), []);
  return (
    <div className="space-y-4" aria-busy="true">
      <Carregando texto={texto} className="sr-only" />
      <div className="grid gap-3 sm:grid-cols-3" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl border bg-muted/60 motion-reduce:animate-none" />
        ))}
      </div>
      <div className="space-y-3 rounded-xl border bg-card p-5" aria-hidden="true">
        {[88, 71, 80, 64, 76].map((w, i) => (
          <div key={i} className="h-3.5 animate-pulse rounded bg-muted motion-reduce:animate-none" style={{ width: `${w}%` }} />
        ))}
      </div>
    </div>
  );
}

/** `activo` só passa a visível depois de `atraso` ms seguidos, e fica pelo menos `minimo` ms (o que é rápido não pisca). */
export function useAtrasado(activo, atraso = 250, minimo = 350) {
  const [visivel, setVisivel] = React.useState(false);
  const desde = React.useRef(0);
  React.useEffect(() => {
    if (activo && !visivel) {
      const t = setTimeout(() => {
        desde.current = Date.now();
        setVisivel(true);
      }, atraso);
      return () => clearTimeout(t);
    }
    if (!activo && visivel) {
      const t = setTimeout(() => setVisivel(false), Math.max(0, minimo - (Date.now() - desde.current)));
      return () => clearTimeout(t);
    }
    return undefined;
  }, [activo, visivel, atraso, minimo]);
  return visivel;
}

/**
 * A barra fina por baixo da barra do topo: aparece quando uma secção abre ou espera pelos dados (as que se marcam com
 * `marcarActividade`, como a `SeccaoCarregando`), e só depois de 250 ms. Fica de fora dos leitores de ecrã: quem os usa
 * ouve a frase do `Carregando` da área que espera.
 */
export function BarraDeActividade({ className }) {
  const n = React.useSyncExternalStore(subscreverActividade, actividadeEmCurso, () => 0);
  const visivel = useAtrasado(n > 0);
  return (
    <div aria-hidden="true" className={cn('pointer-events-none relative h-0.5 overflow-hidden text-primary transition-opacity', visivel ? 'opacity-100' : 'opacity-0', className)}>
      {visivel && <div className="marca-actividade" />}
    </div>
  );
}
