// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Loader2, Mail, MailCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { pageTitle } from '@/lib/brand';
import { recoveryEmail, validateAuthForm } from '@/lib/authPrompt';
import { normalizeLoginEmail } from '@/lib/pbAuth';
import AuthShell from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** O último email escrito na entrada, nesta sessão do navegador (AuthForm guarda-o ao entrar). */
function lastLoginEmail() {
  try {
    return sessionStorage.getItem('livraria_login_email') || '';
  } catch {
    return '';
  }
}

/**
 * «Esqueceu?»: pede ao Auth o link para definir uma palavra-passe nova (requestPasswordReset, em lib/dataClient.js).
 *
 * O email vem já escrito do ecrã de entrada. O erro (esperar uns segundos, a ligação, o «não sou um robô») aparece aqui
 * mesmo, em vez de um «Não foi possível enviar o email» igual para tudo. Depois do envio, a página diz para onde foi
 * e o que fazer se não chegar: o spam, um email mal escrito, a conta criada com a Google (que não tem palavra-passe) e
 * o contacto da livraria. O Auth não diz se o email tem conta (para não revelar quem é cliente), e a página também não.
 */
export default function ForgotPasswordPage() {
  const location = useLocation();
  const { requestPasswordReset } = useAuth();
  const { settings } = useSiteSettings();
  const [email, setEmail] = useState(() => recoveryEmail(location.state, lastLoginEmail()));
  const [touched, setTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');

  const emailError = validateAuthForm({ mode: 'login', email }).email;
  const showEmailError = (touched || submitted) && emailError;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (emailError) return;
    setLoading(true);
    setError('');
    try {
      await requestPasswordReset(email);
      setSentTo(normalizeLoginEmail(email));
    } catch (err) {
      setError(err?.message || 'Não foi possível enviar o email. Tente outra vez dentro de alguns minutos.');
    } finally {
      setLoading(false);
    }
  };

  // «Escreva outro»: volta ao formulário, com o email de antes para corrigir.
  const otherEmail = () => {
    setSentTo('');
    setSubmitted(false);
    setTouched(false);
    setError('');
  };

  return (
    <>
      <Helmet><title>{pageTitle('Recuperar a palavra-passe')}</title></Helmet>
      <AuthShell
        title={sentTo ? 'Veja o seu email' : 'Recuperar a palavra-passe'}
        description={sentTo ? null : 'Escreva o email da sua conta. Enviamos um link para escolher uma palavra-passe nova.'}
      >
        {sentTo ? (
          <div className="space-y-5" data-recuperar-enviado="">
            <div role="status" className="flex gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-900 dark:text-sky-200">
              <MailCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
              <p>
                Se houver uma conta com <strong className="wrap-break-word">{sentTo}</strong>, o link já vai a caminho. Abra-o e
                escolha a palavra-passe nova.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold">Não chegou?</p>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
                <li>Espere um minuto e veja também a pasta de spam ou de promoções.</li>
                <li>
                  Confirme se o email está bem escrito, ou{' '}
                  <button type="button" onClick={otherEmail} className="font-medium text-primary hover:underline">escreva outro</button>.
                </li>
                {settings.google_oauth_enabled && (
                  <li>Se criou a conta com a Google, não precisa de palavra-passe: entre com «Continuar com Google».</li>
                )}
                <li>
                  Se mesmo assim não chegar,{' '}
                  <Link to="/contact" className="font-medium text-primary hover:underline">fale connosco</Link>.
                </li>
              </ul>
            </div>
            <Button asChild variant="outline" className="w-full py-6">
              <Link to="/login">Voltar a entrar</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="recuperar-email">Email</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="recuperar-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={() => setTouched(true)}
                  className="pl-9 h-11"
                  placeholder="o.seu.email@exemplo.com"
                  aria-invalid={!!showEmailError}
                  aria-describedby={showEmailError ? 'recuperar-email-erro' : undefined}
                />
              </div>
              {showEmailError && <p id="recuperar-email-erro" className="text-xs text-destructive">{emailError}</p>}
            </div>
            <Button type="submit" className="w-full btn-primary py-6 text-base" disabled={loading}>
              {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Mail className="mr-2 h-4 w-4" aria-hidden="true" />}
              Enviar o link
            </Button>
            <Link to="/login" className="flex items-center justify-center gap-1 py-2 text-sm text-muted-foreground hover:text-primary">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Voltar a entrar
            </Link>
          </form>
        )}
      </AuthShell>
    </>
  );
}
