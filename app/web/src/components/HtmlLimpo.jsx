// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';

let limpar = null;

/**
 * Texto com formatação escrito no painel, sempre limpo (lib/sanitizeHtml.js). O limpador (o DOMPurify, 12 KB) só se carrega se
 * houver texto para limpar; até lá, e se não chegar, não aparece nada: nunca o HTML por limpar.
 */
export default function HtmlLimpo({ html, className }) {
  const [f, setF] = useState(() => limpar);
  useEffect(() => {
    if (!html || f) return undefined;
    let vivo = true;
    import('@/lib/sanitizeHtml').then((m) => { limpar = m.sanitizeHtml; if (vivo) setF(() => limpar); }, () => {});
    return () => { vivo = false; };
  }, [html, f]);
  if (!html || !f) return null;
  return <div className={className} dangerouslySetInnerHTML={{ __html: f(html) }} />;
}
