// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import pb from '@/lib/dataClient';
import { supabase } from '@/lib/supabaseClient';

/**
 * A autorização do KanGest de cada conta (docs/KANGEST-AUTORIZACAO.md): emite-se ao abrir a página /kangest com a
 * sessão, ao instalar o KanGest com a conta, ou no painel para toda a equipa.
 */
export const PERFIS_KANGEST = { ADMIN: 'Administrador', GESTOR: 'Gestor', CAIXA: 'Caixa' };

/** Quem pode ligar um computador novo só com a sua conta (site_settings.kangest_autorizar). */
export const REGRAS_DE_AUTORIZACAO = [
  { valor: 'equipa', rotulo: 'Toda a equipa, nas suas lojas' },
  { valor: 'gestores', rotulo: 'Só administradores e gestores' },
  { valor: 'administradores', rotulo: 'Só administradores' },
];

export const minhaAutorizacao = (versao = '') => pb.send('/api/app/kangest/a-minha-autorizacao', { method: 'POST', body: { versao } });
export const pedirAcesso = (nota = '') => pb.send('/api/app/kangest/pedir-acesso', { method: 'POST', body: { nota } });

/** As autorizações para o painel: primeiro os pedidos de acesso, depois as mais recentes. */
export function ordenarAutorizacoes(lista) {
  return [...(lista || [])].sort((a, b) => (!!b.pedido_em && !b.perfil) - (!!a.pedido_em && !a.perfil)
    || String(b.renovada_em || '').localeCompare(String(a.renovada_em || '')));
}

/** O que a pesquisa do painel procura numa autorização: nome, número e versão, sem acentos. */
export function procurarAutorizacoes(lista, texto) {
  const limpo = (v) => String(v || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const t = limpo(texto).trim();
  return t ? (lista || []).filter((a) => limpo(`${a.nome} ${a.numero} ${a.versao}`).includes(t)) : lista || [];
}

async function pedir(consulta) {
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return data;
}

export const lerAutorizacoes = () => pedir(supabase.from('kangest_autorizacoes')
  .select('id, numero, nome, ambito, perfil, versao, estado, computadores, emitida_em, renovada_em, revogada_motivo, pedido_em, pedido_nota')
  .order('renovada_em', { ascending: false }).limit(500));
export const mudarAutorizacao = (id, activa, motivo = '') => pedir(supabase.rpc('kangest_autorizacao_estado', { p_id: id, p_activa: activa, p_motivo: motivo }));
/** Emite a autorização de toda a equipa para uma versão; devolve quantas pessoas receberam o aviso. */
export const autorizarEquipa = (versao) => pedir(supabase.rpc('kangest_autorizar_equipa', { p_versao: versao }));
export const lerRegra = async () => (await pedir(supabase.from('site_settings').select('kangest_autorizar').limit(1).maybeSingle()))?.kangest_autorizar || 'equipa';
export const gravarRegra = async (valor) => {
  const linha = await pedir(supabase.from('site_settings').select('id').limit(1).maybeSingle());
  if (!linha?.id) throw new Error('Não foi possível ler as definições do site.');
  await pedir(supabase.from('site_settings').update({ kangest_autorizar: valor }).eq('id', linha.id).select('id').single());
};
