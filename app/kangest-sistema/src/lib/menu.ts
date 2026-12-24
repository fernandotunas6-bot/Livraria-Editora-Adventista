// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import {
  BookOpenCheck,
  Boxes,
  Contact,
  FolderOpen,
  Globe,
  Landmark,
  ReceiptText,
  Settings,
  ShoppingBag,
  Truck,
  UsersRound,
  Wallet,
  Wrench,
  type IconeTipo,
} from "@/icones";
import type { ModoId } from "./modos";
import type { Perfil } from "./types";

export interface ItemMenu {
  label: string;
  to?: string;
  perm?: string;
  minPerfil?: Perfil;
  emBreve?: boolean;
  /** Um relatório ou mapa: aparece também no «Relatório geral» (pages/RelatorioGeral.tsx), no cartão do seu módulo. */
  relatorio?: boolean;
  /** Não é de todos os dias: na barra lateral fica em «Mais», para o módulo abrir curto (`dividirItens`). */
  menos?: boolean;
}

/**
 * A cor de cada módulo no menu (o quadradinho do ícone). Tons do index.css (`--color-mod-*`), com variantes para o
 * tema escuro; as classes ficam escritas por inteiro para o Tailwind as encontrar.
 */
export type CorModulo = "azul" | "violeta" | "ambar" | "verde" | "petroleo" | "rosa" | "indigo" | "esmeralda" | "laranja" | "ciano" | "ceu" | "ardosia";
export const COR_MODULO: Record<CorModulo, string> = {
  azul: "bg-mod-azul/12 text-mod-azul",
  violeta: "bg-mod-violeta/12 text-mod-violeta",
  ambar: "bg-mod-ambar/14 text-mod-ambar",
  verde: "bg-mod-verde/12 text-mod-verde",
  petroleo: "bg-mod-petroleo/12 text-mod-petroleo",
  rosa: "bg-mod-rosa/12 text-mod-rosa",
  indigo: "bg-mod-indigo/12 text-mod-indigo",
  esmeralda: "bg-mod-esmeralda/12 text-mod-esmeralda",
  laranja: "bg-mod-laranja/12 text-mod-laranja",
  ciano: "bg-mod-ciano/12 text-mod-ciano",
  ceu: "bg-mod-ceu/12 text-mod-ceu",
  ardosia: "bg-mod-ardosia/12 text-mod-ardosia",
};

export interface GrupoMenu {
  id: string;
  titulo: string;
  icon: IconeTipo;
  itens: ItemMenu[];
  cor: CorModulo;
  /** só aparece nestes tipos de gestão (sem isto, em todos) */
  modos?: ModoId[];
  /** o título noutro tipo de gestão (na escola, «Vendas» é a «Facturação») */
  titulos?: Partial<Record<ModoId, string>>;
}

/**
 * Menu igual à barra de navegação do KIGEST GC (grupos e itens pela mesma ordem). Na escola, a ordem é a de
 * ORDEM_ESCOLA: primeiro o que a escola faz todos os dias.
 */
export const MENU: GrupoMenu[] = [
  // a escola em três módulos, como a trabalham: a secretaria, o dinheiro das propinas e a parte pedagógica
  {
    id: "escola",
    titulo: "Propinas e cobrança",
    icon: Wallet,
    cor: "esmeralda",
    modos: ["escola"],
    itens: [
      { label: "Mapa de propinas", to: "/escola", perm: "escola" },
      { label: "Devedores por turma", to: "/escola?vista=devedores", perm: "escola", relatorio: true },
      { label: "Cobrança e multas", to: "/escola?vista=cobranca", perm: "escola", relatorio: true },
    ],
  },
  {
    id: "secretaria",
    titulo: "Secretaria",
    icon: FolderOpen,
    cor: "indigo",
    modos: ["escola"],
    itens: [
      { label: "Alunos e processos", to: "/escola?vista=alunos", perm: "escola" },
      { label: "Cartões de estudante", to: "/escola?vista=cartoes", perm: "escola" },
      { label: "Turmas e ano lectivo", to: "/escola?vista=turmas", perm: "escola" },
      { label: "Portal dos encarregados", to: "/escola?vista=portal", perm: "escola" },
      { label: "Configuração da escola", to: "/escola?vista=configuracao", perm: "escola" },
    ],
  },
  {
    id: "pedagogico",
    titulo: "Pedagógico",
    icon: BookOpenCheck,
    cor: "ceu",
    modos: ["escola"],
    itens: [
      { label: "Notas e pautas", to: "/escola?vista=notas", perm: "escola.pedagogica", relatorio: true },
      { label: "Faltas", to: "/escola?vista=faltas", perm: "escola.pedagogica" },
      { label: "Horários", to: "/escola?vista=horarios", perm: "escola.pedagogica" },
      { label: "Calendário escolar", to: "/escola?vista=calendario", perm: "escola.pedagogica" },
      { label: "Estatística e aproveitamento", to: "/escola?vista=estatistica", perm: "escola.pedagogica", relatorio: true },
    ],
  },
  {
    id: "stock",
    titulo: "Gestão de Stock",
    icon: Boxes,
    cor: "ambar",
    itens: [
      { label: "Lista de Artigos", to: "/artigos" },
      { label: "Documento de Stock", to: "/documentos/novo/ES", perm: "stock.entrada" },
      { label: "Saída de Stock", to: "/documentos/novo/SS", perm: "stock.saida" },
      { label: "Inventário", to: "/inventario", perm: "stock.inventario" },
      { label: "Transferência de Stock", to: "/documentos/novo/TS", perm: "stock.transferencia" },
      { label: "Consumo Interno", to: "/documentos/novo/CI", perm: "stock.saida", menos: true },
      { label: "Mapa e Movimentos de Stock", to: "/stock", relatorio: true },
      { label: "Documentos de Stock", to: "/documentos?grupo=STOCK", menos: true },
      { label: "Lotes de Artigo", to: "/lotes", menos: true },
      { label: "Relatórios de Stock", to: "/relatorios/stock", perm: "relatorios.ver", relatorio: true },
      { label: "Lista de Preços", to: "/relatorios/stock?situacao=precos", perm: "relatorios.ver", relatorio: true, menos: true },
      { label: "Previsão de Venda", to: "/relatorios/stock?situacao=previsao", perm: "relatorios.ver", relatorio: true, menos: true },
      { label: "Rastreabilidade de Lotes", to: "/relatorios/rastreio", perm: "relatorios.ver", relatorio: true, menos: true },
      { label: "Etiquetas e Códigos de Barras", to: "/etiquetas" },
      { label: "Promoções e Cupões", to: "/promocoes", menos: true },
      { label: "Recálculo de Stock", to: "/stock/recalculo", perm: "stock.inventario", menos: true },
    ],
  },
  {
    id: "vendas",
    titulo: "Vendas",
    icon: ShoppingBag,
    cor: "azul",
    titulos: { escola: "Facturação" },
    itens: [
      { label: "Facturas", to: "/documentos/novo/FT", perm: "vendas.fatura" },
      { label: "Factura/Recibo", to: "/documentos/novo/FR", perm: "vendas.fatura_recibo" },
      { label: "Factura Proforma", to: "/documentos/novo/PP", perm: "vendas.proforma" },
      { label: "Nota de Crédito", to: "/documentos/novo/NC", perm: "vendas.nota_credito" },
      { label: "Nota de Débito", to: "/documentos/novo/ND", perm: "vendas.nota_debito", menos: true },
      { label: "Nota de Encomenda", to: "/documentos/novo/NE", perm: "vendas.proforma" },
      { label: "Orçamento", to: "/documentos/novo/OR", perm: "vendas.proforma" },
      { label: "Guia de Transporte", to: "/documentos/novo/GT", perm: "vendas.fatura", menos: true },
      { label: "Avenças (facturação periódica)", to: "/avencas", perm: "vendas.fatura", menos: true },
      { label: "Recibo de Cliente", to: "/recibos/novo", perm: "tesouraria.recibo" },
      { label: "Adiantamento de Cliente", to: "/adiantamentos/novo", perm: "tesouraria.recibo", menos: true },
      { label: "Estorno de Recibo", to: "/recibos/estorno", perm: "tesouraria.recibo", menos: true },
      { label: "Quadro de Propostas e Encomendas", to: "/documentos/quadro?grupo=VENDAS", menos: true },
      { label: "Documentos Emitidos", to: "/documentos?grupo=VENDAS", relatorio: true },
    ],
  },
  {
    id: "compras",
    titulo: "Compras",
    icon: Truck,
    cor: "violeta",
    itens: [
      { label: "V/Factura", to: "/documentos/novo/FC", perm: "compras.fatura" },
      { label: "V/Factura Recibo", to: "/documentos/novo/VFR", perm: "compras.fatura" },
      { label: "V/Nota de Crédito", to: "/documentos/novo/VNC", perm: "compras.fatura", menos: true },
      { label: "V/Nota de Débito", to: "/documentos/novo/VND", perm: "compras.fatura", menos: true },
      { label: "Encomenda a Fornecedor", to: "/documentos/novo/VNE", perm: "compras.fatura" },
      { label: "Sugestão de Encomendas", to: "/compras/sugestao", perm: "compras.fatura" },
      { label: "V/Orçamento", to: "/documentos/novo/VOR", perm: "compras.fatura", menos: true },
      { label: "V/Guia de Transporte", to: "/documentos/novo/VGT", perm: "compras.fatura", menos: true },
      { label: "Factura/Recibo (Autofacturação)", to: "/documentos/novo/AF", perm: "compras.fatura", menos: true },
      { label: "Pagamento a Fornecedor", to: "/pagamentos/novo", perm: "tesouraria.pagamento" },
      { label: "Estorno de Pagamento", to: "/pagamentos/estorno", perm: "tesouraria.pagamento", menos: true },
      { label: "Mapa de Fornecedor", to: "/relatorios/fornecedores", perm: "relatorios.ver", relatorio: true },
      { label: "Moedas e Câmbios", to: "/moedas", perm: "compras.fatura", menos: true },
      { label: "Quadro de Encomendas", to: "/documentos/quadro?grupo=COMPRAS", menos: true },
      { label: "Documentos Emitidos", to: "/documentos?grupo=COMPRAS", relatorio: true },
    ],
  },
  {
    id: "tesouraria",
    titulo: "Tesouraria",
    icon: Landmark,
    cor: "verde",
    itens: [
      { label: "Fluxo de Caixa", to: "/tesouraria", perm: "tesouraria.fluxo", relatorio: true },
      { label: "Conciliação Bancária", to: "/tesouraria/conciliacao", perm: "tesouraria.fluxo" },
      { label: "Contas a Receber", to: "/contas/receber", relatorio: true },
      { label: "Contas a Pagar", to: "/contas/pagar", perm: "tesouraria.pagamento", relatorio: true },
      { label: "Aviso de Vencimento", to: "/avisos" },
      { label: "Caixa e Fechos (POS)", to: "/caixa" },
    ],
  },
  {
    id: "financas",
    titulo: "Gestão de Finanças",
    icon: ReceiptText,
    cor: "petroleo",
    itens: [
      { label: "Relatório geral", to: "/relatorios/geral", perm: "relatorios.ver" },
      { label: "Contas e Centros de Custo", to: "/tesouraria/configuracao", perm: "tesouraria.fluxo" },
      { label: "Relatórios e Mapas de Imposto", to: "/relatorios", perm: "relatorios.ver", relatorio: true },
      { label: "Construtor de Relatórios", to: "/relatorios/construtor", perm: "relatorios.ver", relatorio: true },
      { label: "Fecho de Períodos", to: "/periodos", perm: "sistema.periodos" },
      { label: "Relatório Síntese (mês a mês)", to: "/relatorios?agrupar=sintese", perm: "relatorios.ver", relatorio: true, menos: true },
      { label: "Exportar SAF-T (AO)", to: "/relatorios?saft=1", perm: "sistema.saft" },
      { label: "SAF-T de Aquisição (compras)", to: "/relatorios?saft=compras", perm: "sistema.saft", menos: true },
      { label: "SAF-T de Facturação ao Estado", to: "/relatorios?saft=estado", perm: "sistema.saft", menos: true },
      { label: "SAF-T de Inventários", to: "/relatorios?saft=inventario", perm: "sistema.saft", menos: true },
      { label: "Exportação para a Contabilidade", to: "/contabilidade", perm: "relatorios.ver", menos: true },
    ],
  },
  {
    id: "rh",
    titulo: "Recursos Humanos",
    icon: UsersRound,
    cor: "rosa",
    itens: [
      { label: "Funcionários", to: "/rh/funcionarios", perm: "rh.funcionarios" },
      { label: "Alterações do Mês", to: "/rh/salarios?vista=alteracoes", perm: "rh.processamento" },
      { label: "Processamento Salarial", to: "/rh/salarios?vista=processar", perm: "rh.processamento" },
      { label: "Recibos, Mapas IRT / INSS", to: "/rh/salarios?vista=processamentos", perm: "rh.processamento", relatorio: true },
      { label: "Férias e Faltas", to: "/rh/ferias", perm: "rh.funcionarios" },
      { label: "Honorários (Conta Própria)", to: "/rh/honorarios?vista=honorarios", perm: "rh.processamento", menos: true },
      { label: "Comissões de Vendedores", to: "/rh/comissoes", perm: "relatorios.ver", relatorio: true, menos: true },
      { label: "Prestações Sociais", to: "/rh/honorarios?vista=prestacoes", perm: "rh.funcionarios", menos: true },
      { label: "Configuração Salarial", to: "/rh/configuracao", perm: "rh.processamento" },
    ],
  },
  {
    id: "oficina",
    titulo: "Oficina",
    icon: Wrench,
    cor: "laranja",
    modos: ["loja"],
    itens: [
      { label: "Ordens de Serviço", to: "/oficina/ordens", perm: "oficina" },
      { label: "Viaturas", to: "/oficina/viaturas", perm: "oficina" },
    ],
  },
  {
    id: "cadastros",
    titulo: "Cadastros",
    icon: Contact,
    cor: "ciano",
    itens: [
      { label: "Clientes", to: "/clientes", perm: "clientes" },
      { label: "Fidelização de Clientes", to: "/fidelizacao", perm: "relatorios.ver", relatorio: true },
      { label: "Fornecedores", to: "/fornecedores", perm: "fornecedores" },
      { label: "Artigos", to: "/artigos" },
    ],
  },
  {
    // a edição da livraria: o navegador e, depois, a gestão da loja online (docs/ECOSSISTEMA.md)
    id: "livraria",
    titulo: "Livraria",
    icon: Globe,
    cor: "ceu",
    modos: ["loja"],
    itens: [
      { label: "Loja online", to: "/loja-online" },
      { label: "Internet", to: "/internet" },
      { label: "Ligação ao site", to: "/ligacao-site", perm: "sistema.api" },
    ],
  },
  {
    id: "sistema",
    titulo: "Sistema",
    icon: Settings,
    cor: "ardosia",
    itens: [
      { label: "Configurações", to: "/configuracoes" },
      { label: "Séries de Documentos", to: "/series", perm: "sistema.series" },
      { label: "Utilizadores e Permissões", to: "/utilizadores", perm: "sistema.utilizadores" },
      { label: "Regras de Aprovação", to: "/aprovacoes", perm: "sistema.utilizadores", menos: true },
      { label: "Registo de Acessos e Auditoria", to: "/utilizadores?vista=acessos", perm: "sistema.auditoria", menos: true },
      { label: "Facturação Electrónica (AGT)", to: "/facturacao-electronica", perm: "sistema.fe" },
      { label: "Centro de Integrações", to: "/centro-integracoes", menos: true },
      { label: "API e Integrações", to: "/integracoes", perm: "sistema.api", menos: true },
      { label: "Documentos (Parametrização)", to: "/parametrizacao?vista=documentos", perm: "sistema.parametrizacao", menos: true },
      { label: "Opções de Venda", to: "/parametrizacao?vista=venda", perm: "sistema.parametrizacao", menos: true },
      { label: "Definição de Faturas e Recibos", to: "/parametrizacao?vista=impresso", perm: "sistema.parametrizacao", menos: true },
      { label: "Importar dados (KIGEST, SAF-T, Excel)", to: "/importar", perm: "sistema.importar", menos: true },
      { label: "Qualidade dos Dados", to: "/qualidade", perm: "relatorios.ver", menos: true },
      { label: "Licença e Assinatura", to: "/licenca" },
      { label: "Manual e Atalhos", to: "/sobre?vista=manual" },
      { label: "Sobre o KanGest", to: "/sobre", menos: true },
    ],
  },
];

/** A ordem dos módulos no modo escola (os que não estão aqui vêm a seguir, pela ordem do MENU). */
export const ORDEM_ESCOLA = ["escola", "secretaria", "pedagogico", "vendas", "tesouraria", "rh", "financas", "compras", "stock", "cadastros", "sistema"];

/** Os grupos do menu de um tipo de gestão, pela ordem desse tipo e com os títulos dele. */
export function menuDoModo(modo: ModoId): GrupoMenu[] {
  const grupos = MENU.filter((g) => !g.modos || g.modos.includes(modo)).map((g) => ({ ...g, titulo: g.titulos?.[modo] ?? g.titulo }));
  if (modo !== "escola") return grupos;
  const pos = (id: string) => {
    const i = ORDEM_ESCOLA.indexOf(id);
    return i < 0 ? ORDEM_ESCOLA.length : i;
  };
  return [...grupos].sort((a, b) => pos(a.id) - pos(b.id));
}

/**
 * Os itens de um módulo na barra lateral: os de todos os dias, e os que ficam em «Mais». Com um ou dois para guardar não
 * vale a pena mais um toque (acontece quando as permissões já encurtaram a lista): ficam todos à vista.
 */
export function dividirItens<T extends Pick<ItemMenu, "menos">>(itens: T[]): { dia: T[]; mais: T[] } {
  const mais = itens.filter((i) => i.menos);
  const dia = itens.filter((i) => !i.menos);
  return mais.length < 3 || !dia.length ? { dia: itens, mais: [] } : { dia, mais };
}
