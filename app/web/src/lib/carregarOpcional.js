// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os extras da loja que não podem deitar a página abaixo: o aviso para instalar a app, o de
// versão nova, a ponte do app iOS e o assistente (App.jsx, GlobalWidgets).
//
// A telemetria da Saúde do site mostrou, de 14 a 28/11, 22 erros «Failed to fetch dynamically
// imported module» na loja, no telemóvel, quase todos no PwaInstallBanner e no AppUpdateNotice:
// quem tinha a página aberta durante uma publicação pedia o ficheiro antigo, que já não existe.
// Esses extras ficam fora do limite de erro das páginas, por isso o erro subia até à raiz e a
// página podia ficar em branco. O lib/staleChunkReload.js recarrega uma vez por minuto, e não
// chega quando a página volta a abrir com o mesmo index.html.
//
// Com isto, um extra cujo código não chegue simplesmente não aparece nesta visita.

const NADA = { default: () => null };

/** O módulo, ou um componente vazio se o código não chegou (ou chegou sem nada). */
export function moduloOuNada(importar) {
  return importar().then((m) => (m && m.default ? m : NADA), () => NADA);
}
