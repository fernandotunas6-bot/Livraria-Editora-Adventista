// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarClock, Download } from '@/icones';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useDescarga } from '@/hooks/useDescarga';
import { chaveDaLicao, EDICOES, guardarEdicao, lerEdicao, licaoComoLivro, licaoDaSemana } from '@/lib/licaoSabatina';
import { dataCurta, hojeEmLuanda } from '@/lib/planoDeLeitura';

/**
 * A lição da Escola Sabatina desta semana, em PDF, para ler aqui ou descarregar (a lição é sempre livre). As treze do
 * trimestre abrem em «Todas as lições». Se a fonte não responde, o cartão não aparece.
 */
export default function LicaoDaSemana({ comPlano = true }) {
  const [edicao, setEdicao] = useState(lerEdicao);
  const [dados, setDados] = useState(null);
  const [falhou, setFalhou] = useState(false);
  const { descarregar, aBaixar } = useDescarga();
  const hoje = hojeEmLuanda();
  useEffect(() => {
    let vivo = true;
    setDados(null); setFalhou(false);
    licaoDaSemana(edicao, hoje).then((d) => { if (vivo) { if (d?.licao) setDados(d); else setFalhou(true); } }).catch(() => { if (vivo) setFalhou(true); });
    return () => { vivo = false; };
  }, [edicao, hoje]);
  if (falhou) return null;
  if (!dados) return <Skeleton className="h-86 w-full rounded-2xl sm:h-66" />;
  const { trimestre, licao } = dados;
  const baixar = async () => { try { await descarregar(await licaoComoLivro(chaveDaLicao(trimestre.id, licao.id))); } catch { setFalhou(true); } };
  return (
    <section aria-labelledby="licao-da-semana" className="overflow-hidden rounded-2xl border border-editorial-filete bg-editorial-papel">
      <div className="relative grid grid-cols-[auto_minmax(0,1fr)] gap-4 p-4 sm:grid-rows-[auto_1fr] sm:gap-x-6 sm:gap-y-3 sm:p-5">
        {trimestre.cover && <img src={trimestre.cover} alt="" loading="lazy" onError={(e) => { e.currentTarget.hidden = true; }} className="h-32 w-22 self-start rounded-md object-cover shadow-md sm:row-span-2 sm:h-44 sm:w-30" />}
        <div className="col-start-2 min-w-0 sm:pr-40">
          <h2 id="licao-da-semana" className="text-sm font-semibold text-editorial-ouro-texto">Lição da Escola Sabatina</h2>
          <p className="mt-1 font-serif text-xl font-semibold leading-tight text-editorial-tinta sm:text-2xl">{licao.title}</p>
          <p className="mt-1 text-sm text-editorial-tinta-suave">Lição {Number(licao.id)} · {dataCurta(licao.de)} a {dataCurta(licao.ate)} · {trimestre.title}</p>
          <select
            value={edicao} aria-label="Edição da lição" onChange={(e) => { guardarEdicao(e.target.value); setEdicao(e.target.value); }}
            className="mt-2 h-9 max-w-full rounded-md border border-editorial-filete bg-editorial-papel px-2 text-xs text-editorial-tinta sm:absolute sm:right-5 sm:top-5 sm:mt-0 sm:max-w-36"
          >
            {EDICOES.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
        </div>
        <div className="col-span-2 flex gap-2 *:grow sm:col-span-1 sm:col-start-2 sm:*:grow-0">
          <Button asChild className="bg-editorial-petroleo text-white hover:bg-editorial-petroleo/90"><Link to={`/ler/${chaveDaLicao(trimestre.id, licao.id)}`}><BookOpen className="h-4 w-4" aria-hidden="true" /> Ler</Link></Button>
          <Button type="button" variant="outline" onClick={baixar} disabled={aBaixar} className="border-editorial-filete bg-editorial-papel"><Download className="h-4 w-4" aria-hidden="true" /> PDF</Button>
          {comPlano && <Button asChild variant="ghost"><Link to="/leitura?licao=1"><CalendarClock className="h-4 w-4" aria-hidden="true" /> Planear</Link></Button>}
        </div>
      </div>
      <details className="border-t border-editorial-filete">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium text-editorial-petroleo sm:px-5">Todas as lições do trimestre</summary>
        <ol className="grid gap-x-6 px-4 pb-4 sm:grid-cols-2 sm:px-5">
          {trimestre.licoes.map((l) => (
            <li key={l.id}>
              <Link to={`/ler/${chaveDaLicao(trimestre.id, l.id)}`} className={`flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-editorial-tela ${l.id === licao.id ? 'font-semibold text-editorial-petroleo' : 'text-editorial-tinta'}`}>
                <span className="w-5 shrink-0 text-right tabular-nums text-editorial-tinta-suave">{Number(l.id)}</span><span className="min-w-0 flex-1 truncate">{l.title}</span>
              </Link>
            </li>
          ))}
        </ol>
        <p className="px-4 pb-4 text-xs text-editorial-tinta-suave sm:px-5">
          {(trimestre.credits || []).slice(0, 2).map((c) => `${c.name}: ${c.value}`).join(' · ')}{trimestre.credits?.length ? ' · ' : ''}
          <a href="https://sabbath-school.adventech.io" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Adventech</a>
        </p>
      </details>
    </section>
  );
}
