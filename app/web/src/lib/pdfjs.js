// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/** O PDF.js (Mozilla, licença Apache 2.0), pedido só quando se abre um livro. O trabalhador é do próprio site (CSP). */
let promessa = null;
export function carregarPdfjs() {
  promessa ||= Promise.all([
    import('pdfjs-dist/legacy/build/pdf.min.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker'),
  ]).then(([pdfjs, { default: Trabalhador }]) => {
    pdfjs.GlobalWorkerOptions.workerPort = new Trabalhador();
    return pdfjs;
  }).catch((e) => { promessa = null; throw e; });
  return promessa;
}

/** Abre os bytes de um PDF. Sem formulários, sem scripts e sem pedidos a outros sítios. */
export async function abrirPdf(bytes) {
  const pdfjs = await carregarPdfjs();
  const tarefa = pdfjs.getDocument({ data: bytes, enableXfa: false, isEvalSupported: false, useWasm: false, stopAtErrors: false, disableAutoFetch: true });
  return tarefa.promise;
}

/** O índice do livro: `[{ titulo, pagina, nivel }]`, até dois níveis. */
export async function indiceDoPdf(doc, max = 300) {
  const raiz = await doc.getOutline().catch(() => null);
  const saida = [];
  const visitar = async (lista, nivel) => {
    for (const i of lista || []) {
      if (saida.length >= max) return;
      try {
        const destino = typeof i.dest === 'string' ? await doc.getDestination(i.dest) : i.dest;
        const pagina = destino?.[0] == null ? null : (typeof destino[0] === 'number' ? destino[0] : await doc.getPageIndex(destino[0])) + 1;
        if (pagina && i.title?.trim()) saida.push({ titulo: i.title.replace(/\s+/g, ' ').trim(), pagina, nivel });
      } catch { /* um destino partido não estraga o índice */ }
      if (nivel < 1) await visitar(i.items, nivel + 1);
    }
  };
  await visitar(raiz, 0);
  return saida;
}
