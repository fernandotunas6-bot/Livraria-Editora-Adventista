/**
 * A localização de quem faz entregas fica em dia sozinha, ao abrir o site ou a app em qualquer página (2/12; o
 * componente LocalizacaoEmDia.jsx). As ofertas vão ao colportor mais perto pela última localização registada: uma de
 * há uma semana mandava-as a quem já lá não está, ou deixava-o só com as do município e da província. A área do
 * colportor → Entregas já o fazia, mas só quando se abria esse separador.
 *
 * Só com a localização já autorizada (nunca se pede aqui) e, por aparelho, uma tentativa de 6 em 6 horas; para quem
 * não é colportor, a pergunta faz-se uma vez por dia.
 */
const CHAVE = 'livraria.colportor.localizacao';
export const LOCALIZACAO_EM_DIA_MS = 12 * 3600_000;
const ESPERA_COLPORTOR_MS = 6 * 3600_000;
const ESPERA_OUTROS_MS = 24 * 3600_000;

const armazem = () => (typeof localStorage === 'undefined' ? null : localStorage);

/** Já se pode tentar neste aparelho, para esta conta? */
export function podeTentar(uid, agora = Date.now(), store = armazem()) {
  if (!uid) return false;
  try {
    const v = JSON.parse(store?.getItem(`${CHAVE}:${uid}`) || 'null');
    return !v || !(Number(v.ate) > agora);
  } catch {
    return true;
  }
}

/** Marca a tentativa: a próxima daqui a 6 horas (colportor) ou a um dia (os outros). */
export function marcarTentativa(uid, colportor, agora = Date.now(), store = armazem()) {
  try {
    store?.setItem(`${CHAVE}:${uid}`, JSON.stringify({ ate: agora + (colportor ? ESPERA_COLPORTOR_MS : ESPERA_OUTROS_MS) }));
  } catch {
    // sem armazenamento: tenta-se a cada visita, que também está bem
  }
}

/**
 * Precisa de a actualizar? Só quem aceita entregas e não está em pausa, sem localização ou com ela de há mais de 12
 * horas (`r` é o colporteur_my_deliveries).
 */
export function precisaDeLocalizacao(r, agora = Date.now()) {
  if (!r?.accepts_deliveries) return false;
  if (Date.parse(r.paused_until || '') > agora) return false;
  if (r.latitude == null || r.longitude == null) return true;
  const idade = agora - Date.parse(r.location_updated_at || '');
  return !Number.isFinite(idade) || idade >= LOCALIZACAO_EM_DIA_MS;
}

/** As entregas feitas nos últimos 30 dias e o que renderam (o histórico da área do colportor). */
export function resumoDasEntregas(deliveries) {
  const feitas = (deliveries || []).filter((d) => d.status === 'delivered');
  return { entregues: feitas.length, ganhos: feitas.reduce((s, d) => s + (Number(d.fee) || 0), 0) };
}
