// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ExternalLink, Eye, EyeOff, Facebook, Loader2, MessageCircle, Send } from '@/icones';
import { BookPicker } from '@/components/community/PostComposer';
import { AdminViewNav, useSectionView } from '@/components/admin/shell/AdminViewNav';
import { AccoesDaSeccao, BotaoActualizar } from '@/components/admin/shell/FerramentasDoTopo';
import { AreaCarregando } from '@/components/ui/carregando';
import { Button } from '@/components/ui/button';
import { FilterChip } from '@/components/ui/filter-chip';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { relativeTime } from '@/lib/communityText';
import {
  listarComentarios, listarConversas, listarMensagens, listarPublicacoes, marcarConversa, prazoAberto, publicarLivro, responderConversa, tratarComentario,
} from '@/lib/casaPainel';
import { enderecoDoFacebook } from '@/lib/redes';
import { cn } from '@/lib/utils';

const CANAL = { whatsapp: { nome: 'WhatsApp', Icone: MessageCircle, tom: 'text-emerald-700' }, messenger: { nome: 'Messenger', Icone: Facebook, tom: 'text-primary' } };
const ESTADO = { assistente: 'O assistente responde', equipa: 'Com a equipa', fechada: 'Fechada' };
const AUTOR = { assistente: 'Assistente', equipa: 'Equipa' };
const SEM_LIGACAO = 'Quando o WhatsApp e a Página estiverem ligados em Integrações, o que lá escreverem aparece aqui.';

function useCarregar(ler) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState('');
  const recarregar = useCallback(() => ler().then((l) => { setLista(l); setErro(''); }).catch((e) => { setLista((x) => x || []); setErro(e.message); }), [ler]);
  useEffect(() => { recarregar(); }, [recarregar]);
  return { lista, erro, recarregar };
}

function Conversa({ c, onVoltar, onMudou }) {
  const { toast } = useToast();
  const [mensagens, setMensagens] = useState(null);
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const fim = useRef(null);
  const ler = useCallback(() => listarMensagens(c.id).then(setMensagens).catch(() => setMensagens((x) => x || [])), [c.id]);
  useEffect(() => { setMensagens(null); ler(); const t = setInterval(ler, 20_000); return () => clearInterval(t); }, [ler]);
  useEffect(() => { fim.current?.scrollIntoView({ block: 'nearest' }); }, [mensagens?.length]);
  const agir = async (fn, dito) => {
    setOcupado(true);
    try { await fn(); if (dito) toast({ title: dito }); await ler(); onMudou(); return true; }
    catch (e) { toast({ variant: 'destructive', title: 'Não foi possível', description: e.message }); return false; }
    finally { setOcupado(false); }
  };
  const aberto = prazoAberto(c.ultima_cliente);
  const canal = CANAL[c.canal];
  return (
    <div className="flex h-[70dvh] min-h-96 flex-col rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <Button size="icon" variant="ghost" className="h-9 w-9 lg:hidden" onClick={onVoltar} aria-label="Voltar às conversas"><ArrowLeft className="h-4 w-4" /></Button>
        <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-3rem)]"><p className="truncate font-semibold">{c.nome || c.contacto}</p><p className="text-xs text-muted-foreground">{canal.nome}{c.canal === 'whatsapp' ? ` · +${c.contacto}` : ''} · {ESTADO[c.estado]}</p></div>
        {c.estado === 'equipa' && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => agir(() => marcarConversa(c.id, 'assistente'), 'O assistente volta a responder')}>Devolver ao assistente</Button>}
        {c.estado === 'assistente' && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => agir(() => marcarConversa(c.id, 'equipa'), 'A conversa é da equipa')}>Ficar com a conversa</Button>}
        {c.estado !== 'fechada' && <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => agir(() => marcarConversa(c.id, 'fechada'), 'Conversa fechada')}>Fechar</Button>}
      </div>
      <ol className="flex-1 space-y-2 overflow-y-auto p-3" aria-label="Mensagens">
        {!mensagens ? <li><AreaCarregando /></li> : mensagens.map((m) => (
          <li key={m.id} className={cn('max-w-[85%] rounded-2xl px-3 py-2 text-sm', m.autor === 'cliente' ? 'bg-muted' : 'ml-auto bg-primary/10')}>
            {AUTOR[m.autor] && <p className="text-xs font-medium text-primary">{AUTOR[m.autor]}</p>}
            <p className="whitespace-pre-line break-words">{m.texto}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{relativeTime(m.criado)}{m.estado === 'falhou' && <span className="text-destructive"> · não seguiu{m.detalhe ? `: ${m.detalhe}` : ''}</span>}</p>
          </li>
        ))}
        <li ref={fim} />
      </ol>
      {aberto ? (
        <form className="flex items-end gap-2 border-t p-3" onSubmit={async (e) => { e.preventDefault(); if (await agir(() => responderConversa(c.id, texto.trim()))) setTexto(''); }}>
          <Textarea aria-label="Resposta" rows={2} maxLength={1900} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva a resposta" className="min-h-0 flex-1 resize-none" />
          <Button type="submit" disabled={ocupado || !texto.trim()}>{ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar</Button>
        </form>
      ) : <p className="border-t p-3 text-sm text-muted-foreground">Passaram mais de 24 horas desde a última mensagem. A Meta só deixa responder quando a pessoa voltar a escrever.</p>}
    </div>
  );
}

function Conversas() {
  const { lista, erro, recarregar } = useCarregar(listarConversas);
  const [id, setId] = useState('');
  useEffect(() => { const t = setInterval(recarregar, 30_000); return () => clearInterval(t); }, [recarregar]);
  const aberta = lista?.find((c) => c.id === id);
  if (!lista) return <AreaCarregando />;
  if (!lista.length) return <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{erro || SEM_LIGACAO}</p>;
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <ul className={cn('divide-y self-start overflow-hidden rounded-xl border bg-card', aberta && 'hidden lg:block')}>
        {lista.map((c) => {
          const { Icone, tom, nome } = CANAL[c.canal];
          return (
            <li key={c.id}>
              <button type="button" onClick={() => { setId(c.id); if (c.por_ler) marcarConversa(c.id).then(recarregar).catch(() => {}); }} aria-current={c.id === id ? 'true' : undefined} className="flex w-full items-center gap-3 p-3 text-left hover:bg-muted aria-[current=true]:bg-primary/5">
                <Icone className={`h-5 w-5 shrink-0 ${tom}`} aria-label={nome} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.nome || c.contacto}</span><span className="block text-xs text-muted-foreground">{ESTADO[c.estado]} · {relativeTime(c.ultima)}</span></span>
                {c.por_ler > 0 && c.estado === 'equipa' && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">{c.por_ler}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {aberta ? <Conversa key={aberta.id} c={aberta} onVoltar={() => setId('')} onMudou={recarregar} />
        : <p className="hidden place-items-center rounded-xl border border-dashed text-sm text-muted-foreground lg:grid lg:min-h-96">Escolha uma conversa.</p>}
    </div>
  );
}

const ESTADO_DO_COMENTARIO = { novo: 'Por ver', visto: 'Só no Facebook', aprovado: 'Também no site', oculto: 'Escondido no Facebook' };

function Comentario({ c, recarregar }) {
  const { toast } = useToast();
  const [resposta, setResposta] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const agir = async (accao, dito, texto) => {
    setOcupado(true);
    try { await tratarComentario(c.id, accao, texto); toast({ title: dito }); setResposta(null); await recarregar(); }
    catch (e) { toast({ variant: 'destructive', title: 'Não foi possível', description: e.message }); }
    finally { setOcupado(false); }
  };
  const endereco = enderecoDoFacebook(c.publicacao?.endereco);
  return (
    <li className="p-4">
      <p className="text-xs text-muted-foreground"><span className="text-sm font-semibold text-foreground">{c.autor || 'Alguém'}</span> · {relativeTime(c.criado)}{c.publicacao?.livro && ` · sobre «${c.publicacao.livro.title}»`} · {ESTADO_DO_COMENTARIO[c.estado]}</p>
      <p className="mt-1 whitespace-pre-line break-words text-sm">{c.texto}</p>
      {c.resposta && <p className="mt-2 border-l-2 border-primary/40 pl-3 text-sm text-muted-foreground">{c.resposta}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {c.estado === 'aprovado' ? <Button size="sm" variant="outline" disabled={ocupado} onClick={() => agir('retirar', 'Saiu da página do livro')}>Tirar do site</Button>
          : c.estado !== 'oculto' && c.publicacao?.livro && <Button size="sm" disabled={ocupado} onClick={() => agir('aprovar', 'Aparece na página do livro')}><Check className="h-4 w-4" /> Mostrar no site</Button>}
        {c.estado === 'novo' && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => agir('retirar', 'Visto')}>Deixar só no Facebook</Button>}
        {!c.resposta && resposta === null && <Button size="sm" variant="outline" onClick={() => setResposta('')}>Responder</Button>}
        {c.estado === 'oculto' ? <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => agir('mostrar', 'Voltou a aparecer no Facebook')}><Eye className="h-4 w-4" /> Mostrar no Facebook</Button>
          : <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => agir('esconder', 'Escondido no Facebook')}><EyeOff className="h-4 w-4" /> Esconder</Button>}
        {endereco && <Button asChild size="sm" variant="ghost"><a href={endereco} target="_blank" rel="noopener noreferrer">Ver no Facebook <ExternalLink className="h-3.5 w-3.5" /></a></Button>}
      </div>
      {resposta !== null && (
        <form className="mt-3 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); agir('responder', 'Resposta publicada no Facebook', resposta.trim()); }}>
          <Textarea aria-label="Resposta pública" autoFocus rows={2} maxLength={1900} value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder="A resposta fica à vista de todos no Facebook" className="min-h-0 flex-1 resize-none" />
          <Button type="submit" size="sm" disabled={ocupado || !resposta.trim()}>Publicar</Button>
        </form>
      )}
    </li>
  );
}

function Comentarios() {
  const [estado, setEstado] = useState('novo');
  const ler = useCallback(() => listarComentarios(estado), [estado]);
  const { lista, erro, recarregar } = useCarregar(ler);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">{[['novo', 'Por ver'], ['aprovado', 'No site'], ['todos', 'Todos']].map(([id, n]) => <FilterChip key={id} active={estado === id} onClick={() => setEstado(id)}>{n}</FilterChip>)}</div>
      {!lista ? <AreaCarregando /> : lista.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{erro || (estado === 'novo' ? 'Nenhum comentário por ver.' : SEM_LIGACAO)}</p>
        : <ul className="divide-y rounded-xl border bg-card">{lista.map((c) => <Comentario key={c.id} c={c} recarregar={recarregar} />)}</ul>}
    </div>
  );
}

function Publicar() {
  const { toast } = useToast();
  const { lista, erro, recarregar } = useCarregar(listarPublicacoes);
  const [livro, setLivro] = useState(null);
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const enviar = async (e) => {
    e.preventDefault();
    setOcupado(true);
    try { await publicarLivro(livro.id, texto.trim()); toast({ title: 'Publicado na Página' }); setLivro(null); setTexto(''); recarregar(); }
    catch (err) { toast({ variant: 'destructive', title: 'Não foi publicado', description: err.message }); }
    finally { setOcupado(false); }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={enviar} className="space-y-4 self-start rounded-xl border bg-card p-4 sm:p-5">
        <BookPicker value={livro} onChange={(b) => { setLivro(b); if (b && !texto) setTexto(`«${b.title}» já está na livraria. Encomende no site e receba em casa.`); }} label="O livro" />
        <div className="space-y-1.5"><Label htmlFor="texto-publicacao">O texto</Label><Textarea id="texto-publicacao" rows={6} maxLength={2000} value={texto} onChange={(e) => setTexto(e.target.value)} /><p className="text-xs text-muted-foreground">A capa, o título e a ligação para comprar juntam-se sozinhos.</p></div>
        <Button type="submit" disabled={ocupado || !livro || texto.trim().length < 3}>{ocupado && <Loader2 className="h-4 w-4 animate-spin" />} Publicar na Página do Facebook</Button>
      </form>
      <section aria-label="Publicações">
        <h2 className="mb-3 font-semibold">Publicações dos livros</h2>
        {!lista ? <AreaCarregando /> : lista.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{erro || 'Ainda não há publicações.'}</p> : (
          <ul className="divide-y rounded-xl border bg-card">
            {lista.map((p) => {
              const url = enderecoDoFacebook(p.endereco);
              return <li key={p.id} className="flex items-center gap-3 p-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p.livro?.title || 'Publicação da Página'}</p><p className="line-clamp-1 text-xs text-muted-foreground">{relativeTime(p.criado)} · {p.texto}</p></div>{url && <Button asChild size="sm" variant="ghost"><a href={url} target="_blank" rel="noopener noreferrer" aria-label="Ver no Facebook"><ExternalLink className="h-4 w-4" /></a></Button>}</li>;
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Painel → Clientes → Redes sociais: o que chega pelo WhatsApp e pelo Facebook, e publicar um livro na Página. */
export default function RedesTab({ perms }) {
  const sv = useSectionView('redes', { perms });
  const [vez, setVez] = useState(0);
  const Vista = { conversas: Conversas, comentarios: Comentarios, publicar: Publicar }[sv.view];
  return (
    <div className="space-y-6">
      <AdminViewNav state={sv} className="mb-0" />
      <AccoesDaSeccao><BotaoActualizar onClick={() => setVez((v) => v + 1)} /></AccoesDaSeccao>
      {Vista && <Vista key={vez} />}
    </div>
  );
}
