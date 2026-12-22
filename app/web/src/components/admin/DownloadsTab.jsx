// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Eye, EyeOff, FileText, Pencil, Plus, Trash2 } from '@/icones';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { countPending, deleteDownload, getDownloadUrl, isMissingTable, loadAllDownloads, saveDownload } from '@/lib/downloadsApi';
import { downloadKindLabel, formatFileSize, variantLabel } from '@/lib/downloads';
import { AdminViewNav, useReportViewBadges, useSectionView } from '@/components/admin/shell/AdminViewNav';
import DigitalAccessPanel from '@/components/admin/DigitalAccessPanel';
import AcervoPanel from '@/components/admin/biblioteca/AcervoPanel';
import FichaDoMaterial, { VAZIO } from '@/components/admin/biblioteca/FichaDoMaterial';
import FontesPanel from '@/components/admin/biblioteca/FontesPanel';
import RegraDaDescarga from '@/components/admin/biblioteca/RegraDaDescarga';
import { AreaCarregando } from '@/components/ui/carregando';
import { AccoesDaSeccao, BotaoActualizar } from '@/components/admin/shell/FerramentasDoTopo';

/**
 * Painel → Catálogo → Biblioteca:
 *   * Acervo: os milhares de livros de outras casas, com os que esperam aprovação primeiro.
 *   * Da livraria: os PDFs que a loja carregou, gratuitos ou para quem comprou o produto (ou a variante «Edição digital»,
 *     numa encomenda paga: migração livros_digitais).
 *   * Fontes: os catálogos que se lêem sozinhos todos os dias.
 *   * Quem descarrega: a regra, os livros que dão esse direito e o espaço para as cópias.
 *   * Acessos e pagamentos: quem comprou cada livro digital, o pagamento e o acesso.
 * Os ficheiros vão para o bucket privado `downloads`; a regra de acesso é da base de dados.
 */
export default function DownloadsTab({ books = [], perms }) {
  // As vistas vêm do registo do painel (lib/adminSections.js) e a aberta do endereço.
  const sv = useSectionView('downloads', { perms });
  const [pendentes, setPendentes] = useState(0);
  useEffect(() => { countPending().then(setPendentes, () => {}); }, []);
  useReportViewBadges(sv, { acervo: { count: pendentes, tone: 'warning' } });
  return (
    <div className="space-y-4">
      <AdminViewNav state={sv} className="mb-0" />
      <div className="pt-2">
        {sv.view === 'materiais' && <MaterialsPanel books={books} />}
        {sv.view === 'fontes' && <FontesPanel />}
        {sv.view === 'descarga' && <RegraDaDescarga books={books} />}
        {sv.view === 'acessos' && <DigitalAccessPanel />}
        {sv.view === 'acervo' && <AcervoPanel books={books} onPendentes={setPendentes} />}
      </div>
    </div>
  );
}

/** Os PDFs: carregar, publicar, gratuitos ou para quem comprou. */
function MaterialsPanel({ books = [] }) {
  const { toast } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState('');

  const bookById = useMemo(() => Object.fromEntries(books.map((b) => [b.id, b])), [books]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await loadAllDownloads());
      setMissing(false);
    } catch (e) {
      if (isMissingTable(e)) setMissing(true);
      else toast({ variant: 'destructive', title: 'Não foi possível carregar', description: e.message });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const act = async (row, fn, done) => {
    setBusy(row.id);
    try {
      await fn();
      if (done) toast({ title: done });
      await load();
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: e.message });
    } finally {
      setBusy('');
    }
  };

  const preview = async (row) => {
    setBusy(row.id);
    try {
      window.location.assign(await getDownloadUrl(row));
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível abrir', description: e.message });
    } finally {
      setBusy('');
    }
  };

  if (missing) {
    return <p className="text-sm text-muted-foreground">Os materiais ainda não estão activos nesta base de dados (falta a migração <code>materiais_para_descarregar</code>).</p>;
  }

  return (
    <div className="space-y-4">
      <AccoesDaSeccao>
        <BotaoActualizar onClick={load} loading={loading} />
        <Button onClick={() => setForm({ ...VAZIO })}><Plus className="h-4 w-4" /> Novo PDF</Button>
      </AccoesDaSeccao>

      {loading ? (
        <AreaCarregando />
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Ainda não há PDFs da livraria. Carregue o primeiro em «Novo PDF».</p>
      ) : (
        <ul className="space-y-2">
          {items.map((row) => {
            const linked = row.book_id ? bookById[row.book_id] : null;
            return (
              <li key={row.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
                <FileText className="h-6 w-6 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{row.title}{row.edition ? <span className="text-muted-foreground"> · {row.edition}</span> : null}</p>
                  <p className="text-xs text-muted-foreground">
                    {downloadKindLabel(row.kind)}
                    {' · '}{row.access === 'paid' ? `Pago: ${linked?.title || 'produto apagado'}${row.variant != null ? ` (${variantLabel(linked, row.variant)})` : ''}` : 'Gratuito'}
                    {row.file_path ? (row.file_size ? ` · ${formatFileSize(row.file_size)}` : '') : ' · sem PDF'}
                    {' · '}{row.download_count} download{row.download_count === 1 ? '' : 's'}
                  </p>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${row.published ? 'bg-green-100 text-green-800' : 'bg-muted text-muted-foreground'}`}>
                  {row.published ? 'Publicado' : 'Rascunho'}
                </span>
                <div className="flex flex-wrap gap-1">
                  {row.file_path && (
                    <Button size="sm" variant="ghost" disabled={busy === row.id} onClick={() => preview(row)} title="Abrir o PDF">
                      <Download className="h-4 w-4" /><span className="sr-only">Abrir o PDF</span>
                    </Button>
                  )}
                  <Button
                    size="sm" variant="ghost" disabled={busy === row.id || (!row.published && !row.file_path)}
                    onClick={() => act(row, () => saveDownload({ id: row.id, published: !row.published }), row.published ? 'Passou a rascunho' : 'Publicado')}
                    title={row.published ? 'Despublicar' : 'Publicar'}
                  >
                    {row.published ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    <span className="sr-only">{row.published ? 'Despublicar' : 'Publicar'}</span>
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setForm(row)} title="Editar">
                    <Pencil className="h-4 w-4" /><span className="sr-only">Editar</span>
                  </Button>
                  <Button
                    size="sm" variant="ghost" className="text-destructive" disabled={busy === row.id}
                    onClick={() => { if (window.confirm(`Apagar "${row.title}" e o PDF?`)) act(row, () => deleteDownload(row), 'PDF apagado'); }}
                    title="Apagar"
                  >
                    <Trash2 className="h-4 w-4" /><span className="sr-only">Apagar</span>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <FichaDoMaterial material={form} books={books} onClose={() => setForm(null)} onSaved={load} />
    </div>
  );
}
