// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { destinoNoModoColportor } from '@/lib/portaDaApp';

/**
 * No modo colportor (App.jsx, só na app), quem abre uma página da loja ou do resto do site (um aviso antigo, uma ligação
 * partilhada, o «voltar» do Android) vai para o Início da sua área. A conta e as páginas sem sessão abrem como sempre.
 */
export default function GuardaDoModoColportor({ activo }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!activo) return;
    const destino = destinoNoModoColportor(pathname, search);
    if (destino) navigate(destino, { replace: true });
  }, [activo, pathname, search, navigate]);
  return null;
}
