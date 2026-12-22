// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2, MoreHorizontal, Send, ShieldCheck } from '@/icones';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { NativeSelect, SearchBox } from '@/components/admin/igreja/registryUi';
import {
  PERFIS_KANGEST, REGRAS_DE_AUTORIZACAO, autorizarEquipa, gravarRegra, lerAutorizacoes, lerRegra, mudarAutorizacao, ordenarAutorizacoes, procurarAutorizacoes,
} from '@/lib/kangestAutorizacao';
import { lerInstaladores } from '@/lib/kangestInstalador';
import { cn } from '@/lib/utils';

const dia = (v) => (v ? new Date(v).toLocaleDateString('pt-PT', { timeZone: 'Africa/Luanda', dateStyle: 'medium' }) : '—');
const MOSTRAR = 8;

/**
 * As autorizações do KanGest (docs/KANGEST-AUTORIZACAO.md): quem a tem, com que versão e em quantos computadores, quem
 * pediu acesso, quem pode ligar um computador novo só com a sua conta, e o botão que a emite para toda a equipa com a
 * saudação de cada um. Revogar fecha o KanGest da livraria a essa conta.
 */
export default function KanGestAutorizacoes() {
  const [lista, setLista] = useState(null);
  const [regra, setRegra] = useState('equipa');
  const [versao, setVersao] = useState('');
  const [procura, setProcura] = useState('');
  const [todas, setTodas] = useState(false);
  const [aEmitir, setAEmitir] = useState(false);
  const [aRevogar, setARevogar] = useState(null);

  const carregar = useCallback(async () => {
    try {
      const [l, r] = await Promise.all([lerAutorizacoes(), lerRegra()]);
      setLista(ordenarAutorizacoes(l));
      setRegra(r);
    } catch (e) {
      setLista([]);
      toast.error(e?.message || 'Não foi possível ler as autorizações.');
    }
  }, []);
  useEffect(() => {
    carregar();
    lerInstaladores().then((l) => setVersao(l?.[0]?.versao || ''), () => {});
  }, [carregar]);

  const encontradas = useMemo(() => procurarAutorizacoes(lista, procura), [lista, procura]);
  const visiveis = todas || procura ? encontradas : encontradas.slice(0, MOSTRAR);
  const livraria = (lista || []).filter((a) => a.perfil && a.estado === 'activa').length;

  async function mudarRegra(valor) {
    const antes = regra;
    setRegra(valor);
    try {
      await gravarRegra(valor);
      toast.success('Regra guardada.');
    } catch (e) {
      setRegra(antes);
      toast.error(e?.message || 'Não foi possível guardar a regra.');
    }
  }
  async function emitir() {
    setAEmitir(true);
    try {
      const n = await autorizarEquipa(versao);
      toast.success(n > 0 ? `${n === 1 ? '1 pessoa recebeu' : `${n} pessoas receberam`} a autorização e a saudação.` : `Toda a equipa já tem a autorização da versão ${versao}.`);
      carregar();
    } catch (e) {
      toast.error(e?.message || 'Não foi possível emitir as autorizações.');
    } finally {
      setAEmitir(false);
    }
  }
  async function mudar(a, activa) {
    setARevogar(null);
    try {
      await mudarAutorizacao(a.id, activa);
      toast.success(activa ? `A autorização de ${a.nome} voltou a valer.` : `Autorização de ${a.nome} revogada.`);
      carregar();
    } catch (e) {
      toast.error(e?.message || 'Não foi possível mudar a autorização.');
    }
  }

  return (
    <section className="space-y-4 rounded-xl border p-4" data-kangest-autorizacoes="">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-4 w-4" />Autorizações</h3>
          <p className="text-sm text-muted-foreground">
            Cada conta recebe a sua ao abrir a página <Link to="/kangest" className="underline underline-offset-2">KanGest</Link> do site ou ao instalar o programa.
          </p>
        </div>
        <Button size="sm" onClick={emitir} disabled={!versao || aEmitir}>
          {aEmitir ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Emitir a toda a equipa{versao ? ` (${versao})` : ''}
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <label className="block text-sm">
          <span className="mb-1.5 block text-muted-foreground">Quem liga um computador novo só com a sua conta</span>
          <NativeSelect value={regra} onChange={mudarRegra} className="sm:w-72">
            {REGRAS_DE_AUTORIZACAO.map((r) => <option key={r.valor} value={r.valor}>{r.rotulo}</option>)}
          </NativeSelect>
        </label>
        {(lista?.length || 0) > MOSTRAR && <SearchBox value={procura} onChange={setProcura} placeholder="Nome ou número…" />}
      </div>

      {lista === null ? (
        <p className="text-sm text-muted-foreground">A carregar…</p>
      ) : lista.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Ainda não há autorizações.</p>
      ) : (
        <>
          <ul className="divide-y rounded-lg border">
            {visiveis.map((a) => {
              const revogada = a.estado === 'revogada';
              const pediu = !!a.pedido_em && !a.perfil && !revogada;
              return (
                <li key={a.id} className="flex items-center gap-3 px-3 py-2.5 text-sm" data-autorizacao={a.numero}>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2">
                      <span className={cn('font-medium', revogada && 'text-muted-foreground line-through')}>{a.nome}</span>
                      {pediu && <span className="rounded-full bg-estado-aviso-fundo px-2 py-0.5 text-[11px] font-medium text-estado-aviso">Pediu acesso</span>}
                      {revogada && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Revogada</span>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[a.perfil ? PERFIS_KANGEST[a.perfil] : 'Empresa ou escola própria', a.versao && `versão ${a.versao}`, a.computadores > 0 && `${a.computadores} ${a.computadores === 1 ? 'computador' : 'computadores'}`, dia(a.renovada_em)].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <code className="hidden text-xs text-muted-foreground sm:block">{a.numero}</code>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Acções da autorização de ${a.nome}`}><MoreHorizontal className="h-4 w-4" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {pediu && <DropdownMenuItem asChild><Link to="/admin?tab=users">Dar acesso em Utilizadores</Link></DropdownMenuItem>}
                      {revogada
                        ? <DropdownMenuItem onSelect={() => mudar(a, true)}>Dar outra vez</DropdownMenuItem>
                        : <DropdownMenuItem className="text-destructive" onSelect={() => setARevogar(a)}>Revogar</DropdownMenuItem>}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              );
            })}
            {visiveis.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nada encontrado.</li>}
          </ul>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{livraria} da livraria · {lista.length} no total</span>
            {!procura && encontradas.length > MOSTRAR && <Button size="sm" variant="ghost" className="h-7" onClick={() => setTodas((v) => !v)}>{todas ? 'Mostrar menos' : 'Ver todas'}</Button>}
          </div>
        </>
      )}

      <AlertDialog open={!!aRevogar} onOpenChange={(v) => !v && setARevogar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revogar a autorização de {aRevogar?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>Esta conta deixa de entrar no KanGest da livraria e de ligar computadores. Pode dá-la outra vez quando quiser.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => mudar(aRevogar, false)}>Revogar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
