// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, ExternalLink, Loader2 } from '@/icones';
import pb from '@/lib/dataClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { testEmailApi } from '@/lib/messaging';

const BLOQUEIO = 'livraria:brevo-bloqueio-desligado';
const REMETENTE = 'loja@livrariaadventista.ao';
const lerFeito = () => { try { return localStorage.getItem(BLOQUEIO) === '1'; } catch { return false; } };

const Ligacao = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-2 sm:min-h-9">
    {children} <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
  </a>
);

/** Um passo: feito, diz-se numa linha; por fazer, mostra o que é preciso. Só o primeiro por fazer vem aberto. */
function Passo({ n, titulo, feito, resumo, aberto, children }) {
  return (
    <li className="flex gap-3 py-4 first:pt-0 last:pb-0" data-passo={n} data-feito={feito ? '' : undefined}>
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${feito ? 'bg-emerald-600 text-white' : aberto ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}
        aria-hidden="true"
      >
        {feito ? <Check className="h-4 w-4" /> : n}
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="pt-0.5">
          <p className={`text-sm font-semibold ${feito || aberto ? '' : 'text-muted-foreground'}`}>{titulo}{feito && <span className="sr-only"> (feito)</span>}</p>
          {feito && resumo && <p className="text-xs text-muted-foreground">{resumo}</p>}
        </div>
        {aberto && children}
      </div>
    </li>
  );
}

/** Um valor para copiar para o DNS, com o nome do campo do Cloudflare onde se cola. */
function ParaCopiar({ rotulo, valor }) {
  const { toast } = useToast();
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(valor);
      toast({ title: 'Copiado' });
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível copiar', description: 'Seleccione o texto e copie à mão.' });
    }
  };
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-muted-foreground">{rotulo}</p>
        <p className="break-all font-mono text-xs">{valor}</p>
      </div>
      <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 sm:h-8 sm:w-8" onClick={copiar} aria-label={`Copiar: ${rotulo}`}>
        <Copy className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

/**
 * Ligar o email da loja, passo a passo: a chave da Brevo, o domínio, um teste e o interruptor. Cada passo é confirmado pelo
 * servidor junto da Brevo e do DNS (POST /admin/email/brevo, supabase/functions/app/brevoSetup.ts): quem volta no dia
 * seguinte vê onde ficou. A chave escreve-se aqui e fica nos segredos da base de dados; nunca volta ao navegador.
 *
 * `gravar(campos)` grava só estes campos das configurações e acerta o formulário de quem o usa.
 */
export default function LigarEmail({ remetente = '', nome = '', gravar }) {
  const { toast } = useToast();
  const [estado, setEstado] = useState(null);
  const [falhou, setFalhou] = useState('');
  const [ocupado, setOcupado] = useState('ver');
  const [chave, setChave] = useState('');
  const [trocar, setTrocar] = useState(false);
  const [de, setDe] = useState(remetente || REMETENTE);
  const [bloqueio, setBloqueio] = useState(lerFeito);
  const [para, setPara] = useState('');
  const [testado, setTestado] = useState('');
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const perguntar = useCallback(async (accao = 'ver') => {
    setOcupado(accao);
    setFalhou('');
    try {
      const r = await pb.send('/admin/email/brevo', { method: 'POST', body: { accao } });
      if (vivo.current) setEstado(r);
      return r;
    } catch (err) {
      if (vivo.current) setFalhou(err?.message || 'Não foi possível ver o estado do email.');
      return null;
    } finally {
      if (vivo.current) setOcupado('');
    }
  }, []);
  useEffect(() => { perguntar(); }, [perguntar]);

  const fazer = async (qual, accao) => {
    if (ocupado) return;
    setOcupado(qual);
    try {
      await accao();
    } catch (err) {
      toast({ variant: 'destructive', title: 'Não ficou feito', description: err?.message || 'Tente outra vez.' });
    } finally {
      if (vivo.current) setOcupado('');
    }
  };
  const guardarChave = () => fazer('chave', async () => {
    const valor = chave.trim();
    if (!valor.startsWith('xkeysib-')) throw new Error('A chave da API começa por xkeysib-. A que começa por xsmtpsib- é a do SMTP e não serve aqui.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(de.trim())) throw new Error('Escreva o email de onde a loja envia.');
    await gravar({ email_provider: 'brevo', brevo_api_key: valor, smtp_from_email: de.trim(), ...(nome ? {} : { smtp_from_name: 'Livraria Adventista' }) });
    setChave('');
    setTrocar(false);
    await perguntar();
  });
  const testar = () => fazer('teste', async () => {
    const r = await testEmailApi(para.trim());
    setTestado(para.trim());
    toast({ title: 'Teste enviado', description: r.message });
  });
  const ligar = (ligado) => fazer('ligar', async () => {
    await gravar({ order_email_enabled: ligado });
    setEstado((e) => ({ ...e, ligado }));
    toast({ title: ligado ? 'Email da loja ligado' : 'Email da loja desligado' });
  });
  // Enter dentro de um destes campos gravava o formulário das configurações, que está à volta.
  const aoEnter = (accao) => (e) => { if (e.key === 'Enter') { e.preventDefault(); accao(); } };

  if (!estado) {
    return (
      <div className="rounded-xl border p-4 text-sm" role="status">
        {falhou
          ? <p className="flex flex-wrap items-center gap-2 text-destructive">{falhou} <Button type="button" size="sm" variant="outline" onClick={() => perguntar()}>Tentar outra vez</Button></p>
          : <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> A ver o estado do email…</p>}
      </div>
    );
  }

  const comConta = !!estado.conta && !trocar;
  const comTeste = !!testado || estado.ligado;
  const feitos = [comConta, bloqueio, !!estado.autenticado, comTeste, estado.ligado && estado.fornecedor === 'brevo'];
  const agora = feitos.indexOf(false);
  const tudo = agora === -1;
  const faltam = (estado.registos || []).filter((r) => !r.ok);
  const doDominio = estado.dominio || 'livrariaadventista.ao';

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-label="Ligar o email da loja">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-md text-sm text-muted-foreground">
          {tudo ? 'O email da loja está a funcionar.' : 'Com o email ligado, os clientes recebem a confirmação, cada passo da encomenda e o recibo.'}
        </p>
        <Button type="button" size="sm" variant="ghost" onClick={() => perguntar()} disabled={!!ocupado}>
          {ocupado === 'ver' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Actualizar
        </Button>
      </div>
      {(estado.problema || falhou) && (
        <p className="flex gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> <span>{estado.problema || falhou}</span>
        </p>
      )}

      <ol className="divide-y divide-border">
        <Passo
          n={1} titulo="A conta e a chave da Brevo" feito={comConta} aberto={agora === 0}
          resumo={estado.conta && `${estado.conta.email}${estado.conta.credits !== null ? ` · ${estado.conta.credits} emails ${estado.conta.free ? 'por dia, grátis' : 'disponíveis'}` : ''} · envia de ${estado.remetente || '—'}`}
        >
          <p className="text-sm text-muted-foreground">Crie a conta com o email da loja (é grátis) e depois uma chave da API. Copie-a para aqui: só aparece uma vez.</p>
          <div className="flex flex-wrap gap-x-5">
            <Ligacao href="https://www.brevo.com">Criar a conta</Ligacao>
            <Ligacao href="https://app.brevo.com/settings/keys/api">Criar a chave da API</Ligacao>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ligar-email-chave">Chave da API</Label>
            <Input id="ligar-email-chave" type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)} onKeyDown={aoEnter(guardarChave)} placeholder="xkeysib-…" className="font-mono text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ligar-email-de">Email de onde a loja envia</Label>
            <Input id="ligar-email-de" type="email" autoComplete="off" value={de} onChange={(e) => setDe(e.target.value)} onKeyDown={aoEnter(guardarChave)} placeholder={REMETENTE} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={guardarChave} disabled={!!ocupado || !chave.trim()}>
              {ocupado === 'chave' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Guardar e verificar
            </Button>
            {trocar && <Button type="button" variant="ghost" onClick={() => { setTrocar(false); setChave(''); }}>Cancelar</Button>}
          </div>
        </Passo>

        <Passo n={2} titulo="Deixar o site usar a chave" feito={bloqueio} aberto={agora === 1} resumo="Bloqueio por endereço desligado na Brevo.">
          <p className="text-sm text-muted-foreground">
            Ao fim de 30 dias, a Brevo começa a recusar pedidos de endereços novos, e os do nosso servidor mudam: o email parava sem aviso. Na página que se abre, na linha
            {' '}<strong className="text-foreground">API keys</strong>, carregue em <strong className="text-foreground">Deactivate blocking</strong>.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Ligacao href="https://app.brevo.com/security/authorised_ips">Abrir essa página</Ligacao>
            <Button type="button" variant="outline" onClick={() => { setBloqueio(true); try { localStorage.setItem(BLOQUEIO, '1'); } catch { /* fica só nesta visita */ } }}>Já desliguei</Button>
          </div>
        </Passo>

        <Passo n={3} titulo={`Autorizar ${doDominio}`} feito={!!estado.autenticado} aberto={agora === 2} resumo="Os registos DNS estão certos.">
          <p className="text-sm text-muted-foreground">
            É o que diz ao Gmail que estes emails são mesmo da loja. {estado.registado ? 'No Cloudflare, crie cada registo que falta: Add record, tipo TXT, cole o nome e o conteúdo, Save.' : 'A Brevo dá os registos, e criam-se no Cloudflare.'}
          </p>
          {!estado.registado ? (
            <Button type="button" onClick={() => perguntar('dominio')} disabled={!!ocupado}>
              {ocupado === 'dominio' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Pedir os registos
            </Button>
          ) : (
            <>
              <ul className="space-y-2">
                {estado.registos.map((r) => (
                  <li key={r.id} className="space-y-2 rounded-lg border p-3" data-registo={r.id}>
                    <p className={`flex items-center gap-1.5 text-xs font-semibold ${r.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-foreground'}`}>
                      {r.ok ? <><Check className="h-3.5 w-3.5" aria-hidden="true" /> Encontrado: {r.type} {r.name}</> : `Falta criar · ${r.type}`}
                    </p>
                    {!r.ok && <ParaCopiar rotulo="Nome (Name)" valor={r.name} />}
                    {!r.ok && <ParaCopiar rotulo="Conteúdo (Content)" valor={r.value} />}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <Ligacao href="https://dash.cloudflare.com/?to=/:account/:zone/dns/records">Abrir o DNS no Cloudflare</Ligacao>
                <Button type="button" onClick={async () => { const r = await perguntar('verificar'); if (r && !r.autenticado && !r.problema) toast({ title: 'Ainda não estão todos', description: 'Os registos novos podem demorar alguns minutos a aparecer.' }); }} disabled={!!ocupado}>
                  {ocupado === 'verificar' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Já os criei: verificar
                </Button>
              </div>
              {faltam.length === 0 && <p className="text-xs text-muted-foreground">Os registos estão todos certos: carregue em «verificar» para a Brevo concluir.</p>}
            </>
          )}
        </Passo>

        <Passo n={4} titulo="Enviar um teste" feito={comTeste} aberto={agora === 3} resumo={testado && `Enviado para ${testado}. Confirme que chegou, e que não foi para o spam.`}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="ligar-email-para">Para que email?</Label>
              <Input id="ligar-email-para" type="email" inputMode="email" autoComplete="email" value={para} onChange={(e) => setPara(e.target.value)} onKeyDown={aoEnter(testar)} placeholder="o-seu@gmail.com" />
            </div>
            <Button type="button" onClick={testar} disabled={!!ocupado || !para.includes('@')}>
              {ocupado === 'teste' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Enviar teste
            </Button>
          </div>
        </Passo>

        <Passo n={5} titulo="Ligar os emails da loja" feito={feitos[4]} aberto={agora === 4} resumo="As encomendas novas já avisam por email.">
          <p className="text-sm text-muted-foreground">A partir daqui, cada encomenda avisa o cliente por email.</p>
          <Button type="button" onClick={() => ligar(true)} disabled={!!ocupado}>
            {ocupado === 'ligar' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Ligar
          </Button>
        </Passo>
      </ol>

      {estado.correio && (!estado.correio.receives || estado.correio.warnings.length > 0) && (
        <div className="space-y-1.5 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200" data-correio>
          {!estado.correio.receives && (
            <p><strong>Ninguém recebe as respostas dos clientes.</strong> O correio enviado para {estado.contacto || `contacto@${doDominio}`} perde-se. No Cloudflare, abra Email → Email Routing, crie o endereço e encaminhe-o para o seu Gmail.</p>
          )}
          {estado.correio.warnings.map((a) => <p key={a}>{a}</p>)}
        </div>
      )}
      {estado.conta && (
        <div className="flex flex-wrap gap-x-5 border-t border-border pt-3 text-xs">
          {!trocar && <button type="button" className="min-h-11 font-medium text-primary hover:underline sm:min-h-0" onClick={() => setTrocar(true)}>Trocar a chave</button>}
          {estado.ligado && <button type="button" className="min-h-11 font-medium text-destructive hover:underline sm:min-h-0" onClick={() => ligar(false)}>Desligar os emails</button>}
        </div>
      )}
    </section>
  );
}
