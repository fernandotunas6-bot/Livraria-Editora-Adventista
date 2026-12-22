// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// À parte do gerador de PDF, para quem só precisa de passar um ficheiro à aplicação do telemóvel não o descarregar também.

/** Os bytes de um `data:…;base64,…`, ou null. */
export function bytesDoEndereco(endereco) {
  const m = /^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(endereco || ''));
  if (!m) return null;
  try { return Uint8Array.from(atob(m[2].replace(/\s+/g, '')), (c) => c.charCodeAt(0)); } catch { return null; }
}
/** Os bytes em base64, aos bocados (um ficheiro inteiro nos argumentos de uma função rebenta a pilha). */
export function emBase64(bytes) {
  let t = '';
  for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(t);
}
