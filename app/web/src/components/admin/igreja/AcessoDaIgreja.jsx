import React, { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, Loader2, MessageCircle, UserMinus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import {
  PAPEIS_NA_IGREJA, acessoDaIgreja, anularLink, gerarLinkDeAcesso, linkDeAcesso, retirarAcesso, whatsappCom,
} from '@/lib/igrejaApi';
import { Pill } from './registryUi';

const ESTADOS_DO_LINK = {
  por_usar: { tone: 'amber', label: 'Por usar' },
  usado: { tone: 'green', label: 'Usado' },
  expirado: { tone: 'muted', label: 'Expirado' },
  anulado: { tone: 'muted', label: 'Anulado' },
};
const quando = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-AO', { day: 'numeric', month: 'short' }) : '');

/**
 * Quem cuida de uma igreja (na ficha da igreja, para a equipa do Registo da Igreja ou da Colportagem): a lista, o link de
 * acesso para quem vai cuidar dela (uso único, 7 dias; o token só se mostra agora) e retirar o acesso.
 */
export default function AcessoDaIgreja({ church }) {
  const { toast } = useToast();
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [papel, setPapel] = useState('responsavel');
  const [nota, setNota] = useState('');
  const [novo, setNovo] = useState(null); // { link, nota }
  const [busy, setBusy] = useState('');

  const carregar = useCallback(async () => {
    try {
      setDados(await acessoDaIgreja(church.id));
      setErro('');
    } catch (e) {
      setErro(e.message);
    }
  }, [church.id]);
  useEffect(() => { carregar(); }, [carregar]);

  const correr = async (chave, fn, ok) => {
    setBusy(chave);
    try {
      const r = await fn();
      if (ok) toast({ title: ok });
      await carregar();
      return r;
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível', description: e.message });
      return null;
    } finally {
      setBusy('');
    }
  };
  const gerar = async () => {
    const r = await correr('gerar', () => gerarLinkDeAcesso(church.id, papel, nota), null);
    if (r?.token) {
      setNovo({ link: linkDeAcesso(r.token), nota });
      setNota('');
    }
  };
  const copiar = async (texto) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast({ title: 'Link copiado.' });
    } catch {
      toast({ title: 'Copie o link à mão', description: texto });
    }
  };

  if (erro && !dados) return null; // sem permissão para dar acesso: a ficha mostra o resto
  const activos = (dados?.caretakers || []).filter((t) => t.active);
  const porUsar = (dados?.invites || []).filter((i) => i.state === 'por_usar');
  const mensagem = (link) => `Olá! Este é o link para cuidar da ${church.name} no site da Livraria Adventista: ${link}\nServe uma vez e vale 7 dias. Entre ou crie a sua conta e aceite.`;

  return (
    <section aria-labelledby="quem-cuida" className="space-y-3 rounded-lg border border-border p-3">
      <div>
        <h3 id="quem-cuida" className="font-semibold">Quem cuida desta igreja</h3>
        <p className="text-sm text-muted-foreground">
          No espaço da igreja (/igreja), confirma as candidaturas, acompanha os colportores e mantém os contactos. Não é da equipa: aprovar
          continua a ser da Livraria.
        </p>
      </div>
      {!dados ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />A carregar…</p>
      ) : (
        <>
          {activos.length ? (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {activos.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{t.name}</span>
                    <span className="text-muted-foreground"> · {PAPEIS_NA_IGREJA[t.role] || t.role} · desde {quando(t.granted_at)}</span>
                  </span>
                  <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => correr(`r-${t.id}`, () => retirarAcesso(t.id), 'Acesso retirado.')}>
                    <UserMinus className="mr-1.5 h-4 w-4" />Retirar
                  </Button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Ninguém cuida desta igreja ainda.</p>}

          <div className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-end">
            <div className="space-y-1">
              <Label htmlFor={`papel-${church.id}`} className="text-xs">Papel</Label>
              <select id={`papel-${church.id}`} value={papel} onChange={(e) => setPapel(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                {Object.entries(PAPEIS_NA_IGREJA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`nota-${church.id}`} className="text-xs">Para quem (opcional)</Label>
              <Input id={`nota-${church.id}`} value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder="Pr. João, ancião da igreja" />
            </div>
            <Button size="sm" disabled={!!busy} onClick={gerar}>
              {busy === 'gerar' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <KeyRound className="mr-1.5 h-4 w-4" />}Gerar link de acesso
            </Button>
          </div>

          {novo && (
            <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
              <p className="text-sm font-medium">Link de acesso{novo.nota ? ` para ${novo.nota}` : ''}: só se mostra agora. Serve uma vez e vale 7 dias.</p>
              <Input readOnly value={novo.link} onFocus={(e) => e.target.select()} className="font-mono text-xs" aria-label="Link de acesso" />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => copiar(novo.link)}><Copy className="mr-1.5 h-4 w-4" />Copiar</Button>
                <Button size="sm" asChild>
                  <a href={whatsappCom(mensagem(novo.link))} target="_blank" rel="noreferrer"><MessageCircle className="mr-1.5 h-4 w-4" />Mandar por WhatsApp</a>
                </Button>
              </div>
            </div>
          )}

          {(dados.invites || []).length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">Links gerados nos últimos 90 dias ({dados.invites.length})</summary>
              <ul className="mt-2 space-y-1">
                {dados.invites.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-2">
                    <Pill tone={ESTADOS_DO_LINK[i.state]?.tone}>{ESTADOS_DO_LINK[i.state]?.label || i.state}</Pill>
                    <span>{PAPEIS_NA_IGREJA[i.role] || i.role}{i.note ? ` · ${i.note}` : ''} · {quando(i.created_at)}</span>
                    {i.state === 'por_usar' && (
                      <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => correr(`a-${i.id}`, () => anularLink(i.id), 'Link anulado.')}>Anular</Button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {porUsar.length > 0 && !novo && <p className="text-xs text-muted-foreground">{porUsar.length} link(s) por usar.</p>}
        </>
      )}
    </section>
  );
}
