// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useState } from 'react';

/** O elemento está fora do ecrã (acima ou abaixo)? */
export function estaForaDoEcra(rect, alturaDoEcra) {
  if (!rect) return false;
  return rect.bottom < 0 || rect.top > alturaDoEcra;
}

/**
 * `true` enquanto `alvo` não se vê: para um botão que flutua só quando o verdadeiro saiu do ecrã, e não repete o que já está
 * à vista (a barra de compra da página do livro, o «Escrever» da comunidade). Com `activo` a `false`, não mede nada.
 *
 * Mede no deslocamento e não com `IntersectionObserver`. O observador seria o instrumento
 * indicado, e isolado comportava-se bem, mas dentro da página do livro avisava à entrada dos botões
 * e não à saída — e uma barra que depende de um aviso que pode não chegar é pior do que uma
 * medição simples. Uma leitura por fotograma, agendada com `requestAnimationFrame` e só
 * enquanto a página se move, custa pouco: é um `getBoundingClientRect` sobre um elemento.
 *
 * Recebe o **elemento** e não um objecto `ref`: assim é uma dependência a sério do efeito,
 * que volta a correr assim que o elemento aparece em vez de ficar preso a um `ref` vazio.
 */
export function useForaDoEcra(alvo, activo = true) {
  const [fora, setFora] = useState(false);

  useEffect(() => {
    if (!alvo || !activo) {
      setFora(false);
      return undefined;
    }
    let agendado = false;

    const medir = () => {
      agendado = false;
      setFora(estaForaDoEcra(alvo.getBoundingClientRect(), window.innerHeight));
    };

    const aoMover = () => {
      if (agendado) return;
      agendado = true;
      requestAnimationFrame(medir);
    };

    // Posição de entrada: quem chega por uma âncora, ou a quem o navegador restaura o
    // deslocamento, já pode estar abaixo do alvo sem nunca ter deslocado nada.
    medir();
    window.addEventListener('scroll', aoMover, { passive: true });
    window.addEventListener('resize', aoMover, { passive: true });
    return () => {
      window.removeEventListener('scroll', aoMover);
      window.removeEventListener('resize', aoMover);
    };
  }, [alvo, activo]);

  return fora;
}
