// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { forwardRef, type ForwardRefExoticComponent, type RefAttributes, type SVGProps } from "react";

export type IconeProps = Omit<SVGProps<SVGSVGElement>, "ref"> & { size?: number | string };
export type IconeTipo = ForwardRefExoticComponent<IconeProps & RefAttributes<SVGSVGElement>>;

const TEM_FUNDO = /(^|\s)fill-(?!none|transparent)/;
// A partir de 24 px o ícone já é ilustração (um ecrã vazio, um cartão): mostra a sombra.
const GRANDE = /(^|\s)(h|size)-([6-9]|[1-9]\d)(\s|$)/;

/**
 * Faz um ícone, como no site (app/web/src/icones/icone.jsx): o traço, a sombra (só no que está aberto ou escolhido e nos
 * ícones grandes; ver `.icone-sombra` em src/index.css) e, em alguns, o desenho cheio, pedido com `fill-…`.
 */
export function icone(nome: string, linha: string, sombra = "", cheio = ""): IconeTipo {
  const Icone = forwardRef<SVGSVGElement, IconeProps>(function Icone({ size = 24, className = "", fill, strokeWidth: _grossura, ...resto }, ref) {
    const pintado = fill ? fill !== "none" : TEM_FUNDO.test(className);
    const lido = resto["aria-label"] || resto["aria-labelledby"] || resto.role;
    return (
      <svg
        ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width={size} height={size} fill="currentColor"
        aria-hidden={lido ? undefined : true} data-icone={nome} className={className || undefined} {...resto}
      >
        {sombra && !pintado && <path className="icone-sombra" d={sombra} data-visivel={GRANDE.test(className) || undefined} />}
        <path d={pintado && cheio ? cheio : linha} stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
      </svg>
    );
  });
  Icone.displayName = nome;
  return Icone;
}
