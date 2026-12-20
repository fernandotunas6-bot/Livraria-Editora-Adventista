// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, Camera, Check, CheckCheck, Download, Headset, ImageIcon, Loader2, MessageSquarePlus, Reply, Search, Send, Users, WifiOff,
  X, Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { useSignal } from '@/hooks/useSignal';
import { accountTopic } from '@/lib/realtimeSignals';
import {
  MENSAGENS_RAPIDAS, TIPOS_DE_CONVERSA, assinarFotografia, carregarColegas, carregarConversas, carregarFotografiaDaConversa,
  conversaComEquipa, conversaDirecta, enviarMensagem, estadoDaMensagem, horaDaMensagem, lerMensagens, mensagensPorDia, primeiraNova,
  procurarMensagens, resumoDaMensagem,
} from '@/lib/colportagemComunidade';
import {
  conversasGuardadas, fotografiaDaConversa, guardarConversas, guardarFotografiaEnviada, guardarMensagens, guardarNoTelemovel,
  mensagensGuardadas, nomeParaGuardar,
} from '@/lib/conversasNoTelemovel';
import { problemaDoFicheiro } from '@/lib/fotografia';
import { NativeSelect, Pill } from '@/components/admin/igreja/registryUi';
import { cn } from '@/lib/utils';

const LADO = { livraria: 'Livraria', missao: 'Missão' };
const POR_PAGINA = 60;

/** O texto com a parte procurada realçada. */
function Realce({ texto, procura }) {
  const t = String(texto || '');
  const p = String(procura || '').trim();
  if (p.length < 2) return t;
  const i = t.toLocaleLowerCase('pt').indexOf(p.toLocaleLowerCase('pt'));
  if (i < 0) return t;
  return <>{t.slice(0, i)}<mark className="rounded bg-amber-200/80 px-0.5 text-foreground">{t.slice(i, i + p.length)}</mark>{t.slice(i + p.length)}</>;
}

/** A fotografia de uma mensagem: do telemóvel se já foi descarregada, senão da Internet (e fica guardada). */
function FotografiaDaMensagem({ anexo, minha, onAbrir }) {
  const [foto, setFoto] = useState(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    let vivo = true;
    setErro(false);
    fotografiaDaConversa(anexo.caminho, assinarFotografia)
      .then((f) => { if (vivo) setFoto(f); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [anexo.caminho]);
  const proporcao = anexo.largura && anexo.altura ? `${anexo.largura} / ${anexo.altura}` : '4 / 3';
  return (
    <button type="button" onClick={() => foto && onAbrir(foto)} disabled={!foto}
      className={cn('mb-1 grid w-56 max-w-full place-items-center overflow-hidden rounded-xl', minha ? 'bg-primary-foreground/15' : 'bg-foreground/5')}
      style={{ aspectRatio: proporcao, maxHeight: '18rem' }} aria-label="Abrir a fotografia" data-fotografia>
      {foto ? <img src={foto.url} alt="Fotografia enviada na conversa" className="h-full w-full object-cover" loading="lazy" decoding="async" />
        : erro ? <span className="px-3 text-xs opacity-80">Fotografia indisponível sem Internet</span>
          : <Loader2 className="h-5 w-5 animate-spin opacity-70" />}
    </button>
  );
}

/** Uma mensagem: a citação, a fotografia, o texto, a hora e, nas minhas, ✓ ou ✓✓. */
const Mensagem = memo(function Mensagem({ m, tipo, destaque, procura, onResponder, onIrPara, onAbrirFoto }) {
  const { estado, texto } = estadoDaMensagem(m, tipo);
  const corpo = String(m.corpo || '');
  return (
    <div id={`mensagem-${m.id}`} className={cn('group flex items-end gap-1', m.minha ? 'justify-end' : 'justify-start')}>
      {m.minha && (
        <Button type="button" size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-muted-foreground opacity-70 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
          aria-label="Responder a esta mensagem" onClick={() => onResponder(m)}><Reply className="h-3.5 w-3.5" /></Button>
      )}
      <div className={cn('max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-xs transition-shadow',
        m.minha ? 'rounded-br-sm bg-primary text-primary-foreground' : m.autor_lado === 'colportor' ? 'rounded-bl-sm bg-muted' : 'rounded-bl-sm border border-primary/30 bg-primary/5',
        destaque && 'ring-2 ring-amber-400 ring-offset-2 ring-offset-background')} data-mensagem={m.id}>
        {!m.minha && <p className="mb-0.5 text-[11px] font-semibold opacity-80">{m.autor_nome}{m.autor_lado !== 'colportor' && ` · ${LADO[m.autor_lado]}`}</p>}
        {m.responde && (
          <button type="button" onClick={() => onIrPara(m.responde.id)} data-citacao
            className={cn('mb-1 block w-full min-w-0 rounded-lg border-l-4 px-2 py-1 text-left text-xs',
              m.minha ? 'border-primary-foreground/70 bg-primary-foreground/15' : 'border-primary/60 bg-background/70')}>
            <span className="block font-semibold">{m.responde.autor_nome}</span>
            <span className="line-clamp-2 opacity-90">{m.responde.anexo && !String(m.responde.corpo || '').trim() ? 'Fotografia' : m.responde.corpo}</span>
          </button>
        )}
        {m.anexo?.caminho && <FotografiaDaMensagem anexo={m.anexo} minha={m.minha} onAbrir={(f) => onAbrirFoto({ ...f, created: m.created })} />}
        {corpo.trim() && <p className="whitespace-pre-wrap break-words"><Realce texto={corpo} procura={procura} /></p>}
        <p className={cn('mt-0.5 flex items-center justify-end gap-1 text-[10px]', m.minha ? 'text-primary-foreground/70' : 'text-muted-foreground')}>
          {horaDaMensagem(m.created)}
          {estado && (
            <span className="inline-flex" title={texto} data-estado={estado}>
              {estado === 'vista' ? <CheckCheck className="h-3.5 w-3.5 text-sky-200" aria-hidden="true" /> : <Check className="h-3.5 w-3.5" aria-hidden="true" />}
              <span className="sr-only">{texto}</span>
            </span>
          )}
        </p>
      </div>
      {!m.minha && (
        <Button type="button" size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-muted-foreground opacity-70 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
          aria-label={`Responder a ${m.autor_nome}`} onClick={() => onResponder(m)}><Reply className="h-3.5 w-3.5" /></Button>
      )}
    </div>
  );
});

/** Procurar nas conversas (todas, ou só na aberta): os resultados levam à mensagem. */
function Procura({ conversaId = null, titulos, onEscolher, onFechar, autoFocus = false }) {
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState({ aProcurar: false, resultados: null, erro: '' });
  useEffect(() => {
    const t = texto.trim();
    if (t.length < 2) { setEstado({ aProcurar: false, resultados: null, erro: '' }); return undefined; }
    let vivo = true;
    setEstado((e) => ({ ...e, aProcurar: true }));
    const id = setTimeout(() => {
      procurarMensagens(t, conversaId)
        .then((r) => { if (vivo) setEstado({ aProcurar: false, resultados: r || [], erro: '' }); })
        .catch((err) => { if (vivo) setEstado({ aProcurar: false, resultados: null, erro: err.message }); });
    }, 350);
    return () => { vivo = false; clearTimeout(id); };
  }, [texto, conversaId]);
  return (
    <div className="space-y-2" role="search">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus={autoFocus}
          placeholder={conversaId ? 'Procurar nesta conversa…' : 'Procurar nas conversas…'} aria-label={conversaId ? 'Procurar nesta conversa' : 'Procurar nas conversas'}
          className="pl-8 pr-8" onKeyDown={(e) => { if (e.key === 'Escape') { setTexto(''); onFechar?.(); } }} />
        {(texto || onFechar) && (
          <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
            aria-label="Fechar a procura" onClick={() => { setTexto(''); onFechar?.(); }}><X className="h-4 w-4" /></button>
        )}
      </div>
      {estado.aProcurar && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" />A procurar…</p>}
      {estado.erro && <p className="text-xs text-destructive">{estado.erro}</p>}
      {estado.resultados && !estado.aProcurar && (
        estado.resultados.length === 0 ? <p className="text-xs text-muted-foreground">Nada encontrado com «{texto.trim()}».</p> : (
          <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-background" aria-label="Resultados da procura">
            {estado.resultados.map((r) => (
              <li key={r.id}>
                <button type="button" className="w-full px-3 py-2 text-left hover:bg-muted/60" onClick={() => { onEscolher(r); setTexto(''); }}>
                  <span className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="truncate font-medium text-foreground">{conversaId ? r.autor_nome : (titulos[r.conversa_id] || 'Conversa')}</span>
                    <span className="shrink-0">{new Date(Date.parse(r.created) + 3600000).toISOString().slice(0, 10).split('-').reverse().join('/')}</span>
                  </span>
                  <span className="line-clamp-2 text-sm">{!conversaId && <span className="font-medium">{r.minha ? 'Eu' : r.autor_nome}: </span>}<Realce texto={resumoDaMensagem(r)} procura={texto} /></span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}

/**
 * As conversas da colportagem (migrações colportagem_campanhas_grupos_conversas e colportagem_conversas_fotos_e_respostas).
 * `modo` 'colportor' (a aplicação: os seus grupos, a equipa e os colegas) ou 'equipa' (o painel: as conversas dos
 * colportores com a equipa e os grupos). A conversa aberta fica em `aberta`/`onAbrir` (o endereço guarda-a, para os
 * avisos a abrirem directamente). As conversas e as fotografias ficam guardadas no telemóvel (lib/conversasNoTelemovel).
 */
export default function ConversasColportagem({ modo = 'colportor', aberta = null, onAbrir, onNaoLidas }) {
  const { toast } = useToast();
  const { user } = useAuth() || {};
  const conta = user?.id || null;
  const [conversas, setConversas] = useState(null);
  const [mensagens, setMensagens] = useState({ id: null, lista: [], fim: false, doTelemovel: false });
  const [semRede, setSemRede] = useState(false);
  const [novasDesde, setNovasDesde] = useState({ id: null, mensagem: null });
  const [texto, setTexto] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  const [respondendo, setRespondendo] = useState(null);
  const [foto, setFoto] = useState(null); // { ficheiro, previa }
  const [rapidas, setRapidas] = useState(false);
  const [procurarAqui, setProcurarAqui] = useState(false);
  const [destaque, setDestaque] = useState(null);
  const [vista, setVista] = useState(null); // a fotografia aberta: { url, blob, doTelemovel, created }
  const [colegas, setColegas] = useState(null);
  const [escolhido, setEscolhido] = useState('');
  const fundo = useRef(null);
  const caixa = useRef(null);
  const camara = useRef(null);
  const galeria = useRef(null);
  const abertaAgora = useRef(aberta);
  abertaAgora.current = aberta;

  // o que está guardado no telemóvel aparece logo, antes da Internet responder
  useEffect(() => {
    if (!conta) return;
    setConversas((c) => c ?? conversasGuardadas(conta));
  }, [conta]);

  const carregarLista = useCallback(async () => {
    try {
      const l = await carregarConversas();
      setConversas(l || []);
      if (conta) guardarConversas(conta, l || []);
      onNaoLidas?.((l || []).reduce((s, c) => s + (Number(c.nao_lidas) || 0), 0));
    } catch (err) {
      setConversas((x) => x || []);
      if (!/Só para colportores/.test(err.message) && !/fetch|network|internet/i.test(err.message)) {
        toast({ variant: 'destructive', title: 'Não foi possível abrir as conversas', description: err.message });
      }
    }
  }, [conta, onNaoLidas, toast]);

  const carregarAberta = useCallback(async (id = aberta) => {
    if (!id) return;
    try {
      const lista = (await lerMensagens(id)) || [];
      if (abertaAgora.current !== id) return;
      setSemRede(false);
      setMensagens((m) => {
        // mantém as mensagens anteriores já carregadas (a leitura traz só as últimas)
        if (m.id === id && !m.doTelemovel && m.lista.length) {
          const primeira = lista[0]?.id ?? Infinity;
          return { id, lista: [...m.lista.filter((x) => x.id < primeira), ...lista], fim: m.fim, doTelemovel: false };
        }
        return { id, lista, fim: lista.length < POR_PAGINA, doTelemovel: false };
      });
      setNovasDesde((n) => (n.id === id ? n : { id, mensagem: primeiraNova(lista) }));
      if (conta) guardarMensagens(conta, id, lista);
    } catch (err) {
      if (abertaAgora.current !== id) return;
      const guardadas = conta ? mensagensGuardadas(conta, id) : null;
      if (guardadas) {
        setSemRede(true);
        setMensagens((m) => (m.id === id ? m : { id, lista: guardadas, fim: true, doTelemovel: true }));
      } else {
        toast({ variant: 'destructive', title: 'Não foi possível abrir a conversa', description: err.message });
      }
    }
  }, [aberta, conta, toast]);

  useEffect(() => { carregarLista(); }, [carregarLista]);
  useEffect(() => {
    setRespondendo(null);
    setProcurarAqui(false);
    setRapidas(false);
    if (!aberta) { setNovasDesde({ id: null, mensagem: null }); return; }
    const guardadas = conta ? mensagensGuardadas(conta, aberta) : null;
    setMensagens(guardadas ? { id: aberta, lista: guardadas, fim: true, doTelemovel: true } : { id: null, lista: [], fim: false, doTelemovel: false });
    carregarAberta(aberta).then(carregarLista);
  }, [aberta]); // eslint-disable-line react-hooks/exhaustive-deps -- só quando muda a aberta

  // na hora, pelo sinal (mensagens novas e o ✓✓); e de tempos a tempos, sem ele (sem Internet ou o tempo real em baixo)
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

  // ao abrir com mensagens novas, vai para a linha «Mensagens novas»; depois, para a última que chega
  const ultima = mensagens.lista.at(-1)?.id;
  const linhaNova = novasDesde.id === aberta ? novasDesde.mensagem : null;
  useEffect(() => {
    if (destaque) return;
    const linha = linhaNova ? document.querySelector('[data-novas]') : null;
    (linha || fundo.current)?.scrollIntoView?.({ block: linha ? 'center' : 'end' });
  }, [ultima, linhaNova]); // eslint-disable-line react-hooks/exhaustive-deps -- o destaque tem o seu efeito

  const irPara = useCallback((id) => {
    const el = document.getElementById(`mensagem-${id}`);
    if (el) {
      el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      setDestaque(id);
    } else {
      toast({ title: 'Mensagem antiga', description: 'Carregue as mensagens anteriores para a ver.' });
    }
  }, [toast]);
  useEffect(() => {
    if (!destaque) return undefined;
    const t = setTimeout(() => setDestaque(null), 2500);
    return () => clearTimeout(t);
  }, [destaque]);

  const anteriores = async () => {
    const primeira = mensagens.lista[0]?.id;
    if (!primeira) return null;
    try {
      const mais = (await lerMensagens(aberta, primeira)) || [];
      setMensagens((m) => ({ ...m, lista: [...mais, ...m.lista], fim: mais.length < POR_PAGINA }));
      return mais;
    } catch (err) {
      toast({ variant: 'destructive', title: 'Sem Internet', description: err.message });
      return null;
    }
  };

  // um resultado da procura: abre a conversa e leva à mensagem (carrega as anteriores até a encontrar)
  const [procurada, setProcurada] = useState(null);
  const escolherResultado = (r) => {
    setProcurarAqui(false);
    setProcurada(r.id);
    if (r.conversa_id !== aberta) onAbrir?.(r.conversa_id);
  };
  useEffect(() => {
    if (!procurada || mensagens.id !== aberta || mensagens.doTelemovel) return;
    if (mensagens.lista.some((m) => m.id === procurada)) {
      setProcurada(null);
      setTimeout(() => irPara(procurada), 50);
    } else if (!mensagens.fim && mensagens.lista.length && mensagens.lista[0].id > procurada) {
      anteriores();
    } else {
      setProcurada(null);
    }
  }, [procurada, mensagens]); // eslint-disable-line react-hooks/exhaustive-deps -- segue as mensagens carregadas

  const limparFoto = () => {
    setFoto((f) => { if (f?.previa) URL.revokeObjectURL(f.previa); return null; });
  };
  const escolherFoto = (ficheiro) => {
    if (!ficheiro) return;
    const problema = problemaDoFicheiro(ficheiro);
    if (problema) { toast({ variant: 'destructive', title: 'Fotografia', description: problema }); return; }
    limparFoto();
    setFoto({ ficheiro, previa: typeof URL.createObjectURL === 'function' ? URL.createObjectURL(ficheiro) : '' });
    setTimeout(() => caixa.current?.focus?.(), 0);
  };

  const enviar = async () => {
    const corpo = texto.trim();
    if ((!corpo && !foto) || !aberta || aEnviar) return;
    setAEnviar(true);
    try {
      let anexo = null;
      if (foto) {
        const carregada = await carregarFotografiaDaConversa(aberta, conta, foto.ficheiro);
        anexo = { caminho: carregada.caminho, largura: carregada.largura, altura: carregada.altura };
        guardarFotografiaEnviada(carregada.caminho, carregada.blob);
      }
      await enviarMensagem(aberta, corpo, { respondeA: respondendo?.id || null, anexo });
      setTexto('');
      setRespondendo(null);
      setRapidas(false);
      limparFoto();
      await carregarAberta(aberta);
      carregarLista();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi enviada', description: err.message });
    } finally {
      setAEnviar(false);
    }
  };

  const usarRapida = (frase) => {
    setTexto((t) => (t.trim() ? `${t.trimEnd()} ${frase}` : frase));
    setRapidas(false);
    setTimeout(() => caixa.current?.focus?.(), 0);
  };
  const responder = useCallback((m) => {
    setRespondendo(m);
    setTimeout(() => caixa.current?.focus?.(), 0);
  }, []);

  const guardarFoto = async () => {
    if (!vista) return;
    const r = await guardarNoTelemovel(vista, nomeParaGuardar(vista.created));
    if (r === 'descarregada') toast({ title: 'Fotografia guardada', description: 'Está nas transferências do telemóvel.' });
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
  const titulos = useMemo(() => Object.fromEntries((conversas || []).map((c) => [c.id, c.titulo || TIPOS_DE_CONVERSA[c.tipo]])), [conversas]);
  const dias = useMemo(() => mensagensPorDia(mensagens.id === aberta ? mensagens.lista : []), [mensagens, aberta]);
  const frases = MENSAGENS_RAPIDAS[modo === 'equipa' ? 'equipa' : 'colportor'];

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
      {conversas?.length > 0 && <Procura titulos={titulos} onEscolher={escolherResultado} />}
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
                    <span className={cn('truncate', c.nao_lidas > 0 ? 'font-semibold' : 'font-medium')}>{c.titulo || TIPOS_DE_CONVERSA[c.tipo]}</span>
                    {c.ultima_em && <span className={cn('shrink-0 text-[11px]', c.nao_lidas > 0 ? 'font-semibold text-primary' : 'text-muted-foreground')}>{horaDaMensagem(c.ultima_em)}</span>}
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 truncate text-xs text-muted-foreground">
                      {c.ultima?.anexo && <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                      <span className="truncate">{c.ultima ? `${c.ultima.minha ? 'Eu' : c.ultima.autor}: ${c.ultima.corpo}` : TIPOS_DE_CONVERSA[c.tipo]}</span>
                    </span>
                    {c.nao_lidas > 0 && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground" aria-label={`${c.nao_lidas} por ler`}>{c.nao_lidas}</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const podeEnviar = !aEnviar && (texto.trim() || foto);
  const conversa = aberta && (
    <section className="flex min-h-[60vh] min-w-0 flex-col rounded-xl border border-border md:min-h-[28rem]" aria-label={atual?.titulo || 'Conversa'}>
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Button size="icon" variant="ghost" className="h-8 w-8 md:hidden" aria-label="Voltar às conversas" onClick={() => onAbrir?.(null)}><ArrowLeft className="h-4 w-4" /></Button>
        <p className="min-w-0 flex-1 truncate font-semibold">{atual?.titulo || 'Conversa'}</p>
        {atual && <Pill tone="muted">{TIPOS_DE_CONVERSA[atual.tipo]}</Pill>}
        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Procurar nesta conversa" aria-pressed={procurarAqui}
          onClick={() => setProcurarAqui((v) => !v)}><Search className="h-4 w-4" /></Button>
      </header>
      {procurarAqui && (
        <div className="border-b border-border p-2">
          <Procura conversaId={aberta} titulos={titulos} onEscolher={escolherResultado} onFechar={() => setProcurarAqui(false)} autoFocus />
        </div>
      )}
      {semRede && (
        <p className="flex items-center gap-2 border-b border-border bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" role="status">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />Sem Internet: estas são as mensagens guardadas no telemóvel.
        </p>
      )}
      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3" aria-live="polite">
        {!mensagens.fim && mensagens.lista.length > 0 && (
          <div className="text-center"><Button size="sm" variant="ghost" onClick={anteriores}>Mensagens anteriores</Button></div>
        )}
        {dias.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Ainda sem mensagens. Escreva a primeira.</p>}
        {dias.map((d) => (
          <div key={d.chave} className="space-y-2">
            <p className="text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{d.dia}</p>
            {d.mensagens.map((m) => (
              <React.Fragment key={m.id}>
                {m.id === linhaNova && (
                  <div className="flex items-center gap-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-primary" role="separator" data-novas>
                    <span className="h-px flex-1 bg-primary/40" />Mensagens novas<span className="h-px flex-1 bg-primary/40" />
                  </div>
                )}
                <Mensagem m={m} tipo={atual?.tipo} destaque={destaque === m.id} onResponder={responder} onIrPara={irPara} onAbrirFoto={setVista} />
              </React.Fragment>
            ))}
          </div>
        ))}
        <div ref={fundo} />
      </div>
      <div className="border-t border-border">
        {respondendo && (
          <div className="flex items-start gap-2 border-b border-border bg-muted/40 px-3 py-2 text-xs" data-respondendo>
            <Reply className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 flex-1 border-l-4 border-primary/60 pl-2">
              <p className="font-semibold">A responder a {respondendo.minha ? 'si' : respondendo.autor_nome}</p>
              <p className="line-clamp-2 text-muted-foreground">{resumoDaMensagem(respondendo)}</p>
            </div>
            <button type="button" className="rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label="Não responder" onClick={() => setRespondendo(null)}><X className="h-4 w-4" /></button>
          </div>
        )}
        {foto && (
          <div className="flex items-center gap-3 border-b border-border px-3 py-2" data-previa>
            {foto.previa ? <img src={foto.previa} alt="A fotografia a enviar" className="h-16 w-16 rounded-lg object-cover" /> : <ImageIcon className="h-8 w-8 text-muted-foreground" />}
            <p className="min-w-0 flex-1 text-xs text-muted-foreground">A fotografia vai reduzida (poupa dados). Pode escrever uma legenda.</p>
            <button type="button" className="rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label="Tirar a fotografia" onClick={limparFoto}><X className="h-4 w-4" /></button>
          </div>
        )}
        {rapidas && (
          <div className="flex gap-2 overflow-x-auto border-b border-border px-2 py-2" aria-label="Mensagens rápidas">
            {frases.map((f) => (
              <button key={f} type="button" onClick={() => usarRapida(f)}
                className="shrink-0 rounded-full border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/10">{f}</button>
            ))}
          </div>
        )}
        <form className="flex items-end gap-1.5 p-2" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
          <div className="flex shrink-0 items-center">
            <Button type="button" size="icon" variant="ghost" className="h-10 w-10" aria-label="Mensagens rápidas" aria-pressed={rapidas} onClick={() => setRapidas((v) => !v)}>
              <Zap className="h-4 w-4" />
            </Button>
            <Button type="button" size="icon" variant="ghost" className="h-10 w-10" aria-label="Tirar uma fotografia" onClick={() => camara.current?.click()}>
              <Camera className="h-4 w-4" />
            </Button>
            <Button type="button" size="icon" variant="ghost" className="h-10 w-10" aria-label="Escolher da galeria do telemóvel" onClick={() => galeria.current?.click()}>
              <ImageIcon className="h-4 w-4" />
            </Button>
          </div>
          <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden" aria-hidden="true" tabIndex={-1} data-camara
            onChange={(e) => { escolherFoto(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={galeria} type="file" accept="image/*" className="hidden" aria-hidden="true" tabIndex={-1} data-galeria
            onChange={(e) => { escolherFoto(e.target.files?.[0]); e.target.value = ''; }} />
          <Textarea ref={caixa} value={texto} onChange={(e) => setTexto(e.target.value)} rows={1} maxLength={2000}
            placeholder={foto ? 'Legenda (opcional)…' : 'Escreva uma mensagem…'}
            aria-label="Mensagem" className="max-h-32 min-h-10 min-w-0 flex-1 resize-none"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); enviar(); } }} />
          <Button type="submit" size="icon" className="h-10 w-10 shrink-0" disabled={!podeEnviar} aria-label="Enviar">
            {aEnviar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </form>
      </div>
    </section>
  );

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      {lista}
      {conversa || <div className="hidden items-center justify-center rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground md:flex">Escolha uma conversa.</div>}
      <Dialog open={!!vista} onOpenChange={(o) => { if (!o) setVista(null); }}>
        <DialogContent className="max-w-3xl">
          <DialogTitle>Fotografia</DialogTitle>
          <DialogDescription>{vista?.doTelemovel ? 'Guardada neste telemóvel: abre mesmo sem Internet.' : 'Enviada na conversa.'}</DialogDescription>
          {vista && <img src={vista.url} alt="Fotografia enviada na conversa" className="max-h-[70vh] w-full rounded-lg object-contain" />}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setVista(null)}>Fechar</Button>
            <Button onClick={guardarFoto}><Download className="mr-1.5 h-4 w-4" />Guardar no telemóvel</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
