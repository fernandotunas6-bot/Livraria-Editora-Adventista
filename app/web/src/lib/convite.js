// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O convite de um amigo (livrariaadventista.ao/?amigo=ABC234): fica guardado 30 dias neste aparelho, até a pessoa criar conta.
// Quem decide se conta é a base de dados (só para quem ainda não comprou). Sem imports: corre no arranque de todas as páginas.
const CHAVE = 'livraria_convite';
const DIAS = 30;

export const limparCodigo = (v) => { const c = String(v || '').trim().toUpperCase(); return /^[A-HJ-NP-Z2-9]{6}$/.test(c) ? c : ''; };

export function captarConvite(search, { store = globalThis.localStorage, agora = Date.now() } = {}) {
  const codigo = limparCodigo(new URLSearchParams(search || '').get('amigo'));
  if (codigo) try { store?.setItem(CHAVE, JSON.stringify({ codigo, em: agora })); } catch { /* sem armazenamento */ }
  return codigo;
}

export function conviteCaptado({ store = globalThis.localStorage, agora = Date.now() } = {}) {
  try {
    const { codigo, em } = JSON.parse(store?.getItem(CHAVE) || '{}');
    return codigo && agora - Number(em) <= DIAS * 86400000 ? limparCodigo(codigo) : '';
  } catch { return ''; }
}

export function esquecerConvite(store = globalThis.localStorage) {
  try { store?.removeItem(CHAVE); } catch { /* sem armazenamento */ }
}

export const enderecoDoConvite = (codigo, origem = window.location.origin) => `${origem}/?amigo=${codigo}`;
