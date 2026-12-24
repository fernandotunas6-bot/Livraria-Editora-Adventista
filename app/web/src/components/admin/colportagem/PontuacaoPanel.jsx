// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Download, Loader2, RefreshCw, RotateCcw, Save, Settings2 } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { downloadCsv } from '@/lib/churchRegistryApi';
import { CATEGORIAS, REGRAS, REGRAS_DE_OMISSAO, gravarRegras, insigniasGanhas, limparRegras, lugar, nomeDoPeriodo } from '@/lib/pontuacao';
import { cn } from '@/lib/utils';
import {
  ComoSeGanham, Estrelas, FichaDaPontuacao, PeriodoDaPontuacao, useClassificacao,
} from '@/components/colportagem/Pontuacao';
import TabelaEmCartoes from '@/components/ui/tabela-em-cartoes';

/** O que vai para o Excel: uma linha por colportor, com os pontos de cada categoria. */
export function linhasDaPontuacao(dados) {
  const cab = ['Lugar', 'Código', 'Colportor', 'Loja', 'Missão', 'Estrelas', ...CATEGORIAS.map((c) => c.rotulo), 'Pontos', 'Insígnias'];
  const linhas = (dados?.lista || []).map((l) => [
    l.posicao, l.code, l.nome, l.loja || '', l.missao || '', l.estrelas,
    ...CATEGORIAS.map((c) => l.detalhe?.[c.id]?.pontos ?? ''),
    l.pontos,
    insigniasGanhas(l.insignias, dados.metas).map((g) => `${g.nome} (${g.grau})`).join('; '),
  ]);
  return { cab, linhas };
}

function Numero({ rotulo, valor, dica }) {
  return (
    <div className="rounded-2xl border bg-card p-3 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{rotulo}</p>
      <p className="mt-1 text-xl font-bold leading-tight tabular-nums">{valor}</p>
      {dica && <p className="truncate text-xs text-muted-foreground">{dica}</p>}
    </div>
  );
}

/** As regras dos pontos e das estrelas: a equipa muda os números; «Repor» volta às de omissão. */
function EditorDasRegras({ regras, onGravado }) {
  const { toast } = useToast();
  const inicial = () => ({ ...REGRAS_DE_OMISSAO, ...(regras || {}), estrelas: [...(regras?.estrelas || REGRAS_DE_OMISSAO.estrelas)].map(String) });
  const [form, setForm] = useState(inicial);
  const [aGravar, setAGravar] = useState(false);
  const [erro, setErro] = useState('');
  useEffect(() => { setForm(inicial()); }, [regras]); // eslint-disable-line react-hooks/exhaustive-deps -- só quando chegam regras novas
  const grupos = [...new Set(REGRAS.map((r) => r.grupo))];
  const gravar = async () => {
    setErro('');
    try {
      limparRegras(form);
    } catch (e) {
      setErro(e.message);
      return;
    }
    setAGravar(true);
    try {
      await gravarRegras(form);
      toast({ title: 'Regras gravadas. A classificação já as usa.' });
      onGravado?.();
    } catch (e) {
      toast({ title: 'Não foi possível', description: e.message, variant: 'destructive' });
    } finally {
      setAGravar(false);
    }
  };
  return (
    <details className="rounded-2xl border bg-card px-4 py-2" data-editor-das-regras>
      <summary className="flex cursor-pointer items-center gap-2 py-1 text-sm font-semibold"><Settings2 className="h-4 w-4" aria-hidden="true" />Mudar as regras</summary>
      <div className="space-y-4 py-3">
        {grupos.map((g) => (
          <fieldset key={g}>
            <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {REGRAS.filter((r) => r.grupo === g).map((r) => (
                <label key={r.id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-1.5 text-sm">
                  <span>{r.rotulo}</span>
                  <Input
                    type="number" inputMode="decimal" min={0} max={10000} step="any" className="h-8 w-24 text-right"
                    value={form[r.id]} onChange={(e) => setForm({ ...form, [r.id]: e.target.value })} data-regra={r.id}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <fieldset>
          <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Pontos para cada estrela (num mês; no ano, vezes os meses)</legend>
          <div className="grid grid-cols-5 gap-2">
            {form.estrelas.map((v, i) => (
              <label key={i} className="space-y-1 text-center text-xs">
                <span className="block">{i + 1}.ª</span>
                <Input
                  type="number" inputMode="numeric" min={1} className="h-8 text-center" value={v} data-limiar={i}
                  onChange={(e) => setForm({ ...form, estrelas: form.estrelas.map((x, j) => (j === i ? e.target.value : x)) })}
                />
              </label>
            ))}
          </div>
        </fieldset>
        {erro && <p className="text-sm text-destructive" role="alert">{erro}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={gravar} disabled={aGravar}>{aGravar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Gravar as regras</Button>
          <Button type="button" variant="outline" onClick={() => setForm({ ...REGRAS_DE_OMISSAO, estrelas: REGRAS_DE_OMISSAO.estrelas.map(String) })}>
            <RotateCcw className="h-4 w-4" />Repor as de omissão
          </Button>
        </div>
      </div>
    </details>
  );
}

/**
 * Colportagem › Pontuação: a classificação do mês ou do ano, com os pontos de cada categoria, as estrelas e as
 * insígnias; tocar num colportor abre de onde vêm os pontos. A equipa da livraria muda as regras; a missão só vê.
 */
export default function PontuacaoPanel({ soMissao = false }) {
  const { periodo, dados, erro, aCarregar, carregar, mudarPeriodo, passo } = useClassificacao();
  const [aberta, setAberta] = useState(null);
  if (erro && !dados) return <p className="rounded-xl border p-4 text-sm text-muted-foreground" role="alert">{erro}</p>;
  if (!dados) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="A carregar a pontuação" /></div>;
  const lista = dados.lista || [];
  const comEstrelas = lista.filter((l) => l.estrelas > 0).length;
  const media = lista.length ? Math.round(lista.reduce((t, l) => t + Number(l.pontos || 0), 0) / lista.length) : 0;
  const primeiro = lista[0] && Number(lista[0].pontos) > 0 ? lista[0] : null;
  const exportar = () => {
    const { cab, linhas } = linhasDaPontuacao(dados);
    downloadCsv(`pontuacao-${dados.periodo === 'ano' ? String(dados.inicio).slice(0, 4) : String(dados.inicio).slice(0, 7)}`, cab, linhas);
  };
  return (
    <div className="space-y-4" data-painel-pontuacao>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PeriodoDaPontuacao dados={dados} periodo={periodo} onPeriodo={mudarPeriodo} onPasso={passo} aCarregar={aCarregar} />
        <div className="flex gap-1.5">
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={carregar} disabled={aCarregar} aria-label="Actualizar">
            <RefreshCw className={cn('h-4 w-4', aCarregar && 'animate-spin')} aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={exportar} disabled={!lista.length}><Download className="h-4 w-4" />Excel</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Numero rotulo="Colportores" valor={lista.length} dica={nomeDoPeriodo(dados.inicio, dados.periodo)} />
        <Numero rotulo="Com estrelas" valor={comEstrelas} dica={`${lista.filter((l) => l.estrelas === 5).length} com as 5`} />
        <Numero rotulo="Média de pontos" valor={media.toLocaleString('pt-AO')} />
        <Numero rotulo="1.º lugar" valor={primeiro ? Number(primeiro.pontos).toLocaleString('pt-AO') : '—'} dica={primeiro?.nome || 'ainda sem pontos'} />
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card shadow-sm">
        <TabelaEmCartoes className="sm:min-w-[46rem]" data-tabela-pontuacao>
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-semibold">Lugar</th>
              <th className="px-3 py-2 font-semibold">Colportor</th>
              <th className="px-3 py-2 font-semibold">Estrelas</th>
              {CATEGORIAS.map((c) => <th key={c.id} className="px-3 py-2 text-right font-semibold">{c.rotulo}</th>)}
              <th className="px-3 py-2 text-right font-semibold">Pontos</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {lista.map((l) => (
              <tr key={l.id} className="cursor-pointer hover:bg-muted/30" onClick={() => setAberta(l)} data-linha={l.id}>
                <td className="px-3 py-2 font-bold tabular-nums">{lugar(l.posicao)}</td>
                <td className="px-3 py-2">
                  <button type="button" className="text-left font-semibold hover:underline" onClick={(e) => { e.stopPropagation(); setAberta(l); }}>{l.nome}</button>
                  <span className="block text-xs text-muted-foreground">{[l.code, l.loja, l.missao].filter(Boolean).join(' · ')}</span>
                </td>
                <td className="px-3 py-2"><Estrelas n={l.estrelas} tamanho="h-3.5 w-3.5" /></td>
                {CATEGORIAS.map((c) => <td key={c.id} className="px-3 py-2 text-right tabular-nums">{l.detalhe?.[c.id]?.pontos ?? '—'}</td>)}
                <td className="px-3 py-2 text-right font-bold tabular-nums">{Number(l.pontos || 0).toLocaleString('pt-AO')}</td>
              </tr>
            ))}
            {!lista.length && <tr><td colSpan={4 + CATEGORIAS.length} className="px-3 py-6 text-center text-muted-foreground">Ainda não há colportores activos com código.</td></tr>}
          </tbody>
        </TabelaEmCartoes>
      </div>

      <ComoSeGanham dados={dados} />
      {!soMissao && <EditorDasRegras regras={dados.regras} onGravado={carregar} />}
      <FichaDaPontuacao linha={aberta} dados={dados} onFechar={() => setAberta(null)} />
    </div>
  );
}
