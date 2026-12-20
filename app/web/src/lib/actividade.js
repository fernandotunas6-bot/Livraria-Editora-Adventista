// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/*
 * As esperas que a pessoa vê no painel (pedido do dono de 28/11: «carregamentos internos e pequenos»; SPEC-COMPONENTES
 * §7c): uma secção a abrir, os dados de uma secção a chegar. A barra fina do topo (components/ui/carregando.jsx) mostra
 * que há alguma em curso. O que se actualiza por trás, com os dados já no ecrã, não se marca.
 */
let emCurso = 0;
const ouvintes = new Set();
const avisar = () => ouvintes.forEach((f) => f());

/** Marca uma espera visível. Devolve a função que a termina, que só conta uma vez (serve de limpeza de um `useEffect`). */
export function marcarActividade() {
  emCurso += 1;
  avisar();
  let terminada = false;
  return () => {
    if (terminada) return;
    terminada = true;
    emCurso = Math.max(0, emCurso - 1);
    avisar();
  };
}

/** Quantas esperas marcadas estão em curso. */
export const actividadeEmCurso = () => emCurso;

/** Avisa `f` quando o número muda; devolve a função que deixa de avisar. */
export function subscreverActividade(f) {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
}
