// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Cliente da casa (docs/CLIENTE-DA-CASA.md): vales, compra contínua, autores e temas seguidos, livros procurados, convites e
// o que a pessoa quer receber. As regras estão na base de dados (migrações 20261224120000 a 20261224122000); aqui só se chama.
import { supabase } from '@/lib/supabaseClient';

async function rpc(nome, args) {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) {
    const e = new Error(error.code === 'PGRST202' ? 'Este serviço ainda não está disponível.' : error.message || 'Não foi possível concluir. Tente outra vez.');
    e.semServico = error.code === 'PGRST202';
    throw e;
  }
  return data;
}

/** Tudo o que a conta tem na casa, numa leitura. */
export const casaMinha = () => rpc('casa_minha');
/** As regras que o dono ligou: { compras?, amigo?, regresso? }. Sem o serviço, nenhuma. */
export const regrasLigadas = () => rpc('casa_regras_ligadas').then((r) => r || {}).catch(() => ({}));

export const gravarContinua = ({ livro, variante = null, quantidade, meses, proxima = null }) => rpc('compra_continua_gravar', {
  p_book_id: livro, p_variante: variante, p_quantidade: quantidade, p_meses: meses, p_proxima: proxima || null,
});
export const pararContinua = (id) => rpc('compra_continua_parar', { p_id: id });
export const seguir = (tipo, valor, ligar) => rpc('seguir', { p_tipo: tipo, p_valor: valor, p_ligar: ligar });
export const procurarLivro = ({ titulo, autor = '', nota = '' }) => rpc('livro_procurar', { p_titulo: titulo, p_autor: autor, p_nota: nota });
export const retirarProcura = (id) => rpc('livro_procurado_retirar', { p_id: id });
export const gravarPreferencias = (p) => rpc('casa_preferencias_gravar', { p });
/** O código do convite, ou null se a regra dos amigos estiver desligada. */
export const meuConvite = () => rpc('casa_convite');
/** O valor do vale de boas-vindas, ou 0 se o convite não contar (já é cliente, código errado, regra desligada). */
export const usarConvite = (codigo) => rpc('casa_convite_usar', { p_codigo: codigo }).then((v) => Number(v) || 0);
export const guardarCarrinho = (itens) => rpc('carrinho_guardar', { p_itens: itens });
export async function carrinhoGuardado() {
  const { data } = await supabase.from('carrinhos').select('itens').maybeSingle();
  return Array.isArray(data?.itens) ? data.itens : [];
}

/** De quanto em quanto tempo se pode receber sempre o mesmo livro. */
export const PERIODOS = [
  { meses: 1, nome: 'Todos os meses' }, { meses: 2, nome: 'De 2 em 2 meses' }, { meses: 3, nome: 'De 3 em 3 meses' },
  { meses: 6, nome: 'De 6 em 6 meses' }, { meses: 12, nome: 'Uma vez por ano' },
];
export const nomeDoPeriodo = (meses) => PERIODOS.find((p) => p.meses === Number(meses))?.nome || `De ${meses} em ${meses} meses`;

const kz = (v) => `${String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}\u00a0Kz`; // sem quebra: a quantia não se parte entre linhas
export const kwanzas = kz;
export const diaPorExtenso = (d) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? `${d}T12:00:00Z` : d)
  .toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Luanda' });

/** Cada regra ligada, dita por inteiro: quanto, quando e até quando. É o texto da página pública e o da conta. */
export function frasesDasRegras(regras) {
  const minimo = (r) => (Number(r.minimo) > 0 ? `, em compras a partir de ${kz(r.minimo)}` : '');
  return [
    regras?.compras && { id: 'compras', titulo: `Um vale a cada ${regras.compras.cada} compras`,
      texto: `Ao fim de cada ${regras.compras.cada} compras pagas, recebe um vale de ${kz(regras.compras.valor)}. Vale ${regras.compras.dias} dias${minimo(regras.compras)}.` },
    regras?.amigo && { id: 'amigo', titulo: 'Um vale por cada amigo que trouxer',
      texto: `${Number(regras.amigo.valor_amigo) > 0 ? `O seu amigo entra pelo seu convite e recebe ${kz(regras.amigo.valor_amigo)}. ` : ''}Quando pagar a primeira compra, você recebe um vale de ${kz(regras.amigo.valor)}. Vale ${regras.amigo.dias} dias${minimo(regras.amigo)}.` },
    regras?.regresso && { id: 'regresso', titulo: 'Um vale para voltar',
      texto: `Se passar muito tempo sem comprar, pode receber na conta um vale de ${kz(regras.regresso.valor)}. Vale ${regras.regresso.dias} dias${minimo(regras.regresso)}.` },
  ].filter(Boolean);
}
