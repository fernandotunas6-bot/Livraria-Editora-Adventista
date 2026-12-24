// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import TabelaEmCartoes, { colunaDoTitulo } from './tabela-em-cartoes';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz; let caixa;
const tabela = (linhas, props) => act(() => raiz.render(
  <TabelaEmCartoes {...props}>
    <thead><tr><th>Data</th><th>Documento</th><th>Saldo</th><th>Estado</th><th><span className="sr-only">Acções</span></th></tr></thead>
    <tbody>{linhas}</tbody>
  </TabelaEmCartoes>,
));
const linha = (saldo) => <tr key="a"><td>24/12</td><td>FR 1</td><td>{saldo}</td><td>Pago</td><td><button type="button">Abrir</button></td></tr>;
const celulas = () => [...caixa.querySelectorAll('tbody td')];

describe('uma tabela lida em cartões no telemóvel', () => {
  beforeEach(() => { caixa = document.createElement('div'); document.body.append(caixa); raiz = createRoot(caixa); });
  afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });

  it('o título é o que dá nome à linha, e não a data', () => {
    expect(colunaDoTitulo(['Data', 'Documento'])).toBe(1);
    expect(colunaDoTitulo(['Nº', 'Data', 'Colportor'])).toBe(2);
    expect(colunaDoTitulo(['Nome', 'Data'])).toBe(0);
    expect(colunaDoTitulo(['', ''])).toBe(0);
  });

  it('cada valor leva o nome da coluna, menos o que se percebe sozinho', () => {
    tabela([linha('9 000 Kz')]);
    const [data, documento, saldo, estado, accoes] = celulas();
    expect(documento.hasAttribute('data-titulo')).toBe(true);
    expect(saldo.dataset.rotulo).toBe('Saldo');
    expect([data, documento, estado, accoes].some((c) => c.hasAttribute('data-rotulo'))).toBe(false);
    expect(accoes.hasAttribute('data-accoes')).toBe(true);
  });

  it('um valor em falta não ocupa lugar, e volta quando chega', () => {
    tabela([linha('—')]);
    expect(celulas()[2].hasAttribute('data-vazia')).toBe(true);
    // Um botão sem texto não é uma célula vazia.
    expect(celulas()[4].hasAttribute('data-vazia')).toBe(false);
    tabela([linha('500 Kz')]);
    expect(celulas()[2].hasAttribute('data-vazia')).toBe(false);
  });

  it('a linha «sem dados» ocupa a largura toda e fica como está', () => {
    tabela([<tr key="v"><td colSpan={5}>Nada para mostrar.</td></tr>]);
    expect(celulas()[0].attributes).toHaveLength(1);
  });

  it('quem desenha a tabela pode dizer qual é o título', () => {
    tabela([linha('1')], { titulo: 2 });
    expect(celulas()[2].hasAttribute('data-titulo')).toBe(true);
  });
});
