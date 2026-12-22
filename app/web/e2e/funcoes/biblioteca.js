// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// A Biblioteca falsa: as funções `library_*` e as tabelas da estante, das notas e dos planos em memória, um PDF feito aqui
// (com índice, para o leitor abrir a sério) e a lição da Escola Sabatina. Nada sai para a internet.

const LIVROS = [
  ['Caminho a Cristo', 'Ellen G. White', 'ellen-white', 'pt', 'https://media4.egwwritings.org/pdf/pt_CC.pdf'],
  ['O Desejado de Todas as Nações', 'Ellen G. White', 'ellen-white', 'pt', 'https://media4.egwwritings.org/pdf/pt_DTN.pdf'],
  ['O Grande Conflito', 'Ellen G. White', 'ellen-white', 'pt', 'https://media4.egwwritings.org/pdf/pt_GC.pdf'],
  ['Pensamentos sobre Daniel e Apocalipse', 'Uriah Smith', 'profecia', 'pt', 'https://www.aplib.org/daniel.pdf'],
  ['History of the Sabbath', 'J. N. Andrews', 'sabado', 'en', 'https://archive.org/download/historyofsabbath/historyofsabbath.pdf'],
  ['O santuário em Hebreus', 'Universidade Andrews', 'biblia', 'en', 'https://digitalcommons.andrews.edu/dissertations/1'],
];
const paraSlug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const livrosDaBiblioteca = () => LIVROS.map(([title, author, area, language, external_url], i) => ({
  id: `lib${i}`, slug: paraSlug(title), title, author, area, language, external_url, kind: i === 5 ? 'estudo' : 'livro', description: '', edition: '', cover: '',
  file_size: 900000, access: 'free', book_id: null, variant: null, year: i === 3 ? 1897 : null, pages: i < 3 ? 6 : null, collection: '', source: ['Ellen G. White Estate', 'Ellen G. White Estate', 'Ellen G. White Estate', 'Adventist Pioneer Library', 'Internet Archive', 'Universidade Andrews'][i],
  download_count: 0, created: '2026-12-22T00:00:00Z', can_download: true, license: '', stored: false, likes_count: i === 0 ? 12 : 0, rating: i === 0 ? 4.5 : 0, rating_count: i === 0 ? 8 : 0,
}));

const LINHAS = [
  'A natureza e a Revelação, ambas dão testemunho do amor de Deus. Nosso Pai celeste', 'é a fonte de vida, de sabedoria e de felicidade. Contemplai as belas e maravilho-', 'sas obras da natureza. Considerai a sua admirável adaptação às necessidades.',
];
/** Um PDF de `paginas` páginas com texto, cabeçalho corrente, número e índice de capítulos (um por página). */
export function pdfDeTeste(paginas = 6) {
  const objectos = [];
  const novo = (corpo) => { objectos.push(corpo); return objectos.length; };
  const escapar = (t) => t.replace(/[\\()]/g, '\\$&').replace(/—/g, '\x97');
  const catalogo = novo(''); const arvore = novo(''); const indice = novo('');
  const letra = novo('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>');
  const ids = [];
  for (let n = 1; n <= paginas; n += 1) {
    const t = (x, y, tam, texto) => `BT /F1 ${tam} Tf ${x} ${y} Td (${escapar(texto)}) Tj ET`;
    const conteudo = [
      t(200, 740, 9, 'Caminho a Cristo'), t(260, 36, 9, String(n)), t(110, 690, 18, `Capítulo ${n} — A oração`),
      ...Array.from({ length: 6 }, (_, p) => LINHAS.map((l, i) => t(i ? 72 : 93, 640 - p * 66 - i * 18, 11, i === 0 && p === 0 ? `Página ${n}. ${l}` : l))).flat(),
    ].join('\n');
    const c = novo(`<< /Length ${Buffer.byteLength(conteudo, 'latin1')} >>\nstream\n${conteudo}\nendstream`);
    ids.push(novo(`<< /Type /Page /Parent ${arvore} 0 R /MediaBox [0 0 528 792] /Resources << /Font << /F1 ${letra} 0 R >> >> /Contents ${c} 0 R >>`));
  }
  const primeiro = objectos.length + 1;
  ids.forEach((p, i) => novo(`<< /Title (${escapar(`Capítulo ${i + 1}`)}) /Parent ${indice} 0 R /Dest [${p} 0 R /Fit]${i ? ` /Prev ${primeiro + i - 1} 0 R` : ''}${i < ids.length - 1 ? ` /Next ${primeiro + i + 1} 0 R` : ''} >>`));
  objectos[catalogo - 1] = `<< /Type /Catalog /Pages ${arvore} 0 R /Outlines ${indice} 0 R >>`;
  objectos[arvore - 1] = `<< /Type /Pages /Count ${ids.length} /Kids [${ids.map((i) => `${i} 0 R`).join(' ')}] >>`;
  objectos[indice - 1] = `<< /Type /Outlines /First ${primeiro} 0 R /Last ${primeiro + ids.length - 1} 0 R /Count ${ids.length} >>`;
  let pdf = '%PDF-1.4\n';
  const onde = objectos.map((o, i) => { const p = Buffer.byteLength(pdf, 'latin1'); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objectos.length + 1}\n0000000000 65535 f \n${onde.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer << /Size ${objectos.length + 1} /Root ${catalogo} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Luanda', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const mais = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const br = (iso) => iso.split('-').reverse().join('/');

/**
 * Põe a Biblioteca no servidor falso. `livros`: o catálogo; `acesso`: o que responde `library_access`; `pdf`: os bytes que as
 * fontes de fora devolvem. Devolve `{ livros, planos }` para o teste ver o que mudou.
 */
export async function porBiblioteca(page, servidor, { livros = livrosDaBiblioteca(), acesso = { allowed: false, rule: 'compra', signed_in: false, books: ['livro-caminho'] }, pdf = pdfDeTeste(), licao = null } = {}) {
  const liso = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const planos = [];
  Object.assign(servidor.rpc, {
    library_areas: () => Object.values(livros.reduce((m, l) => { const k = `${l.area}|${l.language}`; const x = (m[k] ||= { area: l.area, language: l.language, books: 0, studies: 0 }); x[l.kind === 'estudo' ? 'studies' : 'books'] += 1; return m; }, {})),
    library_list: (c) => {
      const l = livros.filter((x) => (!c.p_area || x.area === c.p_area) && (!c.p_language || x.language === c.p_language) && (!c.p_kind || x.kind === c.p_kind) && (!c.p_shelf || x.collection === c.p_shelf)
        && (!c.p_query || liso(c.p_query).split(/\s+/).every((w) => liso(`${x.title} ${x.author}`).includes(w))));
      return l.slice(c.p_offset, c.p_offset + c.p_limit).map((x) => ({ ...x, total: l.length }));
    },
    downloads_list: (c) => (c.p_key ? livros.filter((l) => l.id === c.p_key || l.slug === c.p_key) : []),
    library_books: (c) => livros.filter((l) => c.p_ids.includes(l.id)),
    library_talk: () => [{ download_id: livros[0].id, posts: 3 }],
    library_access: () => acesso,
    start_download: (c) => { const l = livros.find((x) => x.id === c.p_id); return { path: '', file_name: '', url: l?.external_url || '' }; },
    reading_calendar_token: () => 'a'.repeat(64),
    reading_plan_done: (c) => {
      const p = planos.find((x) => x.id === c.p_plan);
      if (c.p_undo) { const d = p.reading_plan_days.pop(); p.progress -= d?.amount || 0; } else { const n = c.p_page ? c.p_page - p.progress : 2; p.progress += n; p.reading_plan_days.push({ day: hoje(), amount: n }); }
      return p;
    },
  });
  Object.assign(servidor.tabelas, { library_shelf: [], library_notes: [], library_likes: [], library_ratings: [], reading_plans: planos });
  // Criar um plano ou uma nota devolve a linha gravada, como o PostgREST.
  let n = 0;
  await page.route(/\/rest\/v1\/(reading_plans|library_notes)(\?|$)/, async (r) => {
    if (r.request().method() !== 'POST') return r.fallback();
    const nome = r.request().url().includes('reading_plans') ? 'reading_plans' : 'library_notes';
    const corpo = r.request().postDataJSON();
    servidor.pedidos.push({ tipo: 'tabela', nome, metodo: 'POST', corpo, url: r.request().url() });
    n += 1;
    const linha = { id: `novo${n}`, status: 'activo', created: new Date().toISOString(), ...corpo };
    if (nome === 'reading_plans') planos.unshift({ ...linha, reading_plan_days: [] }); else servidor.tabelas.library_notes.push(linha);
    return r.fulfill({ status: 201, json: linha, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route(/^https:\/\/(media\d\.egwwritings\.org|sabbath-school-pdf\.adventech\.io)\//, (r) => r.fulfill({ body: pdf, contentType: 'application/pdf', headers: { 'access-control-allow-origin': '*' } }));
  await page.route('https://sabbath-school.adventech.io/**', (r) => {
    const u = r.request().url();
    if (licao) { const x = licao(u); if (x) return r.fulfill(x); }
    const h = hoje();
    const q = { id: '2026-04-pt', title: 'O Dom de Profecia', start_date: br(mais(h, -40)), end_date: br(mais(h, 40)), cover: '', credits: [{ name: 'Autores', value: 'Ellen G. White Estate' }] };
    const l = { id: '07', title: 'Bênçãos da Palavra Profética', start_date: br(mais(h, -2)), end_date: br(mais(h, 4)) };
    const json = (x) => r.fulfill({ json: x, headers: { 'access-control-allow-origin': '*' } });
    if (u.endsWith('/quarterlies/index.json')) return json([q]);
    if (/\/lessons\/\d+\/index\.json$/.test(u)) return json({ lesson: l, days: [], pdfs: [{ src: 'https://sabbath-school-pdf.adventech.io/a.pdf', title: l.title }] });
    if (/quarterlies\/[^/]+\/index\.json$/.test(u)) return json({ quarterly: q, lessons: [l] });
    return r.fulfill({ status: 404, body: '' });
  });
  await page.route(/^https:\/\/(archive\.org|cdn\.centrowhite\.org\.br)\//, (r) => r.fulfill({ contentType: 'text/html', body: '<p>O livro na fonte</p>' }));
  return { livros, planos };
}
