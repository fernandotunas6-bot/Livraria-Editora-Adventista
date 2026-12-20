// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Store } from 'lucide-react';
import { getPhysicalStores } from '@/api/PlatformApi';
import { cidadeDaLoja, juntarNomes, provinciasServidas } from '@/lib/stores';
import { lojasComProduto, marcasDosProdutos, quantidadesDosProdutos, textoDaQuantidade } from '@/lib/storeStock';

/** «Lubango (Huíla, Namibe e Cunene)»; «Huambo», quando a loja só serve a sua própria terra. */
export function lojaComZonas(loja) {
  const nome = cidadeDaLoja(loja) || loja.name;
  const zonas = provinciasServidas(loja);
  const soAPropria = zonas.length === 1 && zonas[0].localeCompare(nome, 'pt', { sensitivity: 'base' }) === 0;
  return zonas.length && !soAPropria ? `${nome} (${juntarNomes(zonas)})` : nome;
}

/**
 * Na página do produto: as lojas que marcaram «temos» neste produto (painel → Disponibilidade nas
 * lojas; migração lojas_donas_dos_dados), com as províncias que cada uma serve — para o cliente
 * saber de que loja compra. Sem nenhuma marcada (ou antes de as lojas marcarem) fica a linha de
 * sempre. «Não temos» e «por marcar» não aparecem: o cliente vê só onde há. Quando a loja sabe
 * quantos tem (o KanGest dela, migração 20261128160000), aparece o número, até «mais de 20», e
 * uma loja com 0 sai da lista, mesmo que tenha marcado «temos».
 */
export default function StoreAvailability({ bookId }) {
  const [lojas, setLojas] = useState([]);

  useEffect(() => {
    if (!bookId) return undefined;
    let vivo = true;
    setLojas([]);
    Promise.all([marcasDosProdutos([bookId]), quantidadesDosProdutos([bookId]), getPhysicalStores()])
      .then(([marcas, quantidades, todas]) => {
        if (!vivo) return;
        const porLoja = new Map((quantidades || []).filter((d) => d.book_id === String(bookId)).map((d) => [d.store_id, d]));
        // com a quantidade conhecida: as que têm mais de 0; sem ela, as que marcaram «temos»
        const comMarca = new Set(lojasComProduto(marcas, todas || []).map((l) => l.id));
        const lista = (todas || []).filter((l) => {
          const d = porLoja.get(l.id);
          return d && d.quantidade !== null && d.quantidade !== undefined ? d.quantidade > 0 : comMarca.has(l.id);
        });
        setLojas(lista.map((l) => ({ loja: l, quantos: textoDaQuantidade(porLoja.get(l.id)) })));
      })
      .catch(() => { /* sem a informação, fica a linha de sempre */ });
    return () => { vivo = false; };
  }, [bookId]);

  return (
    <li className="flex items-start gap-2.5">
      <Store className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      {lojas.length > 0 ? (
        <span>
          <strong className="font-medium text-foreground">Disponível nas lojas:</strong>{' '}
          <span className="text-muted-foreground">{lojas.map(({ loja, quantos }) => (quantos ? `${lojaComZonas(loja)} (${quantos})` : lojaComZonas(loja))).join(' · ')}.</span>{' '}
          <Link to="/lojas" className="text-primary underline underline-offset-2 hover:no-underline">Ver moradas</Link>
        </span>
      ) : (
        <span><strong className="font-medium text-foreground">Levantamento nas lojas,</strong> <Link to="/lojas" className="text-primary underline underline-offset-2 hover:no-underline">ver moradas</Link>.</span>
      )}
    </li>
  );
}
