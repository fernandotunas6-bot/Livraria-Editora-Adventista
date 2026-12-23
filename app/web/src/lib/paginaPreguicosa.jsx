// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { lazy, useState } from 'react';

/**
 * Uma página carregada a pedido, como com o `React.lazy`, mas que se pode trazer antes de montar (`Pagina.trazer()`). Já
 * trazida, desenha-se à primeira: o `lazy` sozinho passa sempre por um «A carregar» de um instante, mesmo com o código cá.
 */
export function paginaPreguicosa(importar) {
  let trazida = null;
  const trazer = () => importar().then((m) => { trazida = m.default; return m; });
  const Preguicosa = lazy(trazer);
  function Pagina(props) {
    // Escolhe-se ao montar e fica: trocar a meio desmontava a página e perdia-lhe o estado.
    const [Conteudo] = useState(() => trazida || Preguicosa);
    return <Conteudo {...props} />;
  }
  Pagina.trazer = trazer;
  return Pagina;
}
