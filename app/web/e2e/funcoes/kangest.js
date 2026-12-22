// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O que a página /kangest e as «Autorizações» do painel lêem: o manifesto do instalador e as autorizações.

const SHA = 'a'.repeat(64);
export const manifesto = (versao = '1.4.17') => ({
  versao, data: '2026-12-22', certificado_agt: true,
  pacotes: {
    'windows-x86_64': { ficheiro: `KanGest-Livraria-${versao}.exe`, sha256: SHA, tamanho: 9_400_000, assinatura: 'x' },
    'macos-aarch64': { ficheiro: `KanGest-Livraria-${versao}-aarch64.dmg`, sha256: SHA, tamanho: 11_000_000, assinatura: 'x' },
  },
});

export const autorizacao = (campos = {}) => ({
  id: 'aut-1', numero: 'KG-2026-00007', nome: 'Joana Mateus', ambito: 'empresa', perfil: null, versao: '1.4.17', estado: 'activa', computadores: 0,
  emitida_em: '2026-12-22T09:00:00Z', renovada_em: '2026-12-22T09:00:00Z', pedido_em: null, pedido_nota: '', revogada_motivo: '',
  saudacao: 'Bom dia, Joana', ...campos,
});

/** Põe o instalador no site; sem `manifestoLivraria`, o site responde com a página dele (ainda não publicado). */
export async function porInstalador(page, { livraria = manifesto(), escolas = null } = {}) {
  const responder = (m) => (route) => (m ? route.fulfill({ json: m }) : route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.route('**/kangest/actualizacoes/kangest-atualizacao.json', responder(livraria));
  await page.route('**/kangest/escolas/actualizacoes/kangest-atualizacao.json', responder(escolas));
}

/** O separador «Ligação ao KanGest» do painel, com estas autorizações. */
export function porPainel(servidor, autorizacoes) {
  servidor.tabelas.kangest_autorizacoes = autorizacoes;
  servidor.rpc.kangest_financeiro = { total: { entradas: 0, saidas: 0, movimentos: 0 }, lojas: [], categorias: [] };
}
