// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { epocaDeNatal, saudacaoDeNatal, type Epoca } from "../../../../packages/marca/natal.mjs";
import { useAparencia } from "@/lib/aparencia";

/**
 * O ambiente de Natal, temporário (packages/marca/natal.mjs): de 1 de Dezembro a 6 de Janeiro há um cordão de luzes nos
 * ecrãs de acesso e a saudação no Painel. Depois sai sozinho; antes, desliga-se no menu do utilizador.
 */
export function useNatal(): Epoca | null {
  const activo = useAparencia((a) => a.natal);
  return epocaDeNatal({ activo });
}

/** Se estamos na época (o interruptor do menu só aparece nela). */
export const naEpocaDeNatal = () => epocaDeNatal() !== null;
export { saudacaoDeNatal };
