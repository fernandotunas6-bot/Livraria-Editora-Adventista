// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ban, Eye, FileText, Search } from "@/icones";
import { call } from "@/lib/api";
import { dataHora, kz } from "@/lib/format";
import { useDebounce } from "@/lib/hooks";
import type { DocResumo } from "@/lib/types";
import AnularDocumento, { usePodeAnular } from "@/components/AnularDocumento";
import DocumentoModal from "@/components/DocumentoModal";
import { Button, Card, Empty, Input, LinhasCarregando, PageHeader, Table, Td, Th } from "@/components/ui";

/** Vendas › Anular Factura: as últimas facturas válidas, com «Anular» em cada uma. A pesquisa procura em todas. */
export default function AnularFactura() {
  const [q, setQ] = useState("");
  const dq = useDebounce(q);
  const [anular, setAnular] = useState<number | null>(null);
  const [ver, setVer] = useState<number | null>(null);
  const podeAnular = usePodeAnular();
  const lista = useQuery({
    queryKey: ["anular-facturas", dq],
    queryFn: () => call<DocResumo[]>("documentos.listar", { grupo: "VENDAS", classe: "VENDA", estado: "N", q: dq, limite: 100 }),
  });
  const facturas = lista.data?.filter((d) => d.tipo_codigo !== "NC" && podeAnular(d));
  // chegou aqui sem a permissão (um favorito antigo, o endereço escrito à mão): diz a quem a pedir
  const semPermissao = !podeAnular({ grupo: "VENDAS", classe: "VENDA", estado: "N", importado: 0 });

  return (
    <>
      <PageHeader title="Anular Factura" subtitle="Escolha a factura. Antes de confirmar, vê o que volta ao stock e o dinheiro a devolver." />
      <Card>
        <div className="border-b border-line p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <Input autoFocus className="pl-9" aria-label="Procurar a factura" placeholder="Número da factura, cliente ou NIF…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        {semPermissao ? (
          <Empty
            icon={<Ban className="size-6" />}
            title="Não pode anular facturas"
            text="Peça ao administrador a permissão «Anular facturas e recibos», em Sistema › Utilizadores e Permissões."
          />
        ) : facturas?.length === 0 ? (
          <Empty icon={<FileText className="size-6" />} title={dq ? "Nenhuma factura válida com essa pesquisa" : "Sem facturas para anular"} />
        ) : (
          <Table className="max-h-[calc(100vh-300px)]">
            <thead>
              <tr>
                <Th>Factura</Th>
                <Th>Data</Th>
                <Th>Cliente</Th>
                <Th>Operador</Th>
                <Th className="text-right">Total</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {!facturas && <LinhasCarregando colunas={6} />}
              {facturas?.map((d) => (
                <tr key={d.id} className="cursor-pointer hover:bg-sunken/60" onClick={() => setAnular(d.id)}>
                  <Td>
                    <div className="font-medium">{d.numero_doc}</div>
                    <div className="text-[12px] text-ink-3">{d.tipo_desc}</div>
                  </Td>
                  <Td className="text-ink-2">{dataHora(d.data_hora)}</Td>
                  <Td>{d.entidade_nome}</Td>
                  <Td className="text-ink-2">{d.utilizador}</Td>
                  <Td className="num text-right font-medium">{kz(d.total)}</Td>
                  <Td className="text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setVer(d.id)}>
                        <Eye className="size-4" /> Ver
                      </Button>
                      <Button size="sm" variant="secondary" className="text-danger" aria-label={`Anular ${d.numero_doc}`} onClick={() => setAnular(d.id)}>
                        <Ban className="size-4" /> Anular
                      </Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <div className="border-t border-line px-5 py-3 text-[13px] text-ink-3">
          As 100 mais recentes. Para outra, escreva o número ou o nome do cliente. Para devolver só parte da venda, use a nota de crédito.
        </div>
      </Card>
      {anular && <AnularDocumento id={anular} onClose={() => setAnular(null)} />}
      <DocumentoModal id={ver} onClose={() => setVer(null)} />
    </>
  );
}
