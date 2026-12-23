// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * A leitura automática da folha do relatório em papel (decisão do dono a 2/12: «a fotografia fica com o relatório e é
 * lida automaticamente»).
 *
 * Quem lê é o telemóvel: o leitor de texto do Google (ML Kit) no plugin «LeitorDeTexto» da aplicação Android
 * (LeitorDeTextoPlugin.java). Lê sem Internet e não manda a fotografia a lado nenhum. No site e no iPhone não há
 * leitor: o colportor escreve os números a olhar para a fotografia, como antes.
 *
 * O leitor devolve as linhas de texto com a sua caixa na fotografia. Aqui procura-se o rótulo de cada caixa da folha
 * (colporteurPrint.js: folhaSemanalPapel) e o número escrito à mão à direita dele, na mesma linha. Os algarismos à mão
 * nem sempre saem certos: os números lidos são uma proposta, e o colportor confere-os antes de enviar.
 */
import { pluginDoApp } from '@/lib/nativeApp';

/** As caixas da folha: a chave do formulário, as palavras do rótulo (sem acentos) e o maior número que faz sentido. */
export const CAMPOS_DA_FOLHA = [
  { campo: 'hours', rotulo: 'Horas', palavras: ['horas de trabalho', 'horas'], maximo: 168, decimal: true },
  { campo: 'visits', rotulo: 'Visitas', palavras: ['familias visitadas', 'casas', 'visitadas'], maximo: 2000 },
  { campo: 'prayers', rotulo: 'Orações', palavras: ['oracoes feitas', 'oracoes'], maximo: 2000 },
  { campo: 'free_literature', rotulo: 'Literatura', palavras: ['literatura oferecida', 'literatura'], maximo: 5000 },
  { campo: 'bible_studies', rotulo: 'Estudos bíblicos', palavras: ['inscricoes em estudos', 'estudos biblicos', 'inscricoes'], maximo: 500 },
  { campo: 'interests', rotulo: 'Interessados', palavras: ['interessados para o pastor', 'interessados para', 'para o pastor'], maximo: 500 },
  { campo: 'baptisms', rotulo: 'Baptismos', palavras: ['baptismos', 'batismos'], maximo: 200 },
];

const semAcentos = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Letras que o leitor confunde com algarismos escritos à mão, só dentro de um bocado que já é quase todo algarismos.
const CONFUSOES = { o: '0', O: '0', D: '0', Q: '0', l: '1', I: '1', i: '1', '|': '1', '!': '1', t: '1', z: '2', Z: '2', S: '5', s: '5', b: '6', G: '6', T: '7', B: '8', g: '9', q: '9' };

/**
 * O número de um bocado de texto escrito à mão («32», «12,5», «4O», «l5»), ou null. Só aceita um bocado em que pelo
 * menos metade dos caracteres já são algarismos, para não ler uma palavra como número.
 */
export function numeroDoTexto(texto, { decimal = false } = {}) {
  const t = String(texto || '').replace(/\s+/g, '');
  if (!t || t.length > 6) return null;
  // um só sinal numa caixa: «O» é um zero e «l» ou «I» um um
  if (/^[oOD]$/.test(t)) return 0;
  if (/^[lI|]$/.test(t)) return 1;
  const algarismos = (t.match(/[0-9]/g) || []).length;
  if (algarismos === 0 || algarismos * 2 < t.replace(/[.,]/g, '').length) return null;
  const limpo = [...t].map((c) => (/[0-9.,]/.test(c) ? c : CONFUSOES[c] ?? '')).join('');
  const m = decimal ? limpo.match(/^(\d{1,3})(?:[.,](\d))?$/) : limpo.match(/^(\d{1,4})$/);
  if (!m) return null;
  return decimal && m[2] ? Number(`${m[1]}.${m[2]}`) : Number(m[1]);
}

const centroY = (c) => c.y + c.h / 2;
const mesmaLinha = (a, b) => Math.abs(centroY(a) - centroY(b)) <= Math.max(a.h, b.h) * 0.9;

/** As linhas e as palavras do leitor numa lista só, cada uma com o texto e a caixa. */
function pecas(leitura) {
  const linhas = [];
  const palavras = [];
  for (const bloco of leitura?.blocos || []) {
    for (const l of bloco.linhas || []) {
      if (!l?.caixa) continue;
      linhas.push({ texto: l.texto || '', caixa: l.caixa });
      for (const e of l.elementos || []) if (e?.caixa) palavras.push({ texto: e.texto || '', caixa: e.caixa });
    }
  }
  return { linhas, palavras };
}

/**
 * Os números da folha, a partir do que o leitor viu: { valores: { hours: 32, … }, lidos, porLer: ['Baptismos', …] }.
 * Para cada caixa, o rótulo mais acima (os títulos de baixo também dizem «estudos bíblicos») e, à direita dele na mesma
 * linha, o primeiro número antes do rótulo da caixa vizinha.
 */
export function numerosDaFolha(leitura) {
  const { linhas, palavras } = pecas(leitura);
  // a parte de baixo (livros, interessados, experiências) não tem caixas: corta-se no título «Livros vendidos»
  const corte = linhas.find((l) => semAcentos(l.texto).includes('livros vendidos'))?.caixa;
  const deCima = (c) => !corte || c.y + c.h / 2 < corte.y;

  const rotulos = [];
  for (const def of CAMPOS_DA_FOLHA) {
    const candidatos = linhas
      .filter((l) => deCima(l.caixa) && def.palavras.some((p) => semAcentos(l.texto).includes(p)))
      .sort((a, b) => a.caixa.y - b.caixa.y);
    if (candidatos.length) rotulos.push({ def, linha: candidatos[0] });
  }

  const valores = {};
  for (const { def, linha } of rotulos) {
    // 1. o número na própria linha do rótulo («Horas de trabalho 32»)
    const resto = semAcentos(linha.texto).split(' ');
    const ultimo = resto[resto.length - 1];
    let valor = resto.length > 1 ? numeroDoTexto(ultimo, def) : null;
    // 2. senão, à direita do rótulo, na mesma linha, antes do rótulo da caixa vizinha
    if (valor == null) {
      const limite = Math.min(...rotulos
        .filter((r) => r.linha !== linha && mesmaLinha(r.linha.caixa, linha.caixa) && r.linha.caixa.x > linha.caixa.x)
        .map((r) => r.linha.caixa.x), Number.POSITIVE_INFINITY);
      const inicio = linha.caixa.x + linha.caixa.w * 0.6;
      const vizinhos = [...palavras, ...linhas]
        .filter((p) => p.caixa.x >= inicio && p.caixa.x < limite && mesmaLinha(p.caixa, linha.caixa)
          && !rotulos.some((r) => r.linha.caixa === p.caixa))
        .sort((a, b) => a.caixa.x - b.caixa.x);
      for (const p of vizinhos) {
        valor = numeroDoTexto(p.texto, def);
        if (valor != null) break;
      }
    }
    if (valor != null && valor >= 0 && valor <= def.maximo) valores[def.campo] = valor;
  }
  const porLer = CAMPOS_DA_FOLHA.filter((d) => !(d.campo in valores)).map((d) => d.rotulo);
  return { valores, lidos: Object.keys(valores).length, porLer };
}

/**
 * Juntar os números lidos ao formulário: os campos vazios (ou a zero) ficam com o número lido; os que o colportor já
 * escreveu com outro número ficam como estão e vêm em `diferentes`, para ele escolher.
 */
export function juntarAoFormulario(form, valores) {
  const novo = { ...form };
  const preenchidos = [];
  const diferentes = [];
  for (const [campo, v] of Object.entries(valores || {})) {
    const antes = String(form?.[campo] ?? '').trim();
    if (antes === '' || Number(antes) === 0) {
      novo[campo] = String(v);
      preenchidos.push(campo);
    } else if (Number(antes) !== Number(v)) {
      diferentes.push({ campo, antes, lido: v });
    }
  }
  return { form: novo, preenchidos, diferentes };
}

/** O plugin do leitor (só na aplicação Android), ou null. */
export const pluginLeitor = () => pluginDoApp('LeitorDeTexto', ['android']);

/**
 * A fotografia direita (a orientação da câmara aplicada) e no máximo com 2048 px, em JPEG base64, para o leitor.
 * Null se o navegador não o sabe fazer.
 */
export async function imagemParaLer(ficheiro, maximo = 2048) {
  try {
    if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return null;
    const bmp = await createImageBitmap(ficheiro, { imageOrientation: 'from-image' });
    const escala = Math.min(1, maximo / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * escala);
    canvas.height = Math.round(bmp.height * escala);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1] || null;
  } catch {
    return null;
  }
}

/**
 * Ler a folha numa fotografia: { valores, lidos, porLer } ou null sem leitor (o site, o iPhone, uma aplicação Android
 * antiga) ou quando a leitura falha. Nunca lança: a fotografia junta-se ao relatório na mesma.
 */
export async function lerFolha(ficheiro, { plugin = pluginLeitor, preparar = imagemParaLer } = {}) {
  try {
    const leitor = await plugin();
    if (!leitor?.ler) return null;
    const imagem = await preparar(ficheiro);
    if (!imagem) return null;
    const leitura = await leitor.ler({ imagem });
    return numerosDaFolha(leitura);
  } catch {
    return null;
  }
}
