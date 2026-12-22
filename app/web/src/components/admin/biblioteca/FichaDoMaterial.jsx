// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Upload } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ImageField from '@/components/admin/ImageField';
import { useToast } from '@/hooks/use-toast';
import { removePdf, saveDownload, uploadPdf } from '@/lib/downloadsApi';
import { DOWNLOAD_KINDS, formatFileSize, pdfFileError, variantLabel } from '@/lib/downloads';
import { AREAS, LINGUAS } from '@/lib/biblioteca';

export const VAZIO = {
  title: '', description: '', kind: 'livro', edition: '', cover: '', file_path: '', file_name: '', file_size: 0, access: 'free', book_id: '', variant: '',
  published: false, sort_order: 0, author: '', area: '', language: 'pt', year: '', pages: '', collection: '', external_url: '', source: '',
};
const selectClass = 'h-10 w-full rounded-md border bg-background px-3 text-sm';

/** Uma escolha com a explicação ao lado (quem descarrega, quem tem direito). */
export function Opcao({ nome, titulo, checked, onChange, children }) {
  return (
    <label className="flex items-start gap-2.5 text-sm">
      <input type="radio" name={nome} className="mt-1 accent-primary" checked={checked} onChange={onChange} />
      <span><span className="font-medium">{titulo}</span><span className="block text-muted-foreground">{children}</span></span>
    </label>
  );
}

/**
 * A ficha de um livro da Biblioteca. Os da livraria têm o PDF e a regra de acesso; os de outras casas só a apresentação
 * (o PDF continua na casa que o oferece). `material`: a linha de `downloads`, `VAZIO` para um novo, ou null (fechada).
 */
export default function FichaDoMaterial({ material, books = [], onClose, onSaved }) {
  const { toast } = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    setForm(material ? { ...VAZIO, ...material, book_id: material.book_id || '', variant: material.variant ?? '', year: material.year || '', pages: material.pages || '', saved_file_path: material.file_path || '' } : null);
  }, [material]);
  const livros = useMemo(() => [...books].sort((a, b) => String(a.title).localeCompare(String(b.title), 'pt')), [books]);

  const deFora = !!form?.external_url;
  const temPdf = !!form && (deFora || !!form.file_path);
  const book = form?.book_id ? books.find((b) => b.id === form.book_id) : null;
  const versions = Array.isArray(book?.versions) ? book.versions : [];
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const campo = (key) => ({ id: `material-${key}`, value: form[key], onChange: (e) => set(key, e.target.value) });

  const choosePdf = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const problem = pdfFileError(file, new Uint8Array(await file.slice(0, 5).arrayBuffer()));
    if (problem) { toast({ variant: 'destructive', title: 'PDF recusado', description: problem }); return; }
    setUploading(true);
    try {
      const uploaded = await uploadPdf(file);
      setForm((f) => {
        // Um PDF enviado agora e substituído antes de gravar não fica perdido no bucket.
        if (f.file_path && f.file_path !== f.saved_file_path) removePdf(f.file_path);
        return { ...f, ...uploaded, title: f.title || file.name.replace(/\.pdf$/i, '') };
      });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Falha ao enviar', description: e.message });
    } finally {
      setUploading(false);
    }
  };

  const fechar = () => {
    // Fechar sem gravar: o PDF novo, se houver, sai do bucket.
    if (form?.file_path && form.file_path !== form.saved_file_path) removePdf(form.file_path);
    onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    const erro = !form.title.trim() ? 'Falta o título'
      : form.access === 'paid' && !form.book_id ? 'Escolha o produto que dá acesso ao PDF'
        : form.published && !temPdf ? 'Carregue o PDF antes de publicar' : '';
    if (erro) { toast({ variant: 'destructive', title: erro }); return; }
    setSaving(true);
    try {
      await saveDownload({
        ...form,
        sort_order: Number(form.sort_order) || 0,
        variant: form.access === 'paid' && form.variant !== '' ? Number(form.variant) : null,
        book_id: form.book_id || null,
      });
      // O PDF antigo, substituído, deixa de servir.
      if (form.saved_file_path && form.saved_file_path !== form.file_path) removePdf(form.saved_file_path);
      toast({ title: form.id ? 'Ficha guardada' : 'PDF criado' });
      onClose();
      await onSaved?.();
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível gravar', description: e.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!form} onOpenChange={(open) => { if (!open) fechar(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        {form && (
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{deFora ? 'Editar o livro' : form.id ? 'Editar o PDF' : 'Novo PDF'}</DialogTitle>
              <DialogDescription>
                {deFora ? (
                  <>Oferecido por {form.source || 'outra casa'}. <a href={form.external_url} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline-offset-2 hover:underline">Abrir na fonte</a></>
                ) : 'PDF até 50 MB. O ficheiro fica privado: só se descarrega pelo site, com a regra escolhida.'}
              </DialogDescription>
            </DialogHeader>

            {!deFora && (
              <div className="space-y-1.5">
                <Label>Ficheiro PDF</Label>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" size="sm" asChild disabled={uploading}>
                    <label htmlFor="material-pdf" className="cursor-pointer">
                      {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                      {form.file_path ? 'Substituir PDF' : 'Carregar PDF'}
                    </label>
                  </Button>
                  <input id="material-pdf" type="file" accept="application/pdf,.pdf" className="sr-only" onChange={choosePdf} disabled={uploading} />
                  <span className="text-sm text-muted-foreground">
                    {form.file_path ? `${form.file_name || 'PDF'}${form.file_size ? ` · ${formatFileSize(form.file_size)}` : ''}` : 'Nenhum PDF carregado'}
                  </span>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-6">
              <div className="space-y-1.5 sm:col-span-6">
                <Label htmlFor="material-title">Título</Label>
                <Input {...campo('title')} maxLength={200} required />
              </div>
              <div className="space-y-1.5 sm:col-span-6">
                <Label htmlFor="material-author">Autor</Label>
                <Input {...campo('author')} maxLength={160} />
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="material-area">Área</Label>
                <select className={selectClass} {...campo('area')}>
                  <option value="">Sem área</option>
                  {AREAS.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="material-kind">Tipo</Label>
                <select className={selectClass} {...campo('kind')}>
                  {DOWNLOAD_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="material-language">Língua</Label>
                <select className={selectClass} {...campo('language')}>
                  {LINGUAS.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="material-year">Ano</Label>
                <Input {...campo('year')} type="number" inputMode="numeric" min={1400} max={2100} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="material-pages">Páginas</Label>
                <Input {...campo('pages')} type="number" inputMode="numeric" min={1} max={20000} />
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="material-collection">Estante</Label>
                <Input {...campo('collection')} maxLength={80} placeholder="ex.: Comentário bíblico" />
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="material-edition">Edição</Label>
                <Input {...campo('edition')} maxLength={80} placeholder="ex.: 4.º trimestre 2026" />
              </div>
              <div className="space-y-1.5 sm:col-span-6">
                <Label htmlFor="material-description">Descrição</Label>
                <Textarea {...campo('description')} maxLength={2000} rows={3} />
              </div>
            </div>

            <ImageField
              label="Capa (sem ela, desenha-se uma com o título)"
              gallery="capa"
              value={form.cover}
              onChange={(v) => set('cover', v)}
              aspect="3:4"
              previewClassName="h-24 w-18"
              showDrive={false}
              hint="Imagem da capa · 3:4"
              uploadFolder="stock_books"
            />

            {!deFora && (
              <>
                <fieldset className="space-y-2">
                  <legend className="mb-2 text-sm font-medium">Quem descarrega</legend>
                  <Opcao nome="material-acesso" titulo="Gratuito" checked={form.access === 'free'} onChange={() => set('access', 'free')}>
                    {form.book_id ? 'Todos os visitantes, na ficha do produto.' : 'Todos lêem no site; descarregar segue a regra da Biblioteca.'}
                  </Opcao>
                  <Opcao nome="material-acesso" titulo="Pago" checked={form.access === 'paid'} onChange={() => set('access', 'paid')}>
                    Quem comprou o produto, depois de a encomenda estar paga, entregue ou confirmada.
                  </Opcao>
                </fieldset>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="material-produto">{form.access === 'paid' ? 'Produto que dá acesso' : 'Produto (opcional, aparece na ficha)'}</Label>
                    <select id="material-produto" className={selectClass} value={form.book_id} onChange={(e) => setForm((f) => ({ ...f, book_id: e.target.value, variant: '' }))}>
                      <option value="">{form.access === 'paid' ? 'Escolha o produto' : 'Nenhum'}</option>
                      {livros.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
                    </select>
                  </div>
                  {form.access === 'paid' && versions.length > 0 && (
                    <div className="space-y-1.5">
                      <Label htmlFor="material-variante">Variante</Label>
                      <select id="material-variante" className={selectClass} value={form.variant} onChange={(e) => set('variant', e.target.value)}>
                        <option value="">Qualquer variante</option>
                        {versions.map((_, i) => <option key={i} value={i}>{variantLabel(book, i)}</option>)}
                      </select>
                    </div>
                  )}
                </div>
                {form.access === 'paid' && (
                  <p className="text-xs text-muted-foreground">
                    Abre só depois de o pagamento estar confirmado e fecha com o reembolso. Para vender só o PDF, crie no produto uma variante
                    «Edição digital (PDF)» e escolha-a aqui.
                  </p>
                )}
              </>
            )}

            <div className="flex flex-wrap items-end justify-between gap-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="accent-primary" checked={form.published} onChange={(e) => set('published', e.target.checked)} disabled={!temPdf} />
                Publicado (visível no site)
              </label>
              <div className="flex items-center gap-2">
                <Label htmlFor="material-sort_order" className="text-muted-foreground">Ordem na lista</Label>
                <Input {...campo('sort_order')} type="number" className="w-28" />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
              <Button type="submit" disabled={saving || uploading}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} Gravar</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
