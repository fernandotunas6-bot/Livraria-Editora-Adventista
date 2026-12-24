// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useState } from 'react';
import { Crown, Flag, Loader2, MessageCircle, Trash2, UserPlus } from '@/icones';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import {
  carregarCampanhas, carregarColegas, diasParaAcabar, estadoDaCampanha, membroDoGrupo, progressoDoGrupo, ranking,
} from '@/lib/colportagemComunidade';
import { duracao } from '@/lib/colporteurMissoes';
import { kz } from '@/lib/colporteurCommission';
import { NativeSelect, Pill } from '@/components/admin/igreja/registryUi';
import { Numero } from './LivrosProprios';

const dm = (d) => (d ? `${String(d).slice(8, 10)}/${String(d).slice(5, 7)}` : '');

/** A barra do progresso de um grupo para a meta de horas. */
export function BarraDeProgresso({ valor, rotulo }) {
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={valor} aria-valuemin={0} aria-valuemax={100} aria-label={rotulo}>
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${valor}%` }} />
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{rotulo}</p>
    </div>
  );
}

/**
 * «Grupos» na aplicação do colportor: as campanhas da sua missão e da livraria, os grupos em que está, o que cada um fez
 * (horas, visitas, estudos), e, para o líder, juntar e retirar colegas. A conversa de cada grupo abre em «Conversas».
 */
export default function GruposDoColportor({ me, onConversa }) {
  const { toast } = useToast();
  const [dados, setDados] = useState(null);
  const [colegas, setColegas] = useState(null);
  const [novo, setNovo] = useState({});

  const carregar = useCallback(async () => {
    try { setDados(await carregarCampanhas()); } catch (err) { setDados({ campanhas: [], grupos: [], erro: err.message }); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const souLider = (dados?.grupos || []).some((g) => g.sou_lider);
  useEffect(() => {
    if (souLider && colegas === null) carregarColegas().then(setColegas).catch(() => setColegas([]));
  }, [souLider, colegas]);

  const mudar = async (grupo, colporteurId, juntar) => {
    try {
      await membroDoGrupo(grupo.id, colporteurId, juntar);
      toast({ title: juntar ? 'Juntou-se ao grupo.' : 'Saiu do grupo.' });
      setNovo({ ...novo, [grupo.id]: '' });
      await carregar();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: err.message });
    }
  };

  if (!dados) return <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (dados.erro) return <p className="text-sm text-muted-foreground">{dados.erro}</p>;

  const campanhas = dados.campanhas.filter((c) => estadoDaCampanha(c) !== 'terminada');
  const meus = dados.grupos.filter((g) => g.sou_membro);
  const daCampanha = (id) => dados.campanhas.find((c) => c.id === id) || null;

  return (
    <div className="space-y-5">
      {campanhas.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-semibold">Campanhas</h2>
          {campanhas.map((c) => {
            const falta = diasParaAcabar(c);
            return (
              <div key={c.id} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2 font-medium"><Flag className="h-4 w-4 text-primary" />{c.nome}</p>
                  <Pill tone={estadoDaCampanha(c) === 'a decorrer' ? 'green' : 'blue'}>{estadoDaCampanha(c)}</Pill>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {dm(c.inicio)} a {dm(c.fim)}{falta != null && estadoDaCampanha(c) === 'a decorrer' ? ` · ${falta === 0 ? 'último dia' : `faltam ${falta} dias`}` : ''}
                  {c.meta_horas ? ` · meta ${c.meta_horas} h` : ''}{c.meta_livros ? ` · ${c.meta_livros} livros` : ''}
                </p>
                {c.descricao && <p className="mt-1 text-sm">{c.descricao}</p>}
              </div>
            );
          })}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="px-1 text-sm font-semibold">Os seus grupos</h2>
        {meus.length === 0 && <p className="text-sm text-muted-foreground">Ainda não está em nenhum grupo. A missão ou a livraria juntam-no a um, ou o líder de um grupo.</p>}
        {meus.map((g) => {
          const campanha = daCampanha(g.campanha_id);
          const n = dados.grupos.filter((x) => x.campanha_id && x.campanha_id === g.campanha_id).length || 1;
          const p = progressoDoGrupo(g, campanha, n);
          const livres = (colegas || []).filter((c) => !g.membros.some((m) => m.id === c.id));
          return (
            <article key={g.id} className="rounded-2xl border border-border bg-card p-4">
              <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="flex flex-wrap items-center gap-2 font-semibold">{g.nome}{g.sou_lider && <Pill tone="amber">é o líder</Pill>}</h3>
                  <p className="text-xs text-muted-foreground">{campanha ? campanha.nome : 'Grupo sem campanha'} · {p.membros} {p.membros === 1 ? 'colportor' : 'colportores'}</p>
                </div>
                {g.conversa_id && <Button size="sm" variant="outline" onClick={() => onConversa?.(g.conversa_id)}><MessageCircle className="h-4 w-4" />Conversa</Button>}
              </header>
              <div className="mb-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4">
                {[['Horas', p.horas], ['Visitas', p.visitas], ['Estudos', p.estudos], ['Vendas', kz(p.vendas)]].map(([l, v]) => <Numero key={l} rotulo={l} valor={v} />)}
              </div>
              {p.percentagem != null && <BarraDeProgresso valor={p.percentagem} rotulo={`${p.percentagem}% da meta do grupo (${p.metaHoras} h)`} />}
              <ol className="mt-3 divide-y divide-border text-sm">
                {ranking(g).map((m, i) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="w-5 text-right text-xs tabular-nums text-muted-foreground">{i + 1}.</span>
                      {m.lider && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-label="líder" />}
                      <span className="truncate">{m.full_name}{m.id === me.id && ' (eu)'}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                      {duracao(Math.max(Number(m.horas_relatorio) * 60 || 0, Number(m.minutos) || 0))}
                      {g.sou_lider && !m.lider && (
                        <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label={`Retirar ${m.full_name} do grupo`} onClick={() => mudar(g, m.id, false)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
              {g.sou_lider && colegas !== null && !livres.length && <p className="mt-3 text-xs text-muted-foreground">Todos os colegas já estão no grupo.</p>}
              {g.sou_lider && (colegas === null || livres.length > 0) && (
                <div className="mt-3 flex gap-2">
                  <NativeSelect value={novo[g.id] || ''} onChange={(v) => setNovo({ ...novo, [g.id]: v })} className="min-w-0 flex-1" aria-label={`Colega para o grupo ${g.nome}`}>
                    <option value="">{colegas === null ? 'A carregar os colegas…' : '— juntar um colega —'}</option>
                    {livres.map((c) => <option key={c.id} value={c.id}>{c.full_name} · {c.code}</option>)}
                  </NativeSelect>
                  <Button size="sm" disabled={!novo[g.id]} onClick={() => mudar(g, novo[g.id], true)}><UserPlus className="h-4 w-4" />Juntar</Button>
                </div>
              )}
            </article>
          );
        })}
      </section>
    </div>
  );
}
