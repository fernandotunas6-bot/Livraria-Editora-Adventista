// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { AndroidIcon } from '@/components/StoreIcons';
import { aparelhoDe } from '@/lib/appDownload';
import { eAppNativa } from '@/lib/nativeApp';

const FECHADO = 'livraria_convite_app_colportor';

/**
 * Na área do colportor, aberta no navegador de um Android: o convite para a app, que é só dos colportores e da equipa
 * (lib/appAndroid.js). O site já não a oferece ao público, por isso o colportor fica a saber dela aqui. Fecha-se de vez.
 */
export default function ConviteDaApp() {
  const [android] = useState(() => (
    !eAppNativa() && typeof navigator !== 'undefined' && aparelhoDe(navigator.userAgent || '', navigator.maxTouchPoints || 0) === 'android'
  ));
  const [fechado, setFechado] = useState(() => {
    try { return localStorage.getItem(FECHADO) === '1'; } catch { return false; }
  });
  if (!android || fechado) return null;
  const fechar = () => {
    setFechado(true);
    try { localStorage.setItem(FECHADO, '1'); } catch { /* sem armazenamento */ }
  };
  return (
    <div className="relative mb-4 flex items-center gap-3 rounded-2xl border bg-card p-3 pr-10 shadow-sm" data-convite-da-app>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><AndroidIcon className="h-6 w-6" /></span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold leading-tight">A app do colportor</p>
        <p className="mt-0.5 text-xs leading-snug text-muted-foreground">Conta o trabalho sem Internet e avisa das entregas perto de si.</p>
      </div>
      <Link to="/app" className="control-press shrink-0 rounded-lg border px-3 py-2 text-sm font-semibold text-primary hover:bg-muted">Descarregar</Link>
      <button type="button" onClick={fechar} aria-label="Fechar o convite da app" className="absolute right-2 top-2 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
