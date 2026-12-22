// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Crown, Flag, Pencil, Plus, Trash2, UserPlus, Users } from '@/icones';
import { Button } from '@/components/ui/button';
import { CampoKz } from '@/components/ui/campo-kz';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  carregarCampanhas, estadoDaCampanha, gravarCampanha, gravarGrupo, membroDoGrupo, progressoDoGrupo, ranking,
} from '@/lib/colportagemComunidade';
import { missaoDoColportor, duracao } from '@/lib/colporteurMissoes';
import { kz } from '@/lib/colporteurCommission';
import { FormField, NativeSelect, Pill } from '@/components/admin/igreja/registryUi';
import { BarraDeProgresso } from '@/components/colportagem/GruposDoColportor';

const hoje = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);
const CAMPANHA_VAZIA = { nome: '', descricao: '', field_id: '', inicio: '', fim: '', meta_horas: '', meta_livros: '', meta_vendas: '', activa: true };

/**
 * Colportagem → Campanhas e grupos (migração colportagem_campanhas_grupos_conversas): a livraria e a missão criam as
 * campanhas e os grupos e escolhem o líder; o líder gere os membros na aplicação. Aqui também se juntam e retiram.
 */
export default function CampanhasPanel({ data, idx, reg, run, soMissao = false, minhasMissoes = [] }) {
  const [dados, setDados] = useState(null);
  const [campanha, setCampanha] = useState(null);
  const [grupo, setGrupo] = useState(null);
  const [novo, setNovo] = useState({});

  const carregar = useCallback(async () => {
    try { setDados(await carregarCampanhas()); } catch (err) { setDados({ campanhas: [], grupos: [], erro: err.message }); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const fazer = (fn, ok) => run(async () => { await fn(); await carregar(); }, ok);

  // as missões que a pessoa pode escolher: todas (a livraria) ou as suas
  const missoes = useMemo(() => (reg.fields || []).filter((f) => f.kind === 'missao' && (!soMissao || minhasMissoes.includes(f.id)))
    .sort((a, b) => a.name.localeCompare(b.name)), [reg.fields, soMissao, minhasMissoes]);
  const activos = useMemo(() => data.colporteurs.filter((c) => c.status === 'activo').sort((a, b) => a.full_name.localeCompare(b.full_name)), [data.colporteurs]);
  const daMissao = (fieldId) => (fieldId ? activos.filter((c) => missaoDoColportor(c, idx) === fieldId) : activos);

  if (!dados) return <p className="text-sm text-muted-foreground">A carregar…</p>;
  if (dados.erro) return <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">{dados.erro}</p>;

  const grupoDaCampanha = (id) => dados.grupos.filter((g) => g.campanha_id === id);
  const soltos = dados.grupos.filter((g) => !g.campanha_id || !dados.campanhas.some((c) => c.id === g.campanha_id));

  const cartaoDoGrupo = (g, c) => {
    const p = progressoDoGrupo(g, c, c ? grupoDaCampanha(c.id).length : 1);
    const livres = daMissao(g.field_id).filter((x) => !g.membros.some((m) => m.id === x.id));
    return (
      <article key={g.id} className="rounded-xl border border-border p-3">
        <header className="mb-2 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-medium"><Users className="h-4 w-4 text-primary" />{g.nome}{!g.activo && <Pill tone="muted">parado</Pill>}</p>
            <p className="text-xs text-muted-foreground">{idx.fieldName(g.field_id) || 'Todas as missões'} · {p.membros} {p.membros === 1 ? 'colportor' : 'colportores'}</p>
          </div>
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={`Mudar o grupo ${g.nome}`}
            onClick={() => setGrupo({ id: g.id, nome: g.nome, campanha_id: g.campanha_id || '', field_id: g.field_id || '', lider_id: g.lider_id || '', activo: g.activo })}>
            <Pencil className="h-4 w-4" />
          </Button>
        </header>
        <p className="mb-2 text-xs text-muted-foreground">{p.horas} h · {p.visitas} visitas · {p.estudos} estudos · {kz(p.vendas)}</p>
        {p.percentagem != null && <BarraDeProgresso valor={p.percentagem} rotulo={`${p.percentagem}% da meta (${p.metaHoras} h)`} />}
        <ul className="mt-2 space-y-1 text-sm">
          {ranking(g).map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">{m.lider && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-label="líder" />}<span className="truncate">{m.full_name} · {m.code}</span></span>
              <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                {duracao(Math.max(Number(m.horas_relatorio) * 60 || 0, Number(m.minutos) || 0))}
                {!m.lider && (
                  <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label={`Retirar ${m.full_name} do grupo`}
                    onClick={() => fazer(() => membroDoGrupo(g.id, m.id, false), `${m.full_name} saiu do grupo.`)}><Trash2 className="h-3.5 w-3.5" /></Button>
                )}
              </span>
            </li>
          ))}
        </ul>
        {livres.length > 0 && (
          <div className="mt-2 flex gap-2">
            <NativeSelect value={novo[g.id] || ''} onChange={(v) => setNovo({ ...novo, [g.id]: v })} className="min-w-0 flex-1" aria-label={`Colportor para o grupo ${g.nome}`}>
              <option value="">— juntar um colportor —</option>
              {livres.map((x) => <option key={x.id} value={x.id}>{x.full_name} · {x.code}</option>)}
            </NativeSelect>
            <Button size="sm" variant="outline" disabled={!novo[g.id]}
              onClick={() => fazer(async () => { await membroDoGrupo(g.id, novo[g.id], true); setNovo({ ...novo, [g.id]: '' }); }, 'Juntou-se ao grupo.')}>
              <UserPlus className="h-4 w-4" />
            </Button>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-2xl text-sm text-muted-foreground">
          As campanhas e os grupos vêem-se na aplicação do colportor (Grupos), com a conversa de cada grupo. O líder junta e retira os colegas da sua missão; a livraria e a missão também, aqui.
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setGrupo({ nome: '', campanha_id: '', field_id: soMissao ? missoes[0]?.id || '' : '', lider_id: '', activo: true })}><Users className="h-4 w-4" />Novo grupo</Button>
          <Button size="sm" onClick={() => setCampanha({ ...CAMPANHA_VAZIA, field_id: soMissao ? missoes[0]?.id || '' : '', inicio: hoje() })}><Plus className="h-4 w-4" />Nova campanha</Button>
        </div>
      </div>

      {dados.campanhas.length === 0 && soltos.length === 0 && <p className="text-sm text-muted-foreground">Ainda não há campanhas nem grupos.</p>}

      {dados.campanhas.map((c) => (
        <section key={c.id} className="rounded-2xl border border-border p-4">
          <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 font-semibold"><Flag className="h-4 w-4 text-primary" />{c.nome}</h3>
              <p className="text-xs text-muted-foreground">
                {idx.fieldName(c.field_id) || 'Todas as missões'} · {c.inicio} a {c.fim}
                {c.meta_horas ? ` · meta ${c.meta_horas} h` : ''}{c.meta_livros ? ` · ${c.meta_livros} livros` : ''}{c.meta_vendas ? ` · ${kz(c.meta_vendas)}` : ''}
              </p>
              {c.descricao && <p className="mt-1 text-sm">{c.descricao}</p>}
            </div>
            <div className="flex items-center gap-2">
              <Pill tone={estadoDaCampanha(c) === 'a decorrer' ? 'green' : estadoDaCampanha(c) === 'terminada' ? 'muted' : 'blue'}>{estadoDaCampanha(c)}</Pill>
              <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={`Mudar a campanha ${c.nome}`}
                onClick={() => setCampanha({ ...CAMPANHA_VAZIA, ...c, field_id: c.field_id || '', meta_horas: c.meta_horas ?? '', meta_livros: c.meta_livros ?? '', meta_vendas: c.meta_vendas ?? '' })}>
                <Pencil className="h-4 w-4" />
              </Button>
            </div>
          </header>
          <div className="grid gap-3 lg:grid-cols-2">
            {grupoDaCampanha(c.id).map((g) => cartaoDoGrupo(g, c))}
            <button type="button" className="rounded-xl border border-dashed border-border p-3 text-sm text-muted-foreground hover:bg-muted/40"
              onClick={() => setGrupo({ nome: '', campanha_id: c.id, field_id: c.field_id || '', lider_id: '', activo: true })}>
              <Plus className="mr-1 inline h-4 w-4" />Grupo nesta campanha
            </button>
          </div>
        </section>
      ))}

      {soltos.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-semibold">Grupos sem campanha</h3>
          <div className="grid gap-3 lg:grid-cols-2">{soltos.map((g) => cartaoDoGrupo(g, null))}</div>
        </section>
      )}

      <Dialog open={!!campanha} onOpenChange={(o) => !o && setCampanha(null)}>
        <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{campanha?.id ? 'Mudar a campanha' : 'Nova campanha'}</DialogTitle>
            <DialogDescription>Por exemplo, a campanha de férias dos estudantes. Aparece na aplicação dos colportores da missão.</DialogDescription>
          </DialogHeader>
          {campanha && (
            <div className="space-y-3">
              <FormField label="Nome"><Input value={campanha.nome} maxLength={120} onChange={(e) => setCampanha({ ...campanha, nome: e.target.value })} /></FormField>
              <FormField label="Descrição (opcional)"><Textarea value={campanha.descricao} rows={2} maxLength={2000} onChange={(e) => setCampanha({ ...campanha, descricao: e.target.value })} /></FormField>
              <FormField label="Missão">
                <NativeSelect value={campanha.field_id} onChange={(v) => setCampanha({ ...campanha, field_id: v })}>
                  {!soMissao && <option value="">Todas as missões (da livraria)</option>}
                  {missoes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </NativeSelect>
              </FormField>
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Início"><Input type="date" value={campanha.inicio} onChange={(e) => setCampanha({ ...campanha, inicio: e.target.value })} /></FormField>
                <FormField label="Fim"><Input type="date" value={campanha.fim} min={campanha.inicio} onChange={(e) => setCampanha({ ...campanha, fim: e.target.value })} /></FormField>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <FormField label="Meta de horas"><Input type="number" min={0} value={campanha.meta_horas} onChange={(e) => setCampanha({ ...campanha, meta_horas: e.target.value })} /></FormField>
                <FormField label="Meta de livros"><Input type="number" min={0} value={campanha.meta_livros} onChange={(e) => setCampanha({ ...campanha, meta_livros: e.target.value })} /></FormField>
                <FormField label="Meta de vendas (Kz)"><CampoKz value={campanha.meta_vendas} onChange={(e) => setCampanha({ ...campanha, meta_vendas: e.target.value })} /></FormField>
              </div>
              {campanha.id && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={campanha.activa !== false} onChange={(e) => setCampanha({ ...campanha, activa: e.target.checked })} />Activa
                </label>
              )}
            </div>
          )}
          <DialogFooter>
            <Button disabled={!campanha?.nome?.trim() || !campanha?.inicio || !campanha?.fim}
              onClick={() => fazer(async () => {
                const { id, nome, descricao, field_id: fieldId, inicio, fim, meta_horas: mh, meta_livros: ml, meta_vendas: mv, activa } = campanha;
                await gravarCampanha({ id: id || null, nome, descricao, field_id: fieldId || null, inicio, fim, meta_horas: mh, meta_livros: ml, meta_vendas: mv, activa });
                setCampanha(null);
              }, 'Campanha gravada.')}>Gravar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!grupo} onOpenChange={(o) => !o && setGrupo(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{grupo?.id ? 'Mudar o grupo' : 'Novo grupo'}</DialogTitle>
            <DialogDescription>O líder gere os membros na aplicação e o grupo tem a sua conversa.</DialogDescription>
          </DialogHeader>
          {grupo && (() => {
            const camp = dados.campanhas.find((c) => c.id === grupo.campanha_id);
            const fieldId = camp ? camp.field_id || '' : grupo.field_id;
            return (
              <div className="space-y-3">
                <FormField label="Nome"><Input value={grupo.nome} maxLength={80} onChange={(e) => setGrupo({ ...grupo, nome: e.target.value })} /></FormField>
                <FormField label="Campanha">
                  <NativeSelect value={grupo.campanha_id} onChange={(v) => setGrupo({ ...grupo, campanha_id: v })}>
                    <option value="">Sem campanha</option>
                    {dados.campanhas.filter((c) => estadoDaCampanha(c) !== 'terminada' || c.id === grupo.campanha_id).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </NativeSelect>
                </FormField>
                {!camp && (
                  <FormField label="Missão">
                    <NativeSelect value={grupo.field_id} onChange={(v) => setGrupo({ ...grupo, field_id: v })}>
                      {!soMissao && <option value="">Todas as missões</option>}
                      {missoes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </NativeSelect>
                  </FormField>
                )}
                <FormField label="Líder" hint="Um colportor activo; entra no grupo e gere os membros.">
                  <NativeSelect value={grupo.lider_id} onChange={(v) => setGrupo({ ...grupo, lider_id: v })}>
                    <option value="">— sem líder —</option>
                    {daMissao(fieldId).map((c) => <option key={c.id} value={c.id}>{c.full_name} · {c.code}</option>)}
                  </NativeSelect>
                </FormField>
                {grupo.id && (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={grupo.activo !== false} onChange={(e) => setGrupo({ ...grupo, activo: e.target.checked })} />Activo
                  </label>
                )}
              </div>
            );
          })()}
          <DialogFooter>
            <Button disabled={!grupo?.nome?.trim()}
              onClick={() => fazer(async () => {
                await gravarGrupo({ id: grupo.id || null, nome: grupo.nome, campanha_id: grupo.campanha_id || null, field_id: grupo.field_id || null, lider_id: grupo.lider_id || null, activo: grupo.activo });
                setGrupo(null);
              }, 'Grupo gravado.')}>Gravar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
