// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CalendarClock, Gift, Loader2, Search, UserPlus, Users, X } from '@/icones';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ContinuaDialog } from '@/components/casa/AccoesDoLivro';
import { BotoesDasRedes } from '@/components/casa/PartilharRedes';
import ProcurarPorSi from '@/components/casa/ProcurarPorSi';
import { useCasa } from '@/hooks/useCasa';
import { useToast } from '@/hooks/use-toast';
import { diaPorExtenso, frasesDasRegras, gravarPreferencias, kwanzas, meuConvite, nomeDoPeriodo, retirarProcura, seguir } from '@/lib/casa';
import { enderecoDoConvite } from '@/lib/convite';
import { copyText } from '@/lib/nativeShare';

function Parte({ id, Icone, titulo, nota, accao = null, children }) {
  return (
    <section className="p-4 sm:p-6" aria-labelledby={`casa-${id}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={`casa-${id}`} className="flex items-center gap-2 text-base font-semibold"><Icone className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" /> {titulo}</h3>
          {nota && <p className="mt-0.5 text-sm text-muted-foreground">{nota}</p>}
        </div>
        {accao}
      </div>
      {children}
    </section>
  );
}

function Convite({ regra, amigos }) {
  const { toast } = useToast();
  const [codigo, setCodigo] = useState('');
  useEffect(() => { let vivo = true; meuConvite().then((c) => { if (vivo) setCodigo(c || ''); }).catch(() => {}); return () => { vivo = false; }; }, []);
  if (!codigo) return null;
  const url = enderecoDoConvite(codigo);
  const boas = Number(regra.valor_amigo) > 0 ? ` Com o meu convite começas com um vale de ${kwanzas(regra.valor_amigo)}.` : '';
  const contas = [amigos?.vieram ? `${amigos.vieram} ${amigos.vieram === 1 ? 'amigo entrou' : 'amigos entraram'}` : '', amigos?.compraram ? `${amigos.compraram} já ${amigos.compraram === 1 ? 'comprou' : 'compraram'}` : ''].filter(Boolean).join(', ');
  return (
    <Parte id="convite" Icone={Users} titulo="Trazer um amigo" nota={`${frasesDasRegras({ amigo: regra })[0].texto}${contas ? ` Até agora: ${contas}.` : ''}`}>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" className="font-mono" onClick={async () => { if (await copyText(url)) toast({ title: 'Ligação do convite copiada' }); }}>{codigo} · copiar</Button>
        <BotoesDasRedes texto={`Compro os meus livros na Livraria Adventista.${boas}`} url={url} />
      </div>
    </Parte>
  );
}

const MENSAGENS = [
  { id: 'relacao', nome: 'Lembretes e novidades', nota: 'O carrinho que ficou guardado, a opinião de um livro, o que chegou. No máximo uma por semana.' },
  { id: 'email', nome: 'Por email', nota: 'Além do aviso na conta e no telemóvel.' },
  { id: 'whatsapp', nome: 'Por WhatsApp', nota: 'Para o telefone da sua conta. Responda SAIR quando quiser parar.' },
  { id: 'sms', nome: 'Por SMS', nota: 'Para o telefone da sua conta.' },
];

/** «Cliente da casa», na conta: o que a livraria faz por quem volta. Ver docs/CLIENTE-DA-CASA.md. */
export default function CasaDoCliente() {
  const { casa, aFazer, fazer } = useCasa();
  const [editar, setEditar] = useState(null);
  const [aProcurar, setAProcurar] = useState(false);
  if (casa === undefined) return <div className="flex justify-center rounded-xl border bg-card py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" aria-label="A carregar" /></div>;
  if (!casa) return <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">Este serviço está a ser preparado. Volte daqui a pouco.</p>;
  const regras = frasesDasRegras(casa.regras).filter((r) => r.id !== 'amigo');
  const { compras } = casa.regras;
  const faltam = compras ? compras.cada - (casa.compras % compras.cada) : 0;
  return (
    <div className="divide-y divide-border rounded-xl border bg-card">
      {(casa.vales.length > 0 || regras.length > 0) && (
        <Parte id="vales" Icone={Gift} titulo="Os seus vales" nota={casa.vales.length ? 'Escolha «Usar o vale» no carrinho: o desconto entra logo no total.' : ''}>
          {casa.vales.length > 0 && (
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {casa.vales.map((v) => (
                <li key={v.id} className="rounded-lg border border-dashed border-primary/40 bg-primary/5 p-3.5">
                  <p className="text-xl font-bold tabular-nums text-primary">{kwanzas(v.valor)}</p>
                  {v.motivo && <p className="mt-0.5 text-sm">{v.motivo}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">Até {diaPorExtenso(v.valido_ate)}{Number(v.minimo) > 0 ? `, em compras a partir de ${kwanzas(v.minimo)}` : ''}</p>
                </li>
              ))}
            </ul>
          )}
          {regras.map((r) => <p key={r.id} className="mt-3 text-sm text-muted-foreground"><span className="font-medium text-foreground">{r.titulo}.</span> {r.texto}{r.id === 'compras' ? ` ${faltam === 1 ? 'Falta-lhe 1 compra.' : `Faltam-lhe ${faltam} compras.`}` : ''}</p>)}
        </Parte>
      )}
      {casa.regras.amigo && <Convite regra={casa.regras.amigo} amigos={casa.amigos} />}

      <Parte id="continuas" Icone={CalendarClock} titulo="Receber sempre" nota="A lição, as revistas, os livros do grupo: lembramos na altura certa, com o carrinho pronto. Só encomenda se quiser.">
        {casa.continuas.length ? (
          <ul className="mt-2 divide-y divide-border">
            {casa.continuas.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <Link to={`/product/${c.livro}`} className="line-clamp-2 text-sm font-medium hover:text-primary">{c.titulo}</Link>
                  <p className="text-xs text-muted-foreground">{c.quantidade} {c.quantidade === 1 ? 'exemplar' : 'exemplares'} · {nomeDoPeriodo(c.meses).toLowerCase()} · a {diaPorExtenso(c.proxima)}</p>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={() => setEditar(c)}>Mudar</Button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm">Na página de um livro, carregue em «Receber sempre». <Link to="/shop" className="font-medium text-primary hover:underline">Ir à loja</Link></p>}
      </Parte>

      <Parte id="seguidos" Icone={UserPlus} titulo="Autores e temas que segue" nota="Avisamos quando chegar um livro novo.">
        {casa.seguidos.length ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {casa.seguidos.map((s) => (
              <li key={`${s.tipo}:${s.valor}`} className="inline-flex items-center gap-1 rounded-full border border-border bg-background pl-3 text-sm">
                <Link to={`/shop?search=${encodeURIComponent(s.valor)}`} className="py-1.5 hover:text-primary">{s.valor}</Link>
                <button type="button" disabled={aFazer} onClick={() => fazer(() => seguir(s.tipo, s.valor, false))} aria-label={`Deixar de seguir ${s.valor}`} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:text-destructive"><X className="h-3.5 w-3.5" aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm">Na página de um livro, carregue em «Seguir» junto ao autor.</p>}
      </Parte>

      <Parte
        id="procurados" Icone={Search} titulo="Livros que procura" nota="O que não encontra na loja: a equipa procura por si."
        accao={!aProcurar && <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => setAProcurar(true)}>Pedir um livro</Button>}
      >
        {aProcurar && <ProcurarPorSi className="mt-3" titulo="Que livro procura?" texto="Quanto mais nos disser, mais depressa o encontramos." />}
        {casa.procurados.length > 0 && (
          <ul className="mt-2 divide-y divide-border">
            {casa.procurados.map((p) => (
              <li key={p.id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{p.titulo}{p.autor ? <span className="font-normal text-muted-foreground">, {p.autor}</span> : ''}</p>
                  <p className="text-sm text-muted-foreground">{p.estado === 'procura' ? `Estamos a procurar, desde ${diaPorExtenso(p.criado)}.` : p.resposta}</p>
                  {p.livro && <Link to={`/product/${p.livro}`} className="text-sm font-medium text-primary hover:underline">Ver o livro</Link>}
                </div>
                <Button type="button" size="sm" variant="ghost" disabled={aFazer} onClick={() => fazer(() => retirarProcura(p.id))}>Retirar</Button>
              </li>
            ))}
          </ul>
        )}
      </Parte>

      <Parte id="mensagens" Icone={Bell} titulo="Como falamos consigo" nota="Os avisos que pediu e os das suas encomendas chegam sempre à conta.">
        <ul className="mt-2 divide-y divide-border">
          {MENSAGENS.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-4 py-3">
              <Label htmlFor={`mensagens-${m.id}`} className="min-w-0 cursor-pointer font-normal">
                <span className="block text-sm font-medium">{m.nome}</span>
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{m.nota}</span>
              </Label>
              <Switch id={`mensagens-${m.id}`} checked={!!casa.preferencias[m.id]} disabled={aFazer} onCheckedChange={(v) => fazer(() => gravarPreferencias({ ...casa.preferencias, [m.id]: v }))} />
            </li>
          ))}
        </ul>
      </Parte>
      {editar && <ContinuaDialog aberto onFechar={() => setEditar(null)} livro={{ id: editar.livro, title: editar.titulo }} variante={editar.variante ?? null} actual={editar} fazer={fazer} aFazer={aFazer} />}
    </div>
  );
}
