// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useEffect, useRef, useState } from 'react';

const VOZES = { pt: ['pt-PT', 'pt-AO', 'pt-BR'], es: ['es-ES', 'es-US', 'es-MX'], en: ['en-GB', 'en-US'] };
const sintese = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

/**
 * Ouvir o livro com a voz do próprio aparelho, a partir da página aberta: nada sai do telemóvel. `textos(n)` dá os parágrafos
 * de uma página; `onPagina(n)` acompanha a leitura.
 */
export function useOuvir({ textos, total, lingua = 'pt', onPagina }) {
  const [aOuvir, setAOuvir] = useState(false);
  const corrida = useRef(0);
  const parar = useCallback(() => { corrida.current += 1; sintese()?.cancel(); setAOuvir(false); }, []);
  useEffect(() => parar, [parar]);
  const comecar = useCallback(async (pagina) => {
    const s = sintese();
    if (!s) return;
    s.cancel();
    const esta = (corrida.current += 1);
    setAOuvir(true);
    const voz = (VOZES[lingua] || VOZES.pt).map((l) => s.getVoices().find((v) => v.lang.replace('_', '-') === l)).find(Boolean);
    const dizer = (frase) => new Promise((ok) => {
      const u = new SpeechSynthesisUtterance(frase);
      u.lang = voz?.lang || VOZES[lingua]?.[0] || 'pt-PT';
      if (voz) u.voice = voz;
      u.rate = 0.95;
      u.onend = ok;
      u.onerror = ok;
      s.speak(u);
    });
    for (let n = pagina; n <= total && corrida.current === esta; n += 1) {
      const { paragrafos } = await textos(n);
      if (n !== pagina) onPagina?.(n);
      for (const p of paragrafos) {
        // Frases curtas: há navegadores que calam uma frase com mais de uns 15 segundos.
        for (const f of p.texto.match(/[^.!?;:]+[.!?;:]*\s*/g) || [p.texto]) {
          if (corrida.current !== esta) return;
          await dizer(f);
        }
      }
    }
    if (corrida.current === esta) setAOuvir(false);
  }, [textos, total, lingua, onPagina]);
  return { podeOuvir: !!sintese(), aOuvir, comecar, parar };
}
