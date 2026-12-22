// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/** O ecrã é de telemóvel, agora? A mesma medida do Tailwind (`md`). Para decidir no toque, sem voltar a desenhar a página. */
export const ecraPequeno = () => {
  try { return globalThis.matchMedia?.('(max-width: 767px)')?.matches === true; } catch { return false; }
};
