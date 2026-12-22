// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { CodeChip } from '@/components/admin/users/userFormat';
import { resumoDasVendas } from '@/lib/balcaoColportor';
import { kz } from '@/lib/colporteurCommission';
import { DataTable } from '@/components/admin/igreja/registryUi';

/** O que cada colportor registou no balcão da app nos últimos 30 dias. Só os totais: os clientes são do colportor. */
export default function VendasEmMao({ colporteurs }) {
  const [resumo, setResumo] = useState(null);
  useEffect(() => {
    let vivo = true;
    resumoDasVendas(30).then((m) => { if (vivo) setResumo(m); }).catch(() => { if (vivo) setResumo(new Map()); });
    return () => { vivo = false; };
  }, []);
  const linhas = colporteurs.filter((c) => resumo?.has(c.id)).map((c) => ({ c, ...resumo.get(c.id) })).sort((a, b) => Number(b.valor) - Number(a.valor));
  if (!linhas.length) return null;
  return (
    <section className="mt-8" aria-labelledby="vendas-em-mao" data-vendas-em-mao>
      <h3 id="vendas-em-mao" className="text-base font-semibold">Vendas em mão, últimos 30 dias</h3>
      <p className="mb-3 mt-0.5 text-sm text-muted-foreground">O que os colportores registam na app ao vender. Para as contas vale o relatório da semana, depois de validado.</p>
      <DataTable count={linhas.length} head={['Colportor', 'Vendas', 'Livros', 'Valor', 'Por receber', 'Clientes', 'Última']}>
        {linhas.map((l) => (
          <tr key={l.c.id}>
            <td className="px-3 py-1.5"><CodeChip code={l.c.code} /> {l.c.full_name}</td>
            <td className="px-3 py-1.5 tabular-nums">{l.vendas}</td>
            <td className="px-3 py-1.5 tabular-nums">{l.livros}</td>
            <td className="px-3 py-1.5 tabular-nums">{kz(l.valor)}</td>
            <td className="px-3 py-1.5 tabular-nums">{Number(l.por_receber) > 0 ? kz(l.por_receber) : '—'}</td>
            <td className="px-3 py-1.5 tabular-nums">{l.clientes}</td>
            <td className="px-3 py-1.5">{l.ultima ? new Date(l.ultima).toLocaleDateString('pt-AO') : '—'}</td>
          </tr>
        ))}
      </DataTable>
    </section>
  );
}
