// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { Link } from 'react-router-dom';
import { m as motion } from 'framer-motion';
import { ShieldCheck, Server } from 'lucide-react';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import BrandLogo from '@/components/BrandLogo';
import { withCacheBust } from '@/lib/imageUrl';

/**
 * A moldura das páginas de entrada: /login, /forgot-password e /reset-password.
 *
 * Eram feitas cada uma à sua maneira e não pareciam o mesmo processo: a entrada com a fotografia ao lado, as da
 * palavra-passe num cartão solto, e o link falhado sem logótipo nem título. Agora as três têm a mesma moldura. No
 * computador, a fotografia da livraria fica à esquerda e o cartão à direita. No telemóvel, o logótipo fica por cima
 * do cartão. Por baixo, os mesmos atalhos (rastrear a encomenda, ir à loja).
 *
 * @param {object} p
 * @param {React.ReactNode} p.title  o título do cartão (o h1 da página)
 * @param {React.ReactNode} [p.description]  uma frase por baixo do título
 * @param {React.ReactNode} p.children
 */
export default function AuthShell({ title, description, children }) {
  const { settings } = useSiteSettings();
  const bgImage = withCacheBust(settings.login_bg_url || '/images/site/login-fundo.webp', settings.assets_version);

  return (
    // `minmax(0,1fr)`: sem isto, no telemóvel a coluna única media o conteúdo mais largo e, a 320 px, passava 3 px da
    // largura do ecrã (auditoria visual, A360-31).
    <div className="min-h-screen grid grid-cols-[minmax(0,1fr)] lg:grid-cols-2 bg-background">
      <div className="relative hidden lg:block">
        <img src={bgImage} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-linear-to-t from-[#0c4a6e]/95 via-[#0c4a6e]/50 to-[#0c4a6e]/20" />
        <div className="absolute bottom-12 left-12 right-12 text-white">
          <BrandLogo linkTo="/" variant="light" className="mb-6" />
          <h2 className="text-3xl font-bold mb-3">{settings.site_name}</h2>
          <p className="text-white/85 text-lg max-w-md leading-relaxed">{settings.tagline || 'Literatura que edifica e transforma'}</p>
          <div className="mt-8 flex flex-wrap gap-4 text-sm text-white/70">
            <span className="flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" aria-hidden="true" /> Compra segura</span>
            <span className="flex items-center gap-1.5"><Server className="h-4 w-4" aria-hidden="true" /> Encomendas em tempo real</span>
          </div>
        </div>
      </div>

      {/* O `<main>` é para onde o «Saltar para o conteúdo» leva (SkipToContent): sem ele, nas páginas de entrada o
          atalho não fazia nada, e um leitor de ecrã não tinha a região principal para onde saltar. */}
      <main className="flex items-center justify-center p-6 sm:p-10 bg-linear-to-b from-muted/30 to-background">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
          <div className="mb-6 lg:hidden flex justify-center"><BrandLogo /></div>

          <div className="rounded-2xl border bg-card/80 backdrop-blur-xs shadow-xl p-6 sm:p-8">
            <header className="mb-6">
              <h1 className="text-2xl font-bold">{title}</h1>
              {description && <p className="text-muted-foreground text-sm mt-1">{description}</p>}
            </header>
            {children}
          </div>

          <div className="flex flex-wrap justify-center gap-4 mt-6 text-xs text-muted-foreground">
            <Link to="/track" className="block py-2 hover:text-primary">Rastrear encomenda</Link>
            <Link to="/shop" className="block py-2 hover:text-primary">Ir à loja</Link>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
