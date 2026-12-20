// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Os ficheiros das publicações anteriores do site ficam na publicação nova (análise crítica de 28/11).
//
// A Saúde do site mostrou, de 14 a 28/11, que 23 dos 25 erros eram «Failed to fetch dynamically imported module»: quem
// tinha a página aberta durante uma publicação pedia um ficheiro com o resumo antigo (/assets/Página-ab12cd34.js), que já
// não existia. Os nomes levam o resumo do conteúdo, por isso um ficheiro antigo nunca tapa um novo: junta-se à
// publicação nova o que as anteriores tinham, até `dias` dias (como a «protecção contra versões desencontradas» da
// Vercel).
//
//   node scripts/assets-anteriores.mjs <dist/app/web/assets> <pasta das anteriores> <pasta para a próxima> [dias]
//
// A pasta das anteriores tem o que a publicação anterior guardou (`assets/` e `idades.json`, o dia em que cada
// ficheiro apareceu); a da próxima fica com os ficheiros desta publicação e as idades, para o artefacto seguinte
// (.github/workflows/deploy-cloudflare.yml).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** O dia `n` dias antes de `hoje` (AAAA-MM-DD). */
export function diasAntes(hoje, n) {
  const d = new Date(`${hoje}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/**
 * Que ficheiros anteriores entram, e as idades que seguem para a próxima publicação. Um ficheiro desta publicação
 * guarda o dia em que apareceu pela primeira vez; um anterior entra se apareceu há `dias` dias ou menos.
 */
export function planear({ atuais, anteriores, idades = {}, hoje, dias = 7 }) {
  const limite = diasAntes(hoje, dias);
  const agora = new Set(atuais);
  const dia = (f) => (DIA.test(idades[f] || '') ? idades[f] : hoje);
  const copiar = anteriores.filter((f) => !agora.has(f) && dia(f) >= limite).sort();
  const seguintes = {};
  for (const f of atuais) seguintes[f] = dia(f);
  for (const f of copiar) seguintes[f] = dia(f);
  return { copiar, idades: seguintes };
}

function ficheiros(pasta) {
  return existsSync(pasta) ? readdirSync(pasta, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name) : [];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [atual, anterioresDir, proximaDir, diasTexto] = process.argv.slice(2);
  if (!atual || !anterioresDir || !proximaDir) {
    console.error('Uso: node scripts/assets-anteriores.mjs <dist/app/web/assets> <anteriores> <próxima> [dias]');
    process.exit(2);
  }
  const hoje = new Date().toISOString().slice(0, 10);
  let idades = {};
  try {
    idades = JSON.parse(readFileSync(join(anterioresDir, 'idades.json'), 'utf8'));
  } catch {
    idades = {};
  }
  const { copiar, idades: seguintes } = planear({
    atuais: ficheiros(atual),
    anteriores: ficheiros(join(anterioresDir, 'assets')),
    idades,
    hoje,
    dias: Number(diasTexto) || 7,
  });
  for (const f of copiar) copyFileSync(join(anterioresDir, 'assets', f), join(atual, f));
  mkdirSync(join(proximaDir, 'assets'), { recursive: true });
  for (const f of Object.keys(seguintes)) copyFileSync(join(atual, f), join(proximaDir, 'assets', f));
  writeFileSync(join(proximaDir, 'idades.json'), JSON.stringify(seguintes, null, 1));
  console.log(`Ficheiros das publicações anteriores: ${copiar.length} juntos; ${Object.keys(seguintes).length} seguem para a próxima.`);
}
