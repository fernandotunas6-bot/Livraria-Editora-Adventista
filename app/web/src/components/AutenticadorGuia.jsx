// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useState } from 'react';
import { Check, Copy, Download, ExternalLink, KeyRound, Plus, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** As páginas oficiais do Google Authenticator nas lojas de aplicações. */
export const GOOGLE_AUTHENTICATOR = {
  ios: 'https://apps.apple.com/app/google-authenticator/id388497605',
  android: 'https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2',
};

/** Só um endereço otpauth://totp/… abre a aplicação autenticadora (o que o Supabase devolve ao activar). */
export const otpauthValido = (uri) => /^otpauth:\/\/totp\/[^\s]+$/i.test(String(uri || ''));

/** A chave em grupos de 4, para se escrever à mão sem se perder («JBSW Y3DP EHPK 3PXP»). */
export const chaveEmGrupos = (chave) => String(chave || '').replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ');

/** As ligações para instalar o Google Authenticator (iPhone e Android). */
export function AppsAutenticadoras({ className = '' }) {
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      <Button asChild variant="outline" size="sm">
        <a href={GOOGLE_AUTHENTICATOR.ios} target="_blank" rel="noopener noreferrer">
          <Smartphone className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Google Authenticator para iPhone
          <ExternalLink className="ml-1.5 h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </a>
      </Button>
      <Button asChild variant="outline" size="sm">
        <a href={GOOGLE_AUTHENTICATOR.android} target="_blank" rel="noopener noreferrer">
          <Smartphone className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Google Authenticator para Android
          <ExternalLink className="ml-1.5 h-3.5 w-3.5 opacity-60" aria-hidden="true" />
        </a>
      </Button>
    </div>
  );
}

/** Um telemóvel desenhado, com o que se vê na aplicação nesse passo. */
function Telemovel({ children }) {
  return (
    <div className="mx-auto flex h-24 w-16 flex-col rounded-[1rem] border-2 border-foreground/70 bg-background p-1.5 shadow-sm" aria-hidden="true">
      <div className="mx-auto mb-1 h-1 w-5 rounded-full bg-foreground/30" />
      <div className="relative flex flex-1 flex-col items-center justify-center rounded-[0.55rem] bg-muted/60 text-primary">{children}</div>
    </div>
  );
}

/**
 * Um passo numerado: o desenho do telemóvel à esquerda (a partir do tamanho de tablet) e o que fazer à direita.
 * No telemóvel o desenho sai, para o QR e o código ficarem à vista.
 */
function Passo({ n, titulo, desenho, children }) {
  return (
    <li className="grid gap-3 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-5">
      <div className="hidden sm:block">
        <Telemovel>{desenho}</Telemovel>
      </div>
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-semibold">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{n}</span>
          {titulo}
        </p>
        <div className="mt-2 flex flex-col gap-3 text-sm text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}

/** A chave da activação, em grupos de 4, com o botão para a copiar. */
function ChaveParaCopiar({ chave }) {
  const [copiada, setCopiada] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(String(chave).replace(/\s+/g, ''));
      setCopiada(true);
      setTimeout(() => setCopiada(false), 2500);
    } catch {
      // sem acesso à área de transferência (navegador antigo, página sem foco): a chave continua à vista para escrever
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code data-chave className="rounded-md border bg-muted/50 px-2 py-1 font-mono text-sm tracking-wider text-foreground break-all">
        {chaveEmGrupos(chave)}
      </code>
      <Button type="button" variant="ghost" size="sm" onClick={copiar}>
        {copiada ? <Check className="mr-1.5 h-4 w-4" aria-hidden="true" /> : <Copy className="mr-1.5 h-4 w-4" aria-hidden="true" />}
        {copiada ? 'Copiada' : 'Copiar a chave'}
      </Button>
    </div>
  );
}

/**
 * A activação em três passos, com desenhos: instalar a aplicação, juntar a conta (o QR, a chave ou, no telemóvel, o
 * botão que abre a aplicação) e escrever o código. O terceiro passo recebe o campo e os botões em `children`.
 * - `uri`: o otpauth:// da activação (num telemóvel, abre a aplicação já com a conta, sem ler o QR);
 * - `qrCode`: a imagem do QR que o Supabase devolve; `secret`: a mesma chave, para escrever à mão.
 */
export function PassosAutenticador({ uri, qrCode, secret, children }) {
  return (
    <ol className="space-y-6" aria-label="Como activar a verificação em dois passos">
      <Passo n={1} titulo="Instale a aplicação no telemóvel" desenho={<Download className="h-6 w-6" />}>
        <p>O Google Authenticator é grátis. Também servem o Microsoft Authenticator e o 1Password.</p>
        <AppsAutenticadoras />
      </Passo>

      <Passo
        n={2}
        titulo="Junte a conta da Livraria à aplicação"
        desenho={(
          <>
            <span className="mb-3 h-1.5 w-7 rounded bg-foreground/15" />
            <span className="absolute bottom-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Plus className="h-3.5 w-3.5" />
            </span>
          </>
        )}
      >
        {otpauthValido(uri) && (
          // no telemóvel é o caminho mais curto (não se lê o QR com a câmara do próprio telemóvel), por isso vem primeiro;
          // no computador, o QR é que vem à frente, e este fica por baixo
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 sm:order-last">
            <p className="font-medium text-foreground">Está no telemóvel onde instalou a aplicação?</p>
            <p className="mt-0.5 text-xs">Toque aqui: a aplicação abre já com a conta. Depois volte a esta página para o passo 3.</p>
            <Button asChild size="sm" className="mt-2">
              <a href={uri}>
                <KeyRound className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Abrir na aplicação autenticadora
              </a>
            </Button>
          </div>
        )}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          {qrCode && (
            <img src={qrCode} alt="Código QR para a aplicação autenticadora" className="h-44 w-44 shrink-0 rounded-lg border bg-white p-2" />
          )}
          <div className="min-w-0 space-y-3">
            <p>Na aplicação, toque em <strong className="text-foreground">«+»</strong> e escolha <strong className="text-foreground">«Ler código QR»</strong>. Aponte a câmara ao quadrado.</p>
            {secret && (
              <div className="space-y-1.5">
                <p>Sem câmara? Escolha «Introduzir chave de configuração» e escreva esta chave:</p>
                <ChaveParaCopiar chave={secret} />
              </div>
            )}
          </div>
        </div>
      </Passo>

      <Passo
        n={3}
        titulo="Escreva o código que a aplicação mostra"
        desenho={(
          <>
            <KeyRound className="mb-1 h-4 w-4" />
            <span className="font-mono text-[10px] font-semibold tracking-wider text-foreground">123 456</span>
          </>
        )}
      >
        <p>São 6 algarismos, que mudam a cada 30 segundos.</p>
        {children}
      </Passo>
    </ol>
  );
}

export default PassosAutenticador;
