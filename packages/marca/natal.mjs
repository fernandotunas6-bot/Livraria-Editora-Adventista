// KanGest e Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O ambiente de Natal, temporário (pedido do dono a 22/12): o mesmo calendário e as mesmas saudações no site, na app e
// no KanGest. Sem datas escolhidas, vai de 1 de Dezembro a 6 de Janeiro, todos os anos, e desaparece sozinho.
// As luzes (natal.css) são o único enfeite por cima dos ecrãs: ficam paradas com «reduzir movimento».

/** O dia em Luanda, «AAAA-MM-DD». */
export const diaEmLuanda = (agora = new Date()) => new Date(agora.getTime() + 3_600_000).toISOString().slice(0, 10);

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A época em curso, ou `null` fora dela. `cfg` são as definições do site: `activo` (só `false` desliga), `de` e `ate`
 * (dias, os dois incluídos; só valem as duas juntas e por esta ordem).
 */
export function epocaDeNatal(cfg = null, agora = new Date()) {
  if (cfg?.activo === false) return null;
  const hoje = diaEmLuanda(agora);
  const [ano, mes, dia] = hoje.split('-').map(Number);
  const comDatas = DIA.test(cfg?.de || '') && DIA.test(cfg?.ate || '') && cfg.de <= cfg.ate;
  const dentro = comDatas ? hoje >= cfg.de && hoje <= cfg.ate : mes === 12 || (mes === 1 && dia <= 6);
  if (!dentro) return null;
  const saudacao = mes === 1 ? `Feliz ${ano}` : mes === 12 && dia > 25 ? 'Boas Festas' : 'Feliz Natal';
  return { saudacao, epoca: mes === 1 ? ano - 1 : ano };
}

/** «Feliz Natal, Ana»: o primeiro nome só, quando se sabe. */
export function saudacaoDeNatal(epoca, nome = '') {
  if (!epoca) return '';
  const primeiro = String(nome || '').trim().split(/\s+/)[0];
  return primeiro ? `${epoca.saudacao}, ${primeiro}` : epoca.saudacao;
}
