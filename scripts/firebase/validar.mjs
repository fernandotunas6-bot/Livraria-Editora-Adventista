// Confere os dois ficheiros que o Firebase dá para as notificações da app Android (docs/APPS.md, «Firebase»), antes de
// irem para os segredos: o erro mais fácil é descarregar o ficheiro de outro projecto ou de outra app, e só se dava por
// ele quando as notificações não chegavam. As mesmas regras do servidor (supabase/functions/app/fcm.ts, fcmConfig).
// Sem rede nem segredos: testado no npm test (validar.test.mjs).

export const PACOTE = 'ao.livrariaadventista.app';

const lerJson = (texto) => {
  try {
    const v = JSON.parse(String(texto ?? ''));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
};

/**
 * O google-services.json (Firebase → Definições do projecto → As suas apps → Android): vai para o segredo
 * GOOGLE_SERVICES_JSON do GitHub, que o build do APK põe na app.
 */
export function validarGoogleServices(texto) {
  const erros = [];
  const g = lerJson(texto);
  if (!g) return { ok: false, erros: ['Não é um JSON: descarregue de novo o google-services.json.'] };
  const projectId = String(g.project_info?.project_id || '');
  if (!projectId) erros.push('Falta o project_info.project_id: não parece um google-services.json.');
  const clientes = Array.isArray(g.client) ? g.client : [];
  const app = clientes.find((c) => c?.client_info?.android_client_info?.package_name === PACOTE);
  if (!app) {
    const outros = clientes.map((c) => c?.client_info?.android_client_info?.package_name).filter(Boolean);
    erros.push(`Não traz a app ${PACOTE}${outros.length ? ` (traz ${outros.join(', ')})` : ''}: no Firebase, Adicionar app → Android, com este pacote.`);
  }
  if (app && !(Array.isArray(app.api_key) && app.api_key.some((k) => k?.current_key))) erros.push('A app não traz a chave da API (api_key).');
  return { ok: erros.length === 0, erros, projectId, appId: app?.client_info?.mobilesdk_app_id || '' };
}

/**
 * A chave da conta de serviço (Firebase → Definições do projecto → Contas de serviço → Gerar nova chave privada): vai
 * para o segredo FCM_SERVICE_ACCOUNT das Edge Functions do Supabase, com que o servidor manda as notificações.
 */
export function validarContaDeServico(texto, projectIdEsperado = '') {
  const erros = [];
  const c = lerJson(texto);
  if (!c) return { ok: false, erros: ['Não é um JSON: gere de novo a chave privada da conta de serviço.'] };
  if (c.type !== 'service_account') erros.push('Não é a chave de uma conta de serviço (type service_account).');
  const projectId = String(c.project_id || '').trim();
  const clientEmail = String(c.client_email || '').trim();
  const privateKey = String(c.private_key || '').replace(/\\n/g, '\n');
  if (!/^[a-z0-9-]{4,40}$/.test(projectId)) erros.push('O project_id falta ou não é válido.');
  if (!clientEmail.includes('@')) erros.push('Falta o client_email.');
  if (!privateKey.includes('PRIVATE KEY')) erros.push('Falta a chave privada (private_key).');
  if (projectIdEsperado && projectId && projectId !== projectIdEsperado) {
    erros.push(`É do projecto ${projectId}, e o google-services.json é do ${projectIdEsperado}: os dois têm de ser do mesmo projecto.`);
  }
  return { ok: erros.length === 0, erros, projectId, clientEmail };
}

/** O que a resposta do FCM a um envio de ensaio (validate_only, com um token falso) diz sobre o projecto. */
export function lerEnsaioDoFcm(status, corpo) {
  const texto = typeof corpo === 'string' ? corpo : JSON.stringify(corpo ?? {});
  if (status === 200) return { ok: true, mensagem: 'O FCM aceitou o envio de ensaio.' };
  // com a API ligada, um token falso é recusado como argumento inválido: a chave e o projecto estão certos
  if (status === 400 && /INVALID_ARGUMENT|not a valid FCM registration token|registration token/i.test(texto)) {
    return { ok: true, mensagem: 'A API do Firebase Cloud Messaging está ligada e a chave serve.' };
  }
  if (status === 403 && /SERVICE_DISABLED|has not been used|is disabled/i.test(texto)) {
    return { ok: false, mensagem: 'A API «Firebase Cloud Messaging API (V1)» está desligada neste projecto: ligue-a na Google Cloud (APIs e serviços).' };
  }
  if (status === 403 || status === 401) return { ok: false, mensagem: 'A conta de serviço não pode enviar notificações neste projecto (sem permissão).' };
  return { ok: false, mensagem: `Resposta inesperada do FCM (${status}).` };
}
