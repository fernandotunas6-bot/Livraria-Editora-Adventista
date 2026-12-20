/**
 * Quem pode receber entregas agora (o painel → Colportagem → Entregas, 2/12), a partir das fichas dos colportores: a
 * mesma regra da oferta automática (`private.delivery_candidates`): activo, com código e conta no site, «Aceito fazer
 * entregas» ligado e sem pausa. A localização diz se a oferta vai mesmo ao mais perto (em dia: 12 horas, como a área
 * do colportor a actualiza sozinha).
 */
const HORA = 3600_000;
export const LOCALIZACAO_EM_DIA_H = 12;
export const LOCALIZACAO_ANTIGA_DIAS = 30;

export const ESTADOS = {
  disponivel: { label: 'Disponível', tone: 'green', ordem: 0 },
  pausa: { label: 'Em pausa', tone: 'amber', ordem: 1 },
  nao: { label: 'Não faz entregas', tone: 'muted', ordem: 2 },
  sem_conta: { label: 'Sem conta no site', tone: 'muted', ordem: 3 },
};

/** O estado da localização: «em_dia», «antiga» (mais de 12 h), «muito_antiga» (mais de 30 dias) ou «sem». */
export function estadoDaLocalizacao(c, agora = Date.now()) {
  if (c.latitude == null || c.longitude == null) return 'sem';
  const idade = agora - Date.parse(c.location_updated_at || '');
  if (!Number.isFinite(idade)) return 'antiga';
  if (idade <= LOCALIZACAO_EM_DIA_H * HORA) return 'em_dia';
  return idade > LOCALIZACAO_ANTIGA_DIAS * 24 * HORA ? 'muito_antiga' : 'antiga';
}

/** As linhas (só os colportores activos com código) e as contas por estado. */
export function disponibilidade(colporteurs, agora = Date.now()) {
  const linhas = (colporteurs || [])
    .filter((c) => c.status === 'activo' && c.code)
    .map((c) => {
      const ate = Date.parse(c.deliveries_paused_until || '');
      const pausa = Number.isFinite(ate) && ate > agora ? c.deliveries_paused_until : null;
      const estado = !c.profile_id ? 'sem_conta' : !c.accepts_deliveries ? 'nao' : pausa ? 'pausa' : 'disponivel';
      return { id: c.id, code: c.code, name: c.full_name, province_id: c.province_id, estado, pausa, localizacao: estadoDaLocalizacao(c, agora), location_updated_at: c.location_updated_at || null };
    })
    .sort((a, b) => ESTADOS[a.estado].ordem - ESTADOS[b.estado].ordem || String(a.name).localeCompare(String(b.name), 'pt'));
  const conta = (f) => linhas.filter(f).length;
  return {
    linhas,
    disponiveis: conta((l) => l.estado === 'disponivel'),
    emPausa: conta((l) => l.estado === 'pausa'),
    naoFazem: conta((l) => l.estado === 'nao' || l.estado === 'sem_conta'),
    // dos disponíveis, os que recebem só pelo município e pela província (sem GPS, ou com ele velho)
    semLocalizacaoEmDia: conta((l) => l.estado === 'disponivel' && l.localizacao !== 'em_dia'),
  };
}
