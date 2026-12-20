// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { kz } from '@/lib/kangestRecibo';
import { Assinaturas, Grelha, Seccao, Tabela } from './KanGestFechoA4';

const dia = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—');
const dataHora = (s) => (s ? `${dia(s)} ${s.slice(11, 16)}` : '—');

/** O período dos filtros, por extenso. */
export function periodoDosFechos(de, ate) {
  if (de && ate) return `de ${dia(de)} a ${dia(ate)}`;
  if (de) return `desde ${dia(de)}`;
  if (ate) return `até ${dia(ate)}`;
  return 'todos os fechos';
}

/**
 * O resumo dos fechos de caixa em A4 (o dono, 1/12: «melhorar os relatórios de fecho de caixa»), como o «Resumo do
 * período» do KanGest, com a loja de cada fecho: as vendas e os pagamentos, a gaveta com as sobras e as faltas, por dia,
 * por loja, por quem fechou e a lista dos Z com a explicação de cada diferença. `res`: `resumirFechos` (lib/kangestFechos).
 */
export default function KanGestFechosResumo({ res, de, ate, loja }) {
  const g = res.gaveta;
  return (
    <div className="recibo-kangest mx-auto w-[190mm] bg-white p-1 font-sans text-[10.5px] leading-snug text-black">
      <div className="flex items-start justify-between gap-6">
        <div>
          <div className="text-[13px] font-bold">Livraria Editora Adventista</div>
          <div>{loja || (res.lojas.length ? res.lojas.join(' · ') : 'Todas as lojas')}</div>
        </div>
        <div className="text-right">
          <div className="text-[15px] font-bold">RESUMO DOS FECHOS DE CAIXA</div>
          <div>{periodoDosFechos(de, ate)}</div>
        </div>
      </div>

      <div className="mt-1 grid grid-cols-2 gap-6">
        <Seccao titulo="Vendas">
          <Tabela
            linhas={[
              ['Fechos (Z)', String(res.fechos)],
              ['Documentos', String(res.documentos)],
              ['Total vendido', kz(res.total_vendido), true],
              ...(res.vendas.devolucoes > 0 ? [[`Devoluções (${res.vendas.devolucoes})`, kz(res.vendas.devolvido)]] : []),
              ...(res.vendas.descontos > 0 ? [['Descontos', kz(res.vendas.descontos)]] : []),
              ...(res.online.total ? [[`Vendas online, fora da gaveta (${res.online.quantidade})`, kz(res.online.total)]] : []),
            ]}
          />
        </Seccao>
        <Seccao titulo="Recebimentos por forma de pagamento">
          <Tabela linhas={res.por_modo.map((m) => [m.descricao, kz(m.total)])} />
        </Seccao>
      </div>

      <Seccao titulo="Gaveta (numerário)">
        <Tabela
          linhas={[
            ['Fundos de maneio', kz(g.fundo)],
            ['Entradas', kz(g.entradas)],
            ['Saídas', kz(g.saidas)],
            ['Esperado', kz(g.esperado), true],
            ['Contado', kz(g.contado), true],
            ['Sobras', kz(g.sobras)],
            ['Faltas', kz(-g.faltas)],
            [g.diferenca < 0 ? 'Diferença (falta)' : g.diferenca > 0 ? 'Diferença (sobra)' : 'Diferença', kz(g.diferenca), true],
          ]}
        />
        {g.com_diferenca > 0 && (
          <div className="mt-1">
            {g.com_diferenca} fecho(s) com diferença{g.sem_explicacao > 0 ? `, ${g.sem_explicacao} sem explicação.` : ', todos explicados.'}
          </div>
        )}
      </Seccao>

      <div className="grid grid-cols-2 gap-6">
        <Grelha titulo="Por dia" cab={['Dia', 'Fechos', 'Vendido', 'Diferença']} linhas={res.por_dia.map((d) => [dia(d.dia), String(d.fechos), kz(d.vendido), kz(d.diferenca)])} />
        {res.por_loja.length > 1 ? (
          <Grelha titulo="Por loja" cab={['Loja', 'Fechos', 'Vendido', 'Diferença']} linhas={res.por_loja.map((l) => [l.loja, String(l.fechos), kz(l.vendido), kz(l.diferenca)])} />
        ) : (
          <span />
        )}
        <Grelha
          titulo="Por quem fechou"
          cab={['Nome', 'Fechos', 'Vendido', 'Sobras', 'Faltas']}
          linhas={res.por_operador.map((o) => [o.nome, String(o.fechos), kz(o.vendido), kz(o.sobras), kz(-o.faltas)])}
        />
      </div>

      <Grelha
        titulo="Os fechos"
        cab={['Z', 'Loja · posto', 'Quem fechou', 'Fecho', 'Vendido', 'Esperado', 'Contado', 'Diferença', 'Explicação']}
        numeros={[0, 4, 5, 6, 7]}
        linhas={res.lista.map((z) => [
          String(z.numero_z ?? '—'),
          `${z.loja} · ${z.posto}`,
          z.operador,
          dataHora(z.fechada_em),
          kz(z.vendido),
          kz(z.esperado),
          z.contado === null ? '—' : kz(z.contado),
          kz(z.diferenca),
          z.observacoes || (z.diferenca !== 0 ? '(sem explicação)' : ''),
        ])}
      />

      <Assinaturas rotulos={['Preparado por', 'Conferido por']} />
      <div className="mt-4 border-t border-black pt-1 text-[9px]">
        Somado a partir dos fechos arquivados que os postos do KanGest mandaram (o Z tal como ficou no fecho).
      </div>
    </div>
  );
}
