import React, { useCallback, useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, Church, Copy, Loader2, MessageCircle, Phone, Share2, UserCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import Header from '@/components/Header.jsx';
import Footer from '@/components/Footer.jsx';
import ShoppingCart from '@/components/ShoppingCart.jsx';
import { Pill } from '@/components/admin/igreja/registryUi';
import { pageTitle } from '@/lib/brand';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { displayAngolaPhone } from '@/lib/angolaPhone';
import { CATEGORIES, STATUSES, kz } from '@/lib/colporteurCommission';
import { esquecerMinhasIgrejas } from '@/hooks/useMinhasIgrejas';
import {
  PAPEIS_NA_IGREJA, aceitarConvite, confirmarCandidatura, espacoDaIgreja, espreitarConvite, guardarContactos,
  linkDeCandidatura, minhasIgrejas, whatsappCom,
} from '@/lib/igrejaApi';

const data = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-AO', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const waDoTelefone = (phone) => {
  const d = String(phone || '').replace(/\D/g, '');
  return /^9\d{8}$/.test(d) ? `https://wa.me/244${d}` : '';
};

/** O que quem cuida de uma igreja pode fazer (o mesmo texto no convite e no espaço vazio). */
const O_QUE_FAZ = [
  'Partilhar o link de candidatura da igreja com quem quer ser colportor.',
  'Confirmar à Livraria as candidaturas da igreja (a aprovação continua a ser da Livraria).',
  'Acompanhar os colportores da igreja: as horas, as vendas e as entregas do ano.',
  'Manter em dia os contactos da igreja.',
];

/**
 * O espaço de cada igreja (/igreja), para quem cuida dela: o pastor, o ancião ou o secretário, com uma conta normal
 * (pedido do dono a 1/12). Com ?convite=… é o link de acesso que a Livraria mandou: diz de que igreja é, mesmo sem
 * conta, e com a conta aceita-se. As regras estão na base de dados (20261201140000).
 */
export default function ChurchSpacePage() {
  const { ready, isAuthed, user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const convite = params.get('convite') || '';
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [espreita, setEspreita] = useState(null);
  const [igrejas, setIgrejas] = useState(undefined);
  const [escolhida, setEscolhida] = useState('');
  const [erro, setErro] = useState('');
  const [aAceitar, setAAceitar] = useState(false);
  const [volta, setVolta] = useState(0);

  useEffect(() => {
    if (!convite) {
      setEspreita(null);
      return undefined;
    }
    let vivo = true;
    espreitarConvite(convite).then((p) => { if (vivo) setEspreita(p); }).catch((e) => { if (vivo) setEspreita({ valid: false, reason: e.message }); });
    return () => { vivo = false; };
  }, [convite]);

  useEffect(() => {
    if (!ready || !isAuthed) return undefined;
    let vivo = true;
    minhasIgrejas()
      .then((l) => {
        if (!vivo) return;
        const lista = Array.isArray(l) ? l : [];
        setIgrejas(lista);
        setEscolhida((agora) => (lista.some((i) => i.church_id === agora) ? agora : lista[0]?.church_id || ''));
      })
      .catch((e) => { if (vivo) { setErro(e.message); setIgrejas([]); } });
    return () => { vivo = false; };
  }, [ready, isAuthed, volta]);

  const aceitar = async () => {
    setAAceitar(true);
    try {
      const r = await aceitarConvite(convite);
      esquecerMinhasIgrejas(user?.id);
      toast({ title: `Passa a cuidar da ${r?.name || 'igreja'}.` });
      setEscolhida(r?.church_id || '');
      setParams({}, { replace: true });
      setVolta((n) => n + 1);
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível aceitar', description: e.message });
    } finally {
      setAAceitar(false);
    }
  };

  const loginPath = `/login?redirect=${encodeURIComponent(`/igreja${convite ? `?convite=${encodeURIComponent(convite)}` : ''}`)}`;
  let corpo;
  if (convite) {
    corpo = (
      <div className="rounded-2xl border border-border p-6">
        {!espreita ? (
          <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />A abrir o link…</p>
        ) : !espreita.valid ? (
          <>
            <h1 className="mb-2 text-xl font-bold">Este link já não serve</h1>
            <p className="mb-4 text-muted-foreground">{espreita.reason || 'Peça outro à Livraria.'}</p>
            <Button variant="outline" asChild><Link to="/">Ir para a loja</Link></Button>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold uppercase tracking-wider text-primary">Link de acesso · {PAPEIS_NA_IGREJA[espreita.role] || 'Responsável'}</p>
            <h1 className="mt-1 text-2xl font-bold">Cuidar da {espreita.church}</h1>
            {espreita.district && <p className="text-muted-foreground">{espreita.district}{espreita.cn ? ` · nº ${espreita.cn}` : ''}</p>}
            <ul className="my-4 list-disc space-y-1 pl-5 text-sm">{O_QUE_FAZ.map((t) => <li key={t}>{t}</li>)}</ul>
            {isAuthed ? (
              <Button onClick={aceitar} disabled={aAceitar}>
                {aAceitar ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserCheck className="mr-2 h-4 w-4" />}Aceitar e cuidar desta igreja
              </Button>
            ) : (
              <>
                <p className="mb-3 text-sm text-muted-foreground">Entre na sua conta, ou crie uma (também com o Google), para aceitar.</p>
                <Button onClick={() => navigate(loginPath)}>Entrar ou criar conta</Button>
              </>
            )}
          </>
        )}
      </div>
    );
  } else if (!ready || (isAuthed && igrejas === undefined)) {
    corpo = <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  } else if (!isAuthed) {
    corpo = (
      <div className="rounded-2xl border border-border p-6">
        <h1 className="mb-2 text-xl font-bold">O espaço da igreja</h1>
        <p className="mb-4 text-muted-foreground">Entre na conta que cuida da sua igreja.</p>
        <Button onClick={() => navigate(loginPath)}>Entrar</Button>
      </div>
    );
  } else if (!igrejas.length) {
    corpo = (
      <div className="rounded-2xl border border-border p-6">
        <h1 className="mb-2 text-xl font-bold">Esta conta não cuida de nenhuma igreja</h1>
        {erro && <p className="mb-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{erro}</p>}
        <p className="mb-3 text-muted-foreground">O pastor, o ancião ou o secretário de uma igreja pede à Livraria o link de acesso da igreja. Com ele, pode:</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">{O_QUE_FAZ.map((t) => <li key={t}>{t}</li>)}</ul>
      </div>
    );
  } else {
    corpo = (
      <div className="space-y-4">
        {igrejas.length > 1 && (
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="As suas igrejas">
            {igrejas.map((i) => (
              <Button key={i.church_id} size="sm" variant={i.church_id === escolhida ? 'default' : 'outline'} onClick={() => setEscolhida(i.church_id)}>
                {i.name}
              </Button>
            ))}
          </div>
        )}
        {escolhida && <EspacoDaIgreja key={escolhida} churchId={escolhida} papel={igrejas.find((i) => i.church_id === escolhida)?.role} />}
      </div>
    );
  }

  return (
    <>
      <Helmet><title>{pageTitle('A minha igreja')}</title></Helmet>
      <Header pinned onCartOpen={() => setIsCartOpen(true)} />
      <ShoppingCart isCartOpen={isCartOpen} setIsCartOpen={setIsCartOpen} />
      <main className="bg-background">
        <section className="container mx-auto max-w-4xl px-4 py-8">{corpo}</section>
      </main>
      <Footer />
    </>
  );
}

/** O espaço de uma igreja: o link de candidatura, os números, as candidaturas, os colportores e os contactos. */
export function EspacoDaIgreja({ churchId, papel }) {
  const { toast } = useToast();
  const [e, setE] = useState(null);
  const [erro, setErro] = useState('');
  const carregar = useCallback(async () => {
    try {
      setE(await espacoDaIgreja(churchId));
      setErro('');
    } catch (err) {
      setErro(err.message);
    }
  }, [churchId]);
  useEffect(() => { carregar(); }, [carregar]);

  if (erro && !e) return <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{erro}</p>;
  if (!e) return <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />A carregar a igreja…</p>;
  const c = e.church || {};
  const s = e.summary || {};
  const link = linkDeCandidatura(c.cn);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: 'Link copiado.' });
    } catch {
      toast({ title: 'Copie o link à mão', description: link });
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border bg-linear-to-br from-primary/10 to-background p-6">
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Church className="h-4 w-4" />{PAPEIS_NA_IGREJA[papel] || 'Responsável'}</p>
        <h1 className="text-2xl font-bold">{c.name}</h1>
        <p className="text-muted-foreground">{[c.cn ? `nº ${c.cn}` : '', c.district, c.field].filter(Boolean).join(' · ')}</p>
      </div>

      <section className="rounded-2xl border border-border p-5" aria-labelledby="link-da-igreja">
        <h2 id="link-da-igreja" className="mb-1 flex items-center gap-2 font-semibold"><Share2 className="h-4 w-4" />O link de candidatura da igreja</h2>
        <p className="mb-3 text-sm text-muted-foreground">Quem o abre candidata-se a colportor já com esta igreja escolhida. A candidatura chega aqui e à Livraria.</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input readOnly value={link} onFocus={(ev) => ev.target.select()} className="font-mono text-sm" aria-label="Link de candidatura" />
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={copiar}><Copy className="mr-1.5 h-4 w-4" />Copiar</Button>
            <Button type="button" asChild>
              <a href={whatsappCom(`Quer ser colportor? Candidate-se pela ${c.name}: ${link}`)} target="_blank" rel="noreferrer"><MessageCircle className="mr-1.5 h-4 w-4" />WhatsApp</a>
            </Button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[
          ['Colportores activos', String(s.active_count ?? 0)],
          ['Candidaturas', String((e.candidates || []).length)],
          ['Horas no ano', Number(s.hours || 0).toLocaleString('pt-AO')],
          ['Vendas no ano', kz(s.sales || 0)],
          ['Entregas no ano', String(s.deliveries ?? 0)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-muted/50 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{k}</p>
            <p className="text-lg font-bold tabular-nums">{v}</p>
          </div>
        ))}
      </div>

      <Candidaturas lista={e.candidates || []} onMudou={carregar} />

      <section aria-labelledby="colportores-da-igreja">
        <h2 id="colportores-da-igreja" className="mb-2 font-semibold">Os colportores da igreja</h2>
        {(s.colporteurs || []).filter((k) => !['candidatura', 'em_analise'].includes(k.status)).length ? (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {s.colporteurs.filter((k) => !['candidatura', 'em_analise'].includes(k.status)).map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="flex flex-wrap items-center gap-2">
                  {k.code && <span className="font-mono text-xs text-muted-foreground">{k.code}</span>}
                  <span className="font-medium">{k.full_name}</span>
                  <span className="text-muted-foreground">{CATEGORIES[k.category]?.label}</span>
                </span>
                <span className="flex items-center gap-2">
                  {k.phone && <a href={`tel:${k.phone}`} className="inline-flex items-center gap-1 text-primary"><Phone className="h-3.5 w-3.5" />{displayAngolaPhone(k.phone)}</a>}
                  <Pill tone={STATUSES[k.status]?.tone}>{STATUSES[k.status]?.label || k.status}</Pill>
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Ainda não há colportores aprovados nesta igreja. Partilhe o link de candidatura.</p>}
      </section>

      <Contactos churchId={churchId} igreja={c} onGuardado={(nova) => setE((x) => ({ ...x, church: { ...x.church, ...nova } }))} />
    </div>
  );
}

const RESPOSTA = { sim: { tone: 'green', label: 'Confirmada pela igreja' }, nao: { tone: 'red', label: 'A igreja não confirma' } };

/** As candidaturas da igreja: a igreja confirma (ou não), com uma nota; a Livraria decide. */
function Candidaturas({ lista, onMudou }) {
  const { toast } = useToast();
  const [notas, setNotas] = useState({});
  const [busy, setBusy] = useState('');
  const responder = async (k, resposta) => {
    setBusy(`${k.id}-${resposta}`);
    try {
      await confirmarCandidatura(k.id, resposta, notas[k.id] ?? k.church_note ?? '');
      toast({ title: resposta === 'sim' ? 'Candidatura confirmada. A Livraria decide a seguir.' : resposta === 'nao' ? 'Registado: a igreja não confirma.' : 'Resposta retirada.' });
      await onMudou();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: err.message });
    } finally {
      setBusy('');
    }
  };
  return (
    <section aria-labelledby="candidaturas-da-igreja" className="space-y-2">
      <h2 id="candidaturas-da-igreja" className="font-semibold">Candidaturas por decidir</h2>
      {!lista.length && <p className="text-sm text-muted-foreground">Nenhuma candidatura por decidir.</p>}
      {lista.map((k) => {
        const r = RESPOSTA[k.church_confirmed];
        const wa = waDoTelefone(k.phone);
        return (
          <article key={k.id} className="space-y-2 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{k.full_name}</p>
              {r ? <Pill tone={r.tone}>{r.label}</Pill> : <Pill tone="amber">Por confirmar</Pill>}
            </div>
            <p className="text-sm text-muted-foreground">
              {[CATEGORIES[k.requested_category]?.label, k.weekly_hours ? `${k.weekly_hours} h por semana` : '', k.is_student ? `estudante${k.school ? ` (${k.school})` : ''}` : '', k.created ? `recebida a ${data(k.created)}` : '']
                .filter(Boolean).join(' · ')}
            </p>
            {k.pastor && <p className="text-sm">Recomendado por <b>{k.pastor}</b></p>}
            {k.motivation && <p className="rounded-lg bg-muted/50 p-2 text-sm italic">«{k.motivation}»</p>}
            <div className="flex flex-wrap gap-3 text-sm">
              {k.phone && <a href={`tel:${k.phone}`} className="inline-flex items-center gap-1 text-primary"><Phone className="h-3.5 w-3.5" />{displayAngolaPhone(k.phone)}</a>}
              {wa && <a href={wa} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`nota-${k.id}`} className="text-xs text-muted-foreground">Nota para a Livraria (opcional)</Label>
              <Textarea id={`nota-${k.id}`} rows={2} maxLength={500} value={notas[k.id] ?? k.church_note ?? ''} onChange={(ev) => setNotas((n) => ({ ...n, [k.id]: ev.target.value }))} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={!!busy} onClick={() => responder(k, 'sim')}>
                {busy === `${k.id}-sim` ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Check className="mr-1.5 h-4 w-4" />}Confirmo
              </Button>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => responder(k, 'nao')}>
                <X className="mr-1.5 h-4 w-4" />Não confirmo
              </Button>
              {k.church_confirmed && <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => responder(k, '')}>Retirar a resposta</Button>}
            </div>
          </article>
        );
      })}
    </section>
  );
}

/** Os contactos da igreja: quem cuida dela mantém-nos em dia. */
function Contactos({ churchId, igreja, onGuardado }) {
  const { toast } = useToast();
  const [f, setF] = useState({
    phone: igreja.phone || '', email: igreja.email || '', responsible_name: igreja.responsible_name || '',
    members_count: igreja.members_count ?? '',
  });
  const [busy, setBusy] = useState(false);
  const guardar = async (ev) => {
    ev.preventDefault();
    setBusy(true);
    try {
      const nova = await guardarContactos(churchId, { ...f, latitude: igreja.latitude, longitude: igreja.longitude });
      onGuardado?.(nova || {});
      toast({ title: 'Contactos da igreja guardados.' });
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não foi possível guardar', description: err.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="contactos-da-igreja" className="rounded-2xl border border-border p-5">
      <h2 id="contactos-da-igreja" className="mb-3 font-semibold">Os contactos da igreja</h2>
      <form onSubmit={guardar} className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="ig-tel">Telefone</Label><Input id="ig-tel" inputMode="tel" value={f.phone} onChange={(ev) => setF({ ...f, phone: ev.target.value })} placeholder="923 456 789" /></div>
        <div className="space-y-1.5"><Label htmlFor="ig-email">Email</Label><Input id="ig-email" type="email" value={f.email} onChange={(ev) => setF({ ...f, email: ev.target.value })} /></div>
        <div className="space-y-1.5"><Label htmlFor="ig-resp">Responsável (ancião ou secretário)</Label><Input id="ig-resp" maxLength={120} value={f.responsible_name} onChange={(ev) => setF({ ...f, responsible_name: ev.target.value })} /></div>
        <div className="space-y-1.5"><Label htmlFor="ig-membros">Membros</Label><Input id="ig-membros" type="number" min="0" max="100000" value={f.members_count} onChange={(ev) => setF({ ...f, members_count: ev.target.value })} /></div>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar os contactos</Button>
        </div>
      </form>
    </section>
  );
}
