// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Route as IconeRota } from "lucide-react";
import { useAjuda } from "@/components/Ajuda";
import { Button, Card, PageHeader } from "@/components/ui";
import { call } from "@/lib/api";
import { perguntaDoPainel, rotaInterna } from "@/lib/ligacoesInternas";
import { abrirNoSite } from "@/lib/site";

/**
 * `/painel?tab=…`: um endereço do painel do site aberto dentro do KanGest (lib/ligacoesInternas.ts). Chega pelas
 * ligações `kangest://painel?…` (src-tauri/src/ligacoes.rs) e pelo modo web do servidor da loja (lib/ligacoesWeb.ts).
 * Vai logo para o ecrã do KanGest que faz o mesmo. O que o KanGest não tem diz-se, com o botão para o painel do site.
 */
export function RotaDoPainel() {
  const loc = useLocation();
  const nav = useNavigate();
  const abrirAjuda = useAjuda((s) => s.abrir);
  const pergunta = perguntaDoPainel(loc.search);
  const destino = rotaInterna(`/admin?${pergunta}`);
  const ajuda = destino && "ajuda" in destino ? destino.ajuda : null;
  useEffect(() => {
    if (ajuda) abrirAjuda(ajuda);
  }, [ajuda, abrirAjuda]);
  const estado = useQuery({
    queryKey: ["loja-estado-site"],
    queryFn: () => call<{ ligacao?: { site_url?: string } | null }>("loja.estado"),
    enabled: !destino,
    staleTime: 60_000,
  });
  if (destino && "rota" in destino) return <Navigate to={destino.rota} replace />;
  if (ajuda) return <Navigate to="/" replace />;
  const site = estado.data?.ligacao?.site_url || "https://livrariaadventista.ao";
  return (
    <>
      <PageHeader title="Este ecrã é só do painel do site" subtitle="A ligação veio do painel, de uma secção que o KanGest ainda não tem" />
      <Card className="max-w-2xl p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-estado-info-fundo text-estado-info">
            <IconeRota className="size-5" />
          </span>
          <div className="min-w-0 space-y-3 text-[13.5px] leading-relaxed text-ink-2">
            <p>
              As encomendas, os produtos, os clientes, as igrejas, os pagamentos, o atendimento, os documentos e os fechos abrem aqui, no KanGest.
              Esta secção ainda só existe no painel do site.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void abrirNoSite(`${site}/admin${pergunta ? `?${pergunta}` : ""}`)}>
                <ExternalLink className="size-4" /> Abrir no painel do site
              </Button>
              <Button variant="secondary" onClick={() => nav("/", { replace: true })}>
                Ir para o início
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </>
  );
}
