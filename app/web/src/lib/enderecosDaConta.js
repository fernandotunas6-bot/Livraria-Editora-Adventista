// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os endereços das vistas da conta e da área do colportor (as listas estão em lib/siteAreas.js). À parte porque o cabeçalho
// de todas as páginas os usa, e as listas trazem os ícones e os textos de cada vista.

export const DEFAULT_ACCOUNT_VIEW = 'orders';
export const accountHref = (view) => (!view || view === DEFAULT_ACCOUNT_VIEW ? '/profile?tab=orders' : `/profile?tab=${view}`);

export const DEFAULT_COLPORTEUR_VIEW = 'inicio';
export const colporteurHref = (view) => (!view || view === DEFAULT_COLPORTEUR_VIEW ? '/colportor' : `/colportor?tab=${view}`);
