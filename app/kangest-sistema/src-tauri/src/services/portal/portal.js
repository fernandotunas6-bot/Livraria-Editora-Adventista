// Portal dos encarregados (KanGest, services/escola_portal.rs): entra com o código e o PIN e mostra o que é do
// encarregado. Sem bibliotecas nem nada de fora: a política de segurança do servidor só aceita ficheiros dele.
(function () {
  'use strict';
  var CHAVE = 'kangest-portal-token';
  var $ = function (id) { return document.getElementById(id); };
  var token = '';
  try { token = sessionStorage.getItem(CHAVE) || ''; } catch (e) { token = ''; }

  var MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  var DIAS = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  var ESTADO = { PAGA: 'Paga', PARCIAL: 'Paga em parte', DIVIDA: 'Por pagar', ANULADA: 'Anulada', POR_FACTURAR: 'A facturar', FUTURO: 'Ainda não', FORA: '—', BOLSA: 'Bolsa' };
  var TIPOS = { FT: 'Factura', FR: 'Factura-recibo', RC: 'Recibo', NC: 'Nota de crédito' };

  function kz(c) {
    var v = (Number(c) || 0) / 100;
    var s = v.toFixed(2).split('.');
    return s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ',' + s[1] + ' Kz';
  }
  function data(d) { return d ? String(d).slice(0, 10).split('-').reverse().join('/') : ''; }
  function nota(v) { return v === null || v === undefined ? '—' : String(Math.round(v * 10) / 10).replace('.', ','); }
  function el(tag, attrs, filhos) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'texto') e.textContent = attrs[k];
      else if (k === 'classe') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (filhos || []).forEach(function (f) { if (f) e.appendChild(f); });
    return e;
  }
  function mostrar(qual) {
    $('carregar').hidden = qual !== 'carregar';
    $('entrar').hidden = qual !== 'entrar';
    $('painel').hidden = qual !== 'painel';
  }
  function pedir(caminho, corpo) {
    return fetch('/portal/api/' + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) { var e = new Error(j.erro || 'O portal não respondeu.'); e.estado = r.status; throw e; }
          return j;
        });
      });
  }
  function guardarToken(t) {
    token = t || '';
    try { if (token) sessionStorage.setItem(CHAVE, token); else sessionStorage.removeItem(CHAVE); } catch (e) { /* sem armazenamento: só nesta página */ }
  }

  function tabela(cabecalho, linhas, numericas) {
    var t = el('table');
    t.appendChild(el('thead', {}, [el('tr', {}, cabecalho.map(function (c, i) { return el('th', { texto: c, classe: numericas.indexOf(i) >= 0 ? 'n' : '' }); }))]));
    var corpo = el('tbody');
    linhas.forEach(function (l) {
      corpo.appendChild(el('tr', {}, l.map(function (c, i) {
        var td = el('td', { classe: numericas.indexOf(i) >= 0 ? 'n' : '' });
        if (c && c.nodeType) td.appendChild(c); else td.textContent = c === null || c === undefined ? '' : String(c);
        return td;
      })));
    });
    t.appendChild(corpo);
    return el('div', { classe: 'tabela' }, [t]);
  }

  function cartaoAluno(a) {
    var c = el('section', { classe: 'cartao' });
    c.appendChild(el('div', { classe: 'aluno-cab' }, [
      el('h2', { texto: a.nome }),
      el('p', { texto: a.turma ? a.turma + (a.turno ? ' · ' + a.turno : '') + ' · ' + a.ano : 'Sem matrícula activa' }),
    ]));
    if (a.propinas) {
      c.appendChild(el('h3', { texto: 'Propinas' }));
      var meses = el('div', { classe: 'meses' });
      (a.propinas.celulas || []).forEach(function (m) {
        if (m.estado === 'FORA') return;
        var mm = String(m.mes);
        var rotulo = MESES[Number(mm.slice(5, 7)) - 1] + ' ' + mm.slice(2, 4);
        var titulo = ESTADO[m.estado] + (m.pendente ? ' — falta ' + kz(m.pendente) : m.total ? ' — ' + kz(m.total) : '') + (m.vence ? ' · vence ' + data(m.vence) : '');
        meses.appendChild(el('span', { classe: 'mes ' + m.estado, title: titulo, texto: rotulo + ' · ' + ESTADO[m.estado] }));
      });
      c.appendChild(meses);
      if (a.propinas.em_divida > 0) c.appendChild(el('p', { classe: 'nota', texto: 'Por pagar: ' + kz(a.propinas.em_divida) + (a.propinas.vencido > 0 ? ' (já vencido: ' + kz(a.propinas.vencido) + ')' : '') }));
    }
    var b = a.boletim;
    if (b && b.disciplinas && b.disciplinas.length) {
      c.appendChild(el('h3', { texto: 'Notas (0 a ' + b.escala_max + ')' }));
      var minima = b.nota_minima;
      var celula = function (v) { var s = el('span', { texto: nota(v) }); if (v !== null && v !== undefined && v < minima) s.className = 'neg'; return s; };
      c.appendChild(tabela(['Disciplina', '1.º T', '2.º T', '3.º T', 'Média', 'Exame', 'Final', 'Faltas'],
        b.disciplinas.map(function (d) {
          return [d.disciplina, celula(d.mt1), celula(d.mt2), celula(d.mt3), celula(d.mfd), d.tem_exame ? celula(d.recurso !== null && d.recurso !== undefined ? d.recurso : d.exame) : '—', celula(d.cf), String((d.faltas_injustificadas || 0) + (d.faltas_justificadas || 0))];
        }), [1, 2, 3, 4, 5, 6, 7]));
      if (b.resultado) {
        var ok = b.resultado === 'TRANSITA';
        c.appendChild(el('p', {}, [el('span', { classe: 'pill ' + (ok ? 'ok' : 'mal'), texto: ok ? 'Transita' : 'Não transita' })]));
      }
    }
    if (a.faltas_recentes && a.faltas_recentes.length) {
      c.appendChild(el('h3', { texto: 'Faltas recentes' }));
      c.appendChild(tabela(['Dia', 'Disciplina', ''], a.faltas_recentes.map(function (f) {
        return [data(f.data), f.disciplina || 'Dia inteiro', f.tipo === 'JUSTIFICADA' ? 'Justificada' : 'Injustificada'];
      }), []));
    }
    if (a.horario && a.horario.length) {
      c.appendChild(el('h3', { texto: 'Horário' }));
      c.appendChild(tabela(['Dia', 'Hora', 'Disciplina', 'Professor', 'Sala'], a.horario.map(function (h) {
        return [DIAS[h.dia] || '', h.inicio + '–' + h.fim, h.disciplina, h.professor || '', h.sala || ''];
      }), []));
    }
    return c;
  }

  function desenhar(d) {
    $('escola').textContent = d.escola && d.escola.nome ? d.escola.nome : '';
    $('ola').textContent = 'Olá, ' + d.encarregado;
    var texto = $('texto-escola');
    texto.textContent = d.texto || '';
    texto.hidden = !d.texto;
    var resumo = $('resumo');
    resumo.textContent = '';
    resumo.appendChild(el('div', { classe: 'numero' + (d.em_divida > 0 ? ' mal' : '') }, [el('b', { texto: kz(d.em_divida) }), el('span', { texto: 'por pagar' })]));
    resumo.appendChild(el('div', { classe: 'numero' }, [el('b', { texto: String(d.alunos.length) }), el('span', { texto: d.alunos.length === 1 ? 'educando' : 'educandos' })]));
    var alunos = $('alunos');
    alunos.textContent = '';
    if (!d.alunos.length) alunos.appendChild(el('p', { classe: 'vazio', texto: 'Ainda não há alunos ligados a esta conta.' }));
    d.alunos.forEach(function (a) { alunos.appendChild(cartaoAluno(a)); });
    var docs = $('documentos');
    docs.textContent = '';
    if (!d.documentos.length) {
      docs.appendChild(el('tbody', {}, [el('tr', {}, [el('td', { classe: 'vazio', texto: 'Ainda não há documentos.' })])]));
    } else {
      docs.appendChild(el('thead', {}, [el('tr', {}, ['Documento', 'Data', 'Vence', 'Total', 'Por pagar'].map(function (c, i) { return el('th', { texto: c, classe: i >= 3 ? 'n' : '' }); }))]));
      var corpo = el('tbody');
      d.documentos.forEach(function (x) {
        corpo.appendChild(el('tr', {}, [
          el('td', { texto: (TIPOS[x.tipo] || x.tipo) + ' ' + x.numero_doc }), el('td', { texto: data(x.data_emissao) }),
          el('td', { texto: x.tipo === 'FT' ? data(x.data_vencimento) : '' }), el('td', { classe: 'n', texto: kz(x.total) }),
          el('td', { classe: 'n' + (x.valor_pendente > 0 ? ' neg' : ''), texto: x.tipo === 'FT' ? kz(x.valor_pendente) : '' }),
        ]));
      });
      docs.appendChild(corpo);
    }
    mostrar('painel');
  }

  function carregar() {
    if (!token) { mostrar('entrar'); return; }
    mostrar('carregar');
    pedir('dados', { token: token }).then(desenhar).catch(function (e) {
      if (e.estado === 401) guardarToken('');
      $('erro-entrar').textContent = e.estado === 401 ? '' : e.message;
      mostrar('entrar');
    });
  }

  $('form-entrar').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var botao = $('botao-entrar');
    botao.disabled = true;
    $('erro-entrar').textContent = '';
    pedir('entrar', { codigo: $('codigo').value, pin: $('pin').value })
      .then(function (r) { guardarToken(r.token); $('pin').value = ''; carregar(); })
      .catch(function (e) { $('erro-entrar').textContent = e.message; })
      .then(function () { botao.disabled = false; });
  });
  $('sair').addEventListener('click', function () {
    pedir('sair', { token: token }).catch(function () { /* a sessão acaba de qualquer maneira */ });
    guardarToken('');
    mostrar('entrar');
  });
  carregar();
})();
