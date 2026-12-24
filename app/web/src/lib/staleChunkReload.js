// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Depois de cada publicação, os ficheiros do site com o hash antigo (/assets/Página-ab12cd34.js)
// deixam de existir ao fim de 7 dias (scripts/assets-anteriores.mjs), e nos segundos da própria
// publicação os novos podem ainda não ter chegado (visto a 2026-12-24). Quem mudava de página
// nesse momento recebia "Failed to fetch dynamically imported module" e ficava no ecrã "Algo
// correu mal" — com publicações várias vezes por dia, isto apanha clientes reais.
//
// O Vite avisa com o evento `vite:preloadError`. Pede-se outra vez o ficheiro que falhou, sem a
// cache do navegador (o Pages respondia com o Início e mandava guardá-lo um ano), e recarrega-se
// a página: logo à primeira e, se voltar a falhar no mesmo minuto, mais uma vez passados 4
// segundos. À terceira (sem rede, por exemplo) deixa-se o erro seguir para o ecrã de erro em vez
// de recarregar em ciclo — e sem `sessionStorage` (bloqueado) nunca se recarrega sozinho, pela
// mesma razão.

const KEY = 'livraria:recarregou-por-versao-nova';
const WINDOW_MS = 60_000;
export const SEGUNDA_ESPERA_MS = 4_000;

/** Quantas vezes já recarregou neste minuto, a partir do que está guardado («quando:vezes»). */
export function vezesNoMinuto(now, guardado) {
  const [quando, vezes = 1] = String(guardado || '').split(':').map(Number);
  return quando > 0 && now - quando < WINDOW_MS ? vezes : 0;
}

/** O endereço do ficheiro que falhou, tirado da mensagem do navegador, ou `null`. */
const ficheiroEmFalta = (mensagem) => /https?:\/\/\S+\/assets\/[\w.-]+/.exec(mensagem)?.[0] || null;

export function installStaleChunkReload(win = window, now = () => Date.now()) {
  // Uma página pede vários ficheiros, e cada um que falha avisa: recarregar resolve-os a todos, e conta uma vez só.
  let aRecarregar = false;
  win.addEventListener('vite:preloadError', (event) => {
    const mensagem = String(event.payload?.message || '');
    // A medição da velocidade não é precisa para nada do que a pessoa vê: se um bloqueador a recusar, a página fica como está.
    if (/medicaoDaPagina/.test(mensagem)) return;
    if (aRecarregar) {
      event.preventDefault();
      return;
    }
    // Sem a cache do navegador: a cópia que lá está pode ser o Início no lugar do código.
    const buscarOutraVez = () => {
      const endereco = ficheiroEmFalta(mensagem);
      if (!endereco || !win.fetch) return null;
      const limite = new Promise((r) => { win.setTimeout(r, 3_000); });
      return Promise.race([win.fetch(endereco, { cache: 'reload' }).catch(() => {}), limite]);
    };
    // Se a cópia errada está na rede da Cloudflare, só o service worker a contorna (buscarCodigo, em public/sw.js): à segunda vez
    // espera-se que acabe de se instalar.
    const contornoPronto = () => {
      const pronto = win.navigator?.serviceWorker?.ready;
      return pronto ? Promise.race([pronto, new Promise((r) => { win.setTimeout(r, 6_000); })]) : null;
    };
    let vezes;
    try {
      const guardado = win.sessionStorage.getItem(KEY);
      vezes = vezesNoMinuto(now(), guardado);
      if (vezes >= 2) {
        buscarOutraVez(); // para o botão «Recarregar a página» do ecrã de erro resultar
        return;
      }
      const quando = vezes ? String(guardado).split(':')[0] : now();
      win.sessionStorage.setItem(KEY, `${quando}:${vezes + 1}`);
    } catch {
      return; // sem onde guardar que já recarregou: melhor o ecrã de erro do que um ciclo
    }
    event.preventDefault();
    aRecarregar = true;
    const recarregar = () => {
      const antes = [buscarOutraVez(), vezes ? contornoPronto() : null].filter(Boolean);
      if (antes.length) Promise.all(antes).then(() => win.location.reload()); else win.location.reload();
    };
    if (vezes) win.setTimeout(recarregar, SEGUNDA_ESPERA_MS); else recarregar();
  });
}
