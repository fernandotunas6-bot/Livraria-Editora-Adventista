// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, ImagePlus, KeyRound, Trash2 } from "lucide-react";
import { call } from "@/lib/api";
import { fotoDePerfil, useMeuPerfil } from "@/lib/perfil";
import type { Sessao } from "@/lib/types";
import { useSession } from "@/store/session";
import { Button, Field, Input, Modal, cn, Carregando } from "@/components/ui";

/** A fotografia do utilizador, ou a inicial do nome num círculo da cor da marca. */
export function Avatar({ nome, foto, className }: { nome?: string | null; foto?: string | null; className?: string }) {
  if (foto) return <img src={foto} alt="" draggable={false} className={cn("shrink-0 rounded-full object-cover ring-1 ring-black/5", className)} />;
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full bg-brand font-semibold text-white", className)}>{(nome || "?").slice(0, 1).toUpperCase()}</span>
  );
}

/**
 * O meu perfil: cada um muda a sua fotografia (do computador ou, no telemóvel, com a câmara), o nome e os contactos.
 * O utilizador, o perfil e as permissões são do administrador (Sistema → Utilizadores e Permissões).
 */
export default function MeuPerfil({ onClose }: { onClose: () => void }) {
  const perfil = useMeuPerfil();
  const qc = useQueryClient();
  const setSessao = useSession((s) => s.setSessao);
  const [f, setF] = useState({ nome: "", email: "", telefone: "" });
  // undefined: a fotografia fica como está; "": tira-se; data URL: a nova
  const [foto, setFoto] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const tactil = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

  useEffect(() => {
    if (perfil.data) setF({ nome: perfil.data.nome, email: perfil.data.email, telefone: perfil.data.telefone });
  }, [perfil.data]);

  const mostrada = foto === undefined ? perfil.data?.foto : foto || null;

  async function escolher(ficheiro?: File) {
    if (!ficheiro) return;
    try {
      setFoto(await fotoDePerfil(ficheiro));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function guardar() {
    setBusy(true);
    try {
      const s = await call<Sessao>("auth.guardarPerfil", { ...f, ...(foto !== undefined ? { foto } : {}) });
      setSessao(s);
      qc.invalidateQueries({ queryKey: ["perfil"] });
      qc.invalidateQueries({ queryKey: ["utilizadores"] });
      toast.success("Perfil guardado.");
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="O meu perfil"
      width="max-w-xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={guardar} loading={busy} disabled={!perfil.data || !f.nome.trim()}>
            Guardar
          </Button>
        </>
      }
    >
      {!perfil.data ? (
        <p className="py-8 text-center text-ink-3">{perfil.isError ? "O servidor ainda não tem o perfil: actualize o KanGest no servidor." : <Carregando texto="A carregar o perfil…" />}</p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-[auto_minmax(0,1fr)]">
          <div className="flex flex-col items-center gap-2">
            <Avatar nome={f.nome} foto={mostrada} className="size-28 text-[40px]" />
            <label className="mt-1 inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-brand hover:underline">
              <ImagePlus className="size-4" /> Escolher fotografia
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { escolher(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {tactil && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-brand hover:underline">
                <Camera className="size-4" /> Tirar com a câmara
                <input type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => { escolher(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
            )}
            {mostrada && (
              <button type="button" onClick={() => setFoto("")} className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-danger">
                <Trash2 className="size-4" /> Tirar a fotografia
              </button>
            )}
          </div>
          <div className="space-y-4">
            <Field label="Nome">
              <Input autoFocus value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={80} />
            </Field>
            <Field label="Email">
              <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="nome@empresa.ao" />
            </Field>
            <Field label="Telefone">
              <Input inputMode="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} placeholder="9xx xxx xxx" />
            </Field>
            <p className="rounded-lg bg-sunken px-3 py-2 text-[12.5px] text-ink-3">
              Utilizador <b className="text-ink-2">{perfil.data.login}</b> · {perfil.data.perfil}. O utilizador, o perfil e as permissões muda-os o
              administrador.
            </p>
          </div>
          <div className="sm:col-span-2">
            <MeuPin temPin={!!perfil.data.tem_pin} />
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Um PIN de 6 dígitos que não seja dos fáceis (a mesma regra do servidor, `auth::pin_fraco`). */
export function pinFraco(pin: string): string | null {
  if (!/^\d{6}$/.test(pin)) return "O PIN tem 6 dígitos.";
  const d = [...pin].map(Number);
  const passos = d.slice(1).map((x, i) => x - d[i]);
  if ([0, 1, -1].some((p) => passos.every((x) => x === p))) return "Esse PIN é fácil de adivinhar (algarismos iguais ou seguidos).";
  return null;
}

/**
 * O meu PIN (o dono, 1/12: «colocar a configuração do usuário do PIN, todas»): cada um define, muda ou tira o seu PIN de
 * 6 dígitos, confirmando com a senha. Com ele entra-se no balcão e retoma-se a sessão ao abrir o KanGest sem ter saído.
 */
function MeuPin({ temPin }: { temPin: boolean }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState({ senha: "", pin: "", repetir: "" });
  const [busy, setBusy] = useState(false);
  const fraco = f.pin.length === 6 ? pinFraco(f.pin) : null;
  const diferentes = f.repetir.length === 6 && f.repetir !== f.pin;

  async function enviar(pin: string) {
    setBusy(true);
    try {
      const r = await call<{ tem_pin: boolean }>("auth.meuPin", { senha: f.senha, pin });
      toast.success(r.tem_pin ? (temPin ? "PIN mudado." : "PIN definido.") : "PIN tirado: entra com a senha.");
      setF({ senha: "", pin: "", repetir: "" });
      setAberto(false);
      qc.invalidateQueries({ queryKey: ["perfil"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const so = (v: string) => v.replace(/\D/g, "").slice(0, 6);
  return (
    <section className="rounded-lg border border-line p-4" aria-labelledby="meu-pin-titulo">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="meu-pin-titulo" className="flex items-center gap-2 text-[14px] font-semibold text-ink">
          <KeyRound className="size-4 text-brand" /> PIN de entrada
        </h3>
        <span className={cn("rounded-md px-2 py-0.5 text-[12px] font-medium", temPin ? "bg-ok-50 text-ok" : "bg-sunken text-ink-2")}>
          {temPin ? "Definido" : "Sem PIN"}
        </span>
      </div>
      <p className="mt-1 text-[12.5px] text-ink-3">
        Com o PIN entra-se no balcão sem escrever a senha, e retoma-se a sessão ao abrir o KanGest sem ter carregado em «Sair». Pela Internet
        entra-se sempre com a senha.
      </p>
      {!aberto ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setAberto(true)}>
            {temPin ? "Mudar o PIN" : "Definir o meu PIN"}
          </Button>
        </div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="A sua senha" hint="Para confirmar que é você">
            <Input type="password" autoComplete="current-password" value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} />
          </Field>
          <Field label="PIN novo" hint="6 dígitos, só seus" erro={fraco}>
            <Input inputMode="numeric" autoComplete="off" className="num tracking-[0.3em]" value={f.pin} onChange={(e) => setF({ ...f, pin: so(e.target.value) })} />
          </Field>
          <Field label="Repita o PIN" erro={diferentes ? "Os dois PIN não são iguais." : null}>
            <Input inputMode="numeric" autoComplete="off" className="num tracking-[0.3em]" value={f.repetir} onChange={(e) => setF({ ...f, repetir: so(e.target.value) })} />
          </Field>
          <div className="flex flex-wrap gap-2 sm:col-span-3">
            <Button size="sm" loading={busy} disabled={!f.senha || f.pin.length !== 6 || !!fraco || f.repetir !== f.pin} onClick={() => enviar(f.pin)}>
              Guardar o PIN
            </Button>
            {temPin && (
              <Button size="sm" variant="ghost" disabled={busy || !f.senha} onClick={() => enviar("-")}>
                Tirar o PIN
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setAberto(false); setF({ senha: "", pin: "", repetir: "" }); }}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
