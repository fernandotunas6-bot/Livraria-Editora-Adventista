// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useRef, useState } from 'react';
import { Image as Imagem, Loader2, Upload } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import IconePdf from '@/components/biblioteca/IconePdf';
import { enviarComprovativo, reportPaymentReference } from '@/api/PlatformApi';
import { ACEITES, ehPdf, prepararComprovativo, problemaDoComprovativo, tamanho } from '@/lib/comprovativo';
import { cn } from '@/lib/utils';

/** O que se escolheu, antes de enviar: a miniatura da fotografia ou o ícone do PDF. */
function Miniatura({ ficheiro }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (ehPdf(ficheiro) || typeof URL.createObjectURL !== 'function') return undefined;
    const novo = URL.createObjectURL(ficheiro);
    setUrl(novo);
    return () => { URL.revokeObjectURL(novo); setUrl(''); };
  }, [ficheiro]);
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white">
      {ehPdf(ficheiro) ? <IconePdf className="h-8" />
        : url ? <img src={url} alt="" className="h-full w-full object-cover" onError={() => setUrl('')} />
          : <Imagem className="h-5 w-5 text-slate-500" aria-hidden="true" />}
    </span>
  );
}

/**
 * O comprovativo do pagamento, em fotografia ou PDF, com o número da operação se o cliente o quiser escrever. Com
 * `obrigatorio` (transferência) não se envia sem ficheiro; sem ele (Multicaixa Express) chega a referência.
 */
export default function EnviarComprovativo({ orderNumber, email = '', phone = '', obrigatorio = true, onEnviado }) {
  const entrada = useRef(null);
  const [ficheiro, setFicheiro] = useState(null);
  const [referencia, setReferencia] = useState('');
  const [porCima, setPorCima] = useState(false);
  const [aEnviar, setAEnviar] = useState(false);
  const [erro, setErro] = useState('');

  const escolher = (novo) => {
    if (!novo) return;
    const problema = problemaDoComprovativo(novo);
    setErro(problema);
    if (!problema) setFicheiro(novo);
  };

  const enviar = async (e) => {
    e.preventDefault();
    setErro('');
    const ref = referencia.trim();
    if (!ficheiro && obrigatorio) { setErro('Escolha a fotografia ou o PDF do comprovativo.'); return; }
    if (!ficheiro && ref.length < 4) { setErro('Indique a referência do pagamento (pelo menos 4 caracteres) ou escolha o comprovativo.'); return; }
    setAEnviar(true);
    try {
      if (ficheiro) {
        const pronto = await prepararComprovativo(ficheiro);
        await enviarComprovativo({ orderNumber, email, phone, reference: ref, file: pronto.ficheiro, name: pronto.nome });
      } else {
        await reportPaymentReference({ orderNumber, email, phone, reference: ref });
      }
      onEnviado?.(ficheiro ? 'comprovativo' : 'referencia');
    } catch (err) {
      setErro(err.message);
    } finally {
      setAEnviar(false);
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-3" aria-label={obrigatorio ? 'Enviar o comprovativo' : 'Indicar o pagamento'}>
      <input
        ref={entrada} id="comprovativo" type="file" accept={ACEITES} className="sr-only" tabIndex={-1} aria-label="Fotografia ou PDF do comprovativo"
        onChange={(e) => { escolher(e.target.files?.[0]); e.target.value = ''; }}
      />
      {ficheiro ? (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-background p-2.5">
          <Miniatura ficheiro={ficheiro} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">{ficheiro.name || 'Comprovativo'}</p>
            <p className="text-xs text-muted-foreground">{ehPdf(ficheiro) ? 'PDF' : 'Fotografia'} · {tamanho(ficheiro.size)}</p>
          </div>
          <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" disabled={aEnviar} onClick={() => entrada.current?.click()}>Trocar</Button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => entrada.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setPorCima(true); }}
          onDragLeave={() => setPorCima(false)}
          onDrop={(e) => { e.preventDefault(); setPorCima(false); escolher(e.dataTransfer?.files?.[0]); }}
          className={cn('flex w-full items-center gap-3 rounded-lg border border-dashed border-primary/50 bg-background p-3 text-left transition-colors hover:bg-primary/5', porCima && 'bg-primary/10')}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Upload className="h-5 w-5" aria-hidden="true" /></span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-foreground">{obrigatorio ? 'Escolher o comprovativo' : 'Juntar o comprovativo'}</span>
            <span className="block text-xs text-muted-foreground">Fotografia ou PDF do banco, até 5 MB</span>
          </span>
        </button>
      )}

      {(ficheiro || !obrigatorio) && (
        <div className="space-y-1.5">
          <Label htmlFor="referencia-pagamento">{obrigatorio ? 'N.º da transferência (opcional)' : 'Referência do pagamento'}</Label>
          <Input
            id="referencia-pagamento" autoComplete="off" maxLength={120} value={referencia} onChange={(e) => setReferencia(e.target.value)}
            aria-describedby={erro ? 'comprovativo-erro' : undefined}
          />
        </div>
      )}
      {erro && <p id="comprovativo-erro" role="alert" className="text-sm text-destructive">{erro}</p>}
      {(ficheiro || !obrigatorio) && (
        <Button type="submit" disabled={aEnviar} className="h-11 w-full sm:h-10 sm:w-auto">
          {aEnviar && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {aEnviar ? 'A enviar…' : ficheiro ? 'Enviar comprovativo' : 'Enviar referência'}
        </Button>
      )}
    </form>
  );
}
