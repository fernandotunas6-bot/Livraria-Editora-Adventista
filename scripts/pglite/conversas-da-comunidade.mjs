// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Conversar na comunidade (migrações 20261222200000_conversas_da_comunidade e 20261222220000_melhorias_das_conversas): a sala dos leitores e as mensagens privadas.
//   PGLITE_MODULE=… node scripts/pglite/conversas-da-comunidade.mjs supabase/migrations
// Instruções em base.mjs. Quem lê o quê, quem começa, as três primeiras mensagens, bloquear, desligar, denunciar, apagar,
// os links, os avisos e a conta apagada.
import { freshDb } from './base.mjs';

let ok = 0;
let fail = 0;
const check = (name, cond, extra) => {
  if (cond) ok++;
  else { fail++; console.log('FALHOU:', name, extra === undefined ? '' : JSON.stringify(extra)); }
};
const raises = async (name, fn, re) => {
  try { await fn(); fail++; console.log('FALHOU (devia recusar):', name); }
  catch (e) { if (re && !re.test(e.message)) { fail++; console.log('FALHOU (mensagem):', name, '→', e.message); } else ok++; }
};

const db = await freshDb(process.argv[2]);
const q = async (s, p = []) => (await db.query(s, p)).rows;
const as = (sub, sql, params = []) => db.transaction(async (tx) => {
  const papel = sub ? 'authenticated' : 'anon';
  await tx.query(`select set_config('request.jwt.claim.role', $2, true), set_config('request.jwt.claim.sub', $1, true),
                         set_config('request.headers', '{}', true)`, [sub || '', papel]);
  await tx.exec(`set local role ${papel}`);
  return (await tx.query(sql, params)).rows;
});
const um = async (sub, sql, params = []) => Object.values((await as(sub, sql, params))[0])[0];

await q(`create schema if not exists realtime`);
await q(`create table if not exists realtime.ensaio (topic text, event text, payload jsonb, privado boolean)`);
await q(`create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
         returns void language sql as $f$ insert into realtime.ensaio values (topic, event, payload, private) $f$`);
const sinais = async () => {
  const r = await q(`select topic, event, payload, privado from realtime.ensaio where event in ('sala', 'conversas')`);
  await q(`delete from realtime.ensaio`);
  return r;
};

const conta = async (email, nome, { nivel = 'leitor', role = 'member', permissions = null } = {}) => {
  const [u] = await q(`insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id`, [email]);
  await q(`update public.profiles set name = $2, reader_level = $3, role = $4, permissions = $5 where id = $1`, [u.id, nome, nivel, role, permissions]);
  const [p] = await q(`select reader_key from public.profiles where id = $1`, [u.id]);
  return { id: u.id, key: p.reader_key, nome };
};
const ana = await conta('ana@exemplo.ao', 'Ana Paula');
const rui = await conta('rui@exemplo.ao', 'Rui Cândido');
const eva = await conta('eva@exemplo.ao', 'Eva');
const novo = await conta('novo@exemplo.ao', 'Nando Novo', { nivel: 'novo' });
const calada = await conta('calada@exemplo.ao', 'Cliente Calada');
const moderador = await conta('comunidade@loja.ao', 'Moderador', { role: 'manager', permissions: { manage_catalog: true } });
const caixa = await conta('caixa@loja.ao', 'Caixa', { role: 'manager', permissions: { manage_orders: true } });

const enviar = (quem, chat, texto, resposta = null) => um(quem.id, 'select public.community_chat_send($1, $2, $3)', [chat, texto, resposta]).then(Number);
const ler = (quem, chat, antes = null, limite = 60) => um(quem.id, 'select public.community_chat_read($1, $2, $3)', [chat, antes, limite]);
const abrir = (quem, outro) => um(quem.id, 'select public.community_chat_open($1)', [outro.key]);
const minhas = (quem, aberta = null) => um(quem.id, 'select public.community_chats_mine($1)', [aberta]);
const barreira = async (quem, chat) => (await minhas(quem, chat)).find((c) => c.id === chat)?.barreira;
const procurar = (quem, texto, chat = null) => um(quem.id, 'select public.community_chat_search($1, $2)', [texto, chat]);
const pessoas = (quem, texto = null) => um(quem.id, 'select public.community_chat_people($1)', [texto]);
const porLer = (quem) => um(quem.id, 'select public.community_chat_unread()').then(Number);
const denunciar = (quem, id, motivo = '') => as(quem.id, 'select public.community_chat_report($1, $2)', [id, motivo]);
const apagar = (quem, id) => as(quem.id, 'select public.community_chat_delete($1)', [id]);
const avisos = (quem) => q(`select title, body, href, read_at from public.customer_notifications where customer_id = $1 and href like '/comunidade/mensagens/%' order by id`, [quem.id]);
// O limite por minuto não é o que se ensaia aqui: limpa-se entre cenários.
const semLimites = () => q(`delete from private.rate_limits where bucket like 'comunidade%'`);

// ---------------------------------------------------------------------------
// 1. A sala dos leitores
// ---------------------------------------------------------------------------
await raises('sem conta não se lê a sala', () => as(null, `select public.community_chat_read('sala')`), /permission denied/);
for (const t of ['community_chats', 'community_chat_messages', 'community_chat_reads', 'community_chat_reports']) {
  await raises(`ninguém lê ${t} pela API`, () => as(ana.id, `select * from public.${t}`), /permission denied/);
}
const s1 = await enviar(ana, 'sala', '  Bom dia a todos!\r\n\r\n\r\n\r\nQue estão a ler?  ');
let sala = await ler(rui, 'sala');
check('quem entra vê a mensagem, com o nome e a chave pública de quem a escreveu', sala.length === 1 && sala[0].autor_nome === 'Ana Paula'
  && sala[0].autor_chave === ana.key && sala[0].autor_lado === 'leitor' && sala[0].minha === false && await barreira(rui, 'sala') === '', sala);
// O ecrã é o mesmo das conversas da colportagem: os campos têm de ser os mesmos (colportagem_mensagens_ler).
check('os campos são os do módulo de chat da app', ['id', 'autor_nome', 'autor_lado', 'minha', 'corpo', 'created', 'anexo', 'responde', 'vistas', 'nova'].every((c) => c in sala[0]), sala[0]);
check('o texto fica limpo', sala[0].corpo === 'Bom dia a todos!\n\nQue estão a ler?', sala[0].corpo);
check('nunca vem o id da conta nem o email', !JSON.stringify(sala).includes(ana.id) && !JSON.stringify(sala).includes('exemplo.ao'));
check('à primeira visita nada aparece como novo', sala[0].nova === false);
let sinal = await sinais();
check('a sala manda um sinal público, sem dados', sinal.length === 1 && sinal[0].topic === 'comunidade' && sinal[0].event === 'sala'
  && sinal[0].privado === false && JSON.stringify(sinal[0].payload) === '{}', sinal);
const s2 = await enviar(novo, 'sala', 'Estou a ler «O Grande Conflito».', s1);
check('uma conta nova também fala na sala, e a resposta traz a citação', (await ler(ana, 'sala')).at(-1).responde?.id === s1);
let aviso = await avisos(ana);
check('quem recebe uma resposta na sala é avisado, sem o texto; os outros não', aviso.length === 1 && aviso[0].title === 'Resposta de Nando Novo'
  && aviso[0].href === '/comunidade/mensagens/sala' && !aviso[0].body.includes('Conflito') && (await avisos(rui)).length === 0 && (await avisos(novo)).length === 0, aviso);
check('ao voltar à sala, o aviso fica lido', aviso[0].read_at !== null);
const daSala = (await minhas(rui))[0];
check('na lista, a sala vem primeiro, com a última mensagem e as que faltam ler', daSala.id === 'sala' && daSala.tipo === 'sala' && daSala.nao_lidas === 1
  && daSala.ultima.corpo === 'Estou a ler «O Grande Conflito».' && daSala.ultima.autor === 'Nando Novo', daSala);
check('com os campos da lista da app', ['id', 'tipo', 'titulo', 'created', 'ultima_em', 'ultima', 'nao_lidas'].every((c) => c in daSala), daSala);
check('quem nunca entrou na sala não tem uma pilha por ler', (await minhas(eva))[0].nao_lidas === 0);
sala = await ler(rui, 'sala');
check('as que chegaram depois vêm marcadas como novas', sala.find((m) => m.id === s2).nova === true && sala.find((m) => m.id === s1).nova === false);
check('depois de ler, nada por ler', (await minhas(rui))[0].nao_lidas === 0);
await raises('mensagem vazia', () => enviar(ana, 'sala', ' \n '), /Escreva a mensagem/);
await raises('mensagem demasiado comprida', () => enviar(ana, 'sala', 'x'.repeat(2001)), /2000 caracteres/);
await raises('não se responde a uma mensagem que não há', () => enviar(ana, 'sala', 'Sim', 999999), /já não existe/);
await raises('uma conversa que não há', () => enviar(ana, 'nao-existe', 'Olá'), /já não está disponível/);

// links: as mesmas regras das publicações
await raises('um site adulto não entra', () => enviar(ana, 'sala', 'vejam https://pornhub.com/x'), /conteúdo adulto/);
await raises('um encurtador não entra', () => enviar(ana, 'sala', 'vejam https://bit.ly/abc'), /encurtados/);
const comLink = await enviar(ana, 'sala', 'O livro está em https://centrowhite.org.br/livro e em https://mau.example/isca');
check('os sites novos vão ao filtro', (await q(`select host from private.community_host_checks where host in ('centrowhite.org.br', 'mau.example')`)).length === 2);
await q(`insert into public.community_blocked_domains (domain, category) values ('mau.example', 'malicioso')`);
check('um site que passa a bloqueado oculta a mensagem', !(await ler(rui, 'sala')).some((m) => m.id === comLink));

// três denúncias
await semLimites();
const ma = await enviar(eva, 'sala', 'Compre já, promoção!');
await raises('não se denuncia a própria mensagem', () => denunciar(eva, ma), /é sua/);
await denunciar(ana, ma, 'Spam ou publicidade');
await denunciar(ana, ma, 'Spam ou publicidade');
await denunciar(rui, ma, 'Spam ou publicidade');
check('com duas denúncias ainda se vê (a mesma pessoa conta uma vez)', (await ler(novo, 'sala')).some((m) => m.id === ma));
await denunciar(novo, ma, 'Outro motivo');
check('à terceira fica oculta', !(await ler(novo, 'sala')).some((m) => m.id === ma));
await raises('um cliente não vê a fila', () => um(ana.id, 'select public.community_chat_queue()'), /gere a comunidade/);
await raises('nem quem é da equipa sem essa permissão', () => um(caixa.id, 'select public.community_chat_queue()'), /gere a comunidade/);
let fila = await um(moderador.id, 'select public.community_chat_queue()');
check('a equipa vê as denunciadas e as ocultas da sala, com os motivos', fila.length === 2 && fila[0].id === ma && fila[0].reports === 3 && fila[0].hidden
  && fila[0].reasons.length === 2 && fila[0].name === 'Eva' && fila[0].to === null && fila[1].note.startsWith('Link bloqueado'), fila);
await as(moderador.id, `select public.community_chat_moderate($1, 'mostrar')`, [ma]);
check('«mostrar» volta a pô-la na sala e limpa as denúncias', (await ler(novo, 'sala')).some((m) => m.id === ma)
  && (await q('select count(*)::int as n from public.community_chat_reports'))[0].n === 0);
await as(moderador.id, `select public.community_chat_moderate($1, 'ocultar')`, [ma]);
check('«ocultar» tira-a outra vez', !(await ler(novo, 'sala')).some((m) => m.id === ma));
await as(moderador.id, `select public.community_chat_moderate($1, 'apagar')`, [ma]);
check('«apagar» apaga-a', (await q('select 1 from public.community_chat_messages where id = $1', [ma])).length === 0);
await raises('um cliente não modera', () => as(ana.id, `select public.community_chat_moderate($1, 'apagar')`, [s1]), /gere a comunidade/);

// bloquear alguém esconde-o da sala
await as(rui.id, `insert into public.community_blocks (blocked_key, blocked_name) values ($1, 'Ana Paula')`, [ana.key]);
sala = await ler(rui, 'sala');
check('quem bloqueei não aparece na sala, nem citado', sala.every((m) => m.autor_nome !== 'Ana Paula') && sala.find((m) => m.id === s2).responde === null, sala);
check('nem na procura', (await procurar(rui, 'bom dia')).length === 0 && (await procurar(eva, 'bom dia')).length === 1);
await as(rui.id, `delete from public.community_blocks where blocked_key = $1`, [ana.key]);

// páginas
await semLimites();
for (let i = 1; i <= 6; i++) await enviar(rui, 'sala', `Mensagem ${i}`);
const p1 = await ler(ana, 'sala', null, 4);
const p2 = await ler(ana, 'sala', p1[0].id, 4);
check('lê-se por páginas, da mais antiga para a mais recente', p1.length === 4 && p1.at(-1).corpo === 'Mensagem 6' && p1[0].corpo === 'Mensagem 3'
  && p2.at(-1).corpo === 'Mensagem 2', [p1, p2]);
await semLimites();
for (let i = 0; i < 20; i++) await enviar(eva, 'sala', `Rajada ${i}`);
await raises('no máximo 20 por minuto', () => enviar(eva, 'sala', 'Mais uma'), /espere um minuto/);

// ---------------------------------------------------------------------------
// 2. Com quem se pode falar
// ---------------------------------------------------------------------------
const nomes = async (quem, texto) => (await pessoas(quem, texto)).map((p) => p.name).sort();
check('a lista só mostra quem já aparece na comunidade, e nunca o próprio', (await nomes(ana)).join() === 'Eva,Nando Novo,Rui Cândido', await nomes(ana));
check('procura sem acentos nem maiúsculas', (await nomes(ana, 'candido')).join() === 'Rui Cândido');
check('quem comprou e nunca participou não é mostrado', (await nomes(ana, 'calada')).length === 0);
await raises('nem se lhe escreve com a chave na mão', () => abrir(ana, calada), /não está a receber mensagens/);
await raises('uma chave inventada', () => abrir(ana, { key: 'xpto' }), /já não está na comunidade/);
await raises('ninguém fala consigo mesmo', () => abrir(ana, ana), /própria conta/);
await raises('uma conta nova não começa conversas privadas', () => abrir(novo, ana), /Leitores da comunidade/);
await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, start_date) values ('CPT-0001', 'Nando Novo', '923200001', 'activo', $1, '2026-02-01')`, [novo.id]);
check('mas um colportor activo já as começa, mesmo sem ter comprado livros', String(await abrir(novo, eva)).startsWith('leitor-'));
await q(`delete from public.colporteurs where profile_id = $1`, [novo.id]);
await raises('sem conta não se vê ninguém', () => as(null, 'select public.community_chat_people()'), /permission denied/);

// ---------------------------------------------------------------------------
// 3. Uma conversa privada
// ---------------------------------------------------------------------------
await semLimites();
await sinais();
const chat = await abrir(ana, novo);
check('é uma por par, seja quem for que a abre', chat === await abrir(novo, ana) && chat !== await abrir(rui, novo));
check('aberta e sem mensagens, não aparece na lista de ninguém', (await minhas(ana)).length === 1 && (await minhas(novo)).length === 1);
check('a não ser na de quem a tem aberta', (await minhas(ana, chat)).at(-1).titulo === 'Nando Novo' && (await minhas(ana, chat)).at(-1).tipo === 'leitor'
  && (await minhas(rui, chat)).every((c) => c.id !== chat));
const m1 = await enviar(ana, chat, 'Olá, Nando! Já acabou o livro?');
sinal = await sinais();
check('o sinal vai só às duas contas, sem o texto', sinal.length === 2 && sinal.every((s) => s.event === 'conversas' && s.privado && s.payload.chat === chat && Object.keys(s.payload).length === 1)
  && sinal.map((s) => s.topic).sort().join() === [`conta:${ana.id}`, `conta:${novo.id}`].sort().join(), sinal);
check('a outra pessoa vê-a na lista, por ler', (await porLer(novo)) === 1 && (await minhas(novo))[1].titulo === 'Ana Paula' && (await minhas(novo))[1].nao_lidas === 1);
let av = await avisos(novo);
check('chega um aviso com o nome e sem o texto', av.length === 1 && av[0].title === 'Mensagem de Ana Paula' && av[0].href === `/comunidade/mensagens/${chat}`
  && !av[0].body.includes('livro'), av);
await enviar(ana, chat, 'Diga-me o que achou.');
check('um aviso por conversa, até a ler', (await avisos(novo)).length === 1);
await raises('um terceiro não lê', () => ler(rui, chat), /já não está disponível/);
await raises('nem escreve', () => enviar(rui, chat, 'Olá'), /já não está disponível/);
await raises('nem denuncia', () => denunciar(rui, m1), /já não existe/);
await raises('nem a equipa a lê', () => ler(moderador, chat), /já não está disponível/);
await enviar(ana, chat, 'Fico à espera.');
await raises('à quarta sem resposta, espera', () => enviar(ana, chat, 'Então?'), /Espere pela resposta/);
await apagar(ana, m1);
await raises('apagar uma das três não dá direito a outra', () => enviar(ana, chat, 'Então?'), /Espere pela resposta/);
check('e o ecrã sabe porquê', await barreira(ana, chat) === 'espera');
let doNovo = await ler(novo, chat);
check('ao abrir, as mensagens vêm como novas e o aviso fica lido', doNovo.length === 2 && doNovo.every((m) => m.nova)
  && (await avisos(novo))[0].read_at !== null && (await porLer(novo)) === 0, doNovo);
check('quem escreveu passa a ver que foram lidas', (await ler(ana, chat)).every((m) => m.vistas === 1)
  && (await sinais()).some((s) => s.topic === `conta:${ana.id}` && s.payload.visto === true));
const r1 = await enviar(novo, chat, 'Acabei ontem!', doNovo[0].id);
check('uma conta nova responde a quem lhe escreveu', (await ler(ana, chat)).at(-1).responde?.corpo === 'Diga-me o que achou.' && r1 > 0);
for (let i = 0; i < 4; i++) await enviar(ana, chat, `Que bom ${i}`);
check('depois da resposta já não há espera', await barreira(ana, chat) === '');
check('procurar encontra o que é meu, e só a mim', (await procurar(ana, 'ACABEI')).length === 1 && (await procurar(ana, 'acabei'))[0].conversa_id === chat
  && (await procurar(rui, 'acabei')).length === 0 && (await procurar(ana, 'acabei', 'sala')).length === 0);
const comAcento = await enviar(novo, chat, 'O CAPÍTULO da Criação é o melhor.');
check('os acentos não contam, nem os que se escrevem nem os que faltam', (await procurar(ana, 'capitulo'))[0]?.id === comAcento && (await procurar(ana, 'criação é'))[0]?.id === comAcento
  && (await procurar(ana, 'criacao'))[0]?.id === comAcento && (await procurar(ana, 'nândo'))[0]?.id === comAcento);
check('% e _ procuram-se à letra', (await procurar(ana, '%%')).length === 0);
await raises('com uma letra só não se procura', () => procurar(ana, 'a'), /2 letras/);

// ---------------------------------------------------------------------------
// 4. Bloquear e desligar
// ---------------------------------------------------------------------------
await semLimites();
await as(novo.id, `insert into public.community_blocks (blocked_key, blocked_name) values ($1, 'Ana Paula')`, [ana.key]);
await raises('quem foi bloqueado não escreve, e não sabe que foi bloqueado', () => enviar(ana, chat, 'Olá?'), /não está a receber mensagens/);
await raises('quem bloqueou também não, enquanto não desbloquear', () => enviar(novo, chat, 'Olá?'), /Desbloqueie-a/);
check('na lista de quem bloqueou, a conversa diz que está bloqueada', await barreira(novo, chat) === 'bloqueou');
check('as que ficaram por ler de quem bloqueei não contam', (await porLer(novo)) === 0);
check('nem um vê o outro na lista de pessoas', !(await nomes(novo)).includes('Ana Paula') && !(await nomes(ana)).includes('Nando Novo'));
await as(novo.id, `delete from public.community_blocks where blocked_key = $1`, [ana.key]);
await as(novo.id, `update public.profiles set community_messages = false where id = $1`, [novo.id]);
await raises('com as mensagens desligadas, a resposta é a mesma', () => enviar(ana, chat, 'Olá?'), /não está a receber mensagens/);
await raises('e a própria pessoa também não escreve em privado', () => enviar(novo, chat, 'Olá?'), /desligadas/);
check('mas continua a falar na sala', (await enviar(novo, 'sala', 'Aqui falo.')) > 0);
await as(ana.id, `update public.profiles set community_messages = false where id = $1`, [novo.id]);
await as(novo.id, `update public.profiles set community_messages = true where id = $1`, [novo.id]);
await as(ana.id, `update public.profiles set community_messages = false where id = $1`, [novo.id]);
check('ninguém muda a preferência de outra pessoa', (await q('select community_messages from public.profiles where id = $1', [novo.id]))[0].community_messages === true);
await as(rui.id, `update public.profiles set community_notify = false where id = $1`, [rui.id]);
const comRui = await abrir(ana, rui);
await enviar(ana, comRui, 'Rui, tem um minuto?');
check('com os avisos da comunidade desligados não há aviso, mas a mensagem está lá', (await avisos(rui)).length === 0 && (await porLer(rui)) === 1);

// ---------------------------------------------------------------------------
// 5. Denunciar e apagar em privado
// ---------------------------------------------------------------------------
await semLimites();
const feia = await enviar(ana, chat, 'Uma mensagem que incomoda.');
await enviar(ana, chat, 'Outra, que ninguém denunciou.');
await ler(novo, chat);
await denunciar(novo, feia, 'Ofensivo ou desrespeitoso');
check('uma denúncia numa privada não a esconde dos dois', (await ler(ana, chat)).some((m) => m.id === feia));
fila = (await um(moderador.id, 'select public.community_chat_queue()')).filter((m) => m.kind === 'privada');
check('a equipa vê só a mensagem denunciada, com quem a escreveu e a quem', fila.length === 1 && fila[0].id === feia && fila[0].name === 'Ana Paula' && fila[0].to === 'Nando Novo', fila);
const naoDenunciada = (await ler(ana, chat)).at(-1).id;
await raises('e não decide sobre as outras', () => as(moderador.id, `select public.community_chat_moderate($1, 'apagar')`, [naoDenunciada]), /já não existe/);
await raises('ninguém apaga a mensagem do outro', () => apagar(novo, naoDenunciada), /já não existe/);
await apagar(ana, feia);
check('o autor apaga a denunciada: desaparece para os dois', !(await ler(ana, chat)).some((m) => m.id === feia) && !(await ler(novo, chat)).some((m) => m.id === feia));
fila = (await um(moderador.id, 'select public.community_chat_queue()')).filter((m) => m.kind === 'privada');
check('mas a equipa ainda a vê, até decidir', fila.length === 1 && fila[0].deleted === true, fila);
await raises('e já não a pode voltar a mostrar', () => as(moderador.id, `select public.community_chat_moderate($1, 'mostrar')`, [feia]), /autor já apagou/);
await as(moderador.id, `select public.community_chat_moderate($1, 'apagar')`, [feia]);
check('depois de decidir, fica vazia', (await um(moderador.id, 'select public.community_chat_queue()')).every((m) => m.kind !== 'privada'));
const engano = await enviar(ana, chat, 'Era para outra pessoa.');
check('uma mensagem nova avisa outra vez', (await avisos(novo)).filter((a) => !a.read_at).length === 1);
await apagar(ana, engano);
check('apagada antes de ser lida, o aviso sai também', (await avisos(novo)).filter((a) => !a.read_at).length === 0 && (await porLer(novo)) === 0);
await raises('apagar duas vezes', () => apagar(ana, engano), /já não existe/);

// ---------------------------------------------------------------------------
// 6. As respostas na sala
// ---------------------------------------------------------------------------
await semLimites();
const porLerNaSala = async (quem) => (await avisos(quem)).filter((a) => !a.read_at && a.href === '/comunidade/mensagens/sala').length;
const pergunta = await enviar(caixa, 'sala', 'Quem já leu «Caminho a Cristo»?');
const eu = await enviar(novo, 'sala', 'Eu já.', pergunta);
const tambem = await enviar(rui, 'sala', 'Eu também.', pergunta);
check('várias respostas dão um aviso só, até lá voltar', (await porLerNaSala(caixa)) === 1);
await apagar(novo, eu);
check('apagada uma, o aviso fica pela outra', (await porLerNaSala(caixa)) === 1);
await apagar(rui, tambem);
check('apagadas todas, sai', (await porLerNaSala(caixa)) === 0);
await enviar(caixa, 'sala', 'Respondo a mim.', pergunta);
check('responder a si próprio não avisa', (await porLerNaSala(caixa)) === 0);
await as(caixa.id, `insert into public.community_blocks (user_id, blocked_key, blocked_name) values ($1, $2, 'Rui')`, [caixa.id, rui.key]);
await enviar(rui, 'sala', 'E agora?', pergunta);
check('quem foi bloqueado não manda avisos', (await porLerNaSala(caixa)) === 0);
await as(caixa.id, `update public.profiles set community_notify = false where id = $1`, [caixa.id]);
await enviar(novo, 'sala', 'Outra vez eu.', pergunta);
check('quem desligou os avisos da comunidade não os recebe', (await porLerNaSala(caixa)) === 0);

// ---------------------------------------------------------------------------
// 7. Conta apagada
// ---------------------------------------------------------------------------
await enviar(ana, chat, 'Até logo.');
await q('delete from auth.users where id = $1', [ana.id]);
check('apagar a conta leva as conversas privadas dela', (await minhas(novo)).every((c) => c.id !== chat) && (await q(`select 1 from public.community_chats where id = $1`, [chat])).length === 0);
check('os avisos que apontavam para elas', (await avisos(novo)).filter((a) => a.href.endsWith(chat)).length === 0);
check('e o que escreveu na sala; as respostas dos outros ficam, sem a citação', (await ler(rui, 'sala', null, 100)).every((m) => m.autor_nome !== 'Ana Paula')
  && (await ler(rui, 'sala', null, 100)).find((m) => m.id === s2)?.responde === null);

console.log(`conversas-da-comunidade: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
