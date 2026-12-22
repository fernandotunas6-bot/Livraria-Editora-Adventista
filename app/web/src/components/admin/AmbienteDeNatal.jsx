// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Star } from '@/icones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { supabase } from '@/lib/supabaseClient';
import { epocaDeNatal } from '../../../../../packages/marca/natal.mjs';

/**
 * O ambiente de Natal do site e da app: as luzes no cabeçalho e a saudação no Início. Sem datas, de 1 de Dezembro a 6
 * de Janeiro, todos os anos. O KanGest tem o seu interruptor (Utilizador → Aparência).
 */
export default function AmbienteDeNatal() {
  const { refresh } = useSiteSettings() || {};
  const [f, setF] = useState(null);
  const [aGravar, setAGravar] = useState(false);

  useEffect(() => {
    let vivo = true;
    supabase.from('site_settings').select('id, natal_activo, natal_de, natal_ate').limit(1).maybeSingle()
      .then(({ data }) => vivo && data?.id && setF({ id: data.id, activo: data.natal_activo !== false, de: data.natal_de || '', ate: data.natal_ate || '' }));
    return () => { vivo = false; };
  }, []);
  if (!f) return null;

  const trocadas = !!f.de && !!f.ate && f.de > f.ate;
  const incompletas = !!f.de !== !!f.ate;
  async function gravar(novo) {
    setF(novo);
    if ((!!novo.de !== !!novo.ate) || (novo.de && novo.de > novo.ate)) return;
    setAGravar(true);
    const { error } = await supabase.from('site_settings').update({ natal_activo: novo.activo, natal_de: novo.de || null, natal_ate: novo.ate || null }).eq('id', novo.id).select('id').single();
    setAGravar(false);
    if (error) toast.error(error.message);
    else { toast.success('Ambiente de Natal guardado.'); refresh?.(); }
  }
  const agora = epocaDeNatal({ activo: f.activo, de: f.de, ate: f.ate });
  return (
    <section className="rounded-xl border bg-card p-4" data-ambiente-natal="">
      <div className="flex items-center gap-3">
        <Star className="h-5 w-5 shrink-0 text-[#b8892f]" />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">Ambiente de Natal</h3>
          <p className="text-sm text-muted-foreground">
            {!f.activo ? 'Desligado.' : agora ? `No ar: «${agora.saudacao}».` : 'Aparece sozinho nas datas marcadas.'}
          </p>
        </div>
        <Switch checked={f.activo} disabled={aGravar} onCheckedChange={(v) => gravar({ ...f, activo: v })} aria-label="Ambiente de Natal" />
      </div>
      {f.activo && (
        <div className="mt-3 flex flex-wrap items-end gap-3 text-sm">
          <label className="space-y-1"><span className="block text-xs text-muted-foreground">De</span><Input type="date" value={f.de} onChange={(e) => gravar({ ...f, de: e.target.value })} className="w-40" /></label>
          <label className="space-y-1"><span className="block text-xs text-muted-foreground">Até</span><Input type="date" value={f.ate} onChange={(e) => gravar({ ...f, ate: e.target.value })} className="w-40" /></label>
          {f.de || f.ate
            ? <Button size="sm" variant="ghost" onClick={() => gravar({ ...f, de: '', ate: '' })}>Voltar às datas de sempre</Button>
            : <p className="pb-2 text-muted-foreground">Sem datas: de 1 de Dezembro a 6 de Janeiro.</p>}
          {(trocadas || incompletas) && <p className="w-full text-xs text-destructive" role="alert">{trocadas ? 'O fim é antes do começo.' : 'Falta a outra data.'}</p>}
        </div>
      )}
    </section>
  );
}
