// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * «Não sou um robô» (Cloudflare Turnstile) nas entradas que vão direitas ao Supabase Auth: entrar com a palavra-passe,
 * criar conta e pedir o link de recuperação (análise crítica de 30/11).
 *
 * Os formulários da Edge Function (checkout, contacto…) já tinham o Turnstile, mas a entrada e o registo falam com o
 * Auth directamente (`/auth/v1/token`, `/signup`, `/recover`), e aí não havia nada: um programa podia testar senhas
 * da equipa à vontade, só travado pelo limite por IP. O Supabase verifica o token quando o captcha está ligado no Auth
 * (Authentication → Bot and Abuse Protection, com a chave secreta do mesmo widget). Enquanto não estiver, o token vai
 * e o Auth ignora-o: este módulo pode chegar primeiro ao site, e o captcha liga-se depois (docs/AUTENTICACAO_E_EMAILS.md).
 *
 * Sem `turnstile_site_key` no /settings (o Turnstile desligado na loja) não se descarrega nada e o token vem vazio.
 * O widget fica num cantinho fixo do ecrã, invisível para quase toda a gente (modo «interaction-only»); só quando o
 * Cloudflare desconfia aparece a caixa para um clique. Cada token serve uma vez: pede-se um por entrada.
 */
import { APP_API_URL } from '@/lib/supabaseClient';
import { loadTurnstile } from '@/components/TurnstileWidget';

/** Quanto tempo a chave pública fica em memória (o /settings muda raramente). */
const CHAVE_VALE_MS = 5 * 60 * 1000;
/** Sem token ao fim disto, segue sem ele: o Auth decide (com o captcha ligado, recusa e a mensagem diz porquê). */
const ESPERA_MAXIMA_MS = 25_000;

let chave = { valor: null, ate: 0, pedido: null };

/** A chave pública do Turnstile (`turnstile_site_key` do /settings), ou '' sem ela. Nunca lança. */
export async function chavePublicaTurnstile() {
  if (chave.valor !== null && Date.now() < chave.ate) return chave.valor;
  if (!chave.pedido) {
    // dentro do `then`: sem `fetch` (testes, navegadores muito antigos) também cai no `catch`
    chave.pedido = Promise.resolve()
      .then(() => fetch(`${APP_API_URL}/settings`))
      .then((r) => (r?.ok ? r.json() : {}))
      .then((s) => String(s?.turnstile_site_key || '').trim())
      .catch(() => '')
      .then((valor) => {
        chave = { valor, ate: Date.now() + CHAVE_VALE_MS, pedido: null };
        return valor;
      });
  }
  return chave.pedido;
}

/** Para os testes: esquece a chave guardada. */
export function esquecerChaveTurnstile() {
  chave = { valor: null, ate: 0, pedido: null };
}

function caixaFlutuante() {
  const caixa = document.createElement('div');
  caixa.setAttribute('data-captcha-entrada', '');
  caixa.setAttribute('role', 'dialog');
  caixa.setAttribute('aria-label', 'Confirmar que não é um robô');
  // fora do caminho, por cima de tudo; vazia (e sem fundo) enquanto o Cloudflare não pede nada
  Object.assign(caixa.style, {
    position: 'fixed', left: '50%', bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))', transform: 'translateX(-50%)',
    zIndex: '2147483000', maxWidth: 'calc(100vw - 32px)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px',
  });
  const texto = document.createElement('p');
  texto.textContent = 'Confirme que não é um robô para continuar.';
  Object.assign(texto.style, { display: 'none', margin: '0', padding: '6px 10px', borderRadius: '8px', background: '#ffffff', color: '#1b2430', font: '600 13px/1.3 system-ui, sans-serif', boxShadow: '0 2px 10px rgba(0,0,0,.18)' });
  const widget = document.createElement('div');
  caixa.append(texto, widget);
  document.body.appendChild(caixa);
  return { caixa, texto, widget };
}

/**
 * Um token do Turnstile para uma entrada (`acao`: «entrar», «registo», «recuperar»…), ou '' quando a loja não tem o
 * Turnstile, o script não carrega (rede, bloqueador) ou ninguém responde a tempo. Nunca lança.
 */
export async function tokenHumano(acao = 'entrar') {
  if (typeof window === 'undefined' || typeof document === 'undefined') return '';
  const siteKey = await chavePublicaTurnstile();
  if (!siteKey) return '';
  let turnstile;
  try {
    turnstile = await loadTurnstile();
  } catch {
    return '';
  }
  return new Promise((resolve) => {
    const { caixa, texto, widget } = caixaFlutuante();
    let id = null;
    let feito = false;
    let relogio = null;
    const acabar = (token) => {
      if (feito) return;
      feito = true;
      if (relogio) clearTimeout(relogio);
      try {
        if (id != null) turnstile.remove(id);
      } catch {
        // o widget já não existe
      }
      caixa.remove();
      resolve(token || '');
    };
    relogio = setTimeout(() => acabar(''), ESPERA_MAXIMA_MS);
    try {
      id = turnstile.render(widget, {
        sitekey: siteKey,
        action: String(acao).replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'entrar',
        appearance: 'interaction-only',
        callback: (token) => acabar(token),
        'error-callback': () => acabar(''),
        'expired-callback': () => acabar(''),
        // o Cloudflare desconfiou e mostra a caixa: o texto diz o que fazer
        'before-interactive-callback': () => {
          texto.style.display = 'block';
        },
      });
    } catch {
      acabar('');
    }
  });
}

/** As opções do pedido ao Auth com o token, quando há um (`{ captchaToken }`), ou nada. */
export async function opcoesComCaptcha(acao, extra = {}) {
  const captchaToken = await tokenHumano(acao);
  return captchaToken ? { ...extra, captchaToken } : extra;
}

/** A resposta do Auth quando o captcha está ligado e o token faltou, expirou ou não passou. */
export function erroDeCaptcha(error) {
  const texto = `${error?.code || ''} ${error?.message || ''}`.toLowerCase();
  return texto.includes('captcha');
}
