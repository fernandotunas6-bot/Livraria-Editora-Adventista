// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useMemo, useState } from 'react';
import { Landmark, Trash2, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { definirNaMissao, retirarDaMissao } from '@/lib/colporteurApi';
import { PAPEIS_DA_MISSAO, missaoDoColportor } from '@/lib/colporteurMissoes';
import { NativeSelect, Pill } from '@/components/admin/igreja/registryUi';

/**
 * Colportagem → Missões: quem responde por cada missão (director de publicações, secretário, auxiliar). Com a
 * permissão «Colportagem da missão», a pessoa vê os colportores dessa missão e confirma ou devolve os relatórios deles
 * (migração colportagem_missoes_horas_e_fotos).
 */
export default function MissoesPanel({ data, idx, reg, painel, run }) {
  const missoes = useMemo(() => (reg.fields || []).filter((f) => f.active !== false && f.kind === 'missao')
    .sort((a, b) => a.name.localeCompare(b.name)), [reg.fields]);
  const porMissao = useMemo(() => {
    const m = new Map();
    for (const c of data.colporteurs.filter((x) => x.status === 'activo')) {
      const id = missaoDoColportor(c, idx) || '';
      m.set(id, (m.get(id) || 0) + 1);
    }
    return m;
  }, [data.colporteurs, idx]);
  const [escolha, setEscolha] = useState({});

  if (!painel) {
    return <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">As missões ainda não estão na base de dados (migração colportagem_missoes_horas_e_fotos por aplicar).</p>;
  }
  const equipaDe = (fieldId) => painel.equipa.filter((e) => e.field_id === fieldId);
  const semMissao = porMissao.get('') || 0;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm">
        <p>
          Cada missão confirma ou devolve os relatórios dos seus colportores; a livraria valida (as vendas, o stock em mão e a comissão).
          Para entrar numa missão, a pessoa precisa de uma conta de gestor com <strong>«Colportagem da missão»</strong> (Utilizadores → a pessoa → permissões).
        </p>
        <p className="mt-1 text-muted-foreground">
          A missão de cada colportor é a da sua igreja; sem igreja no registo, a da sua província.
          {semMissao > 0 && ` ${semMissao} ${semMissao === 1 ? 'colportor activo não tem' : 'colportores activos não têm'} missão: falta a igreja e a província na ficha.`}
        </p>
      </div>

      {missoes.length === 0 && <p className="text-sm text-muted-foreground">Não há missões no Registo da Igreja.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {missoes.map((m) => {
          const equipa = equipaDe(m.id);
          const livres = painel.candidatos.filter((c) => !equipa.some((e) => e.profile_id === c.id));
          const sel = escolha[m.id] || { profile: '', papel: 'director' };
          return (
            <section key={m.id} className="rounded-2xl border border-border p-4">
              <header className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 font-semibold"><Landmark className="h-4 w-4 text-primary" />{m.name}</h3>
                  <p className="text-xs text-muted-foreground">{porMissao.get(m.id) || 0} colportores activos</p>
                </div>
                {equipa.length === 0 && <Pill tone="muted">Sem equipa: a livraria valida sem esperar</Pill>}
              </header>
              <ul className="space-y-2">
                {equipa.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{e.nome}</span>
                      <span className="block truncate text-xs text-muted-foreground">{PAPEIS_DA_MISSAO[e.papel] || e.papel} · {e.email}</span>
                      {!e.com_permissao && <span className="block text-xs text-destructive">Sem «Colportagem da missão»: não vê nada até lhe darem a permissão.</span>}
                    </span>
                    <Button type="button" size="icon" variant="ghost" aria-label={`Retirar ${e.nome} da ${m.name}`}
                      onClick={() => run(() => retirarDaMissao(e.id), `${e.nome} saiu da ${m.name}.`)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
              {livres.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <NativeSelect value={sel.profile} onChange={(v) => setEscolha({ ...escolha, [m.id]: { ...sel, profile: v } })} className="min-w-0 flex-1" aria-label={`Pessoa para a ${m.name}`}>
                    <option value="">— escolher a pessoa —</option>
                    {livres.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.email && c.email !== c.nome ? ` · ${c.email}` : ''}</option>)}
                  </NativeSelect>
                  <NativeSelect value={sel.papel} onChange={(v) => setEscolha({ ...escolha, [m.id]: { ...sel, papel: v } })} className="w-auto" aria-label="Papel na missão">
                    {Object.entries(PAPEIS_DA_MISSAO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </NativeSelect>
                  <Button type="button" size="sm" disabled={!sel.profile}
                    onClick={() => run(async () => { await definirNaMissao(m.id, sel.profile, sel.papel); setEscolha({ ...escolha, [m.id]: undefined }); }, `Juntou-se à ${m.name}.`)}>
                    <UserPlus className="mr-1.5 h-4 w-4" />Juntar
                  </Button>
                </div>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">
                  {painel.candidatos.length ? 'Todas as contas com «Colportagem da missão» já estão nesta missão.' : 'Ainda nenhuma conta tem «Colportagem da missão». Dê-a em Utilizadores.'}
                </p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
