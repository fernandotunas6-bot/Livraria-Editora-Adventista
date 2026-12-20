// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os avisos do vigia do sistema (migração 20261128150000_vigia_do_sistema, tipo «sistema»): o título começa pela área
// («KanGest:», «Site:», «Email:», «Tarefa agendada:»), e o aviso leva à secção do painel onde se resolve.
const AREAS = [
  [/^KanGest:/, 'kangest'],
  [/^Email:/, 'settings'],
  [/^(Site|Tarefa agendada):/, 'saude'],
];

/** A secção do painel de um aviso do sistema (a Saúde do site, se a área não for conhecida). */
export function seccaoDoAvisoDoSistema(titulo) {
  const t = String(titulo || '');
  const area = AREAS.find(([re]) => re.test(t));
  return area ? area[1] : 'saude';
}
