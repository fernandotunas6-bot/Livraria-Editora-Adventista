// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it } from 'vitest';
import { usePerguntaActual } from './usePerguntaActual';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let host;
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

it('com a rede lenta, fica a resposta ao filtro que está no ecrã', async () => {
  const largar = {};
  const pedir = (loja) => new Promise((r) => { largar[loja] = () => r(`números de ${loja}`); });
  function Relatorio({ loja }) {
    const [r, setR] = useState('');
    const [aCarregar, setACarregar] = useState(false);
    const perguntar = usePerguntaActual(loja);
    const carregar = useCallback(async () => {
      const vale = perguntar();
      setACarregar(true);
      const x = await pedir(loja);
      if (!vale()) return;
      setR(x);
      setACarregar(false);
    }, [loja, perguntar]);
    useEffect(() => { carregar(); }, [carregar]);
    return <p>{loja}: {aCarregar ? 'a carregar' : r}</p>;
  }
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<Relatorio loja="Huambo" />));
  await act(async () => root.render(<Relatorio loja="Lubango" />));
  await act(async () => largar.Lubango());
  await act(async () => largar.Huambo());
  expect(host.textContent).toBe('Lubango: números de Lubango');
});
