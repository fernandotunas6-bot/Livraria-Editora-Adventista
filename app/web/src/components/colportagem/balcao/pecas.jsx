// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useMemo, useState } from 'react';
import { BookOpen, CloudOff, Loader2, Minus, Plus, RefreshCw, Search, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import { novoId } from '@/lib/balcaoColportor';
import { kz } from '@/lib/colporteurCommission';
import { cn } from '@/lib/utils';

// Peças comuns aos ecrãs do balcão: a folha (de baixo no telemóvel, do lado no computador), a quantidade, a procura de
// livros e o cliente. Um só desenho para todos, para a área não ter um ecrã diferente por função.

const semAcentos = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Procura sem acentos nem maiúsculas: todas as palavras escritas têm de estar no texto. */
export const contem = (texto, procura) => {
  const t = semAcentos(texto);
  return semAcentos(procura).split(/\s+/).filter(Boolean).every((p) => t.includes(p));
};

/** Uma tarefa por cima da página: no telemóvel sobe de baixo, no computador abre do lado direito. */
export function Folha({ aberta, onFechar, titulo, descricao = '', children, rodape = null, dados }) {
  const telemovel = useIsMobile();
  return (
    <Sheet open={aberta} onOpenChange={(v) => { if (!v) onFechar(); }}>
      <SheetContent
        side={telemovel ? 'bottom' : 'right'} data-folha={dados}
        aria-describedby={descricao ? undefined : ''}
        className={cn('flex flex-col gap-0 p-0', telemovel ? 'max-h-[92dvh] rounded-t-3xl' : 'w-full sm:max-w-md')}
      >
        <SheetHeader className="border-b border-border px-5 pb-3 pt-5 pr-12 text-left">
          <SheetTitle>{titulo}</SheetTitle>
          {descricao && <SheetDescription>{descricao}</SheetDescription>}
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {rodape && <div className="border-t border-border bg-background px-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-3">{rodape}</div>}
      </SheetContent>
    </Sheet>
  );
}

/** O topo de cada ecrã: o que é, em poucas palavras, e a acção principal. */
export function Topo({ titulo, texto = '', children }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold leading-tight">{titulo}</h2>
        {texto && <p className="mt-0.5 text-sm text-muted-foreground">{texto}</p>}
      </div>
      {children}
    </div>
  );
}

export function Vazio({ icone: Icone = BookOpen, titulo, texto, children }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-10 text-center">
      <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground"><Icone className="h-5 w-5" aria-hidden="true" /></span>
      <p className="font-semibold">{titulo}</p>
      {texto && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{texto}</p>}
      {children && <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

/** Uma lista de linhas dentro de um só cartão (em vez de um cartão por linha). */
export const Lista = ({ children, className, ...props }) => (
  <ul className={cn('divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card', className)} {...props}>{children}</ul>
);

export function Capa({ src, className }) {
  return (
    <span className={cn('grid h-14 w-10 shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-muted-foreground', className)}>
      {src ? <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" /> : <BookOpen className="h-4 w-4" aria-hidden="true" />}
    </span>
  );
}

export function Quantidade({ valor, onMudar, max = 1000, min = 0, nome }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      <Button type="button" size="icon" variant="outline" className="h-9 w-9 rounded-full" aria-label={`Menos ${nome}`} disabled={valor <= min} onClick={() => onMudar(valor - 1)}><Minus className="h-4 w-4" /></Button>
      <span className="w-7 text-center text-sm font-semibold tabular-nums" aria-live="polite">{valor}</span>
      <Button type="button" size="icon" variant="outline" className="h-9 w-9 rounded-full" aria-label={`Mais ${nome}`} disabled={valor >= max} onClick={() => onMudar(valor + 1)}><Plus className="h-4 w-4" /></Button>
    </span>
  );
}

export function Procura({ valor, onMudar, placeholder }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input type="search" value={valor} onChange={(e) => onMudar(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="h-11 pl-9 sm:h-10" />
    </div>
  );
}

/** Uma escolha entre poucas opções, em linha: [{ id, label }]. */
export function Opcoes({ valor, onMudar, opcoes, rotulo }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1">
      {opcoes.map((o) => (
        <button
          key={o.id} type="button" role="radio" aria-checked={valor === o.id} onClick={() => onMudar(o.id)} data-opcao={o.id}
          className={cn('min-h-9 rounded-lg px-2 text-sm font-medium transition-colors', valor === o.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Os livros de uma encomenda ou de um pedido: procura no catálogo da livraria e quantidades. `livros`: os do catálogo
 * ({ id, title, book_code, price, stock, hasVariants }). `comStock`: mostra se a livraria os tem.
 */
export function LivrosDoCatalogo({ livros, linhas, onMudar, comStock = false }) {
  const [procura, setProcura] = useState('');
  const achados = useMemo(() => (procura.trim().length < 2 ? []
    : livros.filter((b) => !b.hasVariants && contem(`${b.book_code} ${b.title}`, procura)).slice(0, 8)), [livros, procura]);
  const mudar = (l, qty) => onMudar(qty <= 0 ? linhas.filter((x) => x.book_id !== l.book_id) : linhas.map((x) => (x.book_id === l.book_id ? { ...x, qty } : x)));
  const stockDe = (id) => Math.max(0, Math.floor(Number(livros.find((b) => b.id === id)?.stock) || 0));
  return (
    <div className="space-y-3">
      <Procura valor={procura} onMudar={setProcura} placeholder="Procurar livro por título ou código" />
      {procura.trim().length >= 2 && (
        <Lista data-achados>
          {achados.map((b) => (
            <li key={b.id}>
              <button
                type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-muted/60"
                onClick={() => {
                  const tem = linhas.find((l) => l.book_id === b.id);
                  onMudar(tem ? linhas.map((l) => (l === tem ? { ...l, qty: Math.min(1000, l.qty + 1) } : l))
                    : [...linhas, { book_id: b.id, title: b.title, book_code: b.book_code, unit_price: Number(b.price) || 0, qty: 1 }]);
                  setProcura('');
                }}
              >
                <span className="min-w-0"><span className="block truncate font-medium">{b.title}</span><span className="text-xs text-muted-foreground">{b.book_code} · {kz(b.price)}</span></span>
                {comStock && <span className="shrink-0 text-xs text-muted-foreground">{Number(b.stock) > 0 ? `há ${Math.floor(b.stock)}` : 'sem stock'}</span>}
              </button>
            </li>
          ))}
          {!achados.length && <li className="px-3 py-3 text-sm text-muted-foreground">Nenhum livro com esse nome.</li>}
        </Lista>
      )}
      {linhas.length > 0 && (
        <Lista data-linhas>
          {linhas.map((l) => (
            <li key={l.book_id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm font-medium leading-snug">{l.title}</span>
                <span className="text-xs text-muted-foreground">
                  {kz(l.unit_price)}{comStock && l.qty > stockDe(l.book_id) ? ` · a livraria tem ${stockDe(l.book_id)}` : ''}
                </span>
              </span>
              <Quantidade valor={l.qty} onMudar={(n) => mudar(l, n)} nome={l.title} />
            </li>
          ))}
        </Lista>
      )}
    </div>
  );
}

/**
 * O cliente de uma venda ou encomenda: um dos seus, ou um novo com o nome e o telefone. `valor`: null, { id, nome,
 * telefone, bairro } ou { novo: true, id, nome, telefone }.
 */
export function EscolherCliente({ clientes, valor, onMudar, obrigatorio = false }) {
  const [procura, setProcura] = useState('');
  const achados = clientes.filter((c) => !procura.trim() || contem(`${c.nome} ${c.telefone} ${c.bairro}`, procura)).slice(0, 6);
  if (valor && !valor.novo) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5" data-cliente-escolhido>
        <Inicial nome={valor.nome} />
        <span className="min-w-0 flex-1 text-sm"><span className="block truncate font-medium">{valor.nome}</span><span className="text-xs text-muted-foreground">{[valor.telefone, valor.bairro].filter(Boolean).join(' · ') || 'Sem telefone'}</span></span>
        <Button type="button" size="icon" variant="ghost" aria-label="Tirar o cliente" onClick={() => onMudar(null)}><X className="h-4 w-4" /></Button>
      </div>
    );
  }
  if (valor?.novo) {
    return (
      <div className="space-y-2 rounded-xl border border-border p-3" data-cliente-novo>
        <div className="flex items-center justify-between"><span className="text-sm font-medium">Cliente novo</span><Button type="button" size="sm" variant="ghost" className="-mr-2 h-8" onClick={() => onMudar(null)}>Cancelar</Button></div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input value={valor.nome} onChange={(e) => onMudar({ ...valor, nome: e.target.value })} placeholder="Nome" aria-label="Nome do cliente" maxLength={120} autoFocus />
          <Input value={valor.telefone} onChange={(e) => onMudar({ ...valor, telefone: e.target.value })} placeholder="Telefone (opcional)" aria-label="Telefone do cliente" inputMode="tel" maxLength={20} />
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {clientes.length > 0 && <Procura valor={procura} onMudar={setProcura} placeholder={obrigatorio ? 'Procurar cliente' : 'Procurar cliente (opcional)'} />}
      {clientes.length > 0 && (procura.trim() || obrigatorio) && (
        <Lista>
          {achados.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => { onMudar(c); setProcura(''); }} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-muted/60" data-escolher-cliente={c.id}>
                <Inicial nome={c.nome} pequena />
                <span className="min-w-0"><span className="block truncate font-medium">{c.nome}</span><span className="text-xs text-muted-foreground">{[c.telefone, c.bairro].filter(Boolean).join(' · ')}</span></span>
              </button>
            </li>
          ))}
          {!achados.length && <li className="px-3 py-3 text-sm text-muted-foreground">Nenhum cliente com esse nome.</li>}
        </Lista>
      )}
      <Button type="button" variant="outline" size="sm" className="h-10 w-full sm:h-9" onClick={() => onMudar({ novo: true, id: novoId(), nome: procura.trim(), telefone: '' })}>
        <UserPlus className="mr-1.5 h-4 w-4" />Cliente novo
      </Button>
    </div>
  );
}
/** O que vai no pedido ao servidor: o cliente escolhido (cliente_id) ou o novo (cliente). */
export const clienteDoCorpo = (c) => {
  if (!c) return {};
  if (!c.novo) return { cliente_id: c.id };
  return c.nome.trim() ? { cliente: { id: c.id, nome: c.nome.trim(), telefone: c.telefone.trim() } } : {};
};

export function Inicial({ nome, pequena = false }) {
  const letras = String(nome || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  return <span className={cn('grid shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-primary', pequena ? 'h-8 w-8 text-xs' : 'h-10 w-10 text-sm')} aria-hidden="true">{letras}</span>;
}

export const Campo = ({ label, htmlFor, children, ajuda }) => (
  <div className="space-y-1.5"><Label htmlFor={htmlFor}>{label}</Label>{children}{ajuda && <p className="text-xs text-muted-foreground">{ajuda}</p>}</div>
);

/** O que ainda está só neste telemóvel. Calado quando está tudo enviado. */
export function AvisoDaFila({ balcao }) {
  const n = balcao.fila.length;
  if (!n) return null;
  const recusados = balcao.fila.filter((x) => x.erro).length;
  return (
    <div className="mb-4 flex items-center gap-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/60 dark:text-amber-100" role="status" data-fila-do-balcao={n}>
      {balcao.aEnviar ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /> : <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        {balcao.aEnviar ? 'A enviar…' : recusados ? `${recusados} por corrigir: a livraria não aceitou.` : `${n} por enviar. ${n === 1 ? 'Segue' : 'Seguem'} quando houver Internet.`}
      </span>
      {!balcao.aEnviar && <button type="button" onClick={() => balcao.enviar()} className="inline-flex shrink-0 items-center gap-1 font-semibold hover:underline"><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />Enviar</button>}
    </div>
  );
}
