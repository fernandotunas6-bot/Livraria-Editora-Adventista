import * as React from 'react';
import { Globe, Monitor, Smartphone } from 'lucide-react';

/** Visto há menos disto conta como «a usar agora». */
export const AGORA_MS = 15 * 60 * 1000;

/** «agora», «há 12 min», «há 3 h», «há 2 dias». Vazio sem data. */
export function haQuanto(visto, agora = Date.now()) {
  const t = Date.parse(String(visto || ''));
  if (!Number.isFinite(t)) return '';
  const min = Math.max(0, Math.floor((agora - t) / 60000));
  if (min < 2) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'há 1 dia' : `há ${d} dias`;
}

/**
 * O que mostrar de `aparelhos` (a Edge Function, de public.admin_aparelhos_em_uso): a app do telemóvel (Android ou
 * iPhone, a mais recente), o KanGest no computador e o navegador, com «agora» para os vistos há menos de 15 minutos.
 * `os_dois` é o sinal pedido pelo dono: a mesma pessoa na app e no KanGest (nos últimos 30 dias); `os_dois_agora`, ao
 * mesmo tempo.
 */
export function aparelhosDe(aparelhos, agora = Date.now()) {
  const a = aparelhos && typeof aparelhos === 'object' ? aparelhos : {};
  const vez = (x) => (x?.visto && Number.isFinite(Date.parse(x.visto)) ? x : null);
  const android = vez(a.android);
  const ios = vez(a.ios);
  const telemovel = android && ios ? (Date.parse(android.visto) >= Date.parse(ios.visto) ? android : ios) : android || ios;
  const item = (x, extra) => (x ? { visto: x.visto, agora: agora - Date.parse(x.visto) < AGORA_MS, ha: haQuanto(x.visto, agora), ...extra } : null);
  const app = item(telemovel, { plataforma: telemovel === ios ? 'iPhone' : 'Android' });
  const kangest = item(vez(a.kangest), { posto: a.kangest?.posto || '' });
  const web = item(vez(a.web));
  return { app, kangest, web, os_dois: !!(app && kangest), os_dois_agora: !!(app?.agora && kangest?.agora) };
}

function Icone({ icone: I, ativo, rotulo }) {
  return (
    <span className="relative inline-flex" title={rotulo}>
      <I className="h-4 w-4" aria-hidden="true" />
      {ativo && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-card" aria-hidden="true" />}
      <span className="sr-only">{rotulo}</span>
    </span>
  );
}

const rotuloApp = (app) => `App no telemóvel (${app.plataforma}), ${app.agora ? 'a usar agora' : `vista ${app.ha}`}`;
const rotuloKangest = (k) => `KanGest no computador${k.posto ? ` (${k.posto})` : ''}, ${k.agora ? 'a usar agora' : `visto ${k.ha}`}`;

/**
 * Os ícones ao lado do nome, em Utilizadores: o telemóvel (a app) e o ecrã (o KanGest), com o ponto verde quando está a
 * usar agora. Com os dois, ficam juntos numa pastilha realçada («Usa a app e o KanGest»). O navegador não tem ícone na
 * lista (é o normal); aparece na ficha.
 */
export function AparelhosEmUso({ aparelhos, agora }) {
  const v = aparelhosDe(aparelhos, agora);
  if (!v.app && !v.kangest) return null;
  const icones = (
    <>
      {v.app && <Icone icone={Smartphone} ativo={v.app.agora} rotulo={rotuloApp(v.app)} />}
      {v.kangest && <Icone icone={Monitor} ativo={v.kangest.agora} rotulo={rotuloKangest(v.kangest)} />}
    </>
  );
  if (!v.os_dois) return <span className="inline-flex shrink-0 items-center gap-1.5 text-muted-foreground">{icones}</span>;
  const sinal = v.os_dois_agora ? 'Está a usar a app e o KanGest ao mesmo tempo' : 'Usa a app no telemóvel e o KanGest no computador';
  return (
    <span
      data-os-dois={v.os_dois_agora ? 'agora' : 'sim'}
      title={sinal}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-1.5 py-0.5 ${
        v.os_dois_agora ? 'bg-amber-500/15 text-amber-800 ring-1 ring-amber-500/50 dark:text-amber-300' : 'bg-primary/10 text-primary'
      }`}
    >
      {icones}
      <span className="sr-only">{sinal}</span>
    </span>
  );
}

/** Na ficha da pessoa: uma linha por aparelho, com a última vez vista. */
export function AparelhosNaFicha({ aparelhos, agora }) {
  const v = aparelhosDe(aparelhos, agora);
  const linhas = [
    v.app && { icone: Smartphone, texto: `App no telemóvel (${v.app.plataforma})`, ...v.app },
    v.kangest && { icone: Monitor, texto: `KanGest no computador${v.kangest.posto ? ` · ${v.kangest.posto}` : ''}`, ...v.kangest },
    v.web && { icone: Globe, texto: 'Navegador', ...v.web },
  ].filter(Boolean);
  if (!linhas.length) return <p className="text-sm text-muted-foreground">Sem sessões abertas nos últimos 30 dias.</p>;
  return (
    <div className="space-y-1.5">
      {v.os_dois && (
        <p className={`text-xs font-medium ${v.os_dois_agora ? 'text-amber-700 dark:text-amber-300' : 'text-primary'}`}>
          {v.os_dois_agora ? 'A usar a app e o KanGest ao mesmo tempo.' : 'Usa a app e o KanGest.'}
        </p>
      )}
      <ul className="space-y-1">
        {linhas.map((l) => (
          <li key={l.texto} className="flex items-center gap-2 text-sm">
            <span className="relative inline-flex text-muted-foreground" aria-hidden="true">
              <l.icone className="h-4 w-4" />
              {l.agora && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-card" />}
            </span>
            <span className="min-w-0 flex-1 truncate">{l.texto}</span>
            <span className={`shrink-0 text-xs ${l.agora ? 'font-medium text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}`}>
              {l.agora ? 'agora' : l.ha}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
