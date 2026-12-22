// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, ExternalLink, Eye, EyeOff, Loader2, Pencil, Search } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AreaCarregando } from '@/components/ui/carregando';
import { AccoesDaSeccao, BotaoActualizar } from '@/components/admin/shell/FerramentasDoTopo';
import FichaDoMaterial from '@/components/admin/biblioteca/FichaDoMaterial';
import { usePerguntaActual } from '@/hooks/usePerguntaActual';
import { useToast } from '@/hooks/use-toast';
import { countPending, searchLibrary, setPublished } from '@/lib/downloadsApi';
import { AREAS, areaDe, caminhoDoLivro, linguaDe, milhares } from '@/lib/biblioteca';

const POR_PAGINA = 30;

/**
 * Painel → Catálogo → Biblioteca → Acervo: os livros de outras casas. Procura-se por título ou autor; os que as fontes
 * trouxeram e esperam aprovação vêm primeiro e aprovam-se de uma vez.
 */
export default function AcervoPanel({ books = [], onPendentes }) {
  const { toast } = useToast();
  const [texto, setTexto] = useState('');
  const [filtro, setFiltro] = useState({ query: '', area: '', pending: false, from: 0 });
  const [lista, setLista] = useState({ rows: [], total: 0 });
  const [pendentes, setPendentes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [aEditar, setAEditar] = useState(null);

  const perguntar = usePerguntaActual(JSON.stringify(filtro));
  const load = useCallback(async () => {
    const vale = perguntar();
    setLoading(true);
    try {
      const [l, n] = await Promise.all([searchLibrary({ ...filtro, size: POR_PAGINA }), countPending()]);
      if (!vale()) return;
      setLista(l);
      setPendentes(n);
      onPendentes?.(n);
      // Aprovados todos os desta página: volta à primeira.
      if (!l.rows.length && filtro.from) setFiltro((f) => ({ ...f, from: 0 }));
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível carregar', description: e.message });
    } finally {
      if (vale()) setLoading(false);
    }
  }, [filtro, toast, onPendentes, perguntar]);
  useEffect(() => { load(); }, [load]);

  // A procura vai ao servidor meio segundo depois de parar de escrever.
  useEffect(() => {
    const t = setTimeout(() => setFiltro((f) => (f.query === texto.trim() ? f : { ...f, query: texto.trim(), from: 0 })), 450);
    return () => clearTimeout(t);
  }, [texto]);

  const publicar = async (ids, publicado, chave) => {
    setBusy(chave);
    try {
      await setPublished(ids, publicado);
      toast({ title: publicado ? (ids.length > 1 ? `${ids.length} livros publicados` : 'Livro publicado') : 'Livro retirado do site' });
      await load();
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: e.message });
    } finally {
      setBusy('');
    }
  };

  const porAprovar = lista.rows.filter((r) => !r.published);
  const ate = Math.min(filtro.from + POR_PAGINA, lista.total);

  return (
    <div className="space-y-4">
      <AccoesDaSeccao><BotaoActualizar onClick={load} loading={loading} /></AccoesDaSeccao>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-60">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" className="pl-9" placeholder="Título ou autor" aria-label="Procurar no acervo" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </div>
        <select className="h-10 rounded-md border bg-background px-3 text-sm" aria-label="Área" value={filtro.area} onChange={(e) => setFiltro((f) => ({ ...f, area: e.target.value, from: 0 }))}>
          <option value="">Todas as áreas</option>
          {AREAS.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
        <Button variant={filtro.pending ? 'default' : 'outline'} aria-pressed={filtro.pending} onClick={() => setFiltro((f) => ({ ...f, pending: !f.pending, from: 0 }))}>
          Por aprovar{pendentes > 0 ? ` (${milhares(pendentes)})` : ''}
        </Button>
      </div>

      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span role="status">{loading ? 'A carregar…' : lista.total ? `${filtro.from + 1} a ${ate} de ${milhares(lista.total)}` : 'Nenhum livro'}</span>
        {filtro.pending && porAprovar.length > 0 && (
          <Button size="sm" disabled={!!busy} onClick={() => publicar(porAprovar.map((r) => r.id), true, 'todos')}>
            {busy === 'todos' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Publicar estes {porAprovar.length}
          </Button>
        )}
      </div>

      {loading && !lista.rows.length ? <AreaCarregando /> : !lista.rows.length ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          {filtro.pending ? 'Está tudo aprovado.' : 'Nada com esta procura.'}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {lista.rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={r.title}>{r.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {[r.author, areaDe(r.area)?.nome, linguaDe(r.language).nome, r.source, r.likes_count ? `${r.likes_count} gostos` : ''].filter((x, i, l) => x && l.indexOf(x) === i).join(' · ')}
                </p>
              </div>
              {!r.published && <span className="hidden shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 sm:inline">Por aprovar</span>}
              <div className="flex shrink-0">
                <Button size="icon" variant="ghost" className="h-9 w-9" disabled={!!busy} title={r.published ? 'Retirar do site' : 'Publicar'} aria-label={`${r.published ? 'Retirar do site' : 'Publicar'}: ${r.title}`} onClick={() => publicar([r.id], !r.published, r.id)}>
                  {busy === r.id ? <Loader2 className="h-4 w-4 animate-spin" /> : r.published ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
                <Button size="icon" variant="ghost" className="h-9 w-9" title="Editar" aria-label={`Editar: ${r.title}`} onClick={() => setAEditar(r)}><Pencil className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" className="h-9 w-9" asChild>
                  <a href={r.published ? caminhoDoLivro(r) : r.external_url} target="_blank" rel="noopener noreferrer" title={r.published ? 'Ver no site' : 'Ver na fonte'} aria-label={`${r.published ? 'Ver no site' : 'Ver na fonte'}: ${r.title}`}><ExternalLink className="h-4 w-4" /></a>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {lista.total > POR_PAGINA && (
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="icon" aria-label="Página anterior" disabled={loading || !filtro.from} onClick={() => setFiltro((f) => ({ ...f, from: Math.max(0, f.from - POR_PAGINA) }))}><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="outline" size="icon" aria-label="Página seguinte" disabled={loading || ate >= lista.total} onClick={() => setFiltro((f) => ({ ...f, from: f.from + POR_PAGINA }))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      )}

      <FichaDoMaterial material={aEditar} books={books} onClose={() => setAEditar(null)} onSaved={load} />
    </div>
  );
}
