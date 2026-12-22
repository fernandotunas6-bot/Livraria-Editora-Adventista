// Livraria Editora Adventista — Desenvolvido por Valentino Canguele
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, ChevronLeft, Lock, LogOut, UserRound } from 'lucide-react';
import NotificationBell from '@/components/NotificationBell.jsx';
import UserAvatar from '@/components/UserAvatar';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

const CONTA = [
  { to: '/profile?tab=notifications', rotulo: 'Avisos', icone: Bell },
  { to: '/profile?tab=settings', rotulo: 'Dados pessoais', icone: UserRound },
  { to: '/profile?tab=security', rotulo: 'Segurança', icone: Lock },
];

/**
 * O cabeçalho da app no modo colportor (hooks/useModoColportor.js), no lugar do da loja: o logótipo e o nome da área,
 * os avisos (o mesmo sino do site, em tempo real) e a conta. Sem pesquisa, carrinho nem menu da loja.
 * `voltar`: um caminho para a seta de voltar (na conta, a área do colportor).
 */
export default function CabecalhoDaApp({ titulo = 'Área do colportor', subtitulo = '', voltar = '', largura = 'max-w-3xl', className }) {
  const { user, logout } = useAuth() || {};
  const navigate = useNavigate();
  const sair = async () => {
    await logout?.();
    navigate('/login', { replace: true });
  };
  return (
    <header
      data-cabecalho-da-app
      className={cn('safe-top sticky top-0 z-40 bg-foreground border-b border-border text-white shadow-xs', className)}
    >
      <div className={cn('mx-auto flex h-14 items-center gap-2 px-3', largura)}>
        {voltar ? (
          <Link to={voltar} aria-label="Voltar" className="control-press -ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-white/10">
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
        ) : (
          <Link to="/colportor" aria-label="Início da área do colportor" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/95 shadow-md shadow-black/20">
            <img src="/logo-icon.svg" alt="" className="h-6 w-6" />
          </Link>
        )}
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[15px] font-semibold">{titulo}</p>
          <p className="truncate text-xs text-white/70">{subtitulo || 'Livraria Adventista'}</p>
        </div>
        <NotificationBell className="text-white/85 hover:bg-white/10 hover:text-white" />
        {user && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="A minha conta" className="control-press flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10">
                <UserAvatar user={user} size="sm" className="ring-2 ring-white/40" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="font-normal">
                <span className="block truncate text-sm font-semibold">{user.name || user.email}</span>
                {user.email && user.name && <span className="block truncate text-xs text-muted-foreground">{user.email}</span>}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {CONTA.map(({ to, rotulo, icone: Icone }) => (
                <DropdownMenuItem key={to} asChild>
                  <Link to={to} className="cursor-pointer"><Icone className="mr-2 h-4 w-4" aria-hidden="true" />{rotulo}</Link>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={sair} className="cursor-pointer text-destructive focus:text-destructive">
                <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />Sair
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </header>
  );
}
