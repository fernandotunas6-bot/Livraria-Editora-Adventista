#!/usr/bin/env node
// Liga as notificações da app Android (Firebase Cloud Messaging) com os dois ficheiros que o Firebase dá (docs/APPS.md,
// passo «Firebase»). Sem eles, a oferta de uma entrega só chega ao colportor com a app aberta (no sino e na janela) ou
// por WhatsApp.
//
//   node scripts/firebase/ligar-notificacoes.mjs <google-services.json> <chave-da-conta-de-servico.json>
//       → confere os dois ficheiros e a chave na própria Google, com um envio de ensaio que não chega a nenhum
//         telemóvel (validate_only). Não muda nada.
//   node scripts/firebase/ligar-notificacoes.mjs <google-services.json> <chave-da-conta-de-servico.json> --aplicar
//       → confere e põe os dois segredos, cada um no seu sítio:
//         GOOGLE_SERVICES_JSON no GitHub (o build do APK põe-no na app) e FCM_SERVICE_ACCOUNT nas Edge Functions do
//         Supabase (o servidor manda as notificações com ele).
//
// Os valores nunca aparecem no ecrã nem nos argumentos dos comandos: o gh lê o ficheiro pela entrada, e o Supabase
// recebe-o pela API de gestão, com o token do CLI (~/.supabase/access-token) ou SUPABASE_ACCESS_TOKEN.
// Depois: «App Android» → Run workflow, para um APK novo já com as notificações (o site passa a dá-lo a descarregar).
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createSign } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { lerEnsaioDoFcm, validarContaDeServico, validarGoogleServices } from './validar.mjs';

const REF = process.env.SUPABASE_PROJECT_REF || 'bggqkjjqbjhbjsckzopj';
const REPO = process.env.GITHUB_REPO || 'fernandotunas6-bot/Livraria-Editora-Adventista';

const args = process.argv.slice(2);
const aplicar = args.includes('--aplicar');
const [fGs, fConta] = args.filter((a) => !a.startsWith('--'));
if (!fGs || !fConta) {
  console.error('Uso: node scripts/firebase/ligar-notificacoes.mjs <google-services.json> <chave-da-conta-de-servico.json> [--aplicar]');
  process.exit(2);
}
const sair = (msg) => { console.error(`✘ ${msg}`); process.exit(1); };
const ler = (f) => { try { return readFileSync(f, 'utf8'); } catch (e) { return sair(`Não consegui ler ${f}: ${e.message}`); } };

// 1. os ficheiros
const textoGs = ler(fGs);
const textoConta = ler(fConta);
const gs = validarGoogleServices(textoGs);
const conta = validarContaDeServico(textoConta, gs.projectId);
for (const e of [...gs.erros, ...conta.erros]) console.error(`✘ ${e}`);
if (!gs.ok || !conta.ok) process.exit(1);
console.log(`✔ google-services.json: projecto ${gs.projectId}, app ${gs.appId || '(sem id)'}`);
console.log(`✔ conta de serviço do mesmo projecto (${conta.clientEmail})`);

// 2. a chave na própria Google: um token de acesso, e um envio de ensaio que não chega a nenhum telemóvel
const b64url = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const c = JSON.parse(textoConta);
const agora = Math.floor(Date.now() / 1000);
const cabeca = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
const pedido = b64url(JSON.stringify({
  iss: c.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token',
  iat: agora, exp: agora + 600,
}));
let assinatura;
try {
  assinatura = b64url(createSign('RSA-SHA256').update(`${cabeca}.${pedido}`).sign(String(c.private_key).replace(/\\n/g, '\n')));
} catch {
  sair('A chave privada não se consegue ler: gere de novo a chave da conta de serviço.');
}
const rt = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${cabeca}.${pedido}.${assinatura}` }),
});
const token = rt.ok ? (await rt.json()).access_token : '';
if (!token) sair(`A Google recusou a chave da conta de serviço (${rt.status}): foi apagada ou é de outro projecto? Gere uma nova.`);
console.log('✔ a Google aceita a chave da conta de serviço');
const rf = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(conta.projectId)}/messages:send`, {
  method: 'POST',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify({ validate_only: true, message: { token: 'ensaio-sem-telemovel', notification: { title: 'Ensaio', body: 'Ensaio' } } }),
});
const ensaio = lerEnsaioDoFcm(rf.status, await rf.text());
if (!ensaio.ok) sair(ensaio.mensagem);
console.log(`✔ ${ensaio.mensagem}`);

if (!aplicar) {
  console.log('\nTudo certo. Nada foi mudado: corra outra vez com --aplicar para pôr os dois segredos.');
  process.exit(0);
}

// 3. os segredos, cada um no seu sítio
const gh = spawnSync('gh', ['secret', 'set', 'GOOGLE_SERVICES_JSON', '--repo', REPO], { input: textoGs, encoding: 'utf8' });
if (gh.status !== 0) sair(`O GitHub recusou o segredo GOOGLE_SERVICES_JSON: ${(gh.stderr || '').trim()}`);
console.log('✔ GOOGLE_SERVICES_JSON gravado no GitHub');

let tokenSupabase = process.env.SUPABASE_ACCESS_TOKEN || '';
if (!tokenSupabase) {
  try { tokenSupabase = readFileSync(join(homedir(), '.supabase/access-token'), 'utf8').trim(); } catch { /* sem o CLI */ }
}
if (!tokenSupabase) sair('Falta o token do Supabase: SUPABASE_ACCESS_TOKEN ou «supabase login».');
const api = `https://api.supabase.com/v1/projects/${REF}/secrets`;
const rs = await fetch(api, {
  method: 'POST',
  headers: { authorization: `Bearer ${tokenSupabase}`, 'content-type': 'application/json' },
  body: JSON.stringify([{ name: 'FCM_SERVICE_ACCOUNT', value: textoConta }]),
});
if (!rs.ok) sair(`O Supabase recusou o segredo FCM_SERVICE_ACCOUNT (${rs.status}).`);
const nomes = (await (await fetch(api, { headers: { authorization: `Bearer ${tokenSupabase}` } })).json()).map((s) => s.name);
if (!nomes.includes('FCM_SERVICE_ACCOUNT')) sair('O Supabase não mostra o FCM_SERVICE_ACCOUNT depois de o gravar.');
console.log('✔ FCM_SERVICE_ACCOUNT gravado nas Edge Functions do Supabase');

console.log(`
Feito. Falta um APK novo, já com as notificações:
  gh workflow run android.yml --ref main --repo ${REPO}
O site passa a dá-lo a descarregar; quem já tem a app instala-o por cima (a app avisa). Depois, no telemóvel:
Perfil → Notificações → ligar.`);
