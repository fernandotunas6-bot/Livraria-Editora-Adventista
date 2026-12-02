// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Headset, Loader2, MessageSquarePlus, Send, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { useSignal } from '@/hooks/useSignal';
import { accountTopic } from '@/lib/realtimeSignals';
import {
  TIPOS_DE_CONVERSA, carregarColegas, carregarConversas, conversaComEquipa, conversaDirecta, enviarMensagem, horaDaMensagem,
  lerMensagens, mensagensPorDia,
} from '@/lib/colportagemComunidade';
import { NativeSelect, Pill } from '@/components/admin/igreja/registryUi';
import { cn } from '@/lib/utils';

const LADO = { livraria: 'Livraria', missao: 'Missão' };

/**
 * As conversas da colportagem (migração colportagem_campanhas_grupos_conversas). `modo` 'colportor' (a aplicação: os
 * seus grupos, a equipa e os colegas) ou 'equipa' (o painel: as conversas dos colportores com a equipa e os grupos).
 * A conversa aberta fica em `aberta`/`onAbrir` (o endereço guarda-a, para os avisos a abrirem directamente).
 */
export default function ConversasColportagem({ modo = 'colportor', aberta = null, onAbrir, onNaoLidas }) {
  const { toast } = useToast();
  const { user } = useAuth() || {};
  const [conversas, setConversas] = useState(null);
  const [mensagens, setMensagens] = useState({ id: null, lista: [], fim: false });
  const [texto, setTexto] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  const [colegas, setColegas] = useState(null);
  const [escolhido, setEscolhido] = useState('');
  const fundo = useRef(null);

  const carregarLista = useCallback(async () => {
    try {
      const l = await carregarConversas();
      setConversas(l || []);
      onNaoLidas?.((l || []).reduce((s, c) => s + (Number(c.nao_lidas) || 0), 0));
    } catch (err) {
      setConversas((x) => x || []);
      if (!/Só para colportores/.test(err.message)) toast({ variant: 'destructive', title: 'Não foi possível abrir as conversas', description: err.message });
    }
  }, [onNaoLidas, toast]);

  const carregarAberta = useCallback(async (id = aberta) => {
    if (!id) return;
    try {
      const lista = await lerMensagens(id);
      setMensagens((m) => ({ id, lista, fim: m.id === id ? m.fim : (lista || []).length < 60 }));
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível abrir a conversa', description: err.message });
    }
  }, [aberta, toast]);

  useEffect(() => { carregarLista(); }, [carregarLista]);
  useEffect(() => { if (aberta) carregarAberta(aberta).then(carregarLista); }, [aberta]); // eslint-disable-line react-hooks/exhaustive-deps -- só quando muda a aberta

  // na hora, pelo sinal; e de tempos a tempos, sem ele (sem Internet ou o tempo real em baixo)
  const ligado = useSignal(modo === 'equipa' ? 'painel' : accountTopic(user?.id), 'colportagem', () => {
    carregarLista();
    if (aberta) carregarAberta(aberta);
  });
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      carregarLista();
      if (aberta) carregarAberta(aberta);
    }, ligado ? 60000 : 12000);
    return () => clearInterval(t);
  }, [ligado, aberta, carregarLista, carregarAberta]);

  // desce para a última mensagem quando chega uma nova
  const ultima = mensagens.lista.at(-1)?.id;
  useEffect(() => { fundo.current?.scrollIntoView?.({ block: 'end' }); }, [ultima]);

  const anteriores = async () => {
    const primeira = mensagens.lista[0]?.id;
    if (!primeira) return;
    const mais = await lerMensagens(aberta, primeira);
    setMensagens((m) => ({ ...m, lista: [...(mais || []), ...m.lista], fim: (mais || []).length < 60 }));
  };

  const enviar = async () => {
    const corpo = texto.trim();
    if (!corpo || !aberta) return;
    setAEnviar(true);
    try {
      await enviarMensagem(aberta, corpo);
      setTexto('');
      await carregarAberta(aberta);
      carregarLista();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi enviada', description: err.message });
    } finally {
      setAEnviar(false);
    }
  };

  const abrirEquipa = async () => {
    try { onAbrir?.(await conversaComEquipa()); } catch (err) { toast({ variant: 'destructive', title: 'Não foi possível', description: err.message }); }
  };
  const abrirColega = async () => {
    if (!escolhido) return;
    try {
      onAbrir?.(await conversaDirecta(escolhido));
      setEscolhido('');
      setColegas(null);
    } catch (err) { toast({ variant: 'destructive', title: 'Não foi possível', description: err.message }); }
  };

  const atual = useMemo(() => (conversas || []).find((c) => c.id === aberta) || null, [conversas, aberta]);
  const dias = useMemo(() => mensagensPorDia(mensagens.id === aberta ? mensagens.lista : []), [mensagens, aberta]);

  const lista = (
    <div className={cn('min-w-0 space-y-3', aberta && 'hidden md:block')}>
      {modo === 'colportor' && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={abrirEquipa}><Headset className="mr-1.5 h-4 w-4" />Falar com a equipa</Button>
          <Button size="sm" variant="outline" onClick={() => (colegas ? setColegas(null) : carregarColegas().then(setColegas).catch(() => setColegas([])))}>
            <MessageSquarePlus className="mr-1.5 h-4 w-4" />Com um colega
          </Button>
        </div>
      )}
      {colegas && (
        <div className="flex gap-2">
          <NativeSelect value={escolhido} onChange={setEscolhido} className="min-w-0 flex-1" aria-label="Colega">
            <option value="">{colegas.length ? '— escolher o colega —' : 'Sem colegas da sua missão ou dos seus grupos'}</option>
            {colegas.map((c) => <option key={c.id} value={c.id}>{c.full_name} · {c.code}{c.igreja ? ` · ${c.igreja}` : ''}</option>)}
          </NativeSelect>
          <Button size="sm" disabled={!escolhido} onClick={abrirColega}>Abrir</Button>
        </div>
      )}
      {conversas === null ? (
        <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
      ) : conversas.length === 0 ? (
        <p className="text-sm text-muted-foreground">{modo === 'colportor' ? 'Ainda sem conversas. Fale com a equipa ou com um colega; os grupos aparecem aqui quando entrar num.' : 'Ainda nenhum colportor escreveu à equipa.'}</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {conversas.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onAbrir?.(c.id)}
                className={cn('flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-muted/50', c.id === aberta && 'bg-muted')}>
                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary" aria-hidden="true">
                  {c.tipo === 'grupo' ? <Users className="h-4 w-4" /> : c.tipo === 'equipa' ? <Headset className="h-4 w-4" /> : <MessageSquarePlus className="h-4 w-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{c.titulo || TIPOS_DE_CONVERSA[c.tipo]}</span>
                    {c.ultima_em && <span className="shrink-0 text-[11px] text-muted-foreground">{horaDaMensagem(c.ultima_em)}</span>}
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-muted-foreground">{c.ultima ? `${c.ultima.autor}: ${c.ultima.corpo}` : TIPOS_DE_CONVERSA[c.tipo]}</span>
                    {c.nao_lidas > 0 && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground">{c.nao_lidas}</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const conversa = aberta && (
    <section className="flex min-h-[60vh] min-w-0 flex-col rounded-xl border border-border md:min-h-[28rem]" aria-label={atual?.titulo || 'Conversa'}>
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Button size="icon" variant="ghost" className="h-8 w-8 md:hidden" aria-label="Voltar às conversas" onClick={() => onAbrir?.(null)}><ArrowLeft className="h-4 w-4" /></Button>
        <p className="min-w-0 flex-1 truncate font-semibold">{atual?.titulo || 'Conversa'}</p>
        {atual && <Pill tone="muted">{TIPOS_DE_CONVERSA[atual.tipo]}</Pill>}
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3" aria-live="polite">
        {!mensagens.fim && mensagens.lista.length > 0 && (
          <div className="text-center"><Button size="sm" variant="ghost" onClick={anteriores}>Mensagens anteriores</Button></div>
        )}
        {dias.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Ainda sem mensagens. Escreva a primeira.</p>}
        {dias.map((d) => (
          <div key={d.chave} className="space-y-2">
            <p className="text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{d.dia}</p>
            {d.mensagens.map((m) => (
              <div key={m.id} className={cn('flex', m.minha ? 'justify-end' : 'justify-start')}>
                <div className={cn('max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-xs',
                  m.minha ? 'rounded-br-sm bg-primary text-primary-foreground' : m.autor_lado === 'colportor' ? 'rounded-bl-sm bg-muted' : 'rounded-bl-sm border border-primary/30 bg-primary/5')}>
                  {!m.minha && <p className="mb-0.5 text-[11px] font-semibold opacity-80">{m.autor_nome}{m.autor_lado !== 'colportor' && ` · ${LADO[m.autor_lado]}`}</p>}
                  <p className="whitespace-pre-wrap break-words">{m.corpo}</p>
                  <p className={cn('mt-0.5 text-right text-[10px]', m.minha ? 'text-primary-foreground/70' : 'text-muted-foreground')}>{horaDaMensagem(m.created)}</p>
                </div>
              </div>
            ))}
          </div>
        ))}
        <div ref={fundo} />
      </div>
      <form className="flex items-end gap-2 border-t border-border p-2" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
        <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={1} maxLength={2000} placeholder="Escreva uma mensagem…"
          aria-label="Mensagem" className="max-h-32 min-h-10 flex-1 resize-none"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviar(); } }} />
        <Button type="submit" size="icon" className="h-10 w-10 shrink-0" disabled={aEnviar || !texto.trim()} aria-label="Enviar">
          {aEnviar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>
    </section>
  );

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      {lista}
      {conversa || <div className="hidden items-center justify-center rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground md:flex">Escolha uma conversa.</div>}
    </div>
  );
}
