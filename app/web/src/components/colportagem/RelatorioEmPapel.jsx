// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Printer, ScanText, Timer, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { reportPhotoUrls, setReportPhotos, uploadReportPhoto } from '@/lib/colporteurApi';
import { duracao, somaDasSessoes } from '@/lib/colporteurMissoes';
import { folhaSemanalHtml, lerQrDaFolha, openPrint } from '@/lib/colporteurPrint';
import { weekLabel } from '@/lib/colporteurReports';
import { CAMPOS_DA_FOLHA, juntarAoFormulario, lerFolha } from '@/lib/leituraDaFolha';

const ROTULO = Object.fromEntries(CAMPOS_DA_FOLHA.map((d) => [d.campo, d.rotulo]));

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
export default function RelatorioEmPapel({
  me, semana, report, locked, semanas = [], sessoes = [], form = null, onFormulario, onUsarContado, onMudarSemana, onFotos,
}) {
  const { toast } = useToast();
  const input = useRef(null);
  const [aCarregar, setACarregar] = useState(false);
  const [urls, setUrls] = useState([]);
  // O que a leitura automática viu na última folha (só na aplicação Android): { semana, valores, porLer, preenchidos, diferentes }.
  const [leitura, setLeitura] = useState(null);
  // o formulário e a semana de agora (o envio demora: entretanto o colportor pode ter escrito ou mudado de semana)
  const agora = useRef({ form, semana, onFormulario });
  agora.current = { form, semana, onFormulario };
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
    // A leitura dos números corre ao mesmo tempo que o envio da fotografia; sem leitor (o site, o iPhone), dá null.
    const aLer = lerFolha(ficheiro);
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
      await onFotos?.();
      const numeros = await aLer;
      if (numeros?.lidos > 0) {
        // Na semana que está aberta, os campos vazios ficam já com o que se leu; noutra (o QR mudou a semana), espera
        // pelo botão, que usa o formulário dessa semana.
        const { form: atual, semana: aberta, onFormulario: mudar } = agora.current;
        const aplicar = alvo === aberta && !locked && atual && mudar;
        const junto = aplicar ? juntarAoFormulario(atual, numeros.valores) : { preenchidos: [], diferentes: [] };
        if (aplicar && junto.preenchidos.length) mudar(junto.form);
        setLeitura({ semana: alvo, ...numeros, ...junto, aplicado: !!aplicar });
        toast({
          title: `Fotografia junta. Leram-se ${numeros.lidos} ${numeros.lidos === 1 ? 'número' : 'números'} na folha.`,
          description: 'Confira-os no formulário antes de enviar: os algarismos à mão nem sempre saem certos.',
        });
      } else {
        toast({ title: 'Fotografia junta ao relatório.', description: 'Escreva os números da folha no formulário e confira antes de enviar.' });
      }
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
        {leitura && (
          <div className="mt-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm" role="status">
            <div className="flex items-start justify-between gap-2">
              <p className="flex items-start gap-2">
                <ScanText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  <span className="font-medium">Lido na folha{leitura.semana !== semana ? ` da semana de ${weekLabel(leitura.semana)}` : ''}:</span>{' '}
                  {Object.entries(leitura.valores).map(([k, v]) => `${ROTULO[k]} ${v}`).join(' · ')}
                  {leitura.porLer.length > 0 && <span className="block text-xs text-muted-foreground">Por ler: {leitura.porLer.join(', ')}.</span>}
                </span>
              </p>
              <Button type="button" size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label="Fechar o que se leu" onClick={() => setLeitura(null)}><X className="h-4 w-4" /></Button>
            </div>
            {leitura.diferentes.length > 0 && (
              <p className="mt-2 text-xs">
                No formulário já estava outro número: {leitura.diferentes.map((d) => `${ROTULO[d.campo]} ${d.antes} (na folha ${d.lido})`).join(' · ')}.
              </p>
            )}
            {!locked && form && onFormulario && leitura.semana === semana && (!leitura.aplicado || leitura.diferentes.length > 0) && (
              <Button size="sm" variant="outline" className="mt-2" onClick={() => {
                onFormulario({ ...form, ...Object.fromEntries(Object.entries(leitura.valores).map(([k, v]) => [k, String(v)])) });
                setLeitura({ ...leitura, aplicado: true, diferentes: [] });
              }}>Usar todos os números da folha</Button>
            )}
          </div>
        )}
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
