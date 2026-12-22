// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Download, ImageIcon, Loader2, Trash2 } from '@/icones';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { monogramColor } from '@/lib/communityStyle';
import { initials } from '@/lib/communityText';
import { useToast } from '@/hooks/use-toast';
import { fotografiaDaConversa, guardarNoTelemovel, nomeParaGuardar } from '@/lib/conversasNoTelemovel';
import { problemaDoFicheiro } from '@/lib/fotografia';
import { assinar } from '@/lib/fotografiasDasConversas';
import { cn } from '@/lib/utils';

/** Uma imagem das conversas: do telemóvel se já foi descarregada, senão da Internet (e fica guardada). `{ foto, erro }`. */
export function useFotografia(caminho) {
  const [estado, setEstado] = useState({ caminho: '', foto: null, erro: false });
  useEffect(() => {
    if (!caminho) return undefined;
    // A tipo passe de um colportor tem endereço próprio; as outras pedem-se ao balde privado.
    if (/^https?:/.test(caminho)) { setEstado({ caminho, foto: { url: caminho, blob: null, doTelemovel: false }, erro: false }); return undefined; }
    let vivo = true;
    fotografiaDaConversa(caminho, assinar)
      .then((foto) => { if (vivo) setEstado({ caminho, foto, erro: false }); })
      .catch(() => { if (vivo) setEstado({ caminho, foto: null, erro: true }); });
    return () => { vivo = false; };
  }, [caminho]);
  return estado.caminho === caminho ? estado : { foto: null, erro: false };
}

/** A imagem de uma mensagem. Toca-se para a ver em grande. */
export function FotografiaDaMensagem({ anexo, minha = false, onAbrir }) {
  const { foto, erro } = useFotografia(anexo.caminho);
  const proporcao = anexo.largura && anexo.altura ? `${anexo.largura} / ${anexo.altura}` : '4 / 3';
  return (
    <button type="button" onClick={() => foto && onAbrir?.(foto)} disabled={!foto}
      className={cn('mb-1 grid w-56 max-w-full place-items-center overflow-hidden rounded-xl', minha ? 'bg-primary-foreground/15' : 'bg-foreground/5')}
      style={{ aspectRatio: proporcao, maxHeight: '18rem' }} aria-label="Abrir a fotografia" data-fotografia>
      {foto ? <img src={foto.url} alt="Fotografia enviada na conversa" className="h-full w-full object-cover" loading="lazy" decoding="async" />
        : erro ? <span className="px-3 text-xs opacity-80">Fotografia indisponível sem Internet</span>
          : <Loader2 className="h-5 w-5 animate-spin opacity-70" />}
    </button>
  );
}

/** Uma fotografia em grande, com o botão para a guardar. `foto`: { url, blob, doTelemovel, created, retrato } ou null. */
export function VerFotografia({ foto, titulo = '', rotulo = 'Guardar no telemóvel', onFechar }) {
  const { toast } = useToast();
  const guardar = async () => {
    const r = await guardarNoTelemovel(foto, nomeParaGuardar(foto.created));
    if (r === 'descarregada') toast({ title: 'Fotografia guardada', description: 'Está nas transferências.' });
    if (r === 'sem-ficheiro') toast({ title: 'Não foi possível guardar', description: 'Esta versão da aplicação ainda não guarda ficheiros. Actualize-a, ou abra a conversa no navegador.', variant: 'destructive' });
  };
  return (
    <Dialog open={!!foto} onOpenChange={(o) => { if (!o) onFechar(); }}>
      <DialogContent className="max-w-3xl">
        <DialogTitle>Fotografia</DialogTitle>
        <DialogDescription>{foto?.retrato ? titulo : foto?.doTelemovel ? 'Guardada neste aparelho: abre mesmo sem Internet.' : 'Enviada na conversa.'}</DialogDescription>
        {foto && <img src={foto.url} alt="Fotografia enviada na conversa" className="max-h-[70vh] w-full rounded-lg object-contain" />}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onFechar}>Fechar</Button>
          {!foto?.retrato && <Button onClick={guardar}><Download className="h-4 w-4" />{rotulo}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** O ícone de uma conversa ou de uma pessoa: a fotografia; sem ela, o `icone` ou as iniciais do `nome`. */
export function Retrato({ foto = '', nome = '', chave = '', icone: Icone = null, className = 'h-9 w-9 text-xs' }) {
  const { foto: imagem } = useFotografia(foto);
  const [avariada, setAvariada] = useState('');
  const base = 'grid shrink-0 place-items-center overflow-hidden rounded-full';
  if (imagem && avariada !== foto) {
    return <span className={cn(base, 'bg-muted', className)} aria-hidden="true" data-retrato="foto"><img src={imagem.url} alt="" className="h-full w-full object-cover" onError={() => setAvariada(foto)} /></span>;
  }
  if (Icone) return <span className={cn(base, 'bg-primary/10 text-primary', className)} aria-hidden="true" data-retrato="icone"><Icone className="h-1/2 w-1/2" /></span>;
  return <span className={cn(base, 'font-semibold text-white', className)} style={{ backgroundColor: monogramColor(chave || nome) }} aria-hidden="true" data-retrato="iniciais">{initials(nome)}</span>;
}

/**
 * Pôr, trocar ou retirar a fotografia de um ícone: a minha, a da sala ou a de um grupo. `onMudar(ficheiro | null)` grava e
 * lança um erro escrito para quem o lê; fecha quando corre bem.
 */
export function MudarFotografia({ aberta, onFechar, titulo, texto, foto, nome, chave, icone, onMudar }) {
  const camara = useRef(null);
  const galeria = useRef(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  useEffect(() => { if (aberta) setErro(''); }, [aberta]);
  const mudar = async (ficheiro) => {
    const problema = ficheiro ? problemaDoFicheiro(ficheiro) : '';
    if (problema) { setErro(problema); return; }
    setOcupado(true);
    setErro('');
    try { await onMudar(ficheiro); onFechar(); } catch (e) { setErro(e?.message || 'Não foi possível. Tente outra vez.'); } finally { setOcupado(false); }
  };
  const escolher = (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) mudar(f); };
  return (
    <Dialog open={aberta} onOpenChange={(o) => { if (!o && !ocupado) onFechar(); }}>
      <DialogContent className="max-w-sm">
        <DialogTitle>{titulo}</DialogTitle>
        <DialogDescription>{texto}</DialogDescription>
        <div className="relative mx-auto my-1">
          <Retrato foto={foto} nome={nome} chave={chave} icone={icone} className="h-32 w-32 text-4xl" />
          {ocupado && <span className="absolute inset-0 grid place-items-center rounded-full bg-background/70" role="status" aria-label="A gravar a fotografia"><Loader2 className="h-7 w-7 animate-spin text-primary" aria-hidden="true" /></span>}
        </div>
        {erro && <p className="text-center text-sm text-destructive" role="alert">{erro}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" disabled={ocupado} onClick={() => camara.current?.click()}><Camera className="h-4 w-4" aria-hidden="true" />Tirar</Button>
          <Button type="button" disabled={ocupado} onClick={() => galeria.current?.click()}><ImageIcon className="h-4 w-4" aria-hidden="true" />Galeria</Button>
        </div>
        {foto && <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={ocupado} onClick={() => mudar(null)}><Trash2 className="h-4 w-4" aria-hidden="true" />Retirar a fotografia</Button>}
        <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden" aria-hidden="true" tabIndex={-1} onChange={escolher} data-retrato-camara />
        <input ref={galeria} type="file" accept="image/*" className="hidden" aria-hidden="true" tabIndex={-1} onChange={escolher} data-retrato-galeria />
      </DialogContent>
    </Dialog>
  );
}
