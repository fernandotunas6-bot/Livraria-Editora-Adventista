// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O portal dos encarregados (services/escola_portal.rs): ligar o portal, dar a cada encarregado o código e o PIN, e
// mandar-lhos por WhatsApp. O portal é servido por este KanGest (o computador servidor da escola), em /portal.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Globe, KeyRound, MessageCircle, Search } from "lucide-react";
import { call, copiarTexto } from "@/lib/api";
import { dataHora } from "@/lib/format";
import { Badge, BlocoCarregando, Button, Card, Empty, Input, Modal, Table, Td, Th } from "@/components/ui";
import type { ConfigEscola } from "./comum";

interface Estado {
  activo: boolean;
  texto: string;
  acessos: number;
  servidor: boolean;
  porta: number;
  caminho: string;
}
interface Acesso {
  encarregado_id: number;
  nome: string;
  telefone: string | null;
  alunos: string;
  codigo: string | null;
  ativo: number | null;
  ultimo_acesso: string | null;
  bloqueado_ate: string | null;
}
interface Novo {
  codigo: string;
  pin: string;
  mensagem: string;
  whatsapp: string | null;
}

export function Portal() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [novo, setNovo] = useState<(Novo & { nome: string }) | null>(null);
  const [busy, setBusy] = useState("");
  const estado = useQuery({ queryKey: ["escola-portal"], queryFn: () => call<Estado>("escola.portalEstado") });
  const acessos = useQuery({ queryKey: ["escola-portal-acessos", q], queryFn: () => call<Acesso[]>("escola.portalAcessos", { q: q.trim() || null }) });
  const actualizar = () => qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-portal") });

  async function ligar(activo: boolean) {
    setBusy("ligar");
    try {
      const cfg = await call<ConfigEscola>("escola.config");
      await call("escola.configGuardar", { ...cfg, portal_activo: activo });
      toast.success(activo ? "Portal dos encarregados ligado." : "Portal desligado: ninguém entra até o voltar a ligar.");
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function criar(a: Acesso) {
    setBusy(`criar-${a.encarregado_id}`);
    try {
      const r = await call<Novo>("escola.portalAcessoCriar", { encarregado_id: a.encarregado_id });
      setNovo({ ...r, nome: a.nome });
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function activo(a: Acesso, ativo: boolean) {
    try {
      await call("escola.portalAcessoActivo", { encarregado_id: a.encarregado_id, ativo });
      actualizar();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const e = estado.data;
  return (
    <div className="space-y-4">
      <Card className="p-4">
        {!e ? (
          <BlocoCarregando />
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-2xl space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                <Globe className="size-4 text-brand" /> Portal dos encarregados: {e.activo ? <Badge tone="ok">ligado</Badge> : <Badge>desligado</Badge>}
              </div>
              <p className="text-[13px] text-ink-2">
                Cada encarregado vê no telemóvel as propinas, as facturas e os recibos, as notas, as faltas e o horário dos seus educandos, com o código e o PIN que lhe der aqui. Os dados não saem
                deste computador.
              </p>
              <p className="text-[13px] text-ink-2">
                {e.servidor
                  ? `Endereço na rede da escola: http://<IP deste computador>:${e.porta}${e.caminho}. Pela Internet, o mesmo caminho no endereço do KanGest (Configurações › Internet).`
                  : "Este computador não está em modo servidor: o portal só abre num KanGest servidor (Configurações › Rede)."}
              </p>
            </div>
            <Button variant={e.activo ? "secondary" : "primary"} loading={busy === "ligar"} onClick={() => ligar(!e.activo)}>
              {e.activo ? "Desligar o portal" : "Ligar o portal"}
            </Button>
          </div>
        )}
      </Card>
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <Input className="pl-9" placeholder="Encarregado, aluno ou código" value={q} onChange={(ev) => setQ(ev.target.value)} />
          </div>
          {e && <span className="text-[12.5px] text-ink-3">{e.acessos} acesso(s) activo(s)</span>}
        </div>
        {!acessos.data ? (
          <BlocoCarregando />
        ) : !acessos.data.length ? (
          <Empty icon={<KeyRound className="size-6" />} title="Sem encarregados" text="Os encarregados aparecem aqui quando têm alunos activos." />
        ) : (
          <Table titulo="Acessos ao portal">
            <thead>
              <tr>
                <Th>Encarregado</Th>
                <Th>Educandos</Th>
                <Th>Código</Th>
                <Th>Último acesso</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {acessos.data.map((a) => (
                <tr key={a.encarregado_id} className="border-t border-line">
                  <Td className="font-medium">
                    {a.nome}
                    {a.telefone && <span className="block text-[12px] font-normal text-ink-3">{a.telefone}</span>}
                  </Td>
                  <Td className="max-w-[260px]">{a.alunos}</Td>
                  <Td>
                    {a.codigo ? (
                      <span className="font-mono">{a.codigo}</span>
                    ) : (
                      <span className="text-ink-3">sem acesso</span>
                    )}
                    {a.codigo && !a.ativo && <Badge className="ml-1">desligado</Badge>}
                    {a.bloqueado_ate && <Badge tone="danger" className="ml-1">bloqueado</Badge>}
                  </Td>
                  <Td>{a.ultimo_acesso ? dataHora(a.ultimo_acesso) : "—"}</Td>
                  <Td className="whitespace-nowrap text-right">
                    <Button size="sm" variant="secondary" loading={busy === `criar-${a.encarregado_id}`} onClick={() => criar(a)}>
                      <KeyRound className="size-4" /> {a.codigo ? "PIN novo" : "Dar acesso"}
                    </Button>
                    {a.codigo && (
                      <Button size="sm" variant="ghost" onClick={() => activo(a, !a.ativo)}>
                        {a.ativo ? "Desligar" : "Religar"}
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {novo && (
        <Modal
          open
          onClose={() => setNovo(null)}
          title={`Acesso de ${novo.nome}`}
          width="max-w-md"
          footer={
            <>
              <Button variant="secondary" onClick={() => copiarTexto(novo.mensagem).then(() => toast.success("Copiado."))}>
                Copiar a mensagem
              </Button>
              <Button disabled={!novo.whatsapp} onClick={() => novo.whatsapp && call("partilha.abrir", { url: novo.whatsapp }).catch((err) => toast.error((err as Error).message))}>
                <MessageCircle className="size-4" /> Mandar por WhatsApp
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-[13.5px]">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-sunken p-4 text-center">
              <div>
                <div className="text-[12px] text-ink-3">Código</div>
                <div className="font-mono text-[22px] font-semibold">{novo.codigo}</div>
              </div>
              <div>
                <div className="text-[12px] text-ink-3">PIN</div>
                <div className="font-mono text-[22px] font-semibold tracking-widest">{novo.pin}</div>
              </div>
            </div>
            <p className="text-ink-2">O PIN só se mostra agora: no KanGest fica guardado de forma que ninguém o lê. Se o encarregado o perder, dê-lhe um PIN novo (o antigo deixa de servir).</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
