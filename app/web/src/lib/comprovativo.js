// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * O comprovativo da transferência, preparado no aparelho de quem compra. Uma fotografia do telemóvel tem 3 a 8 MB: vai
 * reduzida a JPEG (e sem a localização que o telemóvel guarda dentro dela), com tamanho que chegue para se ler o talão. O
 * PDF do banco vai como está. O servidor confere tudo outra vez pelo conteúdo (supabase/functions/app/comprovativo.ts).
 */
import { MAXIMO_BYTES, reduzirImagem } from '@/lib/fotografia';

/** O mesmo limite do servidor e do balde «comprovativos». */
export const MAXIMO_DO_COMPROVATIVO = 5 * 1024 * 1024;
export const ACEITES = 'image/*,application/pdf,.pdf';

export const ehPdf = (ficheiro) => ficheiro?.type === 'application/pdf' || (!ficheiro?.type && /\.pdf$/i.test(ficheiro?.name || ''));

/** Porque é que este ficheiro não serve, ou ''. */
export function problemaDoComprovativo(ficheiro) {
  if (!ficheiro) return 'Escolha a fotografia ou o PDF do comprovativo.';
  if (ehPdf(ficheiro)) return ficheiro.size > MAXIMO_DO_COMPROVATIVO ? 'O PDF é grande de mais (no máximo 5 MB).' : '';
  if (!/^image\//.test(ficheiro.type || '')) return 'Envie uma fotografia (JPG ou PNG) ou um PDF.';
  return ficheiro.size > MAXIMO_BYTES ? 'A fotografia é grande de mais (no máximo 15 MB).' : '';
}

/** O tamanho como se lê: «320 KB», «1,4 MB». */
export const tamanho = (bytes) => (bytes < 1024 * 1024
  ? `${Math.max(1, Math.round(bytes / 1024))} KB`
  : `${(bytes / 1024 / 1024).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} MB`);

const emBase64 = (blob) => new Promise((resolve, reject) => {
  const leitor = new FileReader();
  leitor.onload = () => resolve(String(leitor.result).replace(/^data:[^,]*,/, ''));
  leitor.onerror = () => reject(new Error('Não conseguimos ler o ficheiro. Escolha-o outra vez.'));
  leitor.readAsDataURL(blob);
});

/** O ficheiro pronto a enviar: { ficheiro (base64), nome }. */
export async function prepararComprovativo(ficheiro) {
  const problema = problemaDoComprovativo(ficheiro);
  if (problema) throw new Error(problema);
  const blob = ehPdf(ficheiro) ? ficheiro : await reduzirImagem(ficheiro, { maxLado: 2000, qualidade: 0.85 });
  return { ficheiro: await emBase64(blob), nome: ficheiro.name || '' };
}
