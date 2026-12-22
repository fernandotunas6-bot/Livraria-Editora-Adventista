// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from '@/icones';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AreaCarregando } from '@/components/ui/carregando';
import { AccoesDaSeccao } from '@/components/admin/shell/FerramentasDoTopo';
import { useToast } from '@/hooks/use-toast';
import { loadLibrarySources, setLibrarySource, updateLibraryNow } from '@/lib/downloadsApi';
import { milhares } from '@/lib/biblioteca';

const quando = (v) => (v ? new Date(v).toLocaleString('pt-AO', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
const novos = (n) => (n === 1 ? '1 título novo' : `${milhares(n)} títulos novos`);

/** O que aconteceu da última vez que se leu a fonte, numa linha. */
export function estadoDaFonte(f) {
  if (!f.last_run) return { texto: 'Ainda não foi lida', mau: false };
  if (f.last_error) return { texto: `Não respondeu em ${quando(f.last_run)}. Volta a tentar sozinha.`, mau: true };
  return { texto: `Lida em ${quando(f.last_ok || f.last_run)}: ${f.last_new ? novos(f.last_new) : 'nada de novo'}`, mau: false };
}

/**
 * Painel → Catálogo → Biblioteca → Fontes: os catálogos de outras casas, lidos sozinhos todos os dias. Os títulos novos
 * entram logo no site ou, sem «Publicar logo», ficam no acervo à espera de aprovação.
 */
export default function FontesPanel() {
  const { toast } = useToast();
  const [fontes, setFontes] = useState(null);
  const [aProcurar, setAProcurar] = useState(false);

  const load = useCallback(async () => {
    try { setFontes(await loadLibrarySources()); } catch (e) {
      setFontes((f) => f || []);
      toast({ variant: 'destructive', title: 'Não foi possível carregar', description: e.message });
    }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const mudar = async (fonte, change) => {
    setFontes((l) => l.map((f) => (f.id === fonte.id ? { ...f, ...change } : f)));
    try { await setLibrarySource(fonte.id, change); } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: e.message });
      load();
    }
  };

  const procurar = async () => {
    setAProcurar(true);
    try {
      const r = await updateLibraryNow();
      toast({ title: r.added ? novos(r.added) : 'Nada de novo', description: r.copied ? `${r.copied === 1 ? 'Guardada 1 cópia' : `Guardadas ${r.copied} cópias`} de PDF com licença.` : undefined });
      await load();
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível procurar', description: e.message });
    } finally {
      setAProcurar(false);
    }
  };

  if (!fontes) return <AreaCarregando />;
  return (
    <div className="space-y-4">
      <AccoesDaSeccao>
        <Button onClick={procurar} disabled={aProcurar}>{aProcurar ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Procurar novidades agora</Button>
      </AccoesDaSeccao>
      <ul className="divide-y rounded-xl border bg-card">
        {fontes.map((f) => {
          const estado = estadoDaFonte(f);
          return (
            <li key={f.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-sm font-medium">{f.name}</p>
                <p className={`text-xs ${estado.mau ? 'text-amber-700' : 'text-muted-foreground'}`} title={f.last_error || undefined}>
                  {f.house} · {estado.texto}{f.total_new ? ` · ${milhares(f.total_new)} no total` : ''}
                </p>
              </div>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <Switch checked={f.auto_publish} disabled={!f.enabled} onCheckedChange={(v) => mudar(f, { auto_publish: v })} aria-label={`Publicar logo: ${f.name}`} /> Publicar logo
              </label>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <Switch checked={f.enabled} onCheckedChange={(v) => mudar(f, { enabled: v })} aria-label={`Ligada: ${f.name}`} /> Ligada
              </label>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">As fontes lêem-se sozinhas uma vez por dia. Sem «Publicar logo», os títulos novos esperam em Acervo → Por aprovar.</p>
    </div>
  );
}
