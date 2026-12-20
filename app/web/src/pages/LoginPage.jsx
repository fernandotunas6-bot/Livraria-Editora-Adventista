// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { pageTitle } from '@/lib/brand';
import { safeInternalPath } from '@/lib/authSession';
import AuthForm from '@/components/auth/AuthForm';
import AuthShell from '@/components/auth/AuthShell';
import { HAD_ACCOUNT_KEY, readHadAccount } from '@/lib/authPrompt';

const LoginPage = () => {
  const location = useLocation();
  // ?redirect= só aceita caminhos internos (evita redireccionar para outros sites).
  const redirectParam = new URLSearchParams(location.search).get('redirect');
  const redirectTo = safeInternalPath(location.state?.from || redirectParam, '');

  // ?modo=registo abre já no registo (links de campanhas, do email de boas-vindas, etc.).
  const [mode, setMode] = useState(() => (new URLSearchParams(location.search).get('modo') === 'registo' ? 'signup' : 'login'));
  const { ready, isAuthed, user } = useAuth();
  // A última conta que entrou neste navegador (para a identificar: "Bem-vindo de volta, Maria")
  // e o último email escrito nesta sessão.
  const [remembered] = useState(() => {
    try {
      return readHadAccount(localStorage.getItem(HAD_ACCOUNT_KEY));
    } catch {
      return null;
    }
  });
  const [defaultEmail] = useState(() => {
    try {
      return sessionStorage.getItem('livraria_login_email') || remembered?.email || '';
    } catch {
      return '';
    }
  });
  const navigate = useNavigate();

  const afterAuthNavigate = (authRecord) => {
    if (redirectTo) {
      navigate(redirectTo, { replace: true });
      return;
    }
    const role = authRecord?.role;
    if (role === 'admin' || role === 'manager') {
      navigate('/admin', { replace: true });
      return;
    }
    navigate('/profile', { replace: true });
  };

  // Quem já tem sessão não volta a ver o formulário: segue para onde ia (ou para a sua área).
  // Antes disto, abrir `/login` com sessão válida — ou voltar da Google para cá — mostrava o
  // ecrã de entrada a quem já estava autenticado.
  useEffect(() => {
    if (!ready || !isAuthed) return;
    afterAuthNavigate(user);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, isAuthed]);

  return (
    <>
      <Helmet><title>{pageTitle('Entrar')}</title></Helmet>
      <AuthShell
        title={mode === 'login' ? 'Entrar' : 'Criar conta'}
        description={mode === 'login' ? 'Aceda à sua conta de cliente ou administrador.' : 'Registe-se em segundos.'}
      >
        <AuthForm
          initialMode={mode}
          defaultEmail={defaultEmail}
          remembered={remembered}
          autoFocus
          returnPath={redirectTo || '/profile'}
          onModeChange={setMode}
          onDone={afterAuthNavigate}
        />
      </AuthShell>
    </>
  );
};

export default LoginPage;
