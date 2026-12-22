// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Enviar um ficheiro (o recibo em PDF, uma fotografia) pelo WhatsApp, pelo email ou por outra aplicação do telemóvel.
//
// Uma ligação `wa.me` ou `mailto:` leva texto e nunca um ficheiro. O ficheiro só segue pela folha de partilha do telemóvel:
// - no navegador (Android e iPhone), `navigator.share` com ficheiros: a pessoa escolhe o WhatsApp e depois o contacto;
// - na aplicação Android, que não tem essa folha, pelo Aparelho.partilharFicheiro (AparelhoPlugin.java, a partir da 1.2);
// - no computador guarda-se nas transferências, e anexa-se na conversa que se abre a seguir.

import { toast } from '@/hooks/use-toast';
import { eAppNativa, pluginAparelho, temMetodoNoApp } from '@/lib/nativeApp';
import { emBase64 } from '../../../../packages/pdf/base64.js';

const NO_APP = ['Aparelho', 'partilharFicheiro'];

/** O aparelho usa-se com o dedo? Num computador, a folha do sistema raramente tem o WhatsApp: guardar é mais claro. */
const comODedo = () => {
  try { return globalThis.matchMedia?.('(pointer: coarse)')?.matches === true; } catch { return false; }
};
const paraFicheiro = ({ bytes, nome, tipo }) => new File([bytes], nome, { type: tipo || 'application/pdf' });

/** Este aparelho manda o próprio ficheiro para outra aplicação? */
export function enviaFicheiros() {
  if (temMetodoNoApp(...NO_APP)) return true;
  try {
    return comODedo() && typeof File === 'function' && navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'a.pdf', { type: 'application/pdf' })] }) === true;
  } catch { return false; }
}
/** Há onde guardar? Só a aplicação Android antiga não tem: o WebView ignora os ficheiros descarregados. */
export const guardaFicheiros = () => temMetodoNoApp(...NO_APP) || !eAppNativa() || enviaFicheiros();

/** Guarda o ficheiro nas transferências do navegador. */
export function descarregarFicheiro(ficheiro) {
  const url = URL.createObjectURL(new Blob([ficheiro.bytes], { type: ficheiro.tipo || 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = ficheiro.nome;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // o Safari só lê o endereço depois do clique: libertá-lo logo dava um ficheiro vazio
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Manda `ficheiro` = { bytes, nome, tipo } para outra aplicação. `destino`: { por: 'whatsapp' | 'email', telefone, email,
 * assunto, texto } — só a aplicação Android consegue abrir logo a do destino. Devolve:
 *   'enviado'       a folha de partilha ficou com ele
 *   'cancelado'     a pessoa fechou a folha
 *   'guardado'      ficou nas transferências
 *   'sem-ficheiro'  a aplicação Android instalada ainda não envia nem guarda ficheiros
 */
export async function enviarFicheiro(ficheiro, destino = {}) {
  if (temMetodoNoApp(...NO_APP)) {
    try {
      const app = await pluginAparelho();
      const r = await app.partilharFicheiro({ nome: ficheiro.nome, tipo: ficheiro.tipo || 'application/pdf', dados: emBase64(ficheiro.bytes), ...destino });
      return r?.cancelado ? 'cancelado' : 'enviado';
    } catch (err) {
      console.error('Partilhar pela aplicação:', err);
      return 'sem-ficheiro';
    }
  }
  if (enviaFicheiros()) {
    try {
      // só o ficheiro: com um texto ao lado, o iPhone manda o texto e larga o PDF
      await navigator.share({ files: [paraFicheiro(ficheiro)] });
      return 'enviado';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelado';
      // o navegador recusou (demorou-se a preparar, ou um erro do sistema): guarda-se
    }
  }
  if (!guardaFicheiros()) return 'sem-ficheiro';
  descarregarFicheiro(ficheiro);
  return 'guardado';
}

/**
 * Dá a guardar um ficheiro de texto (Excel em CSV, JSON). Na aplicação antiga, que não guarda ficheiros, di-lo: antes, o
 * botão não fazia nada.
 */
export async function guardarTexto(texto, nome, tipo = 'text/csv;charset=utf-8') {
  const estado = await guardarFicheiro({ bytes: new TextEncoder().encode(texto), nome, tipo });
  if (estado === 'sem-ficheiro') {
    toast({ title: 'Não foi possível guardar o ficheiro', description: 'Esta versão da aplicação ainda não guarda ficheiros. Actualize-a, ou use o site no navegador.', variant: 'destructive' });
  }
  return estado;
}

/** Guarda no telemóvel ou no computador. Na aplicação, pela folha do sistema («Guardar em Ficheiros», Drive…). */
export async function guardarFicheiro(ficheiro) {
  if (eAppNativa()) return enviarFicheiro(ficheiro);
  descarregarFicheiro(ficheiro);
  return 'guardado';
}
