// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
/**
 * A app Android é só para os colportores e para a equipa (pedido do dono, 3/12). O APK vive no balde privado «apps» do
 * Supabase (migração 20261203060000); a Edge Function (GET /aplicacao/android, appAndroid.ts) confere a conta e dá uma
 * ligação assinada que vale 15 minutos. A página /app e o aviso «Actualizar» da app pedem-na aqui, sempre na hora.
 */
import pb from '@/lib/dataClient';

export const ROTA_DA_APP = '/aplicacao/android';

/** Só a ligação assinada do balde «apps» do Supabase serve; o resto (outro sítio, http) não chega a botão. */
export function ligacaoDoApk(valor) {
  let u;
  try {
    u = new URL(String(valor ?? ''));
  } catch {
    return '';
  }
  if (u.protocol !== 'https:' || u.username || u.password) return '';
  if (!/\.supabase\.co$/i.test(u.hostname) || !u.pathname.startsWith('/storage/v1/object/sign/apps/')) return '';
  return u.href;
}

/**
 * Pede a app à Edge Function. Devolve sempre um objecto com `estado`:
 *  · 'pronta': { version, build, url } — a ligação assinada, para descarregar já;
 *  · 'sem-sessao': ninguém entrou;
 *  · 'recusada': { codigo, mensagem } — a conta não é da equipa nem de um colportor activo;
 *  · 'sem-versao': ainda não há APK no balde;
 *  · 'erro': { mensagem } — sem rede, ou o servidor falhou (tenta-se outra vez).
 */
export async function pedirAppAndroid(send = pb.send) {
  try {
    const r = await send(ROTA_DA_APP);
    const build = Number.parseInt(r?.build, 10);
    const url = ligacaoDoApk(r?.url);
    if (!url || !Number.isFinite(build) || build <= 0) return { estado: 'erro', mensagem: 'O servidor respondeu sem a ligação da app. Tente outra vez.' };
    return { estado: 'pronta', version: String(r?.version || ''), build, url };
  } catch (err) {
    const status = err?.status;
    if (status === 401) return { estado: 'sem-sessao' };
    if (status === 403) return { estado: 'recusada', codigo: err?.data?.data?.codigo || 'nao_e_colportor', mensagem: err.message };
    if (status === 404) return { estado: 'sem-versao', mensagem: err.message };
    return { estado: 'erro', mensagem: status ? (err?.message || `Erro ${status}`) : 'Sem ligação à Internet. Tente outra vez.' };
  }
}
