// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useMemo, useState } from 'react';
import { CheckCircle2, CloudOff, Copy, Loader2, MessageCircle, PackagePlus, ShoppingBasket, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import {
  METODOS, chaveDaLinha, ligacaoDoRecibo, livrosDasLinhas, mudarQuantidade, novoId, numeroDaVenda, semanaDaVenda, textoDoRecibo, totalDasLinhas, whatsapp,
} from '@/lib/balcaoColportor';
import { kz } from '@/lib/colporteurCommission';
import { weekLabel } from '@/lib/colporteurReports';
import { cn } from '@/lib/utils';
import { Campo, Capa, EscolherCliente, Folha, Lista, Opcoes, Procura, Quantidade, Vazio, clienteDoCorpo, contem } from './pecas';

export const VENDA_VAZIA = { linhas: [], cliente: null, encomenda: null, falta: 0 };

const numero = (v) => { const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : 0; };

/** «Concluir a venda»: o cliente, quanto pagou e como. Depois de gravada, o recibo. */
function Concluir({ venda, setVenda, balcao, me, reports, onFechar }) {
  const { toast } = useToast();
  const [modo, setModo] = useState('tudo');
  const [parte, setParte] = useState('');
  const [metodo, setMetodo] = useState('numerario');
  const [recebido, setRecebido] = useState('');
  const [notas, setNotas] = useState('');
  const [comNotas, setComNotas] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [feita, setFeita] = useState(null);
  // O identificador nasce ao abrir: tocar duas vezes em «Registar» grava uma venda só.
  const [id] = useState(novoId);
  const total = totalDasLinhas(venda.linhas);
  const pago = modo === 'tudo' ? total : modo === 'nada' ? 0 : Math.min(total, numero(parte));
  const troco = metodo === 'numerario' && numero(recebido) > pago ? numero(recebido) - pago : 0;
  const corpoCliente = clienteDoCorpo(venda.cliente);
  const faltaCliente = pago < total && !corpoCliente.cliente_id && !corpoCliente.cliente;

  const registar = async () => {
    if (faltaCliente) { setErro('Para vender a prazo, escolha o cliente ou escreva o nome.'); return; }
    if (modo === 'parte' && pago <= 0) { setErro('Escreva quanto recebeu.'); return; }
    setBusy(true);
    setErro('');
    const agora = new Date().toISOString();
    const corpo = {
      id, vendida_em: agora, semana: semanaDaVenda(agora, reports), linhas: venda.linhas, pago, metodo, notas: notas.trim(),
      ...corpoCliente, ...(venda.encomenda ? { encomenda_id: venda.encomenda.id } : {}),
    };
    try {
      const r = await balcao.gravar('venda', corpo);
      setFeita({ ...corpo, numero: r.numero || null, recibo: r.recibo || '', total, enviado: r.enviado, telefone: venda.cliente?.telefone || '' });
    } catch (err) {
      setErro(err.message);
    } finally {
      setBusy(false);
    }
  };
  const fechar = () => {
    if (feita) setVenda(VENDA_VAZIA);
    onFechar();
  };

  if (feita) {
    const link = ligacaoDoRecibo(feita.recibo);
    return (
      <Folha aberta onFechar={fechar} titulo="Venda registada" dados="venda-feita" rodape={<Button className="h-11 w-full" variant="outline" onClick={fechar}>Nova venda</Button>}>
        <div className="flex flex-col items-center py-4 text-center" data-venda-feita={feita.enviado ? 'enviada' : 'por-enviar'}>
          <CheckCircle2 className="h-12 w-12 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <p className="mt-3 text-3xl font-bold tabular-nums">{kz(feita.total)}</p>
          <p className="mt-1 text-sm text-muted-foreground">{feita.numero ? `${numeroDaVenda(feita.numero)} · ` : ''}entra no relatório de {weekLabel(feita.semana)}</p>
          {feita.pago < feita.total && <p className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-300">Fica a dever {kz(feita.total - feita.pago)}</p>}
          {!feita.enviado && <p className="mt-3 flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm"><CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />Guardada neste telemóvel. Segue quando houver Internet, e o recibo fica nas «Vendas».</p>}
        </div>
        {feita.enviado && (
          <div className="grid gap-2">
            <a
              href={whatsapp(feita.telefone, textoDoRecibo(feita, me))} target="_blank" rel="noreferrer"
              className="control-press inline-flex h-11 items-center justify-center gap-2 rounded-md bg-[#25D366] px-4 text-sm font-semibold text-[#0b3d2c]"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />Enviar o recibo por WhatsApp
            </a>
            <Button
              variant="ghost" className="h-11"
              onClick={async () => { try { await navigator.clipboard.writeText(link); toast({ title: 'Ligação do recibo copiada.' }); } catch { /* sem área de transferência */ } }}
            >
              <Copy className="mr-1.5 h-4 w-4" />Copiar a ligação do recibo
            </Button>
            <p className="text-center text-xs text-muted-foreground">No recibo, o cliente pode avaliar o seu atendimento.</p>
          </div>
        )}
      </Folha>
    );
  }

  return (
    <Folha
      aberta onFechar={fechar} titulo="Concluir a venda" descricao={`${livrosDasLinhas(venda.linhas)} ${livrosDasLinhas(venda.linhas) === 1 ? 'livro' : 'livros'} · ${kz(total)}`} dados="concluir-venda"
      rodape={(
        <>
          {erro && <p className="mb-2 text-sm text-destructive" role="alert">{erro}</p>}
          <Button className="h-12 w-full text-base" disabled={busy || !venda.linhas.length} onClick={registar}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Registar venda · {kz(total)}
          </Button>
        </>
      )}
    >
      <div className="space-y-5">
        <Lista>
          {venda.linhas.map((l) => (
            <li key={chaveDaLinha(l)} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1"><span className="line-clamp-2 font-medium leading-snug">{l.title}</span>{l.source === 'proprio' && <span className="text-xs text-muted-foreground">Livro seu</span>}</span>
              {l.source === 'proprio' ? (
                <Input
                  className="h-9 w-24 text-right tabular-nums" inputMode="decimal" aria-label={`Preço de ${l.title}`} defaultValue={l.unit_price}
                  onChange={(e) => setVenda((v) => ({ ...v, linhas: v.linhas.map((x) => (x.book_id === l.book_id && x.source === 'proprio' ? { ...x, unit_price: numero(e.target.value) } : x)) }))}
                />
              ) : <span className="tabular-nums">{kz(l.unit_price)}</span>}
              <span className="w-8 text-right font-semibold tabular-nums">×{l.qty}</span>
            </li>
          ))}
        </Lista>

        <section className="space-y-2" aria-label="Cliente">
          <p className="text-sm font-medium">Cliente{pago < total ? '' : ' (opcional)'}</p>
          <EscolherCliente clientes={balcao.clientes} valor={venda.cliente} onMudar={(cliente) => setVenda((v) => ({ ...v, cliente }))} obrigatorio={pago < total} />
        </section>

        <section className="space-y-3" aria-label="Pagamento">
          <p className="text-sm font-medium">Pagamento</p>
          <Opcoes rotulo="Quanto pagou" valor={modo} onMudar={setModo} opcoes={[{ id: 'tudo', label: 'Pagou tudo' }, { id: 'parte', label: 'Uma parte' }, { id: 'nada', label: 'Fica a dever' }]} />
          {modo === 'parte' && <Campo label="Quanto recebeu" htmlFor="bv-parte" ajuda={`Fica a dever ${kz(total - pago)}`}><Input id="bv-parte" inputMode="decimal" value={parte} onChange={(e) => setParte(e.target.value)} className="h-11" /></Campo>}
          {modo !== 'nada' && <Opcoes rotulo="Como pagou" valor={metodo} onMudar={setMetodo} opcoes={METODOS} />}
          {modo !== 'nada' && metodo === 'numerario' && (
            <Campo label="Dinheiro entregue (para o troco)" htmlFor="bv-recebido">
              <div className="flex items-center gap-3">
                <Input id="bv-recebido" inputMode="decimal" value={recebido} onChange={(e) => setRecebido(e.target.value)} className="h-11" placeholder={String(pago)} />
                <span className={cn('shrink-0 text-sm tabular-nums', troco > 0 ? 'font-semibold' : 'text-muted-foreground')} data-troco>Troco {kz(troco)}</span>
              </div>
            </Campo>
          )}
        </section>

        {comNotas ? <Campo label="Nota" htmlFor="bv-notas"><Input id="bv-notas" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={500} autoFocus /></Campo>
          : <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => setComNotas(true)}>Acrescentar uma nota</button>}
      </div>
    </Folha>
  );
}

/**
 * «Nova venda»: os livros que tem para vender (à consignação e seus), com um toque para juntar, e «Concluir». A venda fica
 * registada na hora, mesmo sem Internet, e entra sozinha no relatório da semana.
 */
export default function Vender({ balcao, me, catalogo = [], reports = [], venda, setVenda, onIr }) {
  const [procura, setProcura] = useState('');
  const [aConcluir, setAConcluir] = useState(false);
  const [aProcurar, setAProcurar] = useState(false);
  const naVenda = useMemo(() => new Map(venda.linhas.map((l) => [chaveDaLinha(l), l.qty])), [venda.linhas]);
  const livros = balcao.livros.filter((l) => (l.disponivel > 0 || naVenda.has(chaveDaLinha(l))) && (!procura.trim() || contem(`${l.book_code} ${l.title}`, procura)));
  // Livros que o colportor comprou noutro sítio: entram pela procura no catálogo, como livros seus.
  const doCatalogo = procura.trim().length < 3 ? [] : catalogo
    .filter((b) => !b.hasVariants && !balcao.livros.some((l) => l.book_id === b.id) && contem(`${b.book_code} ${b.title}`, procura)).slice(0, 5)
    .map((b) => ({ book_id: b.id, title: b.title, book_code: b.book_code, unit_price: Number(b.price) || 0, source: 'proprio', disponivel: 1000, foraDaLista: true }));
  const foraDaLista = venda.linhas.filter((l) => !balcao.livros.some((b) => chaveDaLinha(b) === chaveDaLinha(l)) && !doCatalogo.some((b) => b.book_id === l.book_id));
  const mudar = (livro, qty) => setVenda((v) => ({ ...v, linhas: mudarQuantidade(v.linhas, livro, qty) }));
  const n = livrosDasLinhas(venda.linhas);
  const total = totalDasLinhas(venda.linhas);
  const nada = !aProcurar && !procura && !balcao.livros.some((l) => l.disponivel > 0) && !venda.linhas.length;

  const linha = (l) => {
    const q = naVenda.get(chaveDaLinha(l)) || 0;
    return (
      <li key={chaveDaLinha(l)} className={cn('flex items-center gap-3 px-3 py-2.5 transition-colors', q > 0 && 'bg-primary/5')} data-livro-a-vender={chaveDaLinha(l)}>
        <Capa src={l.cover} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-sm font-medium leading-snug">{l.title}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            <span className="font-semibold text-foreground tabular-nums">{kz(l.unit_price)}</span>
            {l.foraDaLista ? ' · livro seu' : l.source === 'proprio' ? ` · seu, tem ${l.disponivel}` : ` · tem ${l.disponivel}`}
          </span>
        </span>
        {q > 0 ? <Quantidade valor={q} onMudar={(x) => mudar(l, x)} max={l.source === 'proprio' ? 1000 : l.disponivel} nome={l.title} />
          : <Button size="sm" variant="outline" className="h-9 shrink-0 rounded-full px-4" onClick={() => mudar(l, 1)} aria-label={`Juntar ${l.title}`}>Juntar</Button>}
      </li>
    );
  };

  return (
    <div data-vender>
      {venda.encomenda && (
        <div className="mb-4 flex items-center gap-3 rounded-xl bg-primary/5 px-3 py-2 text-sm" data-a-entregar>
          <span className="min-w-0 flex-1">A entregar a encomenda de <strong>{venda.encomenda.cliente || 'um cliente'}</strong>{venda.falta > 0 ? `. Faltam-lhe ${venda.falta} ${venda.falta === 1 ? 'livro' : 'livros'}: ao registar, a encomenda fecha sem eles.` : '.'}</span>
          <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Deixar a encomenda" onClick={() => setVenda(VENDA_VAZIA)}><X className="h-4 w-4" /></Button>
        </div>
      )}
      {nada ? (
        <Vazio icone={ShoppingBasket} titulo="Não tem livros para vender" texto="Peça livros à livraria. Quando a guia sair, aparecem aqui.">
          <Button onClick={() => onIr('pedir')}><PackagePlus className="mr-1.5 h-4 w-4" />Pedir livros</Button>
        </Vazio>
      ) : (
        <div className="space-y-3">
          <Procura valor={procura} onMudar={setProcura} placeholder="Procurar nos seus livros" />
          {(livros.length > 0 || foraDaLista.length > 0) && <Lista>{livros.map(linha)}{foraDaLista.map((l) => linha({ ...l, disponivel: 1000, foraDaLista: true }))}</Lista>}
          {doCatalogo.length > 0 && (
            <div>
              <p className="mb-2 text-xs text-muted-foreground">Outros livros do catálogo. Junte-os só se já os tem (comprados noutro sítio).</p>
              <Lista>{doCatalogo.map(linha)}</Lista>
            </div>
          )}
          {!livros.length && !doCatalogo.length && !foraDaLista.length && (
            <p className="py-6 text-center text-sm text-muted-foreground">{procura.trim().length < 3 ? 'Escreva o título do livro que vai vender.' : 'Nenhum livro com esse nome.'}</p>
          )}
        </div>
      )}
      {nada && catalogo.length > 0 && (
        <p className="mt-4 text-center text-sm"><button type="button" className="font-medium text-primary hover:underline" onClick={() => setAProcurar(true)}>Vender um livro que comprou noutro sítio</button></p>
      )}

      {n > 0 && (
        <div className="sticky z-10 mt-4 flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-lg" style={{ bottom: 'calc(var(--barra-colportor, 0px) + env(safe-area-inset-bottom, 0px) + 0.75rem)' }} data-barra-da-venda>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold leading-tight tabular-nums">{kz(total)}</span>
            <span className="text-xs text-muted-foreground">{n} {n === 1 ? 'livro' : 'livros'}</span>
          </span>
          <Button variant="ghost" size="sm" onClick={() => setVenda(VENDA_VAZIA)}>Limpar</Button>
          <Button className="h-11 px-6" onClick={() => setAConcluir(true)}>Concluir</Button>
        </div>
      )}
      {aConcluir && <Concluir venda={venda} setVenda={setVenda} balcao={balcao} me={me} reports={reports} onFechar={() => setAConcluir(false)} />}
    </div>
  );
}
