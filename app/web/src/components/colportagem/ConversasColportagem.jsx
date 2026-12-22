// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, Camera, Check, CheckCheck, Headset, ImageIcon, Loader2, MessageSquarePlus, MessagesSquare,
  MoreHorizontal, RefreshCw, Reply, Search, Send, Store, UserRound, UserX, Users, WifiOff, X, Zap,
} from '@/icones';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { useColporteurMe } from '@/hooks/useColporteurMe';
import { refreshNotifications } from '@/hooks/useNotifications';
import { useSignal } from '@/hooks/useSignal';
import { accountTopic } from '@/lib/realtimeSignals';
import {
  MENSAGENS_RAPIDAS, TIPOS_DE_CONVERSA, carregarColegas, conversaComEquipa, conversaDirecta, estadoDaMensagem, horaDaMensagem,
  mensagensPorDia, mudarFotoDoGrupo, primeiraNova, quandoFoi, resumoDaMensagem,
} from '@/lib/colportagemComunidade';
import { FONTES, LIVRARIA_NOVA, fonteDe, pedidoDe, porLer } from '@/lib/fontesDasConversas';
import { loadMyChatPhoto, setCommunityMessages, setMyChatPhoto } from '@/lib/communityApi';
import { bloquearPessoa, carregarBloqueios, desbloquearPessoa } from '@/lib/communityBlocks';
import { linkifySegments } from '@/lib/communityLinks';
import { semAcentos } from '@/lib/readerChat';
import { deleteMessage, moderateMessage, openChat, removeReaderPhoto, reportMessage, setRoomPhoto } from '@/lib/readerChatApi';
import { apagarImagem, assinar, carregarRetrato } from '@/lib/fotografiasDasConversas';
import {
  conversasGuardadas, fontesFrescas, fotografiaDaConversa, guardarConversas, guardarFotografiaEnviada, guardarMensagens, guardarRascunhos,
  mensagensGuardadas, rascunhosGuardados,
} from '@/lib/conversasNoTelemovel';
import { problemaDoFicheiro } from '@/lib/fotografia';
import { NativeSelect, Pill } from '@/components/admin/igreja/registryUi';
import ReaderPicker from '@/components/community/chat/ReaderPicker';
import { cn } from '@/lib/utils';
import { FotografiaDaMensagem, MudarFotografia, Retrato, VerFotografia } from './conversas/Fotografia';
import { BOTAO_DA_MENSAGEM, Barreira, Introducao, OpcoesDaMensagem, Pergunta, primeiroNome } from './conversas/Moderacao';

const LADO = { livraria: 'Livraria', missao: 'Missão' };
const DE_FORA = new Set(Object.keys(LADO));
// Sem fotografia, uma pessoa mostra-se pelas iniciais; as outras conversas, pelo ícone.
const ICONE_DO_TIPO = { grupo: Users, equipa: Headset, sala: MessagesSquare, livraria: Store };
// Para a equipa, o título de um colportor leva o código («Bento Sapalo · CPT-0001»): não entra nas iniciais.
const nomeDe = (c) => String(c?.titulo || '').split(' · ')[0];
const SUBTITULO = { sala: 'Aberta a todos os leitores', leitor: 'Conversa privada' };
const iconeDe = (c, modo) => (c.tipo === 'equipa' && modo === 'equipa' ? null : ICONE_DO_TIPO[c.tipo] || null);
// Sem o tempo real, a lista das outras fontes pede-se só uma vez em cada cinco: poupa dados.
const VOLTAS_DAS_OUTRAS = 5;
/** A caixa de escrita cresce até aqui (cinco linhas), em px. */
const ALTURA_DA_CAIXA = 136;
function ajustarCaixa(el) {
  if (!el) return;
  el.style.height = 'auto';
  const altura = el.scrollHeight + el.offsetHeight - el.clientHeight; // com o contorno
  el.style.height = altura ? `${Math.min(altura, ALTURA_DA_CAIXA)}px` : '';
  el.style.overflowY = altura > ALTURA_DA_CAIXA ? 'auto' : 'hidden';
}
/** Com o teclado do ecrã, Enter muda de linha e envia-se no botão; com um teclado a sério, Enter envia e Shift+Enter muda de linha. */
const tecladoDoEcra = () => typeof window.matchMedia === 'function' && window.matchMedia('(hover: none) and (pointer: coarse)').matches;

/** A última mensagem numa linha, com quem a escreveu. Numa conversa a dois, o nome já está no título. */
const ultimaEmLinha = ({ tipo, ultima }) => (ultima.minha ? `Eu: ${ultima.corpo}` : tipo === 'directa' || tipo === 'leitor' ? ultima.corpo : `${ultima.autor}: ${ultima.corpo}`);

/** O texto de uma mensagem, com as ligações clicáveis. */
function Texto({ valor }) {
  return linkifySegments(valor).map((s, i) => (s.type === 'link'
    ? <a key={i} href={s.href} target="_blank" rel="nofollow ugc noopener noreferrer" className="wrap-anywhere underline underline-offset-2">{s.label}</a>
    : <React.Fragment key={i}>{s.value}</React.Fragment>));
}

/** O texto com a parte procurada realçada. */
function Realce({ texto, procura }) {
  const t = String(texto || '');
  const p = String(procura || '').trim();
  if (p.length < 2) return t;
  const i = semAcentos(t).indexOf(semAcentos(p));
  if (i < 0) return t;
  return <>{t.slice(0, i)}<mark className="rounded bg-amber-200/80 px-0.5 text-foreground">{t.slice(i, i + p.length)}</mark>{t.slice(i + p.length)}</>;
}

/** Uma mensagem: a citação, a fotografia, o texto, a hora e, nas minhas, ✓ ou ✓✓. Sem `onResponder`, não se responde a ela. */
const Mensagem = memo(function Mensagem({ m, tipo, destaque, equipa, em, onResponder, onIrPara, onAbrirFoto }) {
  const { estado, texto } = estadoDaMensagem(m, tipo);
  const corpo = String(m.corpo || '');
  const daEquipa = DE_FORA.has(m.autor_lado);
  // Numa conversa de várias pessoas, a fotografia de quem escreveu ao lado da mensagem.
  const deVarios = tipo === 'sala' || tipo === 'grupo';
  const opcoes = em && <OpcoesDaMensagem m={m} sala={tipo === 'sala'} equipa={equipa} em={em} />;
  return (
    <div id={`mensagem-${m.id}`} className={cn('group flex items-end gap-1', m.minha ? 'justify-end' : 'justify-start')}>
      {deVarios && !m.minha && <Retrato foto={m.autor_foto} nome={m.autor_nome} chave={m.autor_chave} className="h-8 w-8 text-[11px]" />}
      {m.minha && opcoes}
      {m.minha && onResponder && (
        <Button type="button" size="icon" variant="ghost" className={cn(BOTAO_DA_MENSAGEM, 'md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100')}
          aria-label="Responder a esta mensagem" onClick={() => onResponder(m)}><Reply className="h-4 w-4 md:h-3.5 md:w-3.5" /></Button>
      )}
      <div className={cn('min-w-0 max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-xs transition-shadow',
        m.minha ? 'rounded-br-sm bg-primary text-primary-foreground' : daEquipa ? 'rounded-bl-sm border border-primary/30 bg-primary/5' : 'rounded-bl-sm bg-muted',
        destaque && 'ring-2 ring-amber-400 ring-offset-2 ring-offset-background')} data-mensagem={m.id}>
        {!m.minha && <p className="mb-0.5 text-[11px] font-semibold opacity-80">{m.autor_nome}{daEquipa && ` · ${LADO[m.autor_lado]}`}</p>}
        {m.responde && (
          <button type="button" onClick={() => onIrPara(m.responde.id)} data-citacao
            className={cn('mb-1 block w-full min-w-0 rounded-lg border-l-4 px-2 py-1 text-left text-xs',
              m.minha ? 'border-primary-foreground/70 bg-primary-foreground/15' : 'border-primary/60 bg-background/70')}>
            <span className="block font-semibold">{m.responde.autor_nome}</span>
            <span className="line-clamp-2 opacity-90">{m.responde.anexo && !String(m.responde.corpo || '').trim() ? 'Fotografia' : m.responde.corpo}</span>
          </button>
        )}
        {m.anexo?.caminho && <FotografiaDaMensagem anexo={m.anexo} minha={m.minha} onAbrir={(f) => onAbrirFoto({ ...f, created: m.created })} />}
        {corpo.trim() && <p className="max-w-none whitespace-pre-wrap break-words"><Texto valor={corpo} /></p>}
        <p className={cn('mt-0.5 flex max-w-none items-center justify-end gap-1 text-[10px]', m.minha ? 'text-primary-foreground/70' : 'text-muted-foreground')}>
          {horaDaMensagem(m.created)}
          {estado && (
            <span className="inline-flex" title={texto} data-estado={estado}>
              {estado === 'vista' ? <CheckCheck className="h-3.5 w-3.5 text-sky-200" aria-hidden="true" /> : <Check className="h-3.5 w-3.5" aria-hidden="true" />}
              <span className="sr-only">{texto}</span>
            </span>
          )}
        </p>
      </div>
      {!m.minha && onResponder && (
        <Button type="button" size="icon" variant="ghost" className={cn(BOTAO_DA_MENSAGEM, 'md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100')}
          aria-label={`Responder a ${m.autor_nome}`} onClick={() => onResponder(m)}><Reply className="h-4 w-4 md:h-3.5 md:w-3.5" /></Button>
      )}
      {!m.minha && opcoes}
    </div>
  );
});

/** Procura em todas as fontes ao mesmo tempo (ou só numa conversa). Uma fonte que falhe não esconde as outras. */
async function procurarEm(fontes, texto, conversaId) {
  if (conversaId) return fonteDe(conversaId).procurar(texto, conversaId);
  const partes = await Promise.allSettled(fontes.map((f) => f.procurar(texto, null)));
  const certas = partes.filter((p) => p.status === 'fulfilled');
  if (!certas.length) throw partes[0].reason;
  return certas.flatMap((p) => p.value || []).sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
}

/** Procurar nas conversas (todas, ou só na aberta): os resultados levam à mensagem. */
function Procura({ conversaId = null, fontes, titulos, onEscolher, onFechar, autoFocus = false }) {
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState({ aProcurar: false, resultados: null, erro: '' });
  useEffect(() => {
    const t = texto.trim();
    if (t.length < 2) { setEstado({ aProcurar: false, resultados: null, erro: '' }); return undefined; }
    let vivo = true;
    setEstado((e) => ({ ...e, aProcurar: true }));
    const id = setTimeout(() => {
      procurarEm(fontes, t, conversaId)
        .then((r) => { if (vivo) setEstado({ aProcurar: false, resultados: r || [], erro: '' }); })
        .catch((err) => { if (vivo) setEstado({ aProcurar: false, resultados: null, erro: err.message }); });
    }, 350);
    return () => { vivo = false; clearTimeout(id); };
  }, [texto, conversaId, fontes]);
  return (
    <div className="space-y-2" role="search">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus={autoFocus}
          placeholder={conversaId ? 'Procurar nesta conversa…' : 'Procurar nas conversas…'} aria-label={conversaId ? 'Procurar nesta conversa' : 'Procurar nas conversas'}
          className="pl-8 pr-8 [&::-webkit-search-cancel-button]:hidden" onKeyDown={(e) => { if (e.key === 'Escape') { setTexto(''); onFechar?.(); } }} />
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
              <li key={`${r.conversa_id}:${r.id}`}>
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

const VAZIAS = { id: null, lista: [], fim: false, doTelemovel: false };
const porFonte = (lista) => (lista || []).reduce((o, c) => { const f = fonteDe(c.id).id; return { ...o, [f]: [...(o[f] || []), c] }; }, {});

/**
 * O módulo de chat da app e do site: um só ecrã para todas as conversas. As fontes estão em lib/fontesDasConversas.js: a
 * colportagem (a equipa, os grupos, os colegas), a comunidade (a sala dos leitores e as privadas) e os pedidos à livraria.
 * `modo`:
 *
 * - 'colportor' (a app e a área do colportor): as da colportagem primeiro, e depois as outras da mesma conta;
 * - 'comunidade' (/comunidade/mensagens): a sala e as privadas primeiro; as da colportagem só a quem é colportor activo;
 * - 'equipa' (o painel): só as conversas dos colportores com a equipa e os grupos.
 *
 * A conversa aberta fica em `aberta`/`onAbrir` (o endereço guarda-a, para os avisos a abrirem directamente). As conversas e
 * as fotografias ficam guardadas no telemóvel (lib/conversasNoTelemovel). `onPerfil(chave)` abre o perfil de um leitor.
 * `preencher`: ocupa a altura que lhe dão, com as mensagens a deslocar-se por dentro e a caixa de escrita sempre à vista.
 */
export default function ConversasColportagem({ modo = 'colportor', aberta = null, onAbrir, onNaoLidas, onPerfil, preencher = false }) {
  const { toast } = useToast();
  const { user, canAccessAdmin: equipa = false } = useAuth() || {};
  const conta = user?.id || null;
  const ficha = useColporteurMe(conta, { enabled: modo === 'comunidade' });
  const colportor = modo === 'colportor' || (modo === 'comunidade' && ficha?.status === 'activo');
  // Quem é da equipa responde aos pedidos no painel (Atendimento): só tem aqui o seu, se abriu o aviso dele.
  const comPedidos = !equipa || fonteDe(aberta) === FONTES.livraria;
  const fontes = useMemo(() => {
    if (modo === 'equipa') return [FONTES.colportagem];
    const pedidos = comPedidos ? [FONTES.livraria] : [];
    if (modo === 'colportor') return [FONTES.colportagem, ...pedidos, FONTES.comunidade];
    return [FONTES.comunidade, ...pedidos, ...(colportor ? [FONTES.colportagem] : [])];
  }, [modo, colportor, comPedidos]);
  const principal = fontes[0];
  const fonte = fonteDe(aberta);

  const [listas, setListas] = useState({}); // id da fonte → as suas conversas
  const [falhou, setFalhou] = useState('');
  const [mensagens, setMensagens] = useState(VAZIAS);
  const [semRede, setSemRede] = useState(false);
  const [indisponivel, setIndisponivel] = useState(null); // a conversa que já não existe ou não é minha
  const [novasDesde, setNovasDesde] = useState({ id: null, mensagem: null });
  const [textos, setTextos] = useState({}); // o que ficou por enviar, por conversa (guarda-se no telemóvel)
  const [rascunhosDe, setRascunhosDe] = useState(null); // a conta cujos rascunhos já se leram
  const [aEnviar, setAEnviar] = useState(false);
  const [respondendo, setRespondendo] = useState(null);
  const [foto, setFoto] = useState(null); // { ficheiro, previa }
  const [rapidas, setRapidas] = useState(false);
  const [procurarAqui, setProcurarAqui] = useState(false);
  const [destaque, setDestaque] = useState(null);
  const [procurada, setProcurada] = useState(null);
  const [vista, setVista] = useState(null); // a fotografia aberta: { url, blob, doTelemovel, created }
  const [colegas, setColegas] = useState(null);
  const [escolhido, setEscolhido] = useState('');
  const [escolherLeitor, setEscolherLeitor] = useState(null); // null: ainda não se abriu nesta visita, e não se monta
  const [pergunta, setPergunta] = useState(null); // { tipo: 'denunciar' | 'apagar' | 'bloquear', m }
  const [ocupado, setOcupado] = useState(false);
  const [eu, setEu] = useState(null); // { key, photo }: a minha chave de leitor e a fotografia que pus nas conversas
  const [aMudarFoto, setAMudarFoto] = useState(''); // 'minha' ou 'conversa'
  const [haNovas, setHaNovas] = useState(false); // chegaram mensagens com a pessoa a ler mais acima
  const [noTelemovel] = useState(tecladoDoEcra);
  const fundo = useRef(null);
  const rolo = useRef(null);
  const caixa = useRef(null);
  const camara = useRef(null);
  const galeria = useRef(null);
  const abertaAgora = useRef(aberta);
  abertaAgora.current = aberta;
  const todas = useRef({}); // o que se guarda no telemóvel: as listas de todas as fontes, também as que este modo não mostra
  const avisar = useCallback((title, description) => toast({ variant: 'destructive', title, description }), [toast]);

  const texto = textos[aberta] || '';
  const escrever = useCallback((id, valor) => setTextos((t) => ({ ...t, [id]: typeof valor === 'function' ? valor(t[id] || '') : valor })), []);

  // o que está guardado no telemóvel aparece logo, antes da Internet responder
  useEffect(() => {
    if (!conta) return;
    const guardadas = conversasGuardadas(conta);
    // Uma fonte sem conversas também conta como lida, se se pediu há pouco.
    todas.current = { ...Object.fromEntries(fontesFrescas(conta).map((f) => [f, []])), ...porFonte(guardadas) };
    if (guardadas) setListas((l) => ({ ...todas.current, ...l }));
    setTextos((t) => ({ ...rascunhosGuardados(conta), ...t }));
    setRascunhosDe(conta);
  }, [conta]);
  // No telemóvel, a lista e a conversa são dois ecrãs: sem isto, o que se escreveu perdia-se ao voltar atrás.
  useEffect(() => { if (conta && rascunhosDe === conta) guardarRascunhos(conta, textos); }, [textos, rascunhosDe, conta]);

  useEffect(() => {
    if (!conta || modo === 'equipa') return undefined;
    let vivo = true;
    loadMyChatPhoto(conta).then((x) => { if (vivo) setEu(x); }).catch(() => {}); // sem rede ou sem a migração: fica sem fotografia
    return () => { vivo = false; };
  }, [conta, modo]);

  // Quando se acabou de ler cada conversa: uma lista pedida antes disso ainda a traz com mensagens por ler.
  const lidasEm = useRef({});
  const listadasEm = useRef({}); // e quando se pediu a lista de cada fonte
  const carregarLista = useCallback((quais = fontes) => Promise.all(quais.map(async (f) => {
    const pedidaEm = Date.now();
    try {
      const l = ((await f.listar({ conta, aberta: abertaAgora.current })) || []).map((c) => (lidasEm.current[c.id] >= pedidaEm ? { ...c, nao_lidas: 0 } : c));
      todas.current = { ...todas.current, [f.id]: l };
      listadasEm.current[f.id] = pedidaEm;
      if (conta) guardarConversas(conta, Object.values(todas.current).flat(), listadasEm.current);
      setListas((x) => ({ ...x, [f.id]: l }));
      if (f === principal) setFalhou('');
    } catch (err) {
      // Uma fonte que falhe não estraga as outras: só a principal diz o que se passou.
      if (f !== principal) return;
      setListas((x) => (x[f.id] ? x : { ...x, [f.id]: [] }));
      if (modo === 'comunidade') setFalhou(err.message);
      else if (!/Só para colportores/.test(err.message) && !/fetch|network|internet/i.test(err.message)) avisar('Não foi possível abrir as conversas', err.message);
    }
  })), [fontes, principal, conta, modo, avisar]);

  const marcarLida = useCallback((f, id) => {
    lidasEm.current[id] = Date.now();
    const semNumero = (l) => (l?.some((c) => c.id === id && c.nao_lidas > 0) ? l.map((c) => (c.id === id ? { ...c, nao_lidas: 0 } : c)) : l);
    if (semNumero(todas.current[f.id]) !== todas.current[f.id]) {
      todas.current = { ...todas.current, [f.id]: semNumero(todas.current[f.id]) };
      if (conta) guardarConversas(conta, Object.values(todas.current).flat(), listadasEm.current);
    }
    setListas((x) => (semNumero(x[f.id]) === x[f.id] ? x : { ...x, [f.id]: semNumero(x[f.id]) }));
  }, [conta]);

  const carregarAberta = useCallback(async (id = aberta) => {
    if (!id) return;
    const f = fonteDe(id);
    try {
      const lista = (await f.ler(id, conta)) || [];
      // Ler marca as mensagens e os avisos desta conversa: o sino do site actualiza-se logo.
      if (lista.some((m) => m.nova)) Promise.resolve(f.marcar?.(id)).then(() => refreshNotifications({ force: true }));
      marcarLida(f, id);
      if (abertaAgora.current !== id) return;
      setSemRede(false);
      setIndisponivel(null);
      setMensagens((m) => {
        // Mantém as mensagens anteriores já carregadas (a leitura traz só as últimas), a não ser que entretanto tenham
        // chegado tantas que ficava um buraco no meio: as anteriores voltam a pedir-se.
        const primeira = lista[0]?.id;
        const cheia = f.pagina > 0 && lista.length >= f.pagina;
        if (m.id === id && !m.doTelemovel && m.lista.length && lista.length && f.pagina && !(cheia && m.lista.at(-1).id < primeira)) {
          return { id, lista: [...m.lista.filter((x) => x.id < primeira), ...lista], fim: m.fim, doTelemovel: false };
        }
        return { id, lista, fim: !cheia, doTelemovel: false };
      });
      setNovasDesde((n) => (n.id === id ? n : { id, mensagem: primeiraNova(lista) }));
      if (conta && id !== LIVRARIA_NOVA) guardarMensagens(conta, id, lista);
    } catch (err) {
      if (abertaAgora.current !== id) return;
      if (err.status === 'missing') {
        setIndisponivel(id);
        setMensagens({ ...VAZIAS, id, fim: true });
        return;
      }
      const guardadas = conta ? mensagensGuardadas(conta, id) : null;
      if (guardadas) {
        setSemRede(true);
        setMensagens((m) => (m.id === id ? m : { id, lista: guardadas, fim: true, doTelemovel: true }));
      } else {
        avisar('Não foi possível abrir a conversa', err.message);
      }
    }
  }, [aberta, conta, avisar, marcarLida]);

  const limparFoto = useCallback(() => {
    setFoto((f) => { if (f?.previa) URL.revokeObjectURL(f.previa); return null; });
  }, []);

  const montado = useRef(false); // depois da primeira vez, que já pede as listas que faltam
  // Ao abrir uma conversa vindo da lista, a lista guardada tem segundos: pede-se só o que lá falta.
  useEffect(() => {
    const id = abertaAgora.current;
    const frescas = id && conta ? fontesFrescas(conta) : [];
    carregarLista(fontes.filter((f) => !frescas.includes(f.id) || (f === fonteDe(id) && !todas.current[f.id]?.some((c) => c.id === id))));
  }, [carregarLista, conta, fontes]);
  useEffect(() => {
    setRespondendo(null);
    setProcurarAqui(false);
    setRapidas(false);
    setPergunta(null);
    setHaNovas(false);
    setIndisponivel(null);
    limparFoto();
    if (!aberta) { setNovasDesde({ id: null, mensagem: null }); return; }
    const guardadas = conta ? mensagensGuardadas(conta, aberta) : null;
    setMensagens(guardadas ? { id: aberta, lista: guardadas, fim: true, doTelemovel: true } : VAZIAS);
    const daAberta = fonteDe(aberta);
    carregarAberta(aberta);
    // Uma conversa acabada de criar ainda não está na lista.
    if (montado.current && !todas.current[daAberta.id]?.some((c) => c.id === aberta)) carregarLista(fontes.filter((f) => f === daAberta));
  }, [aberta, conta]); // eslint-disable-line react-hooks/exhaustive-deps -- só quando muda a aberta
  useEffect(() => { montado.current = true; }, []);

  // na hora, pelo sinal (mensagens novas e o ✓✓); e de tempos a tempos, sem ele (sem Internet ou o tempo real em baixo)
  const recarregar = (quais) => {
    if (!quais.length) return;
    carregarLista(quais);
    if (aberta && quais.includes(fonte)) carregarAberta(aberta);
  };
  const ligado = useSignal(modo === 'equipa' ? 'painel' : accountTopic(user?.id), fontes.map((f) => f.sinal), (evento, _dados, sinais) => {
    const eventos = new Set((sinais || [{ event: evento }]).map((s) => s.event));
    recarregar(fontes.filter((f) => eventos.has(f.sinal)));
  });
  // A sala é de todos: o sinal vem pelo canal público da comunidade.
  useSignal('comunidade', 'sala', () => recarregar([FONTES.comunidade]), { enabled: !!conta && fontes.includes(FONTES.comunidade), isPrivate: false, debounceMs: 800 });
  const volta = useRef(0);
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      volta.current += 1;
      carregarLista(ligado || volta.current % VOLTAS_DAS_OUTRAS === 0 ? fontes : fontes.filter((f) => f === principal || f === fonte));
      if (aberta) carregarAberta(aberta);
    }, ligado ? 60000 : 12000);
    return () => clearInterval(t);
  }, [ligado, aberta, fontes, principal, fonte, carregarLista, carregarAberta]);

  const grupos = useMemo(() => fontes.map((f) => ({ fonte: f, lista: listas[f.id] || [] })).filter((g) => g.lista.length), [fontes, listas]);
  const conversas = useMemo(() => (listas[principal.id] ? grupos.flatMap((g) => g.lista) : null), [listas, principal, grupos]);
  const totalPorLer = conversas ? porLer(conversas) : null;
  useEffect(() => { if (totalPorLer !== null) onNaoLidas?.(totalPorLer); }, [totalPorLer]); // eslint-disable-line react-hooks/exhaustive-deps -- só quando o número muda

  // Ao abrir, vai para a linha «Mensagens novas», ou para o fim. Depois, segue as que chegam a quem está no fim; a quem lê
  // mais acima mostra um botão, em vez de lhe tirar a página da frente. `noFim`: o fim da conversa está à vista.
  const noFim = useRef(true);
  const lugar = useRef({ id: null, linha: null, primeira: null, ultima: null, altura: 0 });
  const linhaNova = novasDesde.id === aberta ? novasDesde.mensagem : null;
  const irAoFim = useCallback(() => {
    setHaNovas(false);
    noFim.current = true;
    if (preencher && rolo.current) rolo.current.scrollTop = rolo.current.scrollHeight;
    else fundo.current?.scrollIntoView?.({ block: 'end' });
  }, [preencher]);
  useEffect(() => {
    if (!aberta || !fundo.current || typeof IntersectionObserver !== 'function') return undefined;
    const io = new IntersectionObserver(([e]) => {
      noFim.current = e.isIntersecting;
      if (e.isIntersecting) setHaNovas(false);
    });
    io.observe(fundo.current);
    return () => io.disconnect();
  }, [aberta]);
  useLayoutEffect(() => {
    if (mensagens.id !== aberta || !mensagens.lista.length) return;
    const antes = lugar.current;
    const ultima = mensagens.lista.at(-1);
    const primeira = mensagens.lista[0].id;
    const linha = linhaNova ? document.querySelector('[data-novas]') : null;
    if (destaque) { /* a procura já levou à mensagem certa */ } else if (antes.id !== aberta || (linha && antes.linha !== linhaNova)) {
      if (!linha) irAoFim();
      else if (preencher && rolo.current) rolo.current.scrollTop = Math.max(0, linha.offsetTop - 72);
      else linha.scrollIntoView?.({ block: 'center' });
    } else if (ultima.id !== antes.ultima) {
      if (noFim.current || ultima.minha) irAoFim(); else setHaNovas(true);
    } else if (preencher && rolo.current && primeira !== antes.primeira) {
      rolo.current.scrollTop += rolo.current.scrollHeight - antes.altura; // as anteriores entram por cima sem o ecrã saltar
    }
    lugar.current = { id: aberta, linha: linhaNova, primeira, ultima: ultima.id, altura: rolo.current?.scrollHeight || 0 };
  }, [mensagens, aberta, linhaNova, preencher, irAoFim]); // eslint-disable-line react-hooks/exhaustive-deps -- o destaque tem o seu efeito
  // O teclado abriu ou a caixa cresceu: quem estava no fim continua no fim.
  useEffect(() => {
    const el = rolo.current;
    if (!preencher || !el || typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(() => { if (noFim.current) el.scrollTop = el.scrollHeight; });
    ro.observe(el);
    return () => ro.disconnect();
  }, [preencher, aberta]);

  const irPara = useCallback((id) => {
    const el = document.getElementById(`mensagem-${id}`);
    if (el) {
      if (preencher && rolo.current) rolo.current.scrollTo({ top: el.offsetTop - rolo.current.clientHeight / 2, behavior: 'smooth' });
      else el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      setDestaque(id);
    } else setProcurada(id); // é mais antiga: carregam-se as anteriores até a encontrar
  }, [preencher]);
  useEffect(() => {
    if (!destaque) return undefined;
    const t = setTimeout(() => setDestaque(null), 2500);
    return () => clearTimeout(t);
  }, [destaque]);

  const anteriores = async () => {
    const primeira = mensagens.lista[0]?.id;
    if (!primeira) return null;
    try {
      const mais = (await fonte.ler(aberta, conta, primeira)) || [];
      setMensagens((m) => (m.id === aberta ? { ...m, lista: [...mais, ...m.lista], fim: mais.length < fonte.pagina } : m));
      return mais;
    } catch (err) {
      avisar('Sem Internet', err.message);
      return null;
    }
  };

  // um resultado da procura ou uma citação: leva à mensagem (carrega as anteriores até a encontrar)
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
      anteriores().then((mais) => { if (!mais) setProcurada(null); });
    } else {
      setProcurada(null);
      toast({ title: 'Mensagem indisponível', description: 'Já não está na conversa.' });
    }
  }, [procurada, mensagens]); // eslint-disable-line react-hooks/exhaustive-deps -- segue as mensagens carregadas

  const escolherFoto = (ficheiro) => {
    if (!ficheiro) return;
    const problema = problemaDoFicheiro(ficheiro);
    if (problema) { avisar('Fotografia', problema); return; }
    limparFoto();
    setFoto({ ficheiro, previa: typeof URL.createObjectURL === 'function' ? URL.createObjectURL(ficheiro) : '' });
    setTimeout(() => caixa.current?.focus?.(), 0);
  };

  const enviar = async () => {
    const id = aberta;
    const enviado = texto;
    const corpo = enviado.trim();
    if ((!corpo && !foto) || !id || aEnviar) return;
    setAEnviar(true);
    try {
      let anexo = null;
      if (foto) {
        // Se a mensagem falhar depois de a fotografia seguir, tentar outra vez não a volta a enviar.
        const carregada = foto.carregada || await fonte.carregarFoto(id, { conta, chave: eu?.key || '' }, foto.ficheiro);
        setFoto((f) => (f && f.ficheiro === foto.ficheiro ? { ...f, carregada } : f));
        anexo = { caminho: carregada.caminho, largura: carregada.largura, altura: carregada.altura };
        guardarFotografiaEnviada(carregada.caminho, carregada.blob);
      }
      const r = await fonte.enviar(id, corpo, { respondeA: respondendo?.id || null, anexo });
      // O que se escreveu enquanto a mensagem seguia fica na caixa.
      escrever(id, (agora) => (agora.startsWith(enviado) ? agora.slice(enviado.length).trimStart() : agora));
      if (abertaAgora.current !== id) return;
      setRespondendo(null);
      setRapidas(false);
      limparFoto();
      if (r?.conversa) { onAbrir?.(r.conversa, { replace: true }); return; } // a primeira mensagem criou a conversa
      noFim.current = true;
      await carregarAberta(id);
      carregarLista([fonte]);
    } catch (err) {
      avisar('Não foi enviada', err.message);
      if (fonte !== FONTES.colportagem) carregarLista([fonte]); // pode ter mudado alguma coisa do outro lado
    } finally {
      setAEnviar(false);
    }
  };

  const usarRapida = (frase) => {
    escrever(aberta, (t) => (t.trim() ? `${t.trimEnd()} ${frase}` : frase));
    setRapidas(false);
    setTimeout(() => caixa.current?.focus?.(), 0);
  };
  const responder = useCallback((m) => {
    setRespondendo(m);
    setTimeout(() => caixa.current?.focus?.(), 0);
  }, []);

  const verRetrato = async (caminho) => {
    if (/^https?:/.test(caminho)) { setVista({ url: caminho, blob: null, retrato: true }); return; }
    try { setVista({ ...(await fotografiaDaConversa(caminho, assinar)), retrato: true }); } catch { avisar('Fotografia indisponível sem Internet'); }
  };

  const abrirEquipa = async () => {
    try { onAbrir?.(await conversaComEquipa()); } catch (err) { avisar('Não foi possível', err.message); }
  };
  // O pedido que ainda está em curso continua-se; sem nenhum, começa-se outro com a primeira mensagem.
  const abrirLivraria = () => onAbrir?.((listas.livraria || []).find((c) => !c.barreira)?.id || LIVRARIA_NOVA);
  const abrirColega = async () => {
    if (!escolhido) return;
    try {
      onAbrir?.(await conversaDirecta(escolhido));
      setEscolhido('');
      setColegas(null);
    } catch (err) { avisar('Não foi possível', err.message); }
  };

  // As acções das mensagens da comunidade, sempre as mesmas funções: uma mensagem nova não volta a desenhar as outras.
  const tirar = useCallback((sai) => setMensagens((m) => ({ ...m, lista: m.lista.filter((x) => !sai(x)) })), []);
  const em = useMemo(() => ({
    privado: async (m) => { try { onAbrir?.(await openChat(m.autor_chave)); } catch (err) { avisar('Não foi possível', err.message); } },
    copiar: (m) => { navigator.clipboard?.writeText(m.corpo).then(() => toast({ title: 'Texto copiado.' })).catch(() => avisar('Não foi possível copiar')); },
    perguntar: (tipo, m) => setPergunta({ tipo, m }),
    ocultar: async (m) => {
      try { await moderateMessage(m.id, 'ocultar'); tirar((x) => x.id === m.id); toast({ title: 'Mensagem ocultada.' }); } catch (err) { avisar('Não foi possível', err.message); }
    },
    retirarFoto: async (m) => {
      try {
        await removeReaderPhoto(m.autor_chave);
        apagarImagem(m.autor_foto);
        setMensagens((x) => ({ ...x, lista: x.lista.map((y) => (y.autor_chave === m.autor_chave ? { ...y, autor_foto: '' } : y)) }));
        toast({ title: 'Fotografia retirada.' });
      } catch (err) { avisar('Não foi possível', err.message); }
    },
  }), [avisar, tirar, toast]); // eslint-disable-line react-hooks/exhaustive-deps -- `onAbrir` só muda o endereço
  const fazer = async (motivo) => {
    const { tipo, m } = pergunta;
    setOcupado(true);
    try {
      if (tipo === 'denunciar') {
        await reportMessage(m.id, motivo);
        toast({ title: 'Obrigado.', description: 'A equipa vai rever esta mensagem.' });
      } else if (tipo === 'apagar') {
        await deleteMessage(m.id);
        apagarImagem(m.anexo?.caminho);
        tirar((x) => x.id === m.id);
        setRespondendo((r) => (r?.id === m.id ? null : r));
      } else {
        await carregarBloqueios(conta);
        const erro = await bloquearPessoa(conta, m.autor_chave, m.autor_nome);
        if (erro) throw new Error(erro);
        if (atual?.tipo === 'sala') tirar((x) => x.autor_chave === m.autor_chave);
        toast({ title: `Bloqueou ${m.autor_nome}.` });
      }
      carregarAberta(aberta);
      carregarLista([FONTES.comunidade]);
    } catch (err) {
      avisar('Não foi possível', err.message);
    } finally {
      setOcupado(false);
      setPergunta(null);
    }
  };
  const desbloquear = async () => {
    await carregarBloqueios(conta);
    const erro = await desbloquearPessoa(conta, atual?.chave);
    if (erro) avisar('Não foi possível', erro); else carregarLista([FONTES.comunidade]);
  };
  const ligarMensagens = async () => {
    try { await setCommunityMessages(conta, true); carregarLista([FONTES.comunidade]); } catch { avisar('Não foi possível ligar as mensagens', 'Tente de novo.'); }
  };

  const atual = useMemo(() => (aberta === LIVRARIA_NOVA ? { id: aberta, tipo: 'livraria', titulo: 'Falar com a livraria', imagens: false } : (conversas || []).find((c) => c.id === aberta) || null), [conversas, aberta]);
  const barreira = indisponivel === aberta && aberta ? 'sem-acesso' : atual?.barreira || '';
  // As imagens esperam pela regra da conversa (`imagens`); nas da colportagem, pode-se sempre.
  const comImagens = fonte.anexos && (fonte === FONTES.colportagem || !!atual?.imagens);
  // A caixa cresce com o texto; ao virar o telemóvel, volta a medir-se.
  useLayoutEffect(() => { ajustarCaixa(caixa.current); }, [texto, aberta, pergunta, barreira, comImagens]);
  useEffect(() => {
    const medir = () => ajustarCaixa(caixa.current);
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, []);

  /** Grava a fotografia de um ícone (`ficheiro` null retira-a): a minha, a da sala ou a do grupo aberto. */
  const mudarFotografia = async (ficheiro) => {
    const minha = aMudarFoto === 'minha';
    const antiga = minha ? eu?.photo : atual?.foto;
    const pasta = minha ? `perfil/${eu.key}` : atual.tipo === 'sala' ? 'sala' : `grupos/${atual.grupo_id}`;
    const nova = ficheiro ? await carregarRetrato(pasta, ficheiro) : { caminho: '' };
    if (nova.caminho) guardarFotografiaEnviada(nova.caminho, nova.blob);
    if (minha) {
      try { await setMyChatPhoto(conta, nova.caminho); } catch { throw new Error('Não foi possível gravar a fotografia. Tente outra vez.'); }
      setEu((x) => ({ ...x, photo: nova.caminho }));
    } else {
      await (atual.tipo === 'sala' ? setRoomPhoto(nova.caminho) : mudarFotoDoGrupo(atual.grupo_id, nova.caminho));
      carregarLista([fonte]);
    }
    apagarImagem(antiga);
  };
  const titulos = useMemo(() => Object.fromEntries((conversas || []).map((c) => [c.id, c.titulo || TIPOS_DE_CONVERSA[c.tipo]])), [conversas]);
  const dias = useMemo(() => mensagensPorDia(mensagens.id === aberta ? mensagens.lista : []), [mensagens, aberta]);
  const frases = MENSAGENS_RAPIDAS[modo === 'equipa' ? 'equipa' : 'colportor'];

  const lista = (
    <div className={cn('min-w-0 space-y-3', aberta && 'hidden md:block', preencher && 'md:overflow-y-auto md:pr-1')}>
      {modo !== 'equipa' && eu?.key && (
        <button type="button" onClick={() => setAMudarFoto('minha')} className="flex w-full items-center gap-3 rounded-xl px-1 py-1 text-left hover:bg-muted/50" data-minha-foto>
          <Retrato foto={eu.photo} nome={user?.name || user?.email} chave={eu.key} className="h-10 w-10 text-sm" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{user?.name || 'A minha conta'}</span>
            <span className="block text-xs text-primary">{eu.photo ? 'Mudar a minha fotografia' : 'Pôr a minha fotografia'}</span>
          </span>
        </button>
      )}
      {modo !== 'equipa' && (
        <div className="flex flex-wrap gap-2">
          {colportor && (
            <>
              <Button size="sm" variant="outline" onClick={abrirEquipa}><Headset className="h-4 w-4" />Falar com a equipa</Button>
              <Button size="sm" variant="outline" onClick={() => (colegas ? setColegas(null) : carregarColegas().then(setColegas).catch(() => setColegas([])))}>
                <MessageSquarePlus className="h-4 w-4" />Com um colega
              </Button>
            </>
          )}
          <Button size="sm" variant="outline" onClick={() => setEscolherLeitor(true)}><UserRound className="h-4 w-4" />Com um leitor</Button>
          {!colportor && !equipa && <Button size="sm" variant="outline" onClick={abrirLivraria}><Store className="h-4 w-4" />Com a livraria</Button>}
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
      {conversas?.length > 0 && <Procura fontes={fontes} titulos={titulos} onEscolher={escolherResultado} />}
      {conversas === null ? (
        <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
      ) : falhou && conversas.length === 0 ? (
        <div className="space-y-2 rounded-xl border border-dashed border-border p-4 text-center text-sm" role="alert">
          <p>{falhou}</p>
          <Button size="sm" variant="outline" onClick={() => carregarLista()}><RefreshCw className="h-4 w-4" />Tentar outra vez</Button>
        </div>
      ) : conversas.length === 0 ? (
        <p className="text-sm text-muted-foreground">{modo === 'equipa' ? 'Ainda nenhum colportor escreveu à equipa.' : colportor ? 'Ainda sem conversas. Fale com a equipa ou com um colega; os grupos aparecem aqui quando entrar num.' : 'Ainda sem conversas.'}</p>
      ) : grupos.map((g) => (
        <section key={g.fonte.id} aria-label={g.fonte.nome} data-fonte={g.fonte.id}>
          {grupos.length > 1 && <h2 className="mb-1.5 mt-1 font-sans text-xs font-semibold tracking-normal text-muted-foreground md:text-xs lg:text-xs">{g.fonte.nome}</h2>}
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {g.lista.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onAbrir?.(c.id)} aria-current={c.id === aberta ? 'true' : undefined} data-conversa={c.id}
                  className={cn('flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-muted/50', c.id === aberta && 'bg-muted')}>
                  <Retrato foto={c.foto} nome={nomeDe(c)} chave={c.chave} icone={iconeDe(c, modo)} className="h-10 w-10 text-sm" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn('truncate', c.nao_lidas > 0 ? 'font-semibold' : 'font-medium')}>{c.titulo || TIPOS_DE_CONVERSA[c.tipo]}</span>
                      {c.ultima_em && <span className={cn('shrink-0 text-[11px]', c.nao_lidas > 0 ? 'font-semibold text-primary' : 'text-muted-foreground')}>{quandoFoi(c.ultima_em)}</span>}
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1 truncate text-xs text-muted-foreground">
                        {c.ultima?.anexo && <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        <span className="truncate">{c.id !== aberta && textos[c.id]?.trim() && !c.barreira ? <><span className="font-semibold text-primary" data-rascunho>Rascunho:</span> {textos[c.id]}</> : c.barreira === 'bloqueou' ? 'Bloqueou esta pessoa' : c.ultima ? ultimaEmLinha(c) : c.resumo || (c.tipo === 'sala' ? 'Uma conversa aberta a todos os leitores' : TIPOS_DE_CONVERSA[c.tipo])}</span>
                      </span>
                      {c.nao_lidas > 0 && <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground" aria-label={`${c.nao_lidas} por ler`}>{c.nao_lidas > 99 ? '99+' : c.nao_lidas}</span>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );

  // No telemóvel, ao escrever, fica só o botão da galeria: a caixa ganha o lugar dos outros.
  const aEscrever = texto.trim() ? 'max-md:hidden' : '';
  const podeEnviar = !aEnviar && (texto.trim() || foto);
  const conversa = aberta && (
    <section className={cn('flex min-w-0 flex-col', preencher ? 'h-full min-h-0 bg-card md:overflow-hidden md:rounded-xl md:border md:border-border' : cn('min-h-[60vh] rounded-xl border border-border md:min-h-[28rem]', modo === 'colportor' && 'max-md:min-h-[calc(100dvh-14rem)] max-md:rounded-none max-md:border-0'))} aria-label={atual?.titulo || 'Conversa'}>
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Button size="icon" variant="ghost" className="-ml-1.5 h-10 w-10 md:hidden" aria-label="Voltar às conversas" onClick={() => onAbrir?.(null)}><ArrowLeft className="h-4 w-4" /></Button>
        {atual && (atual.pode_foto || atual.foto ? (
          <button type="button" className="shrink-0 rounded-full focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring" data-foto-da-conversa
            aria-label={atual.pode_foto ? `Mudar a imagem de ${atual.titulo}` : `Ver a fotografia de ${atual.titulo}`}
            onClick={() => (atual.pode_foto ? setAMudarFoto('conversa') : verRetrato(atual.foto))}>
            <Retrato foto={atual.foto} nome={nomeDe(atual)} chave={atual.chave} icone={iconeDe(atual, modo)} />
          </button>
        ) : <Retrato nome={nomeDe(atual)} chave={atual.chave} icone={iconeDe(atual, modo)} />)}
        {/* No telemóvel, o tipo vai por baixo do título, para o título ter a linha toda. */}
        <div className="min-w-0 flex-1">
          <p className="max-w-none truncate font-semibold leading-tight">{atual?.titulo || 'Conversa'}</p>
          {atual && <p className="max-w-none truncate text-xs text-muted-foreground md:hidden" data-tipo>{SUBTITULO[atual.tipo] || atual.resumo || TIPOS_DE_CONVERSA[atual.tipo]}</p>}
        </div>
        {atual && <span className="hidden shrink-0 md:inline-flex"><Pill tone="muted">{TIPOS_DE_CONVERSA[atual.tipo]}</Pill></span>}
        <Button size="icon" variant="ghost" className="h-10 w-10 md:h-8 md:w-8" aria-label="Procurar nesta conversa" aria-pressed={procurarAqui}
          onClick={() => setProcurarAqui((v) => !v)}><Search className="h-4 w-4" /></Button>
        {atual?.tipo === 'leitor' && (onPerfil || !atual.equipa) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="ghost" className="-ml-1 h-10 w-10 md:h-8 md:w-8" aria-label="Opções da conversa"><MoreHorizontal className="h-4 w-4" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onPerfil && <DropdownMenuItem onSelect={() => onPerfil(atual.chave)}><UserRound className="mr-1 h-4 w-4" aria-hidden="true" /> Ver o perfil</DropdownMenuItem>}
              {atual.barreira === 'bloqueou'
                ? <DropdownMenuItem onSelect={desbloquear}><UserX className="mr-1 h-4 w-4" aria-hidden="true" /> Desbloquear {primeiroNome(atual.titulo)}</DropdownMenuItem>
                : !atual.equipa && <DropdownMenuItem onSelect={() => em.perguntar('bloquear', { autor_chave: atual.chave, autor_nome: atual.titulo })}><UserX className="mr-1 h-4 w-4" aria-hidden="true" /> Bloquear {primeiroNome(atual.titulo)}</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>
      {procurarAqui && (
        <div className="border-b border-border p-2">
          <Procura conversaId={aberta} fontes={fontes} titulos={titulos} onEscolher={escolherResultado} onFechar={() => setProcurarAqui(false)} autoFocus />
        </div>
      )}
      {semRede && (
        <p className="flex items-center gap-2 border-b border-border bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" role="status">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />Sem Internet: estas são as mensagens guardadas no telemóvel.
        </p>
      )}
      <div ref={rolo} className={cn('flex-1 space-y-3 overflow-y-auto px-3 py-3', preencher && 'relative min-h-0 overscroll-contain [overflow-anchor:none]')} aria-live="polite">
        {mensagens.fim && !indisponivel && <Introducao tipo={atual?.tipo} imagens={comImagens} />}
        {!mensagens.fim && mensagens.lista.length > 0 && (
          <div className="text-center"><Button size="sm" variant="ghost" onClick={anteriores}>Mensagens anteriores</Button></div>
        )}
        {dias.length === 0 && (mensagens.id === aberta || fonte === FONTES.colportagem) && !barreira && <p className="py-6 text-center text-sm text-muted-foreground">Ainda sem mensagens. Escreva a primeira.</p>}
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
                <Mensagem m={m} tipo={atual?.tipo} destaque={destaque === m.id} equipa={equipa} em={fonte === FONTES.comunidade ? em : null}
                  onResponder={fonte.respostas && !barreira ? responder : null} onIrPara={irPara} onAbrirFoto={setVista} />
              </React.Fragment>
            ))}
          </div>
        ))}
        {/* A margem é a da caixa de escrita e da barra da app: ir ao fim não deixa a última mensagem por baixo delas. */}
        <div ref={fundo} className={cn('h-px', !preencher && 'scroll-mb-[calc(var(--barra-colportor,0px)+env(safe-area-inset-bottom,0px)+5rem)]')} />
      </div>
      {haNovas && (
        <div className={cn('pointer-events-none z-10 flex justify-center', preencher ? 'relative h-0' : 'sticky bottom-[calc(var(--barra-colportor,0px)+4.5rem)] h-0')}>
          <button type="button" onClick={irAoFim} className="pointer-events-auto inline-flex h-10 -translate-y-12 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-lg" data-ir-ao-fim>
            <ArrowDown className="h-4 w-4" aria-hidden="true" />Mensagens novas
          </button>
        </div>
      )}
      {/* A caixa de escrita (ou a pergunta que a substitui) fica sempre à vista: na app, por cima da barra de baixo. */}
      <div className={cn(!preencher && 'sticky bottom-[calc(var(--barra-colportor,0px)+env(safe-area-inset-bottom,0px))] z-10 overflow-hidden rounded-b-xl bg-card')}>
        {pergunta ? (
          <Pergunta tipo={pergunta.tipo} nome={pergunta.m.autor_nome} sala={atual?.tipo === 'sala'} ocupado={ocupado} onFazer={fazer} onFechar={() => setPergunta(null)} />
        ) : barreira ? (
          <Barreira barreira={barreira} avaliar={atual?.avaliar ? pedidoDe(aberta) : ''} onDesbloquear={desbloquear} onLigar={ligarMensagens}
            onNovoPedido={() => onAbrir?.(LIVRARIA_NOVA)} onAvaliado={() => { toast({ title: 'Obrigado pela avaliação.' }); carregarLista([FONTES.livraria]); }} />
        ) : (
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
                <p className="min-w-0 max-w-none flex-1 text-xs text-muted-foreground">A fotografia vai reduzida (poupa dados). Pode escrever uma legenda.</p>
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
              {(comImagens || fonte.rapidas) && (
                <div className="flex shrink-0 items-center">
                  {fonte.rapidas && (
                    <Button type="button" size="icon" variant="ghost" className={cn('h-10 w-10', aEscrever)} aria-label="Mensagens rápidas" aria-pressed={rapidas} onClick={() => setRapidas((v) => !v)}>
                      <Zap className="h-4 w-4" />
                    </Button>
                  )}
                  <Button type="button" size="icon" variant="ghost" className={cn('h-10 w-10', aEscrever)} aria-label="Tirar uma fotografia" onClick={() => camara.current?.click()}>
                    <Camera className="h-4 w-4" />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" className="h-10 w-10" aria-label="Escolher da galeria do telemóvel" onClick={() => galeria.current?.click()}>
                    <ImageIcon className="h-4 w-4" />
                  </Button>
                </div>
              )}
              <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden" aria-hidden="true" tabIndex={-1} data-camara
                onChange={(e) => { escolherFoto(e.target.files?.[0]); e.target.value = ''; }} />
              <input ref={galeria} type="file" accept="image/*" className="hidden" aria-hidden="true" tabIndex={-1} data-galeria
                onChange={(e) => { escolherFoto(e.target.files?.[0]); e.target.value = ''; }} />
              <Textarea ref={caixa} value={texto} onChange={(e) => escrever(aberta, e.target.value)} rows={1} maxLength={2000}
                placeholder={foto ? 'Legenda (opcional)…' : noTelemovel ? 'Mensagem…' : 'Escreva uma mensagem…'}
                aria-label="Mensagem" enterKeyHint={noTelemovel ? 'enter' : 'send'} className="min-h-10 min-w-0 flex-1 resize-none"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !noTelemovel && !e.nativeEvent.isComposing) { e.preventDefault(); enviar(); } }} />
              <Button type="submit" size="icon" className="h-10 w-10 shrink-0" disabled={!podeEnviar} aria-label="Enviar">
                {aEnviar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </Button>
            </form>
          </div>
        )}
      </div>
    </section>
  );

  return (
    <div className={cn('grid gap-4 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]', preencher && 'h-full min-h-0 grid-rows-[minmax(0,1fr)]')}>
      {lista}
      {conversa || <div className="hidden items-center justify-center rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground md:flex">Escolha uma conversa.</div>}
      {escolherLeitor !== null && (
        <ReaderPicker open={escolherLeitor} onOpenChange={setEscolherLeitor} podeComecar={colportor || equipa}
          onOpened={(id) => { setEscolherLeitor(false); onAbrir?.(id); }} />
      )}
      <MudarFotografia aberta={!!aMudarFoto} onFechar={() => setAMudarFoto('')} onMudar={mudarFotografia}
        {...(aMudarFoto === 'minha'
          ? { titulo: 'A minha fotografia', texto: 'Aparece ao lado do seu nome nas conversas: às pessoas com quem conversa e, se participar na comunidade, aos leitores com conta. A fotografia da sua conta não muda.', foto: eu?.photo, nome: user?.name || user?.email, chave: eu?.key }
          : { titulo: atual?.tipo === 'sala' ? 'A imagem da sala' : 'A imagem do grupo', texto: 'Aparece no ícone da conversa, para todos os que a vêem.', foto: atual?.foto, nome: atual?.titulo, icone: atual ? iconeDe(atual, modo) : null })} />
      <VerFotografia foto={vista} titulo={atual?.titulo} onFechar={() => setVista(null)} />
    </div>
  );
}
