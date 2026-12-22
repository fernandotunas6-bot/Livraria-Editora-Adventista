// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * As imagens das conversas no Storage (migração 20261222210000_imagens_nas_conversas): a fotografia de cada pessoa, a da sala,
 * a de um grupo e as que vão nas mensagens. Ficam no balde privado «conversas»; as das mensagens da colportagem continuam no
 * «colportagem» (lib/colportagemComunidade.js). Vão sempre reduzidas no aparelho, para pouparem dados e perderem a localização
 * que o telemóvel guarda dentro da fotografia.
 */
import { assinarFotografia } from '@/lib/colportagemComunidade';
import { nomeDaFotografia, reduzirFotografia, reduzirImagemComMedidas } from '@/lib/fotografia';
import { supabase } from '@/lib/supabaseClient';

const BALDE = 'conversas';

/** O endereço temporário de uma imagem, do balde onde está. */
export async function assinar(caminho) {
  if (/^(conversas|relatorios)\//.test(caminho)) return assinarFotografia(caminho);
  const { data, error } = await supabase.storage.from(BALDE).createSignedUrl(caminho, 3600);
  return error ? null : data?.signedUrl || null;
}

async function carregar(pasta, blob) {
  const caminho = `${pasta}/${nomeDaFotografia()}`;
  const { error } = await supabase.storage.from(BALDE).upload(caminho, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) {
    throw new Error(/row-level security|not authorized|unauthorized|403/i.test(error.message || '')
      ? 'Sem permissão para enviar esta imagem.'
      : 'Não foi possível enviar a imagem. Verifique a ligação e tente outra vez.');
  }
  return caminho;
}

/** Uma imagem para uma mensagem (lado maior 1600 px): { caminho, largura, altura, blob }. */
export async function carregarImagem(pasta, ficheiro) {
  const { blob, largura, altura } = await reduzirImagemComMedidas(ficheiro, { maxLado: 1600, qualidade: 0.82 });
  return { caminho: await carregar(pasta, blob), largura, altura, blob };
}

/** Uma imagem para um ícone (quadrada, 400 px): { caminho, blob }. */
export async function carregarRetrato(pasta, ficheiro) {
  const blob = await reduzirFotografia(ficheiro, { proporcao: 1, maxAltura: 400, qualidade: 0.85 });
  return { caminho: await carregar(pasta, blob), blob };
}

/** Apaga um ficheiro que já não se usa. Se falhar, fica sem ninguém o ver: não é erro de quem está a usar. */
export async function apagarImagem(caminho) {
  if (!caminho || /^https?:/.test(caminho) || /^conversas\//.test(caminho)) return;
  try { await supabase.storage.from(BALDE).remove([caminho]); } catch { /* sem rede */ }
}
