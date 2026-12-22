// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Desenha os ícones que cada aplicação usa, e só esses: `node scripts/icones/gerar.mjs`.
 *
 * Lê os `import { … } from '@/icones'` do código, procura cada nome em scripts/icones/mapa.mjs e escreve
 * app/web/src/icones/ e app/kangest-sistema/src/icones/index.ts. Corre-se depois de usar um ícone novo; o build falha se
 * faltar um. No site cada ícone tem o seu ficheiro, para o Rollup o pôr no bloco da página que o usa: num ficheiro só, a
 * página inicial levava os do painel. O KanGest lê-os do disco e fica com um ficheiro. Os desenhos vêm do pacote `@phosphor-icons/core`, descarregado para uma pasta temporária (nenhuma
 * das aplicações depende dele), ou de `--fonte <pasta assets>`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHEIOS, MAPA, SEM_SOMBRA } from './mapa.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VERSAO = '2.1.1';
export const APLICACOES = [
  { pasta: 'app/web/src', saida: 'app/web/src/icones/index.js', dono: 'Livraria Editora Adventista', separados: true },
  { pasta: 'app/kangest-sistema/src', saida: 'app/kangest-sistema/src/icones/index.ts', dono: 'KanGest' },
];

function ficheiros(pasta) {
  return fs.readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    const f = path.join(pasta, e.name);
    if (e.isDirectory()) return e.name === 'icones' ? [] : ficheiros(f);
    return /\.(jsx?|tsx?)$/.test(e.name) ? [f] : [];
  });
}

/** Os nomes que o código de uma aplicação importa de `@/icones` (os tipos não contam). */
export function nomesUsados(pasta) {
  const nomes = new Set();
  for (const f of ficheiros(path.join(RAIZ, pasta))) {
    const t = fs.readFileSync(f, 'utf8');
    for (const [, tipo, lista] of t.matchAll(/(?:import|export)\s+(type\s+)?\{([^}]*)\}\s+from\s+['"]@\/icones['"]/g)) {
      if (tipo) continue;
      for (const p of lista.replace(/\/\/.*$/gm, '').split(',').map((x) => x.trim()).filter(Boolean)) {
        if (!p.startsWith('type ')) nomes.add(p.split(/\s+as\s+/)[0]);
      }
    }
  }
  return [...nomes].sort();
}

/** Os nomes que o ficheiro gerado de uma aplicação exporta. */
export function nomesGerados(saida) {
  return [...fs.readFileSync(path.join(RAIZ, saida), 'utf8').matchAll(/^export (?:const (\w+) = |\{ (\w+) \} from)/gm)].map((m) => m[1] || m[2]).sort();
}

function fonte() {
  const i = process.argv.indexOf('--fonte');
  if (i > 0) return { assets: path.resolve(process.argv[i + 1]), limpar: () => {} };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'icones-'));
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const [tgz] = JSON.parse(execFileSync(npm, ['pack', `@phosphor-icons/core@${VERSAO}`, '--json', '--pack-destination', tmp], { encoding: 'utf8', shell: process.platform === 'win32' }));
  execFileSync('tar', ['-xzf', tgz.filename], { cwd: tmp });
  return { assets: path.join(tmp, 'package/assets'), limpar: () => fs.rmSync(tmp, { recursive: true, force: true }) };
}

const caminhos = (assets, peso, desenho) => {
  const f = path.join(assets, peso, `${desenho}${peso === 'regular' ? '' : `-${peso}`}.svg`);
  return [...fs.readFileSync(f, 'utf8').matchAll(/<path d="([^"]+)"([^>]*)>/g)].map(([, d, resto]) => ({ d, sombra: resto.includes('opacity') }));
};

function escrever({ pasta, saida, dono, separados }, assets) {
  const nomes = nomesUsados(pasta);
  const semDesenho = nomes.filter((n) => !MAPA[n]);
  if (semDesenho.length) throw new Error(`${pasta}: sem desenho em scripts/icones/mapa.mjs: ${semDesenho.join(', ')}`);
  const cabecalho = `// ${dono} — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
// Desenhos: Phosphor Icons (https://phosphoricons.com), © Phosphor Icons, licença MIT.
// GERADO por scripts/icones/gerar.mjs a partir de scripts/icones/mapa.mjs: não se muda à mão.
`;
  const definicao = (nome) => {
    const desenho = MAPA[nome];
    const linha = caminhos(assets, 'regular', desenho).map((p) => p.d).join('');
    const sombra = SEM_SOMBRA.test(desenho) ? '' : caminhos(assets, 'duotone', desenho).filter((p) => p.sombra).map((p) => p.d).join('');
    const cheio = CHEIOS.includes(desenho) ? caminhos(assets, 'fill', desenho).map((p) => p.d).join('') : '';
    const args = [nome, linha, ...(sombra || cheio ? [sombra] : []), ...(cheio ? [cheio] : [])].map((x) => `'${x}'`);
    return `export const ${nome} = /* @__PURE__ */ icone(${args.join(', ')});`;
  };
  const destino = path.join(RAIZ, saida);
  if (separados) {
    const desenhos = path.join(path.dirname(destino), 'desenhos');
    fs.rmSync(desenhos, { recursive: true, force: true });
    fs.mkdirSync(desenhos, { recursive: true });
    for (const n of nomes) fs.writeFileSync(path.join(desenhos, `${n}.js`), `${cabecalho}import { icone } from '../icone';\n\n${definicao(n)}\n`);
    fs.writeFileSync(destino, `${cabecalho}\n${nomes.map((n) => `export { ${n} } from './desenhos/${n}';`).join('\n')}\n`);
  } else {
    fs.writeFileSync(destino, `${cabecalho}import { icone } from './icone';\n\nexport type { IconeTipo } from './icone';\n\n${nomes.map(definicao).join('\n')}\n`);
  }
  return nomes.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { assets, limpar } = fonte();
  try {
    for (const a of APLICACOES) console.log(`${a.saida}: ${escrever(a, assets)} ícones`);
  } finally {
    limpar();
  }
}
