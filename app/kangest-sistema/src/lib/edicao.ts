// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A edição deste programa, escolhida na compilação (docs/KANGEST.md, «A edição das escolas»): sem nada, o
 * **KanGest Livraria**; com `VITE_KANGEST_EDICAO=escolas` (e `KANGEST_EDICAO=escolas` para o Rust, em
 * src-tauri/src/edicao.rs), o **KanGest Escolas**: a gestão escolar, sem a escolha do tipo de gestão nem o que é só
 * da livraria (a ligação ao site da livraria, a loja online e a entrada com a conta do site).
 */
export const ESCOLAS = import.meta.env.VITE_KANGEST_EDICAO === "escolas";

/** O nome do programa, como aparece nas janelas, nos impressos e no «Sobre». */
export const NOME_PRODUTO = ESCOLAS ? "KanGest Escolas" : "KanGest Livraria";
