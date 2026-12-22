// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// As áreas de cada pessoa no site, com as suas vistas, num só sítio — como o painel tem o
// lib/adminSections.js:
//
//   A minha conta (/profile?tab=…)        — todos os que entraram;
//   Área do colportor (/colportor?tab=…)   — quem tem uma ficha de colportor ligada à conta;
//   Painel da equipa (/admin?tab=…&vista=…) — quem tem alguma permissão (ver adminSections).
//
// O menu da conta, o menu do cabeçalho, o rodapé, o perfil e a área do colportor leem daqui: as
// ligações vão sempre para a vista certa (no endereço), e só aparece o que a pessoa pode abrir.
// Os identificadores vão no endereço; não mudar os existentes (há ligações nos emails, nos
// avisos e na política de privacidade).

import {
  Bell, BookOpen, CalendarClock, ClipboardList, Contact, Globe, Heart, Home, IdCard, LayoutDashboard, Library, Lock, Scale, Send, Settings,
  MessagesSquare, PackageOpen, PackagePlus, Receipt, ShoppingBag, ShoppingBasket, Star, Timer, Trophy, Truck, Users,
} from '@/icones';
import { adminHref, buildAdminNav, flattenNav } from '@/lib/adminSections';

/** A minha conta. `allowed(c)`: c = { canAccessAdmin, canManageContacts }. `staff`: ferramentas da equipa. */
export const ACCOUNT_VIEWS = [
  { id: 'orders', label: 'Encomendas', icon: ShoppingBag, description: 'As suas encomendas, o estado de cada uma, pagar, cancelar e os recibos.' },
  { id: 'wishlist', label: 'Lista de desejos', icon: Heart, description: 'Os livros que guardou para mais tarde.' },
  { id: 'biblioteca', label: 'Biblioteca', icon: Library, description: 'Os seus livros digitais: abrem quando o pagamento estiver confirmado.' },
  { id: 'notifications', label: 'Notificações', icon: Bell, description: 'Os avisos da loja e da comunidade, e o que quer receber.' },
  { id: 'settings', label: 'Dados pessoais', icon: Settings, description: 'O nome, o telefone e a fotografia.' },
  { id: 'security', label: 'Segurança e privacidade', icon: Lock, description: 'A palavra-passe, a verificação em dois passos, as sessões e os seus dados.' },
  { id: 'workspace', label: 'Google Workspace', icon: LayoutDashboard, staff: true, allowed: (c) => c.canAccessAdmin, description: 'Drive, Docs e Sheets da loja.' },
  { id: 'crm', label: 'CRM Contactos', icon: Users, staff: true, allowed: (c) => c.canManageContacts, description: 'Contactos e campanhas.' },
];

export const DEFAULT_ACCOUNT_VIEW = 'orders';

/** As vistas da conta que esta pessoa pode abrir. */
export const accountViews = (ctx = {}) => ACCOUNT_VIEWS.filter((v) => !v.allowed || v.allowed(ctx));

/** Endereços antigos que continuam a abrir a vista certa (há ligações em emails e avisos). */
export const ACCOUNT_VIEW_ALIASES = { pdfs: 'biblioteca' };

/** A vista pedida, se existir e a pessoa a puder abrir; senão as encomendas. */
export function resolveAccountView(requested, ctx = {}) {
  const id = ACCOUNT_VIEW_ALIASES[requested] || requested;
  return accountViews(ctx).some((v) => v.id === id) ? id : DEFAULT_ACCOUNT_VIEW;
}

export const accountHref = (view) => (!view || view === DEFAULT_ACCOUNT_VIEW ? '/profile?tab=orders' : `/profile?tab=${view}`);

/**
 * A área do colportor. Os avisos de entrega abrem /colportor?tab=entregas. `curto`: o nome no topo da secção, onde o nome
 * da secção já diz o resto («Vender» → «Nova venda»). A ordem e os grupos estão em COLPORTEUR_AREAS.
 */
export const COLPORTEUR_VIEWS = [
  // A aplicação do colportor abre no Início: o trabalho do dia (começa-se ali com um toque), as vendas e as horas da semana
  // e o que falta fazer (InicioDoColportor.jsx).
  { id: 'inicio', label: 'Início', icon: Home, description: 'O resumo: o trabalho do dia, as vendas e as horas da semana, e o que falta fazer.' },
  // O balcão (migração colportor_vendas_clientes_e_pedidos): vender em mão, os clientes, o que encomendam e o que se pede à livraria.
  { id: 'vender', label: 'Vender', curto: 'Nova venda', icon: ShoppingBasket, description: 'Vender em mão: os livros, o cliente, o pagamento e o recibo, mesmo sem Internet.' },
  { id: 'vendas', label: 'Vendas', icon: Receipt, description: 'As vendas que registou, por dia, os recibos e o que falta receber.' },
  { id: 'site', label: 'No site', icon: Globe, description: 'As vendas no site com o seu código.' },
  { id: 'encomendas', label: 'Encomendas', curto: 'Dos clientes', icon: ShoppingBag, description: 'O que os seus clientes lhe encomendaram, e o que falta para entregar.' },
  { id: 'entregas', label: 'Entregas', curto: 'Entregas do site', icon: Truck, description: 'As encomendas do site para entregar, e as que aceitou.' },
  { id: 'clientes', label: 'Clientes', icon: Contact, description: 'Os seus clientes: o contacto, o que compraram e o que devem. Só você os vê.' },
  { id: 'livros', label: 'Livros', curto: 'Em mão', icon: BookOpen, description: 'Os livros à consignação e os seus livros próprios: comprados, vendidos e em mão.' },
  { id: 'pedir', label: 'Pedir livros', curto: 'Pedir à livraria', icon: PackagePlus, description: 'Pedir livros à livraria, à consignação ou para comprar, e ver a resposta.' },
  { id: 'levantamentos', label: 'Levantamentos', icon: PackageOpen, description: 'O que levantou na loja, vendeu, devolveu e tem em mão, o dinheiro entregue e as encomendas levantadas.' },
  { id: 'trabalho', label: 'Trabalho', curto: 'Hoje', icon: Timer, description: 'Começar o trabalho do dia: o tempo e o que faz, mesmo sem Internet.' },
  { id: 'relatorio', label: 'Relatório', curto: 'Relatório da semana', icon: Send, description: 'O relatório desta semana: horas, vendas e livros, à mão ou pela folha em papel.' },
  { id: 'historico', label: 'Relatórios', curto: 'Por mês', icon: ClipboardList, description: 'Os relatórios por mês: horas, trabalho, vendas à consignação e dos livros próprios.' },
  // Campanhas, grupos e conversas, só na área do colportor (migração colportagem_campanhas_grupos_conversas).
  { id: 'conversas', label: 'Conversas', icon: MessagesSquare, description: 'As conversas do grupo, com a equipa da livraria e da missão, e com os colegas: fotografias, respostas e mensagens rápidas.' },
  { id: 'grupos', label: 'Grupos', icon: Users, description: 'As campanhas e os seus grupos: o que cada um fez, e o líder gere os membros.' },
  // A pontuação (migração colportagem_pontuacao): os pontos do mês, as estrelas, as insígnias e a classificação.
  { id: 'pontos', label: 'Pontos', icon: Trophy, description: 'Os seus pontos do mês, as estrelas, as insígnias e a classificação de todos os colportores.' },
  { id: 'conta', label: 'Conta', curto: 'Conta corrente', icon: Scale, description: 'A conta corrente: o que deve e o que lhe devem.' },
  { id: 'avaliacoes', label: 'Avaliações', icon: Star, description: 'As estrelas e os comentários dos clientes: das vendas em mão, das entregas e das vendas no site.' },
  { id: 'perfil', label: 'Perfil', icon: IdCard, description: 'A fotografia, o cartão, a igreja, as percentagens e o histórico.' },
];

/**
 * As secções da área, pela ordem do dia: no computador são a barra lateral; no telemóvel, a barra de baixo e o «Mais». As
 * vistas de cada uma aparecem no topo da página. Cada vista está numa secção, e só numa (há um teste).
 */
export const COLPORTEUR_AREAS = [
  { id: 'inicio', label: 'Início', icon: Home, views: ['inicio'] },
  { id: 'vender', label: 'Vender', icon: ShoppingBasket, views: ['vender', 'vendas', 'site'] },
  { id: 'encomendas', label: 'Encomendas', icon: ShoppingBag, views: ['encomendas', 'entregas'] },
  { id: 'clientes', label: 'Clientes', icon: Contact, views: ['clientes'] },
  { id: 'livros', label: 'Livros', icon: BookOpen, views: ['livros', 'pedir', 'levantamentos'] },
  { id: 'trabalho', label: 'Trabalho', icon: Timer, views: ['trabalho', 'relatorio', 'historico'] },
  { id: 'comunidade', label: 'Comunidade', icon: MessagesSquare, views: ['conversas', 'grupos', 'pontos'] },
  { id: 'eu', label: 'Conta e perfil', icon: IdCard, views: ['conta', 'avaliacoes', 'perfil'] },
];
/** As páginas fora da área que o colportor também usa: abrem-se no fim da barra lateral e do «Mais». */
export const COLPORTEUR_LINKS = [
  { to: '/biblioteca', label: 'Biblioteca', icon: Library },
  { to: '/leitura', label: 'Planos de leitura', icon: CalendarClock },
];
export const colporteurView = (id) => COLPORTEUR_VIEWS.find((v) => v.id === id);
/** A secção de uma vista (a do Início, se a vista não existir). */
export const areaDaVista = (view) => COLPORTEUR_AREAS.find((a) => a.views.includes(view)) || COLPORTEUR_AREAS[0];

export const DEFAULT_COLPORTEUR_VIEW = 'inicio';

export const resolveColporteurView = (requested) => (COLPORTEUR_VIEWS.some((v) => v.id === requested) ? requested : DEFAULT_COLPORTEUR_VIEW);

export const colporteurHref = (view) => (!view || view === DEFAULT_COLPORTEUR_VIEW ? '/colportor' : `/colportor?tab=${view}`);

// As secções do painel por ordem de uso no dia-a-dia, para os atalhos fora do painel (o menu
// "Gestão" do cabeçalho, o menu do telemóvel e o perfil). Só as que a pessoa pode abrir.
const SHORTCUT_ORDER = [
  'orders', 'books', 'support', 'colportagem', 'acompanhamento', 'pagamentos-caixa', 'contacts', 'igreja',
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
