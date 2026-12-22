// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, X } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AreaCarregando } from '@/components/ui/carregando';
import { Opcao } from '@/components/admin/biblioteca/FichaDoMaterial';
import { useToast } from '@/hooks/use-toast';
import { loadLibraryRules, saveLibraryRules } from '@/lib/downloadsApi';

const REGRAS = [
  { id: 'compra', titulo: 'Quem comprou um livro em destaque', texto: 'Ou um dos livros escolhidos em baixo. Conta a partir da encomenda paga e não se perde.' },
  { id: 'clientes', titulo: 'Todos os clientes', texto: 'Quem já pagou uma encomenda, de qualquer livro.' },
  { id: 'conta', titulo: 'Quem tem conta', texto: 'Basta entrar no site.' },
  { id: 'todos', titulo: 'Todos os visitantes', texto: 'Sem conta.' },
];

/**
 * Painel → Catálogo → Biblioteca → Quem descarrega. Ler no site é sempre para todos; aqui decide-se quem leva o PDF, que
 * livros à venda dão esse direito (além dos em destaque) e quanto espaço ocupam as cópias dos PDF com licença.
 */
export default function RegraDaDescarga({ books = [] }) {
  const { toast } = useToast();
  const [regras, setRegras] = useState(null);
  const [erro, setErro] = useState('');
  const [aGravar, setAGravar] = useState(false);
  useEffect(() => {
    let vivo = true;
    loadLibraryRules().then((r) => { if (vivo) setRegras(r); }, (e) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, []);

  const escolhidos = useMemo(() => (regras?.books || []).map((id) => books.find((b) => b.id === id) || { id, title: 'Produto apagado' }), [regras, books]);
  const porEscolher = useMemo(() => books.filter((b) => !b.featured && !regras?.books.includes(b.id)).sort((a, b) => String(a.title).localeCompare(String(b.title), 'pt')), [books, regras]);
  const destaques = books.filter((b) => b.featured).length;

  if (erro) return <p className="text-sm text-muted-foreground">{erro}</p>;
  if (!regras) return <AreaCarregando />;
  const mudar = (m) => setRegras((r) => ({ ...r, ...m }));

  const gravar = async (e) => {
    e.preventDefault();
    setAGravar(true);
    try {
      await saveLibraryRules(regras);
      toast({ title: 'Regra guardada' });
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível gravar', description: err.message });
    } finally {
      setAGravar(false);
    }
  };

  return (
    <form onSubmit={gravar} className="max-w-2xl space-y-8">
      <fieldset className="space-y-3">
        <legend className="mb-1 font-medium">Quem descarrega os livros gratuitos</legend>
        <p className="pb-1 text-sm text-muted-foreground">Ler no site é livre para todos, e cada livro mostra a ligação à casa que o oferece.</p>
        {REGRAS.map((r) => <Opcao key={r.id} nome="regra-da-descarga" titulo={r.titulo} checked={regras.rule === r.id} onChange={() => mudar({ rule: r.id })}>{r.texto}</Opcao>)}
      </fieldset>

      {regras.rule === 'compra' && (
        <div className="space-y-3">
          <div>
            <h3 className="font-medium">Livros que dão direito a descarregar</h3>
            <p className="text-sm text-muted-foreground">{destaques === 1 ? 'O livro em destaque já conta.' : `Os ${destaques} em destaque já contam.`} Junte outros, se quiser.</p>
          </div>
          {escolhidos.length > 0 && (
            <ul className="divide-y rounded-xl border bg-card">
              {escolhidos.map((b) => (
                <li key={b.id} className="flex items-center gap-3 py-1.5 pl-4 pr-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{b.title}</span>
                  <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={`Tirar ${b.title}`} title="Tirar" onClick={() => mudar({ books: regras.books.filter((id) => id !== b.id) })}><X className="h-4 w-4" /></Button>
                </li>
              ))}
            </ul>
          )}
          <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" aria-label="Juntar um livro" value="" disabled={regras.books.length >= 200} onChange={(e) => { if (e.target.value) mudar({ books: [...regras.books, e.target.value] }); }}>
            <option value="">Juntar um livro…</option>
            {porEscolher.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
          </select>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="biblioteca-espaco">Espaço para cópias (MB)</Label>
        <Input id="biblioteca-espaco" type="number" min={0} max={100000} className="w-36" value={regras.copyMb} onChange={(e) => mudar({ copyMb: e.target.value })} />
        <p className="text-sm text-muted-foreground">
          Só se copiam PDF em domínio público ou com licença Creative Commons, à medida que alguém os abre. Ocupam {regras.usedMb} MB em {regras.copies === 1 ? '1 livro' : `${regras.copies} livros`}. Com 0 não se copia nada.
        </p>
      </div>

      <Button type="submit" disabled={aGravar}>{aGravar && <Loader2 className="h-4 w-4 animate-spin" />} Gravar</Button>
    </form>
  );
}
