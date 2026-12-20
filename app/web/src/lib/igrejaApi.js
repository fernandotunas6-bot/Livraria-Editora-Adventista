/**
 * O espaço de cada igreja (migração 20261201140000): quem cuida de uma igreja, o link de acesso e o que se faz no espaço.
 * Cuidar de uma igreja não é ser da equipa: as regras estão nas funções da base (private.cuida_da_igreja).
 */
import { supabase } from '@/lib/supabaseClient';

const MIGRACAO = 'O espaço das igrejas ainda não está na base de dados (migração 20261201140000 por aplicar).';

export function erroDaIgreja(error) {
  const msg = error?.message || String(error || '');
  if (/church_(space|invite|caretaker|access|confirm|update_contacts)|my_churches/.test(msg)
    && (error?.code === 'PGRST202' || error?.code === 'PGRST205' || /could not find/i.test(msg))) return MIGRACAO;
  if (/churches_phone_check|check constraint "churches_phone/.test(msg)) return 'O telefone tem 9 algarismos e começa por 9 ou por 2.';
  if (/churches_email_check|check constraint "churches_email/.test(msg)) return 'Este email parece incompleto.';
  if (/members_count/.test(msg) && /check/.test(msg)) return 'O número de membros não parece certo.';
  return msg || 'Não foi possível.';
}

async function rpc(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(erroDaIgreja(error));
  return data;
}

/** As igrejas de que a conta cuida (vazio para quase toda a gente). */
export const minhasIgrejas = () => rpc('my_churches');
export const espacoDaIgreja = (churchId) => rpc('church_space', { p_church: churchId });
export const confirmarCandidatura = (colporteurId, resposta, nota = '') =>
  rpc('church_confirm_candidate', { p_colporteur: colporteurId, p_answer: resposta, p_note: nota });
export const guardarContactos = (churchId, c) => rpc('church_update_contacts', {
  p_church: churchId,
  p_phone: c.phone || '',
  p_email: c.email || '',
  p_responsible_name: c.responsible_name || '',
  p_members_count: c.members_count === '' || c.members_count == null ? null : Number(c.members_count),
  p_latitude: c.latitude ?? null,
  p_longitude: c.longitude ?? null,
});

/** O link de acesso: de que igreja é (sem conta) e aceitar (com conta). */
export const espreitarConvite = (token) => rpc('church_invite_peek', { p_token: token });
export const aceitarConvite = (token) => rpc('church_invite_accept', { p_token: token });

/** A equipa: quem cuida e os links; gerar, anular e retirar. */
export const acessoDaIgreja = (churchId) => rpc('church_access_list', { p_church: churchId });
export const gerarLinkDeAcesso = (churchId, role = 'responsavel', nota = '') =>
  rpc('church_invite_create', { p_church: churchId, p_role: role, p_note: nota });
export const anularLink = (inviteId) => rpc('church_invite_revoke', { p_invite: inviteId });
export const retirarAcesso = (caretakerId) => rpc('church_caretaker_revoke', { p_id: caretakerId });

export const PAPEIS_NA_IGREJA = {
  responsavel: 'Responsável',
  pastor: 'Pastor',
  anciao: 'Ancião',
  secretario: 'Secretário',
};

const origem = () => (typeof window !== 'undefined' ? window.location.origin : 'https://livrariaadventista.ao');

/** O link de candidatura da igreja (o que já existia: abre o formulário com a igreja escolhida). */
export const linkDeCandidatura = (cn) => `${origem()}/colportor/candidatura${cn ? `?igreja=${encodeURIComponent(cn)}` : ''}`;

/** O link de acesso que a equipa manda a quem vai cuidar da igreja. */
export const linkDeAcesso = (token) => `${origem()}/igreja?convite=${encodeURIComponent(token)}`;

/** Uma mensagem para o WhatsApp (sem número: a pessoa escolhe a conversa). */
export const whatsappCom = (texto) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
