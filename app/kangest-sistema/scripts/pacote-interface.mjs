// KanGest — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// O pacote do ecrã do KanGest, sem instalador (src-tauri/src/interface.rs; o dono, 1/12: «actualizar sem precisar de
// instalar uma nova versão sempre que precisar»).
//
//   node scripts/pacote-interface.mjs nativo [src-tauri]
//     A chave do código nativo: o SHA-256 das fontes Rust, igual ao do build.rs (`chave_do_nativo`). O teste
//     `a_chave_do_nativo_e_a_do_script` confere que as duas dão o mesmo.
//
//   node scripts/pacote-interface.mjs pacote <dist> <saida.kgi> --versao 1.4.12+e271 --numero 271 [--notas "…"] [--raiz src-tauri]
//     O pacote: JSON em gzip com os ficheiros do ecrã (o `vite build`), a versão, o número e a chave do nativo. Escreve
//     no stdout o que vai para o manifesto (sem a assinatura, que o `tauri signer` faz a seguir).
//
// Sem dependências: corre no Actions antes do `npm ci` e em qualquer Node 18 ou mais recente.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const AQUI = dirname(fileURLToPath(import.meta.url));
// Têm de ser os mesmos do build.rs (FICHEIROS_DO_NATIVO e PASTAS_DO_NATIVO).
const FICHEIROS_DO_NATIVO = ['Cargo.toml', 'Cargo.lock', 'tauri.conf.json', 'build.rs'];
const PASTAS_DO_NATIVO = ['src', 'migrations', 'capabilities'];

function ficheirosDe(pasta) {
  let v = [];
  let entradas;
  try {
    entradas = readdirSync(pasta, { withFileTypes: true });
  } catch {
    return v;
  }
  for (const e of entradas) {
    const p = join(pasta, e.name);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) v = v.concat(ficheirosDe(p));
    else v.push(p);
  }
  return v;
}

/** CRLF como LF (só o CR que vem antes de um LF), como no build.rs. */
function semCrlf(b) {
  const out = Buffer.alloc(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i += 1) {
    if (b[i] === 0x0d && b[i + 1] === 0x0a) continue;
    out[n] = b[i];
    n += 1;
  }
  return out.subarray(0, n);
}

/** A chave do código nativo (o SHA-256 das fontes, por ordem do caminho em bytes). */
export function chaveDoNativo(raiz) {
  const todos = [...FICHEIROS_DO_NATIVO.map((f) => join(raiz, f)), ...PASTAS_DO_NATIVO.flatMap((p) => ficheirosDe(join(raiz, p)))];
  const nomes = todos
    .filter((p) => {
      try {
        return statSync(p).isFile();
      } catch {
        return false;
      }
    })
    .map((p) => [relative(raiz, p).split(sep).join('/'), p])
    .sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])));
  const h = createHash('sha256');
  for (const [nome, caminho] of nomes) {
    const dados = semCrlf(readFileSync(caminho));
    h.update(nome);
    h.update('\n');
    h.update(String(dados.length));
    h.update('\n');
    h.update(dados);
    h.update('\n');
  }
  return h.digest('hex');
}

function opcao(args, nome, porOmissao = null) {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : porOmissao;
}

/** O pacote do ecrã a partir da pasta do `vite build`. */
export function fazerPacote({ dist, versao, numero, notas = null, raiz }) {
  const ficheiros = {};
  for (const p of ficheirosDe(dist)) {
    ficheiros[`/${relative(dist, p).split(sep).join('/')}`] = readFileSync(p).toString('base64');
  }
  if (!ficheiros['/index.html']) throw new Error(`${dist} não tem o index.html: corra primeiro o vite build.`);
  const json = { formato: 1, versao, numero, nativo: chaveDoNativo(raiz), criado_em: new Date().toISOString(), notas, ficheiros };
  return { dados: gzipSync(Buffer.from(JSON.stringify(json)), { level: 9 }), nativo: json.nativo, ficheiros: Object.keys(ficheiros).length };
}

const [comando, ...args] = process.argv.slice(2);
const raizPorOmissao = resolve(AQUI, '..', 'src-tauri');
if (comando === 'nativo') {
  process.stdout.write(`${chaveDoNativo(resolve(args[0] || raizPorOmissao))}\n`);
} else if (comando === 'pacote') {
  const [dist, saida] = args;
  const versao = opcao(args, 'versao');
  const numero = Number(opcao(args, 'numero'));
  if (!dist || !saida || !versao || !Number.isInteger(numero) || numero <= 0) {
    console.error('Uso: pacote <dist> <saida.kgi> --versao 1.4.12+e271 --numero 271 [--notas "…"] [--raiz src-tauri]');
    process.exit(2);
  }
  const p = fazerPacote({ dist: resolve(dist), versao, numero, notas: opcao(args, 'notas'), raiz: resolve(opcao(args, 'raiz') || raizPorOmissao) });
  writeFileSync(saida, p.dados);
  const sha256 = createHash('sha256').update(p.dados).digest('hex');
  process.stdout.write(`${JSON.stringify({ versao, numero, nativo: p.nativo, sha256, tamanho: p.dados.length, ficheiros: p.ficheiros })}\n`);
} else if (comando) {
  console.error(`Comando desconhecido: ${comando} (nativo ou pacote).`);
  process.exit(2);
}
