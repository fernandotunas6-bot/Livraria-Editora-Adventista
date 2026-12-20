// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Cloudflare Turnstile nos formulários públicos que gravam (checkout, contacto, candidatura a
 * colportor, newsletter). O servidor só o exige quando a loja tem as duas chaves configuradas
 * (supabase/functions/app/turnstile.ts); o /settings publica então `turnstile_site_key`, e só aí este
 * componente carrega alguma coisa. Sem a chave, não desenha nada nem descarrega o script.
 *
 * Modo «interaction-only»: para quase toda a gente não aparece nada; o Cloudflare só pede um clique
 * quando desconfia. Os tokens servem uma vez e expiram em 5 minutos: depois de cada envio, `reset()`.
 */
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let loading = null;

export function loadTurnstile() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Sem janela.'));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile indisponível.')));
      script.onerror = () => {
        loading = null;
        reject(new Error('Turnstile indisponível.'));
      };
      document.head.appendChild(script);
    });
  }
  return loading;
}

/** Quanto se espera pelo token quando a pessoa já carregou em enviar (o Cloudflare costuma levar 1 a 5 s). */
export const ESPERA_TOKEN_MS = 20000;

/**
 * O token do formulário e o pedido de um novo (depois de cada envio).
 *
 * `aguardar()` dá o token de agora ou, sem ele, o primeiro que chegar (até `ESPERA_TOKEN_MS`; '' se não chegar). Os
 * formulários esperam por ele com o botão já trancado e enviam sozinhos quando chega. Antes, quem carregava em enviar
 * nos primeiros segundos via «Um momento…» em vermelho, e o aviso ficava lá mesmo depois de o token chegar: parecia
 * encravado, e ninguém sabia que tinha de carregar outra vez (o dono, 1/12, na candidatura a colportor).
 * `ultimoErro()` dá o código do Cloudflare da última falha (para a mensagem e para quem tiver de o resolver).
 */
export function useTurnstileToken() {
  const [token, setTokenState] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const atual = useRef('');
  const erro = useRef('');
  const espera = useRef([]);
  const setToken = useCallback((t) => {
    atual.current = t || '';
    setTokenState(t || '');
    if (t) {
      erro.current = '';
      espera.current.splice(0).forEach((resolver) => resolver(t));
    }
  }, []);
  const setErro = useCallback((codigo) => {
    erro.current = String(codigo || 'desconhecido');
  }, []);
  const reset = useCallback(() => {
    atual.current = '';
    setTokenState('');
    setResetKey((k) => k + 1);
  }, []);
  const aguardar = useCallback((maxMs = ESPERA_TOKEN_MS) => {
    if (atual.current) return Promise.resolve(atual.current);
    return new Promise((resolve) => {
      const resolver = (t) => {
        clearTimeout(relogio);
        resolve(t);
      };
      const relogio = setTimeout(() => {
        espera.current = espera.current.filter((x) => x !== resolver);
        resolve('');
      }, maxMs);
      espera.current.push(resolver);
    });
  }, []);
  const ultimoErro = useCallback(() => erro.current, []);
  return { token, setToken, setErro, resetKey, reset, aguardar, ultimoErro };
}

/** A frase enquanto se espera pelo token (o Cloudflare está a confirmar, ou pede um clique). */
export const TURNSTILE_WAIT = 'Um momento: estamos a confirmar que não é um robô. Se aparecer uma caixa, carregue nela.';

/** A frase quando o token não chegou, com o código do Cloudflare se houver. */
export function mensagemSemToken(codigo = '') {
  return `Não conseguimos confirmar que não é um robô${codigo ? ` (código ${codigo})` : ''}. Se apareceu uma caixa por cima do botão, `
    + 'carregue nela e envie outra vez; se não, recarregue a página e tente de novo.';
}

export default function TurnstileWidget({ siteKey, onToken, onErro, resetKey = 0, action = '', className = '' }) {
  const box = useRef(null);
  const widget = useRef(null);
  const tokenCallback = useRef(onToken);
  tokenCallback.current = onToken;
  const erroCallback = useRef(onErro);
  erroCallback.current = onErro;

  useEffect(() => {
    if (!siteKey || !box.current) return undefined;
    let cancelled = false;
    loadTurnstile().then((turnstile) => {
      if (cancelled || !box.current) return;
      widget.current = turnstile.render(box.current, {
        sitekey: siteKey,
        ...(action ? { action } : {}),
        appearance: 'interaction-only',
        callback: (token) => tokenCallback.current?.(token || ''),
        'expired-callback': () => tokenCallback.current?.(''),
        'error-callback': (codigo) => {
          tokenCallback.current?.('');
          erroCallback.current?.(codigo);
        },
        'unsupported-callback': () => erroCallback.current?.('navegador sem suporte'),
      });
    }).catch(() => {
      // Sem o script (rede, bloqueador): o servidor recusa sem token e o formulário diz porquê.
    });
    return () => {
      cancelled = true;
      try {
        if (widget.current != null) window.turnstile?.remove(widget.current);
      } catch {
        // o widget já não existe
      }
      widget.current = null;
    };
  }, [siteKey, action]);

  useEffect(() => {
    if (!resetKey || widget.current == null) return;
    try {
      window.turnstile?.reset(widget.current);
    } catch {
      // o widget já não existe
    }
  }, [resetKey]);

  if (!siteKey) return null;
  return <div ref={box} className={className} data-testid="turnstile" />;
}
