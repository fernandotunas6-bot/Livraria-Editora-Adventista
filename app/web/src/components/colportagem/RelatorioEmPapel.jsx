// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Printer, Timer, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { reportPhotoUrls, setReportPhotos, uploadReportPhoto } from '@/lib/colporteurApi';
import { duracao, somaDasSessoes } from '@/lib/colporteurMissoes';
import { folhaSemanalHtml, lerQrDaFolha, openPrint } from '@/lib/colporteurPrint';
import { weekLabel } from '@/lib/colporteurReports';

/** Lê o QR da folha numa fotografia, onde o telemóvel o sabe ler (BarcodeDetector); senão, null. */
export async function lerQrDaFotografia(ficheiro) {
  try {
    if (typeof window === 'undefined' || !('BarcodeDetector' in window) || typeof createImageBitmap !== 'function') return null;
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    const imagem = await createImageBitmap(ficheiro);
    const encontrados = await detector.detect(imagem);
    for (const c of encontrados || []) {
      const lido = lerQrDaFolha(c.rawValue);
      if (lido) return lido;
    }
  } catch {
    // sem leitor de QR neste telemóvel: fica a semana escolhida
  }
  return null;
}

/**
 * O relatório em papel e o que se contou na aplicação, por cima do formulário da semana: imprimir a folha em branco
 * (com o QR desta semana), fotografá-la (a fotografia fica com o relatório; o QR leva-a à semana certa) e passar para
 * o relatório as horas e os números contados em «Trabalho».
 */
export default function RelatorioEmPapel({ me, semana, report, locked, semanas = [], sessoes = [], onUsarContado, onMudarSemana, onFotos }) {
  const { toast } = useToast();
  const input = useRef(null);
  const [aCarregar, setACarregar] = useState(false);
  const [urls, setUrls] = useState([]);
  const fotos = report?.fotos || [];
  const chave = fotos.join('|');
  useEffect(() => {
    let vivo = true;
    if (!fotos.length) { setUrls([]); return undefined; }
    reportPhotoUrls(fotos).then((u) => { if (vivo) setUrls(u); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave já diz as fotografias
  }, [chave]);

  const contado = somaDasSessoes(sessoes, semana);

  const fotografar = async (ficheiro) => {
    if (!ficheiro) return;
    setACarregar(true);
    try {
      let alvo = semana;
      const lido = await lerQrDaFotografia(ficheiro);
      if (lido) {
        if (me.code && lido.code !== me.code) throw new Error(`Esta folha é do colportor ${lido.code}, não sua.`);
        if (lido.semana !== semana && semanas.includes(lido.semana)) {
          alvo = lido.semana;
          onMudarSemana?.(alvo);
          toast({ title: `A folha é da semana de ${weekLabel(alvo)}.` });
        }
      }
      const atuais = alvo === semana ? fotos : [];
      if (atuais.length >= 6) throw new Error('No máximo 6 fotografias por relatório.');
      const caminho = await uploadReportPhoto(me.id, ficheiro);
      await setReportPhotos(alvo, [...atuais, caminho]);
      toast({ title: 'Fotografia junta ao relatório.', description: 'Confira os números no formulário antes de enviar.' });
      await onFotos?.();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível juntar a fotografia', description: err.message });
    } finally {
      setACarregar(false);
      if (input.current) input.current.value = '';
    }
  };

  const retirar = async (caminho) => {
    try {
      await setReportPhotos(semana, fotos.filter((f) => f !== caminho));
      await onFotos?.();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível retirar', description: err.message });
    }
  };

  const imprimir = () => {
    if (!openPrint(folhaSemanalHtml({ colporteur: me, semana, info: { igreja: me.church_name || '' } }))) {
      toast({ variant: 'destructive', title: 'O browser bloqueou a janela de impressão.' });
    }
  };

  return (
    <div className="mb-5 space-y-3">
      {contado.sessoes > 0 && !locked && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
          <span className="flex items-start gap-2">
            <Timer className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>Contou {duracao(contado.minutos)} nesta semana ({contado.sessoes} {contado.sessoes === 1 ? 'sessão' : 'sessões'}): {contado.visits} visitas, {contado.prayers} orações, {contado.free_literature} de literatura, {contado.bible_studies} estudos, {contado.interests} interessados.</span>
          </span>
          <Button size="sm" onClick={() => onUsarContado?.(contado)}>Usar o que contei</Button>
        </div>
      )}
      <div className="rounded-xl border border-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm"><span className="font-medium">Relatório em papel?</span> <span className="text-muted-foreground">Imprima a folha, escreva à mão e fotografe-a.</span></p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={imprimir}><Printer className="mr-1.5 h-4 w-4" />Folha em branco</Button>
            <Button size="sm" disabled={locked || aCarregar} onClick={() => input.current?.click()}>
              {aCarregar ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Camera className="mr-1.5 h-4 w-4" />}Fotografar a folha
            </Button>
            <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => fotografar(e.target.files?.[0])} aria-label="Fotografia da folha do relatório" />
          </div>
        </div>
        {fotos.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {fotos.map((f, i) => (
              <div key={f} className="relative">
                {urls[i]
                  ? <a href={urls[i]} target="_blank" rel="noopener noreferrer"><img src={urls[i]} alt={`Folha do relatório, fotografia ${i + 1}`} className="h-28 w-20 rounded-md border border-border object-cover" /></a>
                  : <span className="grid h-28 w-20 place-items-center rounded-md border border-border text-xs text-muted-foreground">…</span>}
                {!locked && (
                  <Button type="button" size="icon" variant="secondary" className="absolute -right-2 -top-2 h-7 w-7 rounded-full" aria-label={`Retirar a fotografia ${i + 1}`} onClick={() => retirar(f)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
