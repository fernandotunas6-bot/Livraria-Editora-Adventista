// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  anularVenda, aplicarEnvio, apagarCliente, cancelarEncomenda, cancelarPedido, carregarBalcao, comFila, enviarDaFila, enviarFilaDoBalcao,
  gravarCopia, gravarFilaDoBalcao, lerCopia, lerFilaDoBalcao, pedirLivros, porNaFilaDoBalcao, receberDaVenda,
} from '@/lib/balcaoColportor';
import { erroDeRede } from '@/lib/trabalhoColportor';
import { accountTopic, subscribeSignal } from '@/lib/realtimeSignals';

const chave = (tipo, id) => `${tipo}:${id}`;

/**
 * O balcão do colportor vivo: a última cópia do servidor com o que ainda está na fila deste telemóvel por cima. Vender,
 * gravar um cliente e anotar uma encomenda funcionam sem Internet (seguem sozinhos quando ela volta); receber, anular e
 * pedir livros à livraria precisam de rede. `aoMudar`: depois de cada mudança enviada.
 */
export default function useBalcao(colporteurId, contaId, { aoMudar } = {}) {
  const [copia, setCopia] = useState(() => lerCopia(colporteurId));
  const [fila, setFilaEstado] = useState(() => lerFilaDoBalcao(colporteurId));
  const [fresco, setFresco] = useState(false);
  const [erro, setErro] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  const filaAgora = useRef(fila);
  const respostas = useRef(new Map());
  const cadeia = useRef(Promise.resolve());
  const mudou = useRef(aoMudar);
  mudou.current = aoMudar;

  const setFila = useCallback((nova) => {
    filaAgora.current = nova;
    gravarFilaDoBalcao(colporteurId, nova);
    setFilaEstado(nova);
  }, [colporteurId]);

  const buscar = useCallback(async () => {
    const b = await carregarBalcao();
    gravarCopia(colporteurId, b);
    return b;
  }, [colporteurId]);

  const recarregar = useCallback(async () => {
    try {
      setCopia(await buscar());
      setFresco(true);
      setErro('');
    } catch (err) {
      // Sem rede, fica a cópia do telemóvel; sem cópia, diz-se porquê.
      setErro(erroDeRede(err) ? '' : err.message);
    }
  }, [buscar]);

  // Um envio de cada vez: a venda registada durante um envio segue no seguinte.
  const enviar = useCallback(() => {
    const correr = async () => {
      if (!filaAgora.current.length) return;
      setAEnviar(true);
      try {
        const { tratados } = await enviarFilaDoBalcao(filaAgora.current, enviarDaFila);
        for (const t of tratados) respostas.current.set(chave(t.item.tipo, t.item.corpo.id), t);
        if (!tratados.length) return;
        // A cópia nova antes de tirar da fila: assim a venda não desaparece do ecrã entre as duas.
        const nova = await buscar().catch(() => null);
        const passaram = tratados.filter((t) => !t.erro);
        setCopia((antes) => nova || {
          ...comFila(antes, passaram.map((t) => t.item)),
          vendas: comFila(antes, passaram.map((t) => t.item)).vendas.map((v) => {
            const t = passaram.find((x) => x.item.tipo === 'venda' && x.item.corpo.id === v.id);
            return t ? { ...v, ...t.resposta, porEnviar: false } : v;
          }),
        });
        if (nova) setFresco(true);
        setFila(aplicarEnvio(filaAgora.current, tratados));
        if (passaram.length) mudou.current?.();
      } finally {
        setAEnviar(false);
      }
    };
    cadeia.current = cadeia.current.then(correr, correr);
    return cadeia.current;
  }, [buscar, setFila]);

  useEffect(() => {
    recarregar();
    if (filaAgora.current.length) enviar();
    const voltou = () => { recarregar(); enviar(); };
    window.addEventListener('online', voltou);
    return () => window.removeEventListener('online', voltou);
  }, [recarregar, enviar]);
  useEffect(() => (contaId ? subscribeSignal(accountTopic(contaId), 'balcao', () => { recarregar(); }) : undefined), [contaId, recarregar]);

  /** Grava já no telemóvel e envia. Devolve a resposta do servidor com `enviado`, ou { enviado: false } sem rede. */
  const gravar = useCallback(async (tipo, corpo) => {
    const k = chave(tipo, corpo.id);
    respostas.current.delete(k);
    setFila(porNaFilaDoBalcao(filaAgora.current, tipo, corpo));
    await enviar();
    const t = respostas.current.get(k);
    if (t?.erro) {
      // Recusada agora, com a pessoa à frente do ecrã: sai da fila e corrige-se.
      setFila(filaAgora.current.filter((x) => chave(x.tipo, x.corpo.id) !== k));
      throw new Error(t.erro);
    }
    return t ? { ...t.resposta, enviado: true } : { enviado: false };
  }, [enviar, setFila]);

  const descartar = useCallback((tipo, id) => setFila(filaAgora.current.filter((x) => chave(x.tipo, x.corpo.id) !== chave(tipo, id))), [setFila]);

  const comRede = useCallback((fn) => async (...args) => {
    let r;
    try {
      r = await fn(...args);
    } catch (err) {
      throw erroDeRede(err) ? new Error('Isto precisa de Internet. Tente outra vez quando a tiver.') : err;
    }
    await recarregar();
    mudou.current?.();
    return r;
  }, [recarregar]);

  const accoes = useMemo(() => ({
    receber: comRede(receberDaVenda), anular: comRede(anularVenda), apagarCliente: comRede(apagarCliente),
    cancelarEncomenda: comRede(cancelarEncomenda), pedir: comRede(pedirLivros), cancelarPedido: comRede(cancelarPedido),
  }), [comRede]);

  const dados = useMemo(() => comFila(copia, fila), [copia, fila]);
  return {
    ...dados, ...accoes, pronto: !!copia || !!fila.length, fresco, erro, aEnviar, fila, gravar, descartar, enviar, recarregar,
  };
}
