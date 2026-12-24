// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Loader2, Search } from '@/icones';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Retrato } from '@/components/colportagem/conversas/Fotografia';
import ReaderBadge from '@/components/community/ReaderBadge';
import { useIsMobile } from '@/hooks/use-mobile';
import { useReaderStatus } from '@/hooks/useReader';
import { engagePath, canPublish } from '@/lib/readerLevels';
import { findReaders, openChat } from '@/lib/readerChatApi';

const TITLE = 'Nova conversa privada';
const TEXT = 'Aparece aqui quem já participa na comunidade e aceita mensagens.';

function Readers({ onOpened, podeComecar }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState({ query: null, people: [], error: '' });
  const [opening, setOpening] = useState('');
  const [error, setError] = useState('');
  const reader = useReaderStatus();
  // Começar uma conversa privada é dos Leitores, dos colportores e da equipa (o servidor confirma).
  const mayStart = podeComecar || !reader || canPublish({ level: reader.level, staff: reader.staff });
  const term = query.trim();

  useEffect(() => {
    if (!mayStart) return undefined;
    let alive = true;
    const t = setTimeout(() => {
      findReaders(term)
        .then((people) => { if (alive) setFound({ query: term, people, error: '' }); })
        .catch((e) => { if (alive) setFound({ query: term, people: [], error: e.message }); });
    }, term ? 300 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [term, mayStart]);

  if (!mayStart) {
    const engage = engagePath(reader);
    return (
      <div data-aviso className="space-y-2 pb-2 text-sm text-editorial-tinta-suave">
        <p>Começar uma conversa privada é para os Leitores da comunidade: entra ao comprar o seu primeiro livro.{engage?.enabled ? ` ${engage.text}` : ''}</p>
        <p>Até lá, pode falar na sala dos leitores e responder a quem lhe escrever.</p>
        <Link to="/shop" className="inline-flex min-h-10 items-center font-semibold text-editorial-petroleo hover:underline">Ver livros</Link>
      </div>
    );
  }

  const start = async (person) => {
    setOpening(person.key);
    setError('');
    try {
      onOpened(await openChat(person.key));
    } catch (e) {
      setError(e.message);
      setOpening('');
    }
  };
  const searching = found.query !== term;

  return (
    <>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-editorial-tinta-suave" aria-hidden="true" />
        <Input
          type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Procurar um leitor pelo nome" placeholder="Procurar pelo nome"
          autoComplete="off" enterKeyHint="search" className="h-11 rounded-full bg-editorial-papel pl-9 text-base sm:h-10 sm:text-sm"
        />
      </div>
      {(error || found.error) && <p className="text-sm text-destructive" role="alert">{error || found.error}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-busy={searching || undefined}>
        {found.query === null ? (
          <p className="flex justify-center py-8" role="status" aria-label="A procurar"><Loader2 className="h-5 w-5 animate-spin text-editorial-tinta-suave" aria-hidden="true" /></p>
        ) : found.people.length === 0 && !found.error ? (
          <p className="px-2 py-8 text-center text-sm text-editorial-tinta-suave" role="status">
            {found.query ? `Nenhum leitor com «${found.query}».` : 'Ainda não há outros leitores na comunidade. Quem publica, responde ou fala na sala aparece aqui.'}
          </p>
        ) : (
          <ul className={searching ? 'opacity-60' : ''}>
            {found.people.map((p) => (
              <li key={p.key}>
                <button
                  type="button" onClick={() => start(p)} disabled={!!opening} data-leitor={p.key}
                  className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-editorial-tela focus-visible:bg-editorial-tela focus-visible:outline-hidden disabled:opacity-60"
                >
                  <Retrato foto={p.photo} nome={p.name} chave={p.key} className="h-10 w-10 text-sm" />
                  <span className="min-w-0 flex-1 truncate font-semibold text-editorial-tinta">{p.name}</span>
                  {p.staff ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-editorial-ouro-texto"><BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> Equipa</span>
                  ) : <ReaderBadge level={p.level} className="shrink-0" />}
                  {opening === p.key && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-editorial-petroleo" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/**
 * Escolher um leitor para uma conversa privada: folha de baixo no telemóvel, janela no computador. `podeComecar`: já se
 * sabe que pode (é colportor ou da equipa), seja qual for o nível de leitor.
 */
export default function ReaderPicker({ open, onOpenChange, onOpened, podeComecar = false }) {
  const isMobile = useIsMobile();
  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange} repositionInputs={false}>
        {/* Alta e fixa por causa do teclado e da lista; só com o aviso de quem ainda não pode, tem a altura do texto. */}
        <DrawerContent className="flex h-[85dvh] flex-col bg-editorial-papel has-[[data-aviso]]:h-auto">
          <DrawerHeader className="text-left">
            <DrawerTitle className="text-xl text-editorial-tinta">{TITLE}</DrawerTitle>
            <DrawerDescription>{TEXT}</DrawerDescription>
          </DrawerHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
            {open && <Readers onOpened={onOpened} podeComecar={podeComecar} />}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[80dvh] flex-col bg-editorial-papel sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl text-editorial-tinta">{TITLE}</DialogTitle>
          <DialogDescription>{TEXT}</DialogDescription>
        </DialogHeader>
        <Readers onOpened={onOpened} podeComecar={podeComecar} />
      </DialogContent>
    </Dialog>
  );
}
