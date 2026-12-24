// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/**
 * A chave que decide quando a página inteira é montada de novo.
 *
 * O `App.jsx` envolvia as rotas numa fronteira de erros com `key={location.key}`, para uma
 * página que rebentou voltar a funcionar quando se navega. Mas o React Router dá uma
 * `location.key` nova a **qualquer** navegação, incluindo o `setSearchParams(…, { replace:
 * true })` com que as próprias páginas guardam o seu estado no endereço. Cada uma dessas
 * escritas desmontava e voltava a montar a página toda. Medido no navegador:
 *
 * - **na loja, cada filtro ou ordenação remontava a página** — e no telemóvel o painel de
 *   filtros fechava-se sozinho a cada toque, porque o "aberto" é estado da página. Combinar
 *   dois filtros obrigava a reabrir o painel e a descer outra vez até onde se estava;
 * - no painel, cada mudança de separador remontava o painel e voltava a carregar tudo
 *   (encomendas, livros, relatórios); no perfil, o mesmo com as encomendas;
 * - a "Ordenação por defeito" das Configurações perdia-se: chegava depois do primeiro desenho,
 *   a escrita no endereço remontava a loja, e a nova montagem lia a ordenação antiga.
 *
 * A remontagem fica para quando é precisa: uma navegação **a sério** — um link (PUSH), voltar
 * atrás ou à frente (POP) — ou uma mudança de página. Um link do menu de `/shop?category=A`
 * para `/shop?category=B` continua a montar a loja de novo, e é isso que faz os filtros
 * passarem a B (o `useProductFilters` lê-os do endereço ao montar). O que deixa de remontar é
 * só a página a reescrever o seu próprio endereço, sempre com `replace`, no mesmo caminho.
 *
 * A área do colportor também não remonta quando só muda a vista (`?tab=…`), mesmo por um link ou pelo «voltar»: lê tudo do
 * endereço, e remontar recarregava os livros, o balcão e as conversas a cada toque, e perdia a venda a meio.
 *
 * O painel (`/admin`) também não: a secção, a vista, os filtros e a encomenda aberta lêem-se do endereço. Cada mudança de
 * secção, cada encomenda aberta e cada «voltar» voltavam a descarregar todas as encomendas e o catálogo inteiro, o que com
 * dados móveis eram vários segundos de espera, e a lista recomeçava do princípio.
 *
 * A Biblioteca também não: os filtros estão todos no endereço, e a barra da pesquisa não pode perder o foco.
 *
 * Nem as mensagens da comunidade: a lista e a conversa aberta (`/comunidade/mensagens/:id`) são uma página só, e no
 * computador, lado a lado, trocar de conversa voltava a carregar tudo.
 *
 * Um `<Navigate replace>` para outro caminho (por exemplo `/loja` → `/shop`) muda o caminho,
 * por isso continua a remontar.
 */
const SO_MUDA_A_VISTA = /^\/(colportor|biblioteca|admin)\/?$/;
const MENSAGENS = /^\/comunidade\/mensagens(\/|$)/;
const pagina = (pathname) => (MENSAGENS.test(pathname) ? '/comunidade/mensagens' : pathname);

export function useRouteRemountKey() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const chave = useRef(location.key);
  const aqui = pagina(location.pathname);
  const caminho = useRef(aqui);

  // Actualizado durante o desenho, e não num efeito: num efeito a nova chave só chegava um
  // desenho depois, e a página chegava a desenhar uma vez com o estado antigo. O cálculo é
  // idempotente — o mesmo endereço dá sempre a mesma chave —, por isso desenhar duas vezes
  // (StrictMode, desenho concorrente) não muda o resultado.
  const mesmaPagina = aqui === caminho.current;
  if (!mesmaPagina || (navigationType !== 'REPLACE' && !SO_MUDA_A_VISTA.test(aqui) && !MENSAGENS.test(aqui))) {
    chave.current = location.key;
  }
  caminho.current = aqui;
  return chave.current;
}
