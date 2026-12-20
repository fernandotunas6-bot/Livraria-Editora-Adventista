// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { pageTitle } from '@/lib/brand';
import { IS_PASSWORD_RECOVERY_REDIRECT } from '@/lib/supabaseClient';
import { AUTH_REDIRECT_ERROR } from '@/lib/authRedirectError';
import { validateNewPassword } from '@/lib/authPrompt';
import AuthShell from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** A equipa vai para o painel; os clientes, para a conta. */
const isStaff = (user) => user?.role === 'admin' || user?.role === 'manager';

/**
 * O link do email «Recuperar a palavra-passe» abre aqui, já com uma sessão de recuperação (#type=recovery).
 *
 * Os erros aparecem por baixo do campo e dizem a razão (lib/authErrors.js). Antes, qualquer erro dava «Link inválido ou
 * expirado», até uma palavra-passe igual à anterior. O botão «Pedir um link novo» só aparece quando o link já não vale.
 * Quem tem a verificação em dois passos escreve primeiro o código (o MfaGate pede-o por cima desta página).
 * Guardada a palavra-passe, a sessão continua: a página segue para a conta (ou para o painel), e não para o ecrã
 * de entrada.
 */
export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, confirmPasswordReset } = useAuth();
  // O link do Supabase Auth chega com #type=recovery e abre uma sessão de recuperação.
  const token = params.get('token') || (IS_PASSWORD_RECOVERY_REDIRECT ? 'recovery' : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  const destination = isStaff(user) ? '/admin' : '/profile';
  const errors = validateNewPassword({ password, confirm });
  const show = (field) => (submitted || touched[field]) && errors[field];
  const touch = (field) => () => setTouched((t) => ({ ...t, [field]: true }));

  // Guardada a palavra-passe, segue sozinha para a conta ao fim de uns segundos (o botão leva já).
  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => navigate(destination, { replace: true }), 4000);
    return () => clearTimeout(t);
  }, [done, destination, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length) return;
    setLoading(true);
    setError(null);
    try {
      await confirmPasswordReset(token, password);
      setDone(true);
    } catch (err) {
      setError({
        message: err?.message || 'Não foi possível guardar a palavra-passe. Tente outra vez.',
        linkGone: !!err?.linkGone,
      });
    } finally {
      setLoading(false);
    }
  };

  const newLinkButton = (
    <Button asChild className="w-full btn-primary py-6 text-base">
      <Link to="/forgot-password" state={{ email: user?.email || '' }}>Pedir um link novo</Link>
    </Button>
  );
  const backToLogin = (
    <Link to="/login" className="flex items-center justify-center gap-1 py-2 text-sm text-muted-foreground hover:text-primary">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar a entrar
    </Link>
  );

  if (!token) {
    return (
      <>
        <Helmet><title>{pageTitle('Link sem efeito')}</title></Helmet>
        <AuthShell title="Não foi possível abrir o link">
          <div className="space-y-4">
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {AUTH_REDIRECT_ERROR?.message || 'Este link não é válido. Peça um novo para escolher a palavra-passe.'}
            </p>
            {newLinkButton}
            {backToLogin}
          </div>
        </AuthShell>
      </>
    );
  }

  if (done) {
    return (
      <>
        <Helmet><title>{pageTitle('Palavra-passe alterada')}</title></Helmet>
        <AuthShell title="Palavra-passe alterada">
          <div role="status" className="space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-green-600" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              Já tem a sessão iniciada neste aparelho. Da próxima vez, entre com a palavra-passe nova.
            </p>
            <Button asChild className="w-full btn-primary py-6 text-base">
              <Link to={destination} replace>{isStaff(user) ? 'Ir para o painel' : 'Ir para a minha conta'}</Link>
            </Button>
          </div>
        </AuthShell>
      </>
    );
  }

  return (
    <>
      <Helmet><title>{pageTitle('Palavra-passe nova')}</title></Helmet>
      <AuthShell
        title="Escolha uma palavra-passe nova"
        description={user?.email
          ? <>Para a conta <strong className="wrap-break-word text-foreground">{user.email}</strong>.</>
          : 'Use pelo menos 8 caracteres e não a repita noutros sites.'}
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {/* o email da conta, escondido: o gestor de palavras-passe do navegador guarda a nova na conta certa */}
          {user?.email && <input type="email" name="email" autoComplete="username" value={user.email} readOnly hidden />}

          {error && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error.message}</p>
          )}
          {error?.linkGone ? (
            <>
              {newLinkButton}
              {backToLogin}
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="nova-senha">Palavra-passe nova</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <Input
                    id="nova-senha"
                    name="password"
                    type={showPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    autoFocus
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onBlur={touch('password')}
                    className="pl-9 pr-11 h-11"
                    aria-invalid={!!show('password')}
                    aria-describedby={show('password') ? 'nova-senha-erro' : 'nova-senha-dica'}
                  />
                  <button
                    type="button"
                    // `p-1`: 24×24 em vez de 16×16 (WCAG 2.5.8), como no ecrã de entrada
                    className="tap-target absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Ocultar as palavras-passe' : 'Mostrar as palavras-passe'}
                    aria-pressed={showPass}
                  >
                    {showPass ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
                {show('password')
                  ? <p id="nova-senha-erro" className="text-xs text-destructive">{errors.password}</p>
                  : <p id="nova-senha-dica" className="text-[11px] text-muted-foreground">Mínimo de 8 caracteres.</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="nova-senha-confirmar">Confirmar a palavra-passe</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <Input
                    id="nova-senha-confirmar"
                    name="password-confirm"
                    type={showPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    onBlur={touch('confirm')}
                    className="pl-9 h-11"
                    aria-invalid={!!show('confirm')}
                    aria-describedby={show('confirm') ? 'nova-senha-confirmar-erro' : undefined}
                  />
                </div>
                {show('confirm') && <p id="nova-senha-confirmar-erro" className="text-xs text-destructive">{errors.confirm}</p>}
              </div>

              <Button type="submit" className="w-full btn-primary py-6 text-base" disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                Guardar a palavra-passe
              </Button>
            </>
          )}
        </form>
      </AuthShell>
    </>
  );
}
