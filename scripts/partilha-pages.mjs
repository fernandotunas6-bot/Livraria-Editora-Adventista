// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O que as Pages Functions da partilha (functions/comunidade/p/[id].js e functions/biblioteca/[chave].js) têm em comum: a
// página é o index.html da aplicação com as etiquetas que o WhatsApp e as redes lêem; quem abre no navegador vê o React.
// Sem resposta a tempo do Supabase, ou sem nada com aquele endereço, segue a página normal: nunca uma página partida por
// causa da pré-visualização.

import { renderSharePage } from './seo-paginas.mjs';

const TIMEOUT_MS = 2500;

/** Chama uma função pública da base de dados com a chave pública. Devolve as linhas, ou []. */
export async function lerFuncao(config, nome, corpo, buscar = fetch) {
  if (!config.supabaseUrl || !config.supabaseKey) return [];
  const res = await buscar(`${config.supabaseUrl}/rest/v1/rpc/${nome}`, {
    method: 'POST',
    headers: { apikey: config.supabaseKey, Authorization: `Bearer ${config.supabaseKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const linhas = await res.json();
  return Array.isArray(linhas) ? linhas : [];
}

/**
 * Responde com a página e as etiquetas de `etiquetas(origem)` (ou sem elas, se devolver null ou falhar). Os cabeçalhos de
 * segurança vêm na configuração: as respostas das Functions não recebem o `_headers`.
 */
export async function servirPartilha({ request, next }, config, etiquetas) {
  const pagina = await next();
  if (!pagina.ok || !(pagina.headers.get('Content-Type') || '').includes('text/html')) return pagina;
  const html = await pagina.text();
  let corpo = html;
  try {
    const meta = await etiquetas(new URL(request.url).origin);
    if (meta) corpo = renderSharePage(html, meta);
  } catch {
    // Fica a página normal.
  }
  const headers = new Headers(config.headers || {});
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'no-cache');
  return new Response(corpo, { status: 200, headers });
}
