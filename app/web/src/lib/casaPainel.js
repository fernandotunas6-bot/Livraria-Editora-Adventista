// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O que o painel faz com o Cliente da casa e as Redes sociais (docs/CLIENTE-DA-CASA.md e docs/REDES-SOCIAIS.md). As permissões
// confere-as a base de dados (private.casa_exige) e a Edge Function.
import pb from '@/lib/dataClient';
import { supabase } from '@/lib/supabaseClient';

async function rpc(nome, args) {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) throw new Error(error.code === 'PGRST202' ? 'Falta a migração do Cliente da casa nesta base de dados.' : error.message);
  return data;
}
async function ler(consulta) {
  const { data, error } = await consulta;
  if (error) throw new Error(error.code === 'PGRST205' ? 'Falta a migração das Redes sociais nesta base de dados.' : error.message);
  return data || [];
}

export const painelDaCasa = () => rpc('casa_painel');
export const gravarRegras = (p) => rpc('casa_regras_gravar', { p });
export const gravarMomento = (id, p) => rpc('casa_momento_gravar', { p_id: id, p });
export const oferecerVale = ({ cliente, valor, minimo, dias, motivo }) => rpc('vale_oferecer', { p_cliente: cliente, p_valor: Number(valor) || 0, p_minimo: Number(minimo) || 0, p_dias: Number(dias) || 0, p_motivo: motivo });
export const anularVale = (id) => rpc('vale_anular', { p_id: id });
export const listarVales = (estado) => rpc('vales_da_casa', { p_estado: estado }).then((r) => r || []);
export const definirEdicaoSeguinte = (livro, seguinte) => rpc('edicao_seguinte_definir', { p_book_id: livro, p_seguinte_id: seguinte || '' });
export const listarProcurados = (estado) => rpc('livros_procurados_lista', { p_estado: estado }).then((r) => r || []);
export const responderProcurado = ({ id, estado, livro, resposta }) => rpc('livro_procurado_responder', { p_id: id, p_estado: estado, p_book_id: livro || null, p_resposta: resposta || '' });

export const listarConversas = () => ler(supabase.from('redes_conversas').select('id, canal, contacto, nome, customer_id, estado, ultima_cliente, ultima, por_ler').order('ultima', { ascending: false }).limit(100));
export const listarMensagens = (conversa) => ler(supabase.from('redes_mensagens').select('id, autor, texto, estado, detalhe, criado').eq('conversa_id', conversa).order('id', { ascending: false }).limit(200)).then((l) => l.reverse());
export const marcarConversa = (id, estado = null) => rpc('redes_conversa_marcar', { p_conversa: id, p_estado: estado });
/** Os comentários, cada um com a publicação e o livro de que fala. */
export async function listarComentarios(estado) {
  let q = supabase.from('redes_comentarios').select('id, publicacao_id, autor, texto, estado, resposta, criado').order('criado', { ascending: false }).limit(100);
  if (estado !== 'todos') q = q.eq('estado', estado);
  const comentarios = await ler(q);
  if (!comentarios.length) return [];
  const publicacoes = await ler(supabase.from('redes_publicacoes').select('id, endereco, livro:stock_books(id, title)').in('id', [...new Set(comentarios.map((c) => c.publicacao_id))]));
  return comentarios.map((c) => ({ ...c, publicacao: publicacoes.find((p) => p.id === c.publicacao_id) || null }));
}
export const listarPublicacoes = () => ler(supabase.from('redes_publicacoes').select('id, endereco, texto, criado, livro:stock_books(id, title)').order('criado', { ascending: false }).limit(50));

export const responderConversa = (conversa, texto) => pb.send('/admin/redes/responder', { method: 'POST', body: { conversa, texto } });
export const tratarComentario = (id, accao, texto = '') => pb.send('/admin/redes/comentario', { method: 'POST', body: { id, accao, texto } });
export const publicarLivro = (livro, texto) => pb.send('/admin/redes/publicar', { method: 'POST', body: { livro, texto } });
export const ligarPagina = () => pb.send('/admin/redes/ligar', { method: 'POST', body: {} });

/** O endereço que se escreve na Meta, em Webhooks. */
export { APP_API_URL as ENDERECO_DA_API } from '@/lib/supabaseClient';

/** Ainda se pode responder por aqui: a Meta dá 24 horas depois da última mensagem da pessoa. */
export const prazoAberto = (ultimaCliente, agora = Date.now()) => agora - new Date(ultimaCliente).getTime() < 24 * 3600 * 1000;
