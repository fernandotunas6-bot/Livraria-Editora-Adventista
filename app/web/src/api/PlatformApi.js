// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import pb from '@/lib/dataClient';
import { resolveShopBgMode } from '@/lib/shopTheme';
import { storeGallery } from '@/lib/stores';
import { APP_API_URL, supabase } from '@/lib/supabaseClient';

const DEFAULT_SETTINGS = {
  site_name: 'Livraria Adventista',
  tagline: 'Literatura que edifica e transforma',
  primary_color: '#0ea5c9',
  logo_url: '',
  favicon_url: '',
  contact_email: '',
  contact_phone: '',
  contact_address: 'Luanda, Angola',
  pwa_enabled: true,
  pwa_theme_color: '#0c4a6e',
  shipping_free_threshold: 20000,
  shipping_cost: 1500,
  shipping_express_cost: 3000,
  shop_hero_title: 'Todos os Livros',
  shop_hero_subtitle: 'O catálogo completo da livraria — pesquisa avançada, pré-visualização e compra segura.',
  shop_hero_badge: 'Catálogo da livraria',
  shop_default_sort: 'featured',
  shop_per_page: 24,
  shop_show_featured: true,
  shop_show_collections: true,
  shop_show_low_stock: true,
  shop_grid_columns: 4,
  maintenance_mode: false,
  google_oauth_enabled: false,
  header_welcome_logged: 'Bem-vindo de volta, {nome}',
  header_welcome_guest: 'Envio em todo o país · Compre sem conta',
  header_cta_text: 'Explorar novidades',
  header_cta_link: '/shop',
  footer_tagline: '',
  footer_copyright: '',
  // o site da Kanguele, no crédito do rodapé (vazio: o de omissão, lib/kanguele.js)
  kangest_url: '',
  footer_columns: null,
  show_stores_in_footer: true,
  ui_glass_enabled: true,
  ui_glass_opacity: 0.72,
  shop_bg_mode: 'image',
  shop_bg_image_url: '/images/site/loja-banner.webp',
  shop_bg_video_url: '',
  shop_bg_overlay: 0.55,
  google_maps_embed_key: '',
  assets_version: '',
};

/**
 * As configurações públicas do site, ou um erro (sem rede, servidor em baixo). `no-cache` revalida
 * no servidor e actualiza a cópia do browser; ver PUBLIC_CACHE na Edge Function.
 */
export async function fetchSiteSettings({ fresh = false } = {}) {
  const res = await fetch(`${APP_API_URL}/settings`, fresh ? { cache: 'no-cache' } : undefined);
  if (!res.ok) throw new Error(`settings: ${res.status}`);
  const merged = { ...DEFAULT_SETTINGS, ...await res.json() };
  merged.shop_bg_mode = resolveShopBgMode(merged);
  return merged;
}

/** O mesmo, mas sem falhar: num erro devolve as de omissão. */
export async function getSiteSettings({ fresh = false } = {}) {
  try {
    return await fetchSiteSettings({ fresh });
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/**
 * As províncias que cada loja visível recebe de uma escondida (migração loja_fechada_passa_as_encomendas: enquanto a
 * do Bié não abre, o Huambo recebe o Bié, o Cuando e o Cubango). Antes da migração, nenhuma.
 */
async function provinciasDeLojasFechadas() {
  try {
    const { data, error } = await supabase.rpc('provincias_de_lojas_fechadas');
    return error || !Array.isArray(data) ? [] : data;
  } catch {
    return [];
  }
}

/** Lojas activas (a RLS só mostra lojas activas ao público). */
export async function getPhysicalStores() {
  try {
    const [records, emprestadas] = await Promise.all([
      pb.collection('physical_stores').getFullList({ filter: 'active = true', sort: 'sort_order,name' }),
      provinciasDeLojasFechadas(),
    ]);
    return records.map((r) => ({
      id: r.id,
      name: r.name,
      province: r.province,
      address: r.address,
      phone: r.phone || '',
      email: r.email || '',
      whatsapp: r.whatsapp || '',
      hours: r.hours || '',
      image_url: r.image_url || (r.image ? pb.files.getURL(r, r.image) : ''),
      gallery: storeGallery(r),
      latitude: r.latitude,
      longitude: r.longitude,
      maps_url: r.maps_url || '',
      pickup_enabled: r.pickup_enabled !== false,
      // As províncias que a loja serve (migração lojas_donas_dos_dados); antes dela, nenhuma.
      service_provinces: Array.isArray(r.service_provinces) ? r.service_provinces : [],
      // e as de uma loja escondida que passa as suas a esta: [{ loja: 'Livraria Adventista — Bié', provincias: […] }]
      recebe_de: emprestadas
        .filter((e) => e.store_id === r.id && Array.isArray(e.provincias) && e.provincias.length > 0)
        .map((e) => ({ loja: e.de_loja || '', provincias: e.provincias })),
    }));
  } catch {
    return [];
  }
}

export async function getCollections() {
  try {
    const res = await fetch(`${APP_API_URL}/book-collections`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.collections || [];
  } catch {
    return [];
  }
}

export async function getPaymentMethods() {
  try {
    const res = await fetch(`${APP_API_URL}/payment-methods`);
    if (!res.ok) return { methods: [] };
    const data = await res.json();
    const methods = data.methods || [];
    // O link de pagamento lê-se também directamente da base de dados (os métodos activos são
    // de leitura pública), para funcionar mesmo com uma Edge Function publicada mais antiga.
    if (methods.length && methods.some((m) => m.payment_link === undefined)) {
      const { data: links } = await supabase.from('payment_methods').select('code, payment_link').eq('enabled', true);
      const byCode = Object.fromEntries((links || []).map((l) => [l.code, l.payment_link || '']));
      methods.forEach((m) => { if (m.payment_link === undefined) m.payment_link = byCode[m.code] || ''; });
    }
    return { ...data, methods };
  } catch {
    return { methods: [] };
  }
}

/** O rastreio, pelo número da encomenda e o email ou o telefone da compra (lib/orderContact.js). */
export async function trackOrder(orderNumber, { email = '', phone = '' } = {}) {
  // Com a sessão da conta da encomenda, o servidor mostra tudo; sem ela, os telefones, a rua e o
  // ponto GPS saem mascarados (supabase/functions/app/trackPrivacy.ts).
  const { data: { session } = {} } = await supabase.auth.getSession().catch(() => ({ data: {} }));
  const res = await fetch(`${APP_API_URL}/track`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
    body: JSON.stringify({ orderNumber, email, phone }),
  });
  const data = await res.json().catch(() => null);
  if (!data) throw new Error('Não foi possível consultar a encomenda agora. Tente outra vez dentro de instantes.');
  if (!res.ok) throw new Error(data.message || 'Encomenda não encontrada');
  return data;
}

/**
 * Referência do pagamento indicada depois de encomendar (transferência, Multicaixa Express).
 * Identifica a encomenda pelo número e email, ou número e telefone.
 */
export async function reportPaymentReference({ orderNumber, email = '', phone = '', reference }) {
  const res = await fetch(`${APP_API_URL}/order/payment-reference`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderNumber, email, phone, reference }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Não foi possível registar a referência');
  return data;
}

/**
 * O comprovativo da transferência, em fotografia ou PDF (`file`: em base64, já reduzido por lib/comprovativo.js). Identifica a
 * encomenda como acima; a referência é opcional.
 */
export async function enviarComprovativo({ orderNumber, email = '', phone = '', reference = '', file, name = '' }) {
  let res;
  try {
    res = await fetch(`${APP_API_URL}/order/payment-proof`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderNumber, email, phone, reference, file, name }),
    });
  } catch {
    throw new Error('Não foi possível enviar o comprovativo. Verifique a ligação e tente outra vez.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Não foi possível enviar o comprovativo. Tente outra vez.');
  return data;
}

/** O cabeçalho da sessão, quando há (a Edge Function identifica a conta por ele). */
async function sessionHeaders() {
  const { data: { session } = {} } = await supabase.auth.getSession().catch(() => ({ data: {} }));
  return session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {};
}

/**
 * O cliente cancela uma encomenda sua, enquanto não está paga nem saiu da fila de preparação
 * (regras em lib/customerOrders.js). Desde 2/12, só com a conta dona da encomenda e a senha dela (decisão do dono).
 */
export async function cancelOrder({ orderNumber, reason = '', password = '' }) {
  const res = await fetch(`${APP_API_URL}/order/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await sessionHeaders()) },
    body: JSON.stringify({ orderNumber, reason, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Não foi possível cancelar a encomenda.');
  return data;
}

/** Os dados da conta, para o próprio descarregar (direito de acesso). */
export async function exportMyData() {
  const res = await fetch(`${APP_API_URL}/account/export`, { headers: await sessionHeaders() });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Não foi possível juntar os seus dados.');
  return data;
}

/** Apaga a conta da sessão. `confirmEmail`: o email da conta, escrito à mão. */
export async function deleteMyAccount(confirmEmail) {
  const res = await fetch(`${APP_API_URL}/account/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await sessionHeaders()) },
    body: JSON.stringify({ confirmEmail }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Não foi possível apagar a conta.');
  return data;
}

export async function getGeoProvinces() {
  const res = await fetch(`${APP_API_URL}/geo/provinces`);
  if (!res.ok) return [];
  const data = await res.json().catch(() => ({}));
  return data.provinces || [];
}

export async function getGeoMunicipalities(provinceId) {
  if (!provinceId) return [];
  const res = await fetch(`${APP_API_URL}/geo/municipalities?province=${encodeURIComponent(provinceId)}`);
  if (!res.ok) return [];
  const data = await res.json().catch(() => ({}));
  return data.municipalities || [];
}

export async function getGeoLocalities(municipalityId) {
  if (!municipalityId) return [];
  const res = await fetch(`${APP_API_URL}/geo/localities?municipality=${encodeURIComponent(municipalityId)}`);
  if (!res.ok) return [];
  const data = await res.json().catch(() => ({}));
  return data.localities || [];
}

export async function confirmDelivery({ orderNumber, email = '', phone = '', recipientName, recipientId, signature }) {
  const res = await fetch(`${APP_API_URL}/confirm-delivery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderNumber,
      email,
      phone,
      recipientName,
      recipientId,
      signature,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Não foi possível confirmar a entrega');
  return data;
}

export async function addDeliveryEvent(orderId, event, token) {
  const res = await fetch(`${APP_API_URL}/delivery-event`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: token,
    },
    body: JSON.stringify({ orderId, ...event }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Erro');
  return data;
}

// ---------------------------------------------------------------------------------------------
// Pagamentos registados (migração 20261107200000_pagamentos_registados, docs/PAGAMENTOS.md)
// ---------------------------------------------------------------------------------------------
// Cada pagamento e reembolso é uma linha de `order_payments`; o estado do pagamento da encomenda
// resulta delas e ninguém o escreve à mão. As acções passam pela Edge Function, que verifica a
// permissão "Confirmar pagamentos", diz à base quem foi (registo de segurança) e avisa o cliente.
// Não há caminho de recurso para a tabela: a base de dados recusa-o.

const paymentAction = (path, body) => pb.send(path, { method: 'POST', body });

/** Pagamento já verificado: balcão, dinheiro da entrega, transferência vista no extracto. */
export const recordOrderPayment = ({ orderId, amount, methodCode, reference, receivedAt, account, collectedBy, notes, sharedReferenceOk }) =>
  paymentAction('/admin/orders/payments/record', { orderId, amount, methodCode, reference, receivedAt, account, collectedBy, notes, sharedReferenceOk });

/** Confirma um pagamento indicado, com o valor que de facto entrou. */
export const confirmOrderPayment = ({ paymentId, amount, receivedAt, account, notes, sharedReferenceOk }) =>
  paymentAction('/admin/orders/payments/confirm', { paymentId, amount, receivedAt, account, notes, sharedReferenceOk });

/** Rejeita um pagamento indicado que não se encontrou; o motivo vai para o cliente. */
export const rejectOrderPayment = (paymentId, reason) => paymentAction('/admin/orders/payments/reject', { paymentId, reason });

/** Anula um pagamento ou reembolso confirmado por engano (avisa os administradores). */
export const voidOrderPayment = (paymentId, reason) => paymentAction('/admin/orders/payments/void', { paymentId, reason });

/** Reembolso: dinheiro devolvido ao cliente, no máximo o que ficou pago. */
export const recordOrderRefund = ({ orderId, amount, methodCode, reference, refundedAt, account, reason }) =>
  paymentAction('/admin/orders/refunds/record', { orderId, amount, methodCode, reference, refundedAt, account, reason });

/** A encomenda, os pagamentos e as referências repetidas noutras encomendas. */
export async function getOrderPayments(orderId) {
  const { data, error } = await supabase.rpc('order_payments_overview', { p_order_id: orderId });
  if (error) throw new Error(error.message);
  return data;
}

/** O endereço temporário (10 minutos) do comprovativo que o cliente enviou: balde privado, só para quem vê os pagamentos. */
export async function abrirComprovativo(caminho) {
  const { data, error } = await supabase.storage.from('comprovativos').createSignedUrl(caminho, 600);
  if (error || !data?.signedUrl) throw new Error('Não foi possível abrir o comprovativo.');
  return data.signedUrl;
}

/** Relatório de pagamentos e caixa (datas AAAA-MM-DD, em Luanda). */
export async function getPaymentsReport(from, to) {
  const { data, error } = await supabase.rpc('payments_report', { p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  return data;
}

/**
 * Muda o estado da entrega de uma encomenda, pela API: é lá que o cliente recebe o email
 * "enviada", "saiu para entrega", "entregue". Marcar "Entregue" com dinheiro por receber leva
 * `extra.payment` ({ amount, collectedBy, methodCode, reference }) ou `extra.unpaidReason`; sem
 * nenhum, a API responde 409 com o valor em falta.
 */
export async function setOrderDeliveryStatus(orderId, status, extra = {}) {
  const res = await pb.send('/delivery-event', { method: 'POST', body: { orderId, status, ...extra } });
  return { ...res, via: 'api' };
}

export function getSettingsFileUrl(record, field) {
  if (!record?.[field]) return null;
  return pb.files.getURL(record, record[field]);
}

// ---------------------------------------------------------------------------------------------
// KanGest (docs/KANGEST.md): o estado da ligação, repetir um documento com erro, sincronizar já
// ---------------------------------------------------------------------------------------------

/** Ligações (sem chaves), contagem da fila, últimos erros e o estado (activo, última sincronização). */
export const kangestEstado = () => pb.send('/admin/kangest', { method: 'GET' });
/** Volta a pôr na fila um documento com erro (depois de corrigir o artigo, a referência ou a ligação). */
export const kangestRepetir = (id) => pb.send('/admin/kangest/repetir', { method: 'POST', body: { id } });
/** Corre já a fila, o stock completo e as vendas do ano. */
export const kangestSincronizar = () => pb.send('/admin/kangest/sincronizar', { method: 'POST', body: {} });

/** Confere a configuração da ligação ao KanGest sem emitir nada (permissões, armazéns, pagamentos, agendador). */
export const kangestTestar = () => pb.send('/admin/kangest/testar', { method: 'POST', body: {} });

/** Postos do KanGest Livraria (docs/KANGEST-SINCRONIZACAO.md): a lista, se as chaves estão configuradas e o endereço. */
export const kangestPostos = () => pb.send('/admin/kangest/postos', { method: 'GET' });
/** A saúde do ecossistema (KANGEST ONE, fase E): a base, o Auth, o Storage, os emails e os postos. */
export const sistemaSaude = () => pb.send('/api/v1/system/health', { method: 'GET' });
/** Onde o livro de stock do posto não bate certo com a fotografia que ele mandou (KANGEST ONE, B1). */
export const kangestPostoLivro = (id) => pb.send(`/admin/kangest/postos/livro?id=${encodeURIComponent(id)}`, { method: 'GET' });
/** As configurações que o posto guardou na base central: as versões e a fotografia de uma (a mais recente, sem `versao`). */
export const kangestPostoConfiguracoes = (id, versao) =>
  pb.send(`/admin/kangest/postos/configuracoes?id=${encodeURIComponent(id)}${versao ? `&versao=${encodeURIComponent(versao)}` : ''}`, { method: 'GET' });
/**
 * Os documentos do KanGest na base central (GET /admin/kangest/documentos): por período, posto, loja, tipo, estado e
 * pesquisa (n.º do documento ou NIF), 50 de cada vez, com o nome do cliente já decifrado.
 */
export const kangestDocumentos = (filtros = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(filtros)) if (v !== '' && v != null) q.set(k, String(v));
  const s = q.toString();
  return pb.send(`/admin/kangest/documentos${s ? `?${s}` : ''}`, { method: 'GET' });
};
/**
 * As fichas do balcão (GET /admin/kangest/fichas): `tipo` entidade, artigo ou utilizador; a procura, a classe (C ou F),
 * só as activas e a página. O gerente de uma loja recebe só as dos postos da sua.
 */
export const kangestFichas = (filtros = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(filtros)) if (v !== '' && v != null && v !== false) q.set(k, v === true ? '1' : String(v));
  return pb.send(`/admin/kangest/fichas?${q.toString()}`, { method: 'GET' });
};
/** Uma ficha do balcão, com os contactos decifrados e, num cliente, os seus documentos. */
export const kangestFicha = (posto, tipo, chave) =>
  pb.send(`/admin/kangest/fichas/ver?posto=${encodeURIComponent(posto)}&tipo=${encodeURIComponent(tipo)}&chave=${encodeURIComponent(chave)}`, { method: 'GET' });
/** Um documento do KanGest completo, para o mostrar como o KanGest o imprime (o talão e o A4). */
export const kangestDocumento = (id) => pb.send(`/admin/kangest/documentos/ver?id=${encodeURIComponent(id)}`, { method: 'GET' });
/** Cria um posto e devolve o código de emparelhamento (uso único, 10 minutos). */
export const kangestPostoCriar = ({ nome, store_id }) => pb.send('/admin/kangest/postos', { method: 'POST', body: { nome, store_id } });
/** Outro código para o posto (computador novo, chave perdida ou rodar a chave): a chave actual deixa de valer. */
export const kangestPostoCodigo = (id) => pb.send('/admin/kangest/postos/codigo', { method: 'POST', body: { id } });
/** O posto deixa de poder enviar; o que já chegou fica. */
export const kangestPostoRevogar = (id) => pb.send('/admin/kangest/postos/revogar', { method: 'POST', body: { id } });
/** Terminar uma sessão aberta num KanGest: a volta seguinte do posto leva o pedido (KANGEST ONE, A3). */
export const kangestSessaoTerminar = (posto, sessao) => pb.send('/admin/kangest/sessoes/revogar', { method: 'POST', body: { posto, sessao } });
/** Os interruptores do posto: `{ stock_online?, manda_catalogo? }` (só um posto manda no catálogo). */
export const kangestPostoConfigurar = (id, opcoes) => pb.send('/admin/kangest/postos/configurar', { method: 'POST', body: { id, ...opcoes } });
/** O que precisa de atenção nas lojas, para o Início: os postos, as séries repetidas, os fechos com diferença e as dívidas. */
export const kangestInicioLojas = () => pb.send('/admin/inicio/lojas', { method: 'GET' });
/** Os KanGest servidores das lojas com o modo web (o endereço da rede da loja), para «Abrir no KanGest» no painel. */
export const kangestEnderecosWeb = () => pb.send('/kangest/enderecos-web', { method: 'GET' });
/** As dívidas por loja (o balcão dos postos e as encomendas do site), com os nomes dos clientes; só quem vê os relatórios. */
export const relatorioDividas = (loja = '') => pb.send(`/admin/relatorios/dividas${loja ? `?loja=${encodeURIComponent(loja)}` : ''}`, { method: 'GET' });
