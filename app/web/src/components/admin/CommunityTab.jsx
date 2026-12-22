// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EyeOff, Eye, Trash2, UserMinus } from '@/icones';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { deletePost, isMissingTable, loadModerationQueue, restorePost, setHidden } from '@/lib/communityApi';
import { linkHost } from '@/lib/communityLinks';
import { FotografiaDaMensagem, Retrato } from '@/components/colportagem/conversas/Fotografia';
import { apagarImagem } from '@/lib/fotografiasDasConversas';
import { loadChatQueue, moderateMessage, removeReaderPhoto } from '@/lib/readerChatApi';
import { relativeTime } from '@/lib/communityText';
import BlockedDomainsPanel from '@/components/admin/BlockedDomainsPanel';
import { ClubsPanel, PostsPanel, TopicsPanel } from '@/components/admin/CommunityStaffPanels';
import { AdminViewNav, useSectionView } from '@/components/admin/shell/AdminViewNav';
import ReaderLevelsPanel from '@/components/admin/ReaderLevelsPanel';
import { AreaCarregando } from '@/components/ui/carregando';
import { AccoesDaSeccao, BotaoActualizar } from '@/components/admin/shell/FerramentasDoTopo';

/**
 * Moderação da comunidade: publicações denunciadas ou ocultas. À terceira denúncia a base de
 * dados oculta sozinha; aqui a equipa decide se volta a mostrar (e limpa as denúncias), se a
 * deixa oculta ou se a apaga.
 */
function ReportsPanel({ onMissing }) {
  const { toast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await loadModerationQueue());
      setMissing(false);
    } catch (e) {
      if (isMissingTable(e)) { setMissing(true); onMissing?.(); }
      else toast({ variant: 'destructive', title: 'Não foi possível carregar', description: e.message });
    } finally {
      setLoading(false);
    }
  }, [toast, onMissing]);

  useEffect(() => { load(); }, [load]);

  const act = async (id, fn, done) => {
    setBusy(id);
    try {
      await fn();
      toast({ title: done });
      await load();
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: e.message });
    } finally {
      setBusy('');
    }
  };

  if (missing) {
    return <p className="text-sm text-muted-foreground">A comunidade ainda não está activa nesta base de dados (falta a migração <code>comunidade</code>).</p>;
  }

  return (
    <div className="space-y-4">
      <AccoesDaSeccao><BotaoActualizar onClick={load} loading={loading} /></AccoesDaSeccao>
      <p className="text-sm text-muted-foreground">Com 3 denúncias, uma publicação fica oculta até decidir.</p>

      {loading ? (
        <AreaCarregando />
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhuma publicação denunciada.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((p) => (
            <li key={p.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className={`rounded-full px-2 py-0.5 font-medium ${p.hidden ? 'bg-destructive/10 text-destructive' : 'bg-amber-100 text-amber-800'}`}>
                  {p.hidden ? 'Oculta' : 'Visível'}
                </span>
                <span>{p.reports_count} denúncia{p.reports_count === 1 ? '' : 's'}</span>
                <span>· {p.parent_id ? 'resposta' : 'publicação'}</span>
                <span>· {relativeTime(p.created)}</span>
                {p.book_id && <Link to={`/product/${p.book_id}`} className="text-primary hover:underline">· ver o livro</Link>}
              </div>
              <p className="mt-2 whitespace-pre-line wrap-break-word text-sm">{p.body}</p>
              {p.quote && <p className="mt-1 border-l-2 pl-2 text-sm italic text-muted-foreground">“{p.quote}”</p>}
              {Array.isArray(p.links) && p.links.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">Links: {p.links.map(linkHost).join(', ')}</p>
              )}
              {p.moderation_note && (
                <p className="mt-1 text-xs font-medium text-destructive">{p.moderation_note}</p>
              )}
              {p.reasons.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">Motivos: {[...new Set(p.reasons)].join(' · ')}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {p.hidden ? (
                  <Button size="sm" variant="outline" disabled={busy === p.id} onClick={() => act(p.id, () => restorePost(p.id), 'Publicação visível outra vez')}>
                    <Eye className="h-4 w-4" /> Mostrar e limpar denúncias
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" disabled={busy === p.id} onClick={() => act(p.id, () => setHidden(p.id, true), 'Publicação oculta')}>
                    <EyeOff className="h-4 w-4" /> Ocultar
                  </Button>
                )}
                <Button size="sm" variant="ghost" className="text-destructive" disabled={busy === p.id} onClick={() => act(p.id, () => deletePost(p.id), 'Publicação apagada')}>
                  <Trash2 className="h-4 w-4" /> Apagar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * As mensagens denunciadas do chat (migração conversas_da_comunidade) e as ocultas da sala. As conversas privadas não se
 * lêem: aparece só a mensagem que um dos dois denunciou.
 */
function MessagesPanel() {
  const { toast } = useToast();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(0);

  const load = useCallback(async () => {
    try { setItems(await loadChatQueue()); setError(''); } catch (e) { setItems([]); setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (m, action, done) => {
    setBusy(m.id);
    try {
      if (action === 'fotografia') { await removeReaderPhoto(m.key); await apagarImagem(m.photo); } else await moderateMessage(m.id, action);
      if (action === 'apagar') await apagarImagem(m.anexo?.caminho);
      toast({ title: done });
      await load();
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: e.message });
    } finally { setBusy(0); }
  };

  return (
    <div className="space-y-4">
      <AccoesDaSeccao><BotaoActualizar onClick={load} loading={items === null} /></AccoesDaSeccao>
      <p className="text-sm text-muted-foreground">Na sala dos leitores, com 3 denúncias uma mensagem fica oculta até decidir. Numa conversa privada, a mensagem continua à vista dos dois até a equipa a ocultar.</p>
      {items === null ? <AreaCarregando /> : items.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{error || 'Nenhuma mensagem denunciada.'}</p>
      ) : (
        <ul className="space-y-3">
          {items.map((m) => (
            <li key={m.id} className="rounded-xl border bg-card p-4" data-mensagem={m.id}>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className={`rounded-full px-2 py-0.5 font-medium ${m.hidden || m.deleted ? 'bg-destructive/10 text-destructive' : 'bg-amber-100 text-amber-800'}`}>
                  {m.deleted ? 'Apagada pelo autor' : m.hidden ? 'Oculta' : 'Visível'}
                </span>
                <span>{m.reports} denúncia{m.reports === 1 ? '' : 's'}</span>
                <span>· {m.kind === 'sala' ? 'sala dos leitores' : `privada, para ${m.to}`}</span>
                <span>· {relativeTime(m.created)}</span>
              </div>
              <p className="mb-1 mt-2 flex max-w-none items-center gap-2 text-sm font-medium"><Retrato foto={m.photo} nome={m.name} chave={m.key} className="h-7 w-7 text-[10px]" /> {m.name}</p>
              {m.anexo?.caminho && <FotografiaDaMensagem anexo={m.anexo} onAbrir={(foto) => window.open(foto.url, '_blank', 'noopener')} />}
              {m.body && <p className="mt-0.5 whitespace-pre-line wrap-break-word text-sm">{m.body}</p>}
              {m.note && <p className="mt-1 text-xs font-medium text-destructive">{m.note}</p>}
              {m.reasons.length > 0 && <p className="mt-1 text-xs text-muted-foreground">Motivos: {m.reasons.join(' · ')}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {!m.deleted && (
                  <Button size="sm" variant="outline" disabled={busy === m.id} onClick={() => act(m, 'mostrar', 'Denúncias limpas: a mensagem está visível')}>
                    <Eye className="h-4 w-4" /> {m.hidden ? 'Mostrar e limpar denúncias' : 'Está bem: limpar denúncias'}
                  </Button>
                )}
                {!m.hidden && !m.deleted && (
                  <Button size="sm" variant="outline" disabled={busy === m.id} onClick={() => act(m, 'ocultar', 'Mensagem oculta')}>
                    <EyeOff className="h-4 w-4" /> Ocultar
                  </Button>
                )}
                {m.photo && (
                  <Button size="sm" variant="ghost" disabled={busy === m.id} onClick={() => act(m, 'fotografia', 'Fotografia da pessoa retirada')}>
                    <UserMinus className="h-4 w-4" /> Retirar a fotografia da pessoa
                  </Button>
                )}
                <Button size="sm" variant="ghost" className="text-destructive" disabled={busy === m.id} onClick={() => act(m, 'apagar', 'Mensagem apagada')}>
                  <Trash2 className="h-4 w-4" /> Apagar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Painel da comunidade: moderação, publicações, temas, clube do livro e sites bloqueados. */
export default function CommunityTab() {
  // As vistas vêm do registo do painel (lib/adminSections.js) e a aberta do endereço.
  const sv = useSectionView('community');
  const view = sv.view;
  return (
    <div className="space-y-4">
      {/* Título e descrição no cabeçalho do painel (lib/adminSections.js). */}
      <AdminViewNav state={sv} className="mb-0" />
      <div className="pt-2">
        {view === 'denuncias' && <ReportsPanel />}
        {view === 'mensagens' && <MessagesPanel />}
        {view === 'publicacoes' && <PostsPanel />}
        {view === 'temas' && <TopicsPanel />}
        {view === 'clube' && <ClubsPanel />}
        {view === 'sites' && <BlockedDomainsPanel />}
        {view === 'niveis' && <ReaderLevelsPanel />}
      </div>
    </div>
  );
}
