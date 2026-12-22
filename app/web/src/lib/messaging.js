// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { APP_API_URL } from '@/lib/supabaseClient';
import { authHeaders } from '@/lib/dataClient';

let statusCache = null;
let statusCacheAt = 0;

export async function fetchMessagingStatus(force = false) {
  const now = Date.now();
  if (!force && statusCache && now - statusCacheAt < 60000) return statusCache;
  try {
    const res = await fetch(`${APP_API_URL}/messaging/status`);
    statusCache = res.ok ? await res.json() : null;
    statusCacheAt = now;
    return statusCache;
  } catch {
    return null;
  }
}

export function isWhatsAppApiActive(statusOrIntegrations) {
  if (statusOrIntegrations?.whatsapp) {
    const w = statusOrIntegrations.whatsapp;
    return !!(w.enabled && w.configured && w.auto_send !== false);
  }
  const wa = statusOrIntegrations?.whatsapp_business;
  return !!(wa?.enabled && wa?.config?.configured && wa?.config?.auto_send !== false);
}

/** A loja envia emails sozinha? (Configurações → Comunicações: ligado e com o fornecedor pronto.) */
export const emailDaLojaPronto = (status) => !!(status?.email?.enabled && status?.email?.ready);

/**
 * Pede à loja que mande o recibo desta encomenda ao cliente, em PDF, pelo canal `por` ('whatsapp' ou 'email'). Só segue para
 * o telefone ou o email que a encomenda já tem, com o documento feito no servidor. Devolve { sent, message }.
 */
export async function pedirEnvioDoRecibo(por, { orderNumber, email, phone }) {
  const res = await fetch(`${APP_API_URL}/${por}/receipt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ order_number: orderNumber || '', email: email || '', ...(por === 'whatsapp' ? { phone: phone || '' } : {}) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Não foi possível enviar o recibo.');
  return data;
}

// O segundo argumento (o token) já não se usa: vai o da sessão, renovado se for preciso.
export async function testWhatsAppApi(phone) {
  const res = await fetch(`${APP_API_URL}/admin/whatsapp/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ phone }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Teste falhou');
  return data;
}

// O segundo argumento (o token) já não se usa: vai o da sessão, renovado se for preciso.
export async function testEmailApi(to) {
  const res = await fetch(`${APP_API_URL}/admin/email/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ to }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Teste falhou');
  return data;
}
