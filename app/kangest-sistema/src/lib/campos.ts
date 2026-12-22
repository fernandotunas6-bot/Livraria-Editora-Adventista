// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import type { FocusEvent, MouseEvent } from "react";

/**
 * Campos de dinheiro e de quantidades: o que se escreve toma sempre o lugar do que lá estava. Não chega seleccionar ao
 * entrar: um toque no campo que já tem o foco (o numerário sugerido no pagamento) largava a selecção, e «500» por cima
 * de «342,00» dava «500342,00». O navegador larga-a ao levantar o botão, por isso é aí que se impede.
 */
export const tudoSeleccionado = {
  onFocus: (e: FocusEvent<HTMLInputElement>) => e.currentTarget.select(),
  onMouseUp: (e: MouseEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.currentTarget.select();
  },
};
