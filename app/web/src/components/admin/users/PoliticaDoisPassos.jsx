// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import * as React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { formatDeadline } from '@/components/StaffMfaGate';
import { accountHref } from '@/lib/siteAreas';
import { getStaffMfaStatus, mfaErrorMessage, setAdminMfaPolicy, setStaffMfaPolicy } from '@/lib/mfa';

/**
 * A frase de cima: a regra que vale hoje, numa linha. `prazoEquipa` e `prazoAdmin` já vêm escritos (formatDeadline).
 * Opcional para todos é o normal (o dono, 27/11 para a equipa e 30/11 para os administradores).
 */
export function resumoDosDoisPassos({ equipa, admin, prazoEquipa = '', prazoAdmin = '' }) {
  const ate = (prazo) => (prazo ? `; quem não a tem activa tem até ${prazo}` : '');
  if (equipa) return `Obrigatória para a equipa (gestores e administradores)${ate(prazoEquipa)}. Os clientes escolhem no seu perfil.`;
  if (admin) return `Obrigatória para os administradores${ate(prazoAdmin)}. Os gestores e os clientes escolhem no seu perfil.`;
  return 'Opcional para todos: cada pessoa activa-a ou retira-a no seu perfil, e quem a activou precisa sempre do código para entrar.';
}

/**
 * A verificação em dois passos da equipa (só administradores), num só cartão por cima da lista: a regra de hoje numa
 * frase e uma linha por interruptor, cada um com o seu prazo e no registo de segurança:
 * - a equipa toda (admin e gestor; migração 20261127150000);
 * - só os administradores (20261130111000).
 * Os dois começam opcionais (20261127150000 e 20261130130000).
 */
export default function PoliticaDoisPassos() {
  const [estado, setEstado] = useState(null);

  const carregar = useCallback(async () => {
    try {
      setEstado(await getStaffMfaStatus());
    } catch {
      setEstado(null);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  if (!estado || typeof estado.obrigatoria !== 'boolean') return null;
  // antes de 20261130111000 só havia `obrigatoria` (a equipa); depois, `obrigatoria` é «para mim» e a equipa vem à parte
  const equipa = typeof estado.obrigatoria_equipa === 'boolean' ? estado.obrigatoria_equipa : estado.obrigatoria;
  const temRegraAdmin = typeof estado.obrigatoria_admin === 'boolean';
  const admin = temRegraAdmin && estado.obrigatoria_admin;
  // o `enforce_after` é o prazo de quem está a ver (o primeiro dos dois, para um administrador): a equipa tem o seu
  const prazoEquipa = estado.enforce_after_equipa ?? estado.enforce_after;
  const jaPassou = (d) => !!d && Number.isFinite(Date.parse(d)) && Date.parse(d) <= Date.now();

  return (
    <section aria-labelledby="politica-mfa-titulo" className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        {/* basis-72: num ecrã estreito, o botão desce para baixo da frase em vez de a espremer */}
        <div className="min-w-0 flex-1 basis-72">
          <h3 id="politica-mfa-titulo" className="flex items-center gap-2 text-base font-semibold">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            Verificação em dois passos
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {resumoDosDoisPassos({
              equipa,
              admin,
              prazoEquipa: equipa && !jaPassou(prazoEquipa) ? formatDeadline(prazoEquipa) : '',
              prazoAdmin: admin && !jaPassou(estado.enforce_after_admin) ? formatDeadline(estado.enforce_after_admin) : '',
            })}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to={accountHref('security')}>A minha verificação</Link>
        </Button>
      </div>
      <ul className="divide-y border-t">
        <Regra
          id="equipa"
          nome="A equipa"
          detalhe="Gestores e administradores"
          obrigatoria={equipa}
          prazo={equipa ? formatDeadline(prazoEquipa) : ''}
          jaVale={equipa && (estado.enforce_after_equipa ? jaPassou(estado.enforce_after_equipa) : estado.enforced)}
          diasOmissao="7"
          quem="a equipa"
          avisoAoTirar="Sem a obrigação, uma conta da equipa sem o código entra no painel só com a palavra-passe. Tornar opcional?"
          mudar={(obrigatoria, dias) => setStaffMfaPolicy(obrigatoria, dias)}
          onEstado={setEstado}
        />
        {temRegraAdmin && (
          <Regra
            id="admins"
            nome="Só os administradores"
            detalhe="Mesmo com a equipa em opcional"
            obrigatoria={admin}
            prazo={admin ? formatDeadline(estado.enforce_after_admin) : ''}
            jaVale={admin && jaPassou(estado.enforce_after_admin)}
            diasOmissao="14"
            quem="os administradores"
            avisoAoTirar="Sem a obrigação, um administrador sem o código entra no painel só com a palavra-passe, e uma palavra-passe roubada chega para tudo. Tornar opcional?"
            mudar={(obrigatoria, dias) => setAdminMfaPolicy(obrigatoria, dias)}
            onEstado={setEstado}
          />
        )}
      </ul>
    </section>
  );
}

/** Opcional, obrigatória com prazo, ou obrigatória que já vale. */
function EstadoDaRegra({ obrigatoria, jaVale, prazo }) {
  if (!obrigatoria) {
    return <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">Opcional</span>;
  }
  if (jaVale) {
    return <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">Obrigatória</span>;
  }
  return (
    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
      Obrigatória{prazo ? ` a partir de ${prazo}` : ''}
    </span>
  );
}

function Regra({ id, nome, detalhe, obrigatoria, prazo, jaVale, diasOmissao, quem, avisoAoTirar, mudar, onEstado }) {
  const { toast } = useToast();
  const [aMudar, setAMudar] = useState(false);
  const [dias, setDias] = useState(diasOmissao);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const quemComMaiuscula = `${quem.charAt(0).toUpperCase()}${quem.slice(1)}`;

  const confirmar = async () => {
    setBusy(true);
    setErro('');
    try {
      const n = Math.min(90, Math.max(0, Number.parseInt(dias, 10) || 0));
      const novo = await mudar(!obrigatoria, n);
      onEstado(novo);
      setAMudar(false);
      toast({
        title: !obrigatoria ? `Verificação em dois passos obrigatória para ${quem}` : `Verificação em dois passos opcional para ${quem}`,
        description: !obrigatoria
          ? n ? `${quemComMaiuscula} têm ${n} dia(s) para a activar no perfil.` : 'Vale já: quem não a tem activa vê o ecrã para a activar.'
          : 'Cada pessoa decide no seu perfil. Quem a activou continua a precisar do código.',
      });
    } catch (e) {
      // a recusa do servidor já vem em português («Só um administrador…»); o resto, com a mensagem dos dois passos
      setErro(/^[A-ZÀ-Ú][a-zà-ú]/.test(e?.message || '') ? e.message : mfaErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-sm font-medium">{nome}</p>
          <p className="text-xs text-muted-foreground">{detalhe}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <EstadoDaRegra obrigatoria={obrigatoria} jaVale={jaVale} prazo={prazo} />
          {!aMudar && (
            <Button type="button" size="sm" variant="ghost" onClick={() => { setAMudar(true); setErro(''); }}>
              {obrigatoria ? 'Tornar opcional' : 'Tornar obrigatória'}
            </Button>
          )}
        </div>
      </div>
      {aMudar && (
        <div className="mt-3 space-y-3 rounded-lg border border-dashed p-3">
          {obrigatoria ? (
            <p className="text-sm">{avisoAoTirar}</p>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor={`mfa-prazo-dias-${id}`} className="text-sm">Dias para {quem} a activarem (0 vale já)</Label>
              <Input id={`mfa-prazo-dias-${id}`} type="number" min="0" max="90" inputMode="numeric" className="w-28" value={dias} onChange={(e) => setDias(e.target.value)} />
            </div>
          )}
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={confirmar}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {obrigatoria ? 'Tornar opcional' : 'Tornar obrigatória'}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setAMudar(false)}>Cancelar</Button>
          </div>
        </div>
      )}
      {erro && <p role="alert" className="mt-2 text-sm text-destructive">{erro}</p>}
    </li>
  );
}
