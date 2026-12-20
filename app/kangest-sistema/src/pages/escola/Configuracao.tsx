// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// A configuração da escola (services/escola.rs, `escola_config`): o dia-limite e a multa, o desconto de irmãos, as
// contas das notas, as declarações a quem deve, o número de processo, o texto dos avisos e o portal.
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call } from "@/lib/api";
import { kz, parseKz, toInputKz } from "@/lib/format";
import { BlocoCarregando, Button, Card, Field, Input, Select } from "@/components/ui";
import type { ConfigEscola } from "./comum";

function Seccao({ titulo, texto, children }: { titulo: string; texto?: string; children: ReactNode }) {
  return (
    <Card className="p-5">
      <div className="mb-3">
        <div className="font-semibold">{titulo}</div>
        {texto && <p className="mt-0.5 text-[12.5px] text-ink-3">{texto}</p>}
      </div>
      <div className="grid gap-3 md:grid-cols-3">{children}</div>
    </Card>
  );
}

export function Configuracao() {
  const qc = useQueryClient();
  const cfg = useQuery({ queryKey: ["escola-config"], queryFn: () => call<ConfigEscola>("escola.config") });
  const [f, setF] = useState<ConfigEscola | null>(null);
  const [multaKz, setMultaKz] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (cfg.data) {
      setF(cfg.data);
      setMultaKz(cfg.data.multa_tipo === "VALOR" ? toInputKz(cfg.data.multa_valor) : "");
    }
  }, [cfg.data]);
  if (!f)
    return (
      <Card>
        <BlocoCarregando />
      </Card>
    );
  const num = (k: keyof ConfigEscola) => ({ value: String(f[k] ?? ""), onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: Number(e.target.value.replace(",", ".")) || 0 }) });
  const txt = (k: keyof ConfigEscola) => ({ value: String(f[k] ?? ""), onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const sim = (k: keyof ConfigEscola, label: string) => (
    <label className="flex items-center gap-2 text-[13.5px] md:col-span-3">
      <input type="checkbox" checked={!!f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked ? 1 : 0 })} /> {label}
    </label>
  );

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!f) return;
    setBusy(true);
    try {
      const pedido = { ...f, multa_valor: f.multa_tipo === "VALOR" ? parseKz(multaKz) : f.multa_valor };
      await call("escola.configGuardar", pedido);
      toast.success("Configuração da escola guardada.");
      qc.invalidateQueries({ predicate: (x) => String(x.queryKey[0]).startsWith("escola-") });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={guardar} className="space-y-4">
      <Seccao titulo="Propinas e multas por atraso" texto="A propina de cada mês vence no dia-limite. Passado ele (e a tolerância), a propina por pagar leva a multa: uma factura à parte ao encarregado. Ao ligar a multa, só contam as propinas que vencem a partir de hoje.">
        <Field label="Dia-limite do pagamento" hint="De 1 a 28">
          <Input inputMode="numeric" {...num("dia_limite")} />
        </Field>
        <Field label="Multa">
          <Select value={f.multa_tipo} onChange={(e) => setF({ ...f, multa_tipo: e.target.value as ConfigEscola["multa_tipo"] })}>
            <option value="PERCENTAGEM">Percentagem da propina</option>
            <option value="VALOR">Valor fixo</option>
          </Select>
        </Field>
        {f.multa_tipo === "PERCENTAGEM" ? (
          <Field label="Multa (%)" hint="0 = sem multa">
            <Input inputMode="decimal" {...num("multa_valor")} />
          </Field>
        ) : (
          <Field label="Multa (Kz)" hint={multaKz ? kz(parseKz(multaKz)) : "0 = sem multa"}>
            <Input inputMode="decimal" value={multaKz} onChange={(e) => setMultaKz(e.target.value)} />
          </Field>
        )}
        <Field label="Dias de tolerância depois do limite">
          <Input inputMode="numeric" {...num("multa_carencia")} />
        </Field>
        {sim("multa_automatica", "Aplicar as multas sozinho, uma vez por dia, quando se abre a Escola (com a dispensa à mão na Cobrança)")}
      </Seccao>

      <Seccao titulo="Desconto de irmãos" texto="Irmãos com o mesmo encarregado no mesmo ano lectivo. Na matrícula pode sempre escrever-se outro desconto.">
        <Field label="2.º irmão (%)">
          <Input inputMode="decimal" {...num("desconto_irmao2")} />
        </Field>
        <Field label="3.º irmão em diante (%)">
          <Input inputMode="decimal" {...num("desconto_irmao3")} />
        </Field>
        <div />
        {sim("irmaos_automatico", "Pôr o desconto de irmãos sozinho na matrícula")}
      </Seccao>

      <Seccao
        titulo="Notas e resultado"
        texto="A média do trimestre é a média pesada da MAC, da NPP e da NPT; a final é a média dos três trimestres; com exame, a classificação final leva o peso do exame. Confirme com o regulamento de avaliação da escola."
      >
        <Field label="Peso da MAC">
          <Input inputMode="decimal" {...num("peso_mac")} />
        </Field>
        <Field label="Peso da NPP">
          <Input inputMode="decimal" {...num("peso_npp")} />
        </Field>
        <Field label="Peso da NPT">
          <Input inputMode="decimal" {...num("peso_npt")} />
        </Field>
        <Field label="Peso do exame na final (%)">
          <Input inputMode="decimal" {...num("peso_exame")} />
        </Field>
        <Field label="Negativas que ainda deixam transitar">
          <Input inputMode="numeric" {...num("max_negativas")} />
        </Field>
        <Field label="Faltas injustificadas que reprovam" hint="Numa disciplina; 0 = sem limite">
          <Input inputMode="numeric" {...num("faltas_limite")} />
        </Field>
      </Seccao>

      <Seccao titulo="Secretaria">
        <Field label="Declarações a quem deve propinas">
          <Select value={f.declaracoes_devedores} onChange={(e) => setF({ ...f, declaracoes_devedores: e.target.value as ConfigEscola["declaracoes_devedores"] })}>
            <option value="AVISAR">Emitir com aviso</option>
            <option value="PERMITIR">Emitir sempre</option>
            <option value="BLOQUEAR">Não emitir</option>
          </Select>
        </Field>
        <Field label="Quem assina as declarações">
          <Input {...txt("director")} />
        </Field>
        <Field label="Cargo">
          <Input placeholder="O Director" {...txt("director_cargo")} />
        </Field>
        <Field label="Prefixo dos números de processo" hint="Ex.: 2026/ — os números seguem-se">
          <Input {...txt("processo_prefixo")} />
        </Field>
      </Seccao>

      <Seccao titulo="Avisos de propinas em atraso" texto="As palavras {encarregado}, {alunos}, {valor}, {meses} e {escola} trocam-se pelos valores. Vazio: o texto de omissão.">
        <Field label="Texto do aviso" className="md:col-span-3">
          <textarea className="kg-campo min-h-24 w-full rounded-lg border border-line-strong bg-surface px-3 py-2" value={f.aviso_mensagem} onChange={(e) => setF({ ...f, aviso_mensagem: e.target.value })} />
        </Field>
      </Seccao>

      <Seccao titulo="Portal dos encarregados" texto="Os acessos (código e PIN) dão-se na parte «Portal».">
        {sim("portal_activo", "Portal ligado")}
        <Field label="Recado para os encarregados (aparece no portal)" className="md:col-span-3">
          <Input {...txt("portal_texto")} />
        </Field>
      </Seccao>

      <div className="flex justify-end">
        <Button loading={busy}>Guardar a configuração</Button>
      </div>
    </form>
  );
}
