// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { useCart } from '@/hooks/useCart';
import { carrinhoGuardado, guardarCarrinho, kwanzas, usarConvite } from '@/lib/casa';
import { conviteCaptado, esquecerConvite } from '@/lib/convite';
import { juntarAoCarrinho, linhasGuardadas, paraGuardar } from '@/lib/repor';

const ESPERA = 1500;

/**
 * O que acontece sem se ver, para quem tem sessão: o carrinho fica guardado na conta e aparece no outro aparelho, e o convite
 * de um amigo (?amigo=…) é usado ao entrar. Quem não tem conta fica com o carrinho só neste aparelho, como sempre.
 */
export default function LigacoesDaCasa() {
  const { isAuthed, user } = useAuth();
  const { cartItems, addToCart } = useCart();
  const conta = isAuthed ? user?.id || '' : '';
  const pronto = useRef('');
  const gravado = useRef('');
  const agora = useRef({});
  agora.current = { cartItems, addToCart };

  // Ao entrar com o carrinho vazio, volta o que ficou guardado noutro aparelho. Com livros no carrinho, manda o deste.
  useEffect(() => {
    if (!conta) { pronto.current = ''; gravado.current = ''; return undefined; }
    let vivo = true;
    (async () => {
      try {
        if (!agora.current.cartItems.length) {
          const linhas = linhasGuardadas(await carrinhoGuardado());
          if (vivo && linhas.length && !agora.current.cartItems.length) {
            const r = await juntarAoCarrinho(linhas, (...a) => agora.current.addToCart(...a));
            if (r.juntos.length) toast(r.juntos.length === 1 ? 'O livro que tinha no carrinho voltou.' : `Os ${r.juntos.length} livros que tinha no carrinho voltaram.`);
          }
        }
      } catch { /* sem rede ou sem o serviço: fica o carrinho deste aparelho */ }
      if (vivo) pronto.current = conta;
    })();
    return () => { vivo = false; };
  }, [conta]);

  // Guarda-se pouco depois de cada mudança; vazio, logo, para não voltar o que a pessoa tirou.
  useEffect(() => {
    if (!conta) return undefined;
    const itens = paraGuardar(cartItems);
    const marca = JSON.stringify(itens);
    const t = setTimeout(() => {
      if (pronto.current !== conta || marca === gravado.current) return;
      gravado.current = marca;
      guardarCarrinho(itens).catch(() => { gravado.current = ''; });
    }, itens.length ? ESPERA : 0);
    return () => clearTimeout(t);
  }, [conta, cartItems]);

  useEffect(() => {
    const codigo = conta && conviteCaptado();
    if (!codigo) return;
    usarConvite(codigo).then((valor) => {
      esquecerConvite();
      if (valor > 0) toast.success(`Tem um vale de ${kwanzas(valor)}`, { description: 'É o presente de boas-vindas do convite. Está na sua conta, em «Cliente da casa».' });
    }).catch(() => {});
  }, [conta]);

  return null;
}
