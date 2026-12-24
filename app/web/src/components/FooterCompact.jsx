// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, Facebook, Instagram, MapPin, MessageCircle, PackageSearch, ShieldCheck, Truck, Youtube } from '@/icones';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { ligacaoKanguele } from '@/lib/kanguele';
import { BRAND } from '@/lib/brand';
import { safeLinkUrl } from '@/lib/safeLink';
import { eAppNativa } from '@/lib/nativeApp';
import { shippingRules } from '@/lib/shipping';
import { formatCurrency } from '@/api/EcommerceApi';

// Dentro dos apps não há nada para descarregar: a ligação para a página /app não aparece.
const NO_APP = eAppNativa();

/**
 * Rodapé do telemóvel (todas as páginas: o `Footer` escolhe este abaixo de 768 px).
 *
 * A página inicial, a loja, as categorias e as colecções escondiam o rodapé no telemóvel
 * (`hidden md:block`), com o argumento de que a barra inferior leva às mesmas páginas. Leva a
 * algumas — Início, Categorias, Pesquisar, Carrinho, Conta — e a mais nenhuma. Tudo o resto
 * só existia no rodapé, e num mercado em que quase todo o tráfego entra pelo telemóvel isso
 * queria dizer que a maioria das visitas nunca via:
 *
 * - a **política de privacidade** (a única ligação para ela no site está no rodapé);
 * - os **métodos de pagamento** aceites e o **limiar dos portes grátis**, que são argumentos
 *   de compra e não detalhes administrativos;
 * - as **lojas físicas** e o levantamento sem portes;
 * - **rastrear uma encomenda** e **falar com a livraria**.
 *
 * Então em vez de nada, o essencial, numa altura que não compete com a lista de livros: as
 * garantias em duas linhas, os links que faltam e os direitos. O rodapé completo (newsletter,
 * três colunas de links, lojas com mapa) continua a ser só do computador — no telemóvel são
 * mais de dois ecrãs de rolagem no fim de uma lista infinita, e foi por isso que o tiraram.
 */
export default function FooterCompact() {
  const { settings } = useSiteSettings();
  const portesGratis = shippingRules(settings).freeThresholdCents;
  const whatsapp = String(settings.whatsapp || settings.contact_phone || '').replace(/\D/g, '');
  const copyright = settings.footer_copyright
    || `© ${new Date().getFullYear()} ${settings.site_name || BRAND.name}`;

  const atalho = 'flex min-h-11 items-center gap-2 rounded-xl border border-background/15 bg-background/5 px-3 py-2.5 text-sm text-background/85 transition-colors active:bg-background/15';
  const redes = [
    { href: safeLinkUrl(settings.facebook), label: 'Página de Facebook da livraria', Icon: Facebook },
    { href: safeLinkUrl(settings.instagram), label: 'Instagram da livraria', Icon: Instagram },
    { href: safeLinkUrl(settings.youtube), label: 'Canal do YouTube da livraria', Icon: Youtube },
  ].filter((r) => r.href);
  const pe = 'inline-flex min-h-11 items-center text-xs text-background/70 underline underline-offset-2';

  return (
    // O espaço da barra de navegação inferior já está reservado no fim do `body`
    // (index.css). Aqui o rodapé desce por cima dele (margem negativa e o mesmo espaço por
    // dentro): o fundo escuro chega ao fundo do ecrã — sem a faixa clara que aparecia quando a
    // barra se esconde — e a página não fica com o espaço a dobrar.
    // Com o aviso «Instalar App» à vista, soma-se a altura dele (PwaInstallBanner): no fim da
    // página tapava «Termos e condições».
    <footer
      className="bg-foreground text-background md:hidden"
      style={{
        paddingBottom: 'calc(var(--barra-navegacao-total, 0px) + var(--aviso-instalar, 0px) + var(--aviso-instalar-direita, 0px))',
        marginBottom: 'calc(-1 * var(--barra-navegacao-total, 0px))',
      }}
    >
      {/* Em baixo, espaço para os botões flutuantes (chat e voltar ao topo): no fim da página
          ficavam por cima da privacidade e das perguntas frequentes. */}
      <div className="container-custom pb-24 pt-8">
        <ul className="mb-5 space-y-2 text-sm text-background/75">
          <li className="flex gap-2.5">
            <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#22d3ee]" aria-hidden="true" />
            <span>
              Entrega em todo o país
              {portesGratis > 0 && <> · portes grátis a partir de <span className="whitespace-nowrap">{formatCurrency(portesGratis)}</span></>}
            </span>
          </li>
          <li className="flex gap-2.5">
            <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-[#22d3ee]" aria-hidden="true" />
            <span>Pagamento na entrega, transferência ou no balcão</span>
          </li>
        </ul>

        <nav aria-label="Apoio ao cliente" className="grid grid-cols-2 gap-2">
          <Link to="/track" className={atalho}>
            <PackageSearch className="h-4 w-4 shrink-0 text-[#22d3ee]" aria-hidden="true" />
            Rastrear
          </Link>
          <Link to="/lojas" className={atalho}>
            <MapPin className="h-4 w-4 shrink-0 text-[#22d3ee]" aria-hidden="true" />
            Lojas
          </Link>
          {whatsapp ? (
            <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className={atalho}>
              <MessageCircle className="h-4 w-4 shrink-0 text-[#22d3ee]" aria-hidden="true" />
              WhatsApp
            </a>
          ) : (
            <Link to="/contact" className={atalho}>
              <MessageCircle className="h-4 w-4 shrink-0 text-[#22d3ee]" aria-hidden="true" />
              Contactos
            </Link>
          )}
          <Link to="/shipping-returns" className={atalho}>
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#22d3ee]" aria-hidden="true" />
            Políticas de venda
          </Link>
        </nav>

        {redes.length > 0 && (
          <div className="mt-4 flex justify-center gap-2">
            {redes.map(({ href, label, Icon }) => (
              <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="flex h-11 w-11 items-center justify-center rounded-full text-background/70 transition-colors active:bg-background/15">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </a>
            ))}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 border-t border-background/20 pt-3 text-center">
          <p className="w-full py-1 text-xs text-background/70">{copyright}</p>
          {/* Crédito de quem desenvolveu: o texto é fixo; o endereço vem das Configurações (lib/kanguele.js). */}
          <p className="w-full pb-1 text-xs text-background/70">
            Desenvolvido pela{' '}
            <a href={ligacaoKanguele(settings.kangest_url)} target="_blank" rel="noopener" className="underline underline-offset-2">Kanguele</a>
          </p>
          <Link to="/privacidade" className={pe}>
            Política de privacidade
          </Link>
          <Link to="/termos" className={pe}>
            Termos e condições
          </Link>
          <Link to="/kangest" className={pe}>
            KanGest
          </Link>
          <Link to="/faq" className={pe}>
            Perguntas frequentes
          </Link>
          {!NO_APP && (
            <Link to="/app" className={pe}>
              Descarregar a app
            </Link>
          )}
        </div>
      </div>
    </footer>
  );
}
