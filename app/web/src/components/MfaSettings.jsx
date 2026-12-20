// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck, ShieldOff, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import {
  confirmTotpEnrollment, getMfaState, getStaffMfaStatus, isTotpCode, mfaErrorMessage, normalizeTotpCode,
  removeTotpFactor, startTotpEnrollment,
} from '@/lib/mfa';
import { PassosAutenticador } from '@/components/AutenticadorGuia';
import { cn } from '@/lib/utils';

/**
 * O texto de cima, conforme quem é e se a regra do painel a torna obrigatória para esta conta
 * (`staff_mfa_status().obrigatoria`). Desde 27/11 (a equipa) e 30/11 (os administradores) é opcional para todos, por
 * decisão do dono; um administrador pode torná-la obrigatória em Utilizadores.
 */
export function textoDosDoisPassos(isStaff, obrigatoria) {
  if (isStaff && obrigatoria) return 'Obrigatória para a sua conta: sem o código do telemóvel, o painel não abre.';
  if (isStaff) return 'Opcional, mas recomendada para quem trabalha no painel: mesmo com a sua palavra-passe, ninguém entra sem o código do seu telemóvel.';
  return 'Opcional: além da palavra-passe, a entrada pede um código da aplicação autenticadora do telemóvel.';
}

/** Activa ou desligada, ao lado do título. */
function Estado({ activa }) {
  return activa ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
      Activa
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-sm font-medium text-muted-foreground">
      <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" aria-hidden="true" />
      Desligada
    </span>
  );
}

/**
 * Activar ou retirar a verificação em dois passos (aplicação autenticadora: Google Authenticator, Microsoft
 * Authenticator, 1Password…). É sempre uma escolha de cada pessoa, a não ser que a regra do painel a torne obrigatória.
 */
export default function MfaSettings({ isStaff = false, onEnabled, className = '' }) {
  const { toast } = useToast();
  const [state, setState] = useState(null); // { verified: [...] }
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(null); // { factorId, qrCode, secret, uri }
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  // a regra do painel para esta conta (o texto e o aviso ao retirar); sem resposta, conta como opcional: quem decide é
  // o servidor, e a escolha de cada pessoa é o normal
  const [obrigatoria, setObrigatoria] = useState(false);

  useEffect(() => {
    if (!isStaff) return undefined;
    let vivo = true;
    Promise.resolve()
      .then(() => getStaffMfaStatus())
      .then((st) => { if (vivo && st) setObrigatoria(st.obrigatoria === true); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [isStaff]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setState(await getMfaState());
    } catch {
      setState(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const active = (state?.verified || [])[0];

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      setEnrolling(await startTotpEnrollment());
      setCode('');
    } catch (err) {
      setError(mfaErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (event) => {
    event.preventDefault();
    const clean = normalizeTotpCode(code);
    if (!isTotpCode(clean)) {
      setError('O código tem 6 algarismos.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await confirmTotpEnrollment(enrolling.factorId, clean);
      setEnrolling(null);
      setCode('');
      toast({ title: 'Verificação em dois passos activada', description: 'Na próxima entrada vamos pedir o código da aplicação.' });
      await refresh();
      onEnabled?.();
    } catch (err) {
      setError(mfaErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      await removeTotpFactor(active.id);
      setConfirmRemove(false);
      toast({ title: 'Verificação em dois passos retirada' });
      await refresh();
    } catch (err) {
      setError(mfaErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="mfa-titulo" className={cn('rounded-xl border bg-card p-5 sm:p-6', className)}>
      {/* o estado na linha do título; a explicação por baixo, a toda a largura (no telemóvel não fica espremida) */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h3 id="mfa-titulo" className="flex items-center gap-2 text-lg font-bold">
          <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          Verificação em dois passos
        </h3>
        {!loading && <Estado activa={!!active} />}
      </div>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">{textoDosDoisPassos(isStaff, obrigatoria)}</p>

      <div className="mt-5">
        {loading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />A verificar…</p>
        ) : active ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
              <div className="flex min-w-0 items-center gap-3">
                <Smartphone className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{active.friendly_name || 'Aplicação autenticadora'}</p>
                  <p className="text-xs text-muted-foreground">Cada entrada pede o código desta aplicação.</p>
                </div>
              </div>
              {!confirmRemove && (
                <Button type="button" variant="outline" size="sm" onClick={() => setConfirmRemove(true)}>
                  <ShieldOff className="mr-2 h-4 w-4" aria-hidden="true" />
                  Retirar a verificação em dois passos
                </Button>
              )}
            </div>
            {confirmRemove && (
              <div className="space-y-3 rounded-lg border border-destructive/40 p-4">
                <p className="text-sm">
                  {isStaff && obrigatoria
                    ? 'Para a sua conta é obrigatória: sem ela, o painel fecha até a activar outra vez. Retirar?'
                    : 'Sem o segundo passo, basta a palavra-passe para entrar na conta. Retirar?'}
                </p>
                <div className="flex gap-2">
                  <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={remove}>
                    {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                    Retirar
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmRemove(false)}>Cancelar</Button>
                </div>
              </div>
            )}
          </div>
        ) : enrolling ? (
          <form onSubmit={confirm} noValidate>
            <PassosAutenticador uri={enrolling.uri} qrCode={enrolling.qrCode} secret={enrolling.secret}>
              <div className="max-w-xs space-y-2">
                <Label htmlFor="mfa-enroll-code" className="text-foreground">Código da aplicação</Label>
                <Input
                  id="mfa-enroll-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  className="text-center text-lg tracking-[0.4em] tabular-nums"
                  value={code}
                  onChange={(e) => setCode(normalizeTotpCode(e.target.value))}
                  aria-invalid={!!error}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy || code.length !== 6}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                  Activar
                </Button>
                <Button type="button" variant="ghost" disabled={busy} onClick={() => { setEnrolling(null); setError(''); }}>Cancelar</Button>
              </div>
            </PassosAutenticador>
          </form>
        ) : (
          <div className="flex flex-col gap-4 rounded-lg bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm">
              Depois da palavra-passe, a entrada pede o código de 6 algarismos que a aplicação do telemóvel mostra. Activa-se
              num minuto, e retira-se aqui quando quiser.
            </p>
            <Button type="button" className="shrink-0" disabled={busy} onClick={start}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Activar a verificação em dois passos
            </Button>
          </div>
        )}
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    </section>
  );
}
