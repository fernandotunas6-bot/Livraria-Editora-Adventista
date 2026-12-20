// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useRef, useState } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { removeColporteurPhotoFile, uploadColporteurPhoto } from '@/lib/colporteurApi';
import { problemaDoFicheiro } from '@/lib/fotografia';

/** «AC» de «Ana Colportora». */
export function iniciais(nome) {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

/**
 * A fotografia tipo passe de um colportor (migração 20261130140000): a moldura 3:4, «Carregar» ou «Trocar», e
 * «Retirar» com confirmação. Na ficha do painel grava a equipa (`onGravar` → saveColporteur); na área do colportor
 * grava o próprio (`onGravar` → setMyPhoto). Depois de gravar a nova, a antiga sai do Storage.
 *
 * @param {object} p
 * @param {string} p.colporteurId
 * @param {string} p.nome
 * @param {string} p.photo  o endereço da fotografia, ou ''
 * @param {(url: string) => Promise<void>} p.onGravar
 * @param {React.ReactNode} [p.ajuda]
 */
export default function FotografiaColportor({ colporteurId, nome, photo, onGravar, ajuda }) {
  const entrada = useRef(null);
  const [aGravar, setAGravar] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState('');

  const gravar = async (fn) => {
    setErro('');
    setAGravar(true);
    try {
      await fn();
    } catch (e) {
      setErro(e?.message || 'Não foi possível gravar a fotografia. Tente outra vez.');
    } finally {
      setAGravar(false);
      setConfirmar(false);
    }
  };

  const aoEscolher = (e) => {
    const ficheiro = e.target.files?.[0];
    e.target.value = '';
    if (!ficheiro) return;
    const problema = problemaDoFicheiro(ficheiro);
    if (problema) {
      setErro(problema);
      return;
    }
    gravar(async () => {
      const url = await uploadColporteurPhoto(colporteurId, ficheiro);
      await onGravar(url);
      if (photo) await removeColporteurPhotoFile(photo);
    });
  };

  const retirar = () => gravar(async () => {
    await onGravar('');
    await removeColporteurPhotoFile(photo);
  });

  return (
    <div className="flex flex-wrap items-start gap-4" data-fotografia-colportor="">
      <div className="relative h-36 w-28 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
        {photo ? (
          <img src={photo} alt={`Fotografia de ${nome}`} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <span className="grid h-full w-full place-items-center text-2xl font-semibold text-muted-foreground" aria-label="Sem fotografia">
            {iniciais(nome)}
          </span>
        )}
        {aGravar && (
          <span className="absolute inset-0 grid place-items-center bg-background/70" aria-live="polite">
            <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
            <span className="sr-only">A gravar a fotografia…</span>
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1 basis-48 space-y-2">
        {ajuda && <div className="text-sm text-muted-foreground">{ajuda}</div>}
        {confirmar ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Retirar a fotografia?</span>
            <Button size="sm" variant="destructive" onClick={retirar} disabled={aGravar}>Sim, retirar</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmar(false)} disabled={aGravar}>Não</Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => entrada.current?.click()} disabled={aGravar}>
              <Camera className="mr-1.5 h-4 w-4" aria-hidden="true" />{photo ? 'Trocar a fotografia' : 'Carregar fotografia'}
            </Button>
            {photo && (
              <Button size="sm" variant="ghost" onClick={() => setConfirmar(true)} disabled={aGravar}>
                <Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" />Retirar
              </Button>
            )}
          </div>
        )}
        {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
        <input ref={entrada} type="file" accept="image/*" className="hidden" onChange={aoEscolher} data-entrada-fotografia="" />
      </div>
    </div>
  );
}
