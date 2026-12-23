// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

import { playableVideoUrl } from './videoUrl.js';
export function hexToRgb(hex) {
  const h = (hex || '#1b365d').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function hexToHsl(hex) {
  let hStr = (hex || '#1b365d').replace('#', '');
  if (hStr.length === 3) {
    hStr = hStr.split('').map((c) => c + c).join('');
  }
  let r = parseInt(hStr.substring(0, 2), 16) / 255;
  let g = parseInt(hStr.substring(2, 4), 16) / 255;
  let b = parseInt(hStr.substring(4, 6), 16) / 255;

  let max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s, l = (max + min) / 2;

  if (max === min) {
    h = s = 0;
  } else {
    let d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }

  h = Math.round(h * 360);
  s = Math.round(s * 100);
  l = Math.round(l * 100);

  return `${h} ${s}% ${l}%`;
}

/** Luminância relativa, como a WCAG a define. */
export function relativeLuminance({ r, g, b }) {
  const canal = (v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
}

/** Razão de contraste entre duas cores. 1 é igual, 21 é preto sobre branco. */
export function contrastRatio(a, b) {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const BRANCO = { r: 255, g: 255, b: 255 };

const toHex = ({ r, g, b }) =>
  `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

/**
 * Alvo de contraste, com folga sobre os 4,5 da WCAG.
 *
 * Os 4,5 são o mínimo contra branco puro, mas poucos fundos da loja o são: há cinzentos
 * muito claros na faixa de livros, cartões com tinta da marca a 5% e caixas de destaque. Com
 * um alvo de 4,8 ainda sobrava um elemento a medir 4,45 sobre um desses fundos — falhava por
 * cinco centésimas.
 *
 * 5,2 cobre-os com margem e continua a parecer a cor da marca; passar muito disto já daria
 * um azul que ninguém reconheceria.
 */
const CONTRASTE_ALVO = 5.2;

/**
 * A mesma cor, escurecida só o suficiente para se ler sobre branco.
 *
 * A cor da marca desta loja (`#0ea5c9`) dá uma razão de 2,9 sobre branco — abaixo dos 4,5
 * que a WCAG pede para texto normal. Era a cor dos **preços**, que numa loja é o que mais
 * precisa de se ler, e do texto branco dentro dos botões e etiquetas que a usam como fundo.
 *
 * Escurece-se proporcionalmente, mantendo o tom: o azul continua o mesmo azul, só mais
 * fundo. Calcular em vez de fixar um valor faz com que isto continue certo se alguém mudar
 * a cor da marca no painel — que é precisamente o que o painel permite fazer.
 *
 * Devolve a cor original quando ela já passa.
 */
export function ensureContrastOnWhite(hex, minimo = CONTRASTE_ALVO) {
  const original = hexToRgb(hex);
  if (contrastRatio(original, BRANCO) >= minimo) return toHex(original);
  for (let p = 98; p >= 20; p -= 2) {
    const tentativa = {
      r: original.r * (p / 100),
      g: original.g * (p / 100),
      b: original.b * (p / 100),
    };
    if (contrastRatio(tentativa, BRANCO) >= minimo) return toHex(tentativa);
  }
  // Uma cor que nem a 20% chega é quase preta; aí o preto resolve e lê-se sempre.
  return '#000000';
}

/** As variáveis de CSS com as cores da loja. O pós-build põe-nas também no HTML, para o primeiro desenho já ter a cor certa. */
export function variaveisDoTema(settings = {}) {
  const primary = settings.primary_color || '#1b365d';
  const dark = settings.pwa_theme_color || '#0c4a6e';
  const { r, g, b } = hexToRgb(primary);
  const v = {};
  v['--brand-primary'] = primary;
  v['--brand-primary-rgb'] = `${r}, ${g}, ${b}`;
  // A cor viva da marca fica para decoração: barras, bordas, fundos de áreas grandes.
  v['--brand-primary-hsl'] = hexToHsl(primary);
  // A cor de destaque é o fundo do hover dos botões, com texto branco: também tem de se ler.
  v['--brand-accent-hsl'] = hexToHsl(ensureContrastOnWhite(settings.accent_color || primary));
  v['--brand-dark'] = dark;

  // `--brand-ink` é a variante legível, e é o `index.css` que decide onde ela entra: no tema
  // claro vai para `--primary`, no escuro fica a cor viva. Escrito aqui por `style`, ganhava
  // a qualquer regra do tema escuro e deixava texto escuro sobre fundo escuro no dia em que
  // alguém o activasse.
  const ink = ensureContrastOnWhite(primary);
  v['--brand-ink'] = ink;
  v['--brand-ink-hsl'] = hexToHsl(ink);

  const glassOn = settings.ui_glass_enabled !== false;
  const opacity = Number(settings.ui_glass_opacity) || 0.72;
  v['--glass-enabled'] = glassOn ? '1' : '0';
  v['--glass-opacity'] = String(Math.min(0.95, Math.max(0.5, opacity)));
  v['--glass-blur'] = glassOn ? '20px' : '0px';
  return v;
}

export function applyShopTheme(settings = {}) {
  const root = document.documentElement;
  for (const [nome, valor] of Object.entries(variaveisDoTema(settings))) root.style.setProperty(nome, valor);

  // Tema claro por defeito — evita ecrã em branco sem variáveis CSS
  root.classList.remove('dark');
  root.style.colorScheme = 'light';
}

/** Garante modo de fundo válido; volta a gradiente se media em falta. */
export function resolveShopBgMode(settings = {}) {
  const mode = settings.shop_bg_mode || 'gradient';
  if (mode === 'image' && !settings.shop_bg_image_url) return 'gradient';
  // Sem vídeo, ou com um endereço que o `<video>` não toca (um link do YouTube, por
  // exemplo): o fundo cai no gradiente em vez de ficar um rectângulo preto.
  if (mode === 'video' && !playableVideoUrl(settings.shop_bg_video_url)) return 'gradient';
  if (!['gradient', 'image', 'video', 'slides'].includes(mode)) return 'gradient';
  return mode;
}

export const shopDefaults = {
  shop_hero_title: 'Todos os Livros',
  shop_hero_subtitle: 'O catálogo completo da livraria — pesquisa avançada, pré-visualização e compra segura.',
  shop_hero_badge: 'Catálogo da livraria',
  shop_default_sort: 'featured',
  shop_per_page: 24,
  shop_show_featured: true,
  shop_show_collections: true,
  shop_show_low_stock: true,
  shop_grid_columns: 4,
};

/**
 * O véu dos banners com livros (revisão do estilo de 27/11, escolha 8): mais escuro do lado do texto e mais claro do lado
 * dos livros, para o texto se ler e as capas se verem.
 */
export function veuDoLadoDoTexto(opacidade) {
  const o = Number.isFinite(opacidade) ? Math.min(1, Math.max(0, opacidade)) : 0.55;
  const cor = (a) => `rgba(12, 74, 110, ${Math.round(a * 1000) / 1000})`;
  return `linear-gradient(90deg, ${cor(Math.min(1, o + 0.25))} 0%, ${cor(o)} 45%, ${cor(o * 0.45)} 100%)`;
}
