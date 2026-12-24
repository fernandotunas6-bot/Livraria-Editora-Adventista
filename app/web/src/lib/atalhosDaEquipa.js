// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os atalhos do painel fora do painel: o menu «Gestão» do cabeçalho, o menu da conta e o do telemóvel.
//
// Este ficheiro traz a lista completa do painel (lib/adminSections.js, 20 KB comprimidos com os ícones). Carrega-se só para
// quem é da equipa, pelo hook useAtalhosDaEquipa: antes ia em todas as páginas, para todos os clientes.
import { adminHref, buildAdminNav, flattenNav } from '@/lib/adminSections';

export { adminPermissions } from '@/lib/adminSections';

// As secções do painel por ordem de uso no dia-a-dia, para os atalhos fora do painel (o menu
// "Gestão" do cabeçalho, o menu do telemóvel e o perfil). Só as que a pessoa pode abrir.
const SHORTCUT_ORDER = [
  'orders', 'books', 'support', 'colportagem', 'acompanhamento', 'pagamentos-caixa', 'contacts', 'casa', 'redes', 'igreja',
  'collections', 'slides', 'publicidade', 'community', 'downloads', 'relatorios-lojas', 'vendas-huambo', 'users', 'equipas', 'payments', 'stores',
  'settings', 'notices', 'versoes', 'apps', 'seguranca',
];

/**
 * Os atalhos do painel para esta pessoa (`perms` de `adminPermissions`): as secções que ela pode
 * abrir, pela ordem de uso, com o endereço de cada uma. Ninguém vê atalhos para secções que o
 * painel lhe ia recusar.
 */
export function staffShortcuts(perms, limit = Infinity) {
  const items = flattenNav(buildAdminNav(perms)).filter((i) => i.id !== 'inicio');
  return SHORTCUT_ORDER
    .map((id) => items.find((i) => i.id === id))
    .filter(Boolean)
    .slice(0, limit)
    .map((i) => ({ id: i.id, label: i.label, description: i.description, icon: i.icon, to: adminHref(i.id), group: i.groupLabel }));
}
