// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * O que dizer quando o Supabase Auth recusa um pedido: entrar, criar conta, pedir o link de recuperação ou mudar a
 * palavra-passe.
 *
 * O Auth responde em inglês, e as versões novas do supabase-js juntam um código (`error.code`). Antes, o que não estava
 * na lista passava em inglês («New password should be different from the old password.»), e a página de redefinir a
 * palavra-passe dizia «Link inválido ou expirado» a qualquer erro, até a uma palavra-passe igual à anterior.
 *
 * `linkGone` marca o caso em que a sessão aberta pelo link de recuperação já não existe (o link expirou, já foi usado ou
 * foi aberto noutro navegador): aí só um link novo resolve, e a página mostra o botão para o pedir.
 *
 * @param {{ message?: string, code?: string, name?: string, status?: number } | null | undefined} error
 * @returns {{ message: string, status: number, linkGone?: boolean }}
 */
export function authErrorMessage(error) {
  const msg = String(error?.message || '');
  const lower = msg.toLowerCase();
  const code = String(error?.code || '');

  if (lower.includes('invalid login credentials')) return { message: 'Email ou palavra-passe incorrectos.', status: 400 };
  if (lower.includes('email not confirmed')) return { message: 'Confirme o seu email (enviámos um link) antes de entrar.', status: 400 };
  if (lower.includes('already registered')) return { message: 'Já existe uma conta com este email.', status: 400 };

  // A palavra-passe nova (registo, link de recuperação, perfil).
  if (code === 'same_password' || lower.includes('different from the old password')) {
    return { message: 'A palavra-passe nova tem de ser diferente da anterior.', status: 422 };
  }
  const minimo = lower.match(/password should be at least (\d+)/);
  if (minimo) return { message: `A palavra-passe deve ter pelo menos ${minimo[1]} caracteres.`, status: 422 };
  if (lower.includes('password should contain')) {
    return { message: 'A palavra-passe não cumpre as regras: misture letras maiúsculas e minúsculas, algarismos e símbolos.', status: 422 };
  }
  if (code === 'weak_password' || lower.includes('weak and easy to guess')) {
    return { message: 'Essa palavra-passe é fácil de adivinhar ou já apareceu em fugas de dados. Escolha outra.', status: 422 };
  }

  // A sessão do link de recuperação já não existe.
  if (error?.name === 'AuthSessionMissingError' || code === 'session_not_found' || lower.includes('auth session missing')) {
    return { message: 'Este link já não vale: expirou ou já foi usado. Peça um novo.', status: 401, linkGone: true };
  }
  // Com a verificação em dois passos activa, o Auth só muda a palavra-passe ou o email depois do código.
  if (code === 'insufficient_aal' || lower.includes('aal2')) {
    return { message: 'Escreva primeiro o código da aplicação autenticadora (verificação em dois passos) e tente outra vez.', status: 403 };
  }

  // «For security purposes, you can only request this after 42 seconds.»
  const espera = lower.match(/after (\d+) seconds?/);
  if (espera) return { message: `Por segurança, espere ${espera[1]} segundos antes de pedir outro email.`, status: 429 };
  if (lower.includes('rate limit')) return { message: 'Demasiados pedidos. Tente novamente dentro de alguns minutos.', status: 429 };
  // o captcha do Auth (lib/captchaAuth.js): o token faltou, expirou ou não passou
  if (lower.includes('captcha')) {
    return {
      message: 'Não conseguimos confirmar que não é um robô. Recarregue a página e tente de novo; se aparecer uma caixa, carregue nela.',
      status: 400,
    };
  }
  if (lower.includes('failed to fetch')) return { message: 'Servidor indisponível. Verifique a ligação à internet.', status: 0 };
  return { message: msg || 'Não foi possível autenticar.', status: Number(error?.status) || 400 };
}
