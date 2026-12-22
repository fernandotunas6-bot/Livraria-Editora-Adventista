// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Download, Mail, MessageCircle } from "@/icones";
import { NA_APP, abrirExterno, call, copiarTexto, descarregar } from "@/lib/api";
import { documentoPdf, nomeDoPdf } from "@/lib/documentoPdf";
import type { DocCompleto } from "@/lib/types";
import { emBase64 } from "../../../../packages/pdf/base64.js";
import { Button, Field, Input, Modal } from "./ui";

interface MensagemDoc {
  texto: string;
  url: string;
  telefone: string;
  numero: string | null;
  email: string;
}

/** Num telemóvel ligado por HTTPS, a folha de partilha leva o próprio ficheiro ao WhatsApp. */
function partilhavel(ficheiro: File): boolean {
  return !NA_APP && window.matchMedia?.("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [ficheiro] });
}

/**
 * Recibo digital: o documento em PDF por email (em anexo, pelo servidor da empresa) ou por WhatsApp. Uma ligação do WhatsApp
 * não leva ficheiros: num computador o PDF fica gravado e a pasta aberta, para o arrastar para a conversa que se abre.
 */
export default function EnviarDocumento({ d, onClose }: { d: DocCompleto; onClose: () => void }) {
  const { id, numero_doc: numero } = d.documento;
  const m = useQuery({ queryKey: ["mensagem-doc", id], queryFn: () => call<MensagemDoc>("documentos.mensagem", { id }) });
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [busy, setBusy] = useState<"" | "email" | "whatsapp" | "guardar">("");
  useEffect(() => {
    if (m.data) {
      setEmail(m.data.email);
      setTelefone(m.data.telefone);
    }
  }, [m.data]);

  async function porEmail() {
    setBusy("email");
    try {
      const pdf = { nome: nomeDoPdf(d), dados: emBase64(await documentoPdf(d)) };
      const r = await call<{ para: string[] }>("documentos.enviarEmail", { id, para: email, pdf });
      toast.success(`${numero} enviado em PDF para ${r.para.join(", ")}.`);
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  /** Grava o PDF neste computador e, na aplicação, abre a pasta onde ficou. */
  async function guardar() {
    const nome = nomeDoPdf(d);
    const bytes = await documentoPdf(d);
    if (!NA_APP) return descarregar(nome, bytes, "application/pdf");
    const r = await call<{ ficheiro: string }>("partilha.guardarPdf", { nome, dados: emBase64(bytes) });
    await call("sistema.exportarAbrir", { ficheiro: r.ficheiro });
  }

  async function soGuardar() {
    setBusy("guardar");
    try {
      await guardar();
      toast.success(NA_APP ? "PDF gravado em «Documentos emitidos»." : "PDF gravado nas transferências.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function porWhatsapp() {
    setBusy("whatsapp");
    try {
      const ficheiro = new File([(await documentoPdf(d)) as BlobPart], nomeDoPdf(d), { type: "application/pdf" });
      if (partilhavel(ficheiro)) {
        try {
          await navigator.share({ files: [ficheiro] });
          onClose();
          return;
        } catch (e) {
          if ((e as Error).name === "AbortError") return; // fechou a folha de partilha
        }
      }
      const r = await call<MensagemDoc>("documentos.mensagem", { id, telefone });
      await guardar();
      // no posto (aplicação) abre o WhatsApp do sistema; no navegador, um separador novo
      await abrirExterno(r.url);
      toast.success("PDF gravado: arraste-o para a conversa do WhatsApp.", { duration: 10000 });
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function copiar() {
    try {
      await copiarTexto(m.data?.texto ?? "");
      toast.success("Texto copiado.");
    } catch {
      toast.error("Não foi possível copiar o texto.");
    }
  }

  return (
    <Modal open onClose={onClose} title={`Enviar ${numero}`} width="max-w-xl">
      <div className="grid gap-5">
        <form
          className="grid grid-cols-[1fr_auto] items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            porEmail();
          }}
        >
          <Field label="Email do cliente" hint="Leva o documento em PDF, em anexo. Vários endereços separados por «;».">
            <Input inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="cliente@exemplo.ao" autoFocus />
          </Field>
          <Button type="submit" loading={busy === "email"} disabled={!email.trim()} className="mb-[22px]">
            <Mail className="size-4" /> Enviar por email
          </Button>
        </form>
        <form
          className="grid grid-cols-[1fr_auto] items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            porWhatsapp();
          }}
        >
          <Field label="Telefone (WhatsApp)" hint="Números de Angola com 9 algarismos; de outros países com o indicativo (ex.: +351…).">
            <Input value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="923 456 789" />
          </Field>
          <Button type="submit" variant="secondary" loading={busy === "whatsapp"} className="mb-[22px]">
            <MessageCircle className="size-4" /> Enviar por WhatsApp
          </Button>
        </form>
        <div className="flex items-center justify-between gap-3 rounded-xl bg-sunken/60 px-3 py-2 text-[12.5px] text-ink-2">
          <span>O WhatsApp abre a conversa do cliente e o PDF fica gravado para o anexar.</span>
          <Button size="sm" variant="secondary" loading={busy === "guardar"} onClick={soGuardar} className="shrink-0">
            <Download className="size-4" /> Guardar em PDF
          </Button>
        </div>
        {m.data && (
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[12px] font-medium uppercase tracking-wide text-ink-2">
              Mensagem
              <button type="button" onClick={copiar} className="flex items-center gap-1 normal-case tracking-normal text-brand hover:underline">
                <Copy className="size-3.5" /> Copiar texto
              </button>
            </div>
            <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-sunken/60 p-3 font-sans text-[12.5px] text-ink-2">{m.data.texto}</pre>
          </div>
        )}
      </div>
    </Modal>
  );
}
