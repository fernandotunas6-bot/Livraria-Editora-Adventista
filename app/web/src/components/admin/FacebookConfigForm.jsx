// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { Copy, Loader2, RefreshCw } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { ENDERECO_DA_API, ligarPagina } from '@/lib/casaPainel';
import { copyText } from '@/lib/nativeShare';

export const ENDERECO_DO_WEBHOOK = `${ENDERECO_DA_API}/webhooks/meta`;

/** Um código difícil de adivinhar, feito no navegador: é o que a Meta repete para provar que o endereço é da livraria. */
function codigoNovo() {
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** O que a Meta precisa para mandar mensagens e comentários para cá: o endereço, o código e a chave secreta da aplicação. */
export function LigacaoDaMeta({ id, valor, onMudar, campos, texto }) {
  const { toast } = useToast();
  const copiar = async (v, nome) => { if (await copyText(v)) toast({ title: `${nome} copiado` }); };
  return (
    <fieldset className="space-y-3 rounded-lg border bg-background p-3">
      <legend className="px-1 text-xs font-semibold">Receber da Meta</legend>
      <p className="text-xs text-muted-foreground">{texto} Na aplicação da Meta, em Webhooks, use este endereço e este código, e subscreva <span className="font-mono">{campos}</span>.</p>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-webhook`} className="text-xs">Endereço (Callback URL)</Label>
        <div className="flex gap-2"><Input id={`${id}-webhook`} readOnly value={ENDERECO_DO_WEBHOOK} className="font-mono text-xs" /><Button type="button" size="icon" variant="outline" className="shrink-0" onClick={() => copiar(ENDERECO_DO_WEBHOOK, 'Endereço')} aria-label="Copiar o endereço"><Copy className="h-4 w-4" /></Button></div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-codigo`} className="text-xs">Código de verificação (Verify token)</Label>
        <div className="flex gap-2">
          <Input id={`${id}-codigo`} value={valor.verify_token} minLength={12} onChange={(e) => onMudar({ ...valor, verify_token: e.target.value })} placeholder="Pelo menos 12 letras ou números" className="font-mono text-xs" autoComplete="off" />
          <Button type="button" size="icon" variant="outline" className="shrink-0" onClick={() => onMudar({ ...valor, verify_token: codigoNovo() })} aria-label="Criar um código"><RefreshCw className="h-4 w-4" /></Button>
          <Button type="button" size="icon" variant="outline" className="shrink-0" disabled={!valor.verify_token} onClick={() => copiar(valor.verify_token, 'Código')} aria-label="Copiar o código"><Copy className="h-4 w-4" /></Button>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-segredo`} className="text-xs">Chave secreta da aplicação (App secret)</Label>
        <Input id={`${id}-segredo`} type="password" value={valor.app_secret} onChange={(e) => onMudar({ ...valor, app_secret: e.target.value })} className="font-mono text-xs" autoComplete="off" />
        <p className="text-[11px] text-muted-foreground">Confere que cada mensagem vem mesmo da Meta. Sem ela, nada entra.</p>
      </div>
    </fieldset>
  );
}

const lido = (cfg) => ({ page_id: cfg?.page_id || '', page_access_token: cfg?.page_access_token || '', app_secret: cfg?.app_secret || '', verify_token: cfg?.verify_token || '' });

/** Integrações → Página do Facebook (docs/REDES-SOCIAIS.md). */
export default function FacebookConfigForm({ app, onSave }) {
  const { toast } = useToast();
  const [f, setF] = useState(() => lido(app.config));
  const [aLigar, setALigar] = useState(false);
  useEffect(() => setF(lido(app.config)), [app.id, app.config]);
  const limpo = () => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()]));
  const ligar = async () => {
    setALigar(true);
    try {
      await onSave(app, limpo());
      const r = await ligarPagina();
      toast(r.avisos ? { title: `Ligado à Página ${r.nome}`, description: 'Os comentários e as mensagens chegam a Clientes → Redes sociais.' }
        : { variant: 'destructive', title: `A Página ${r.nome} responde, mas ainda não manda avisos`, description: r.erro });
    } catch (e) {
      toast({ variant: 'destructive', title: 'Não foi possível ligar', description: e.message });
    } finally { setALigar(false); }
  };
  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-3 text-sm">
      <p className="text-xs text-muted-foreground">
        Em <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer" className="text-primary underline">Meta for Developers</a>, numa aplicação do tipo «Business», com a Página da livraria.
        As permissões e os passos estão no guia docs/REDES-SOCIAIS.md.
      </p>
      <div className="space-y-1.5"><Label htmlFor="fb-pagina" className="text-xs">Identificador da Página (Page ID)</Label><Input id="fb-pagina" inputMode="numeric" value={f.page_id} onChange={(e) => setF({ ...f, page_id: e.target.value })} className="font-mono text-xs" /></div>
      <div className="space-y-1.5"><Label htmlFor="fb-chave" className="text-xs">Chave de acesso da Página (Page access token)</Label><Input id="fb-chave" type="password" value={f.page_access_token} onChange={(e) => setF({ ...f, page_access_token: e.target.value })} className="font-mono text-xs" autoComplete="off" /></div>
      <LigacaoDaMeta id="fb" valor={f} onMudar={setF} campos="feed e messages" texto="Para os comentários e as mensagens do Messenger chegarem ao painel." />
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={() => onSave(app, limpo())}>Guardar</Button>
        <Button type="button" size="sm" disabled={aLigar || !f.page_id.trim() || !f.page_access_token.trim()} onClick={ligar}>{aLigar && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Guardar e ligar a Página</Button>
      </div>
    </div>
  );
}
