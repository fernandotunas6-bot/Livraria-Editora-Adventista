// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// Fotografias e imagens nas conversas (migrações 20261222200000, 20261222210000 e 20261222220000): a de cada pessoa, a da sala, a dos grupos
// da colportagem, e as que vão nas mensagens da comunidade e da livraria. Quem carrega, quem vê e quem apaga cada ficheiro.
//   PGLITE_MODULE=… node scripts/pglite/imagens-nas-conversas.mjs supabase/migrations
// Instruções em base.mjs.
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
await q(`create table if not exists realtime.ensaio (topic text, event text, payload jsonb)`);
await q(`create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true)
         returns void language sql as $f$ insert into realtime.ensaio (topic, event, payload) values (topic, event, payload) $f$`);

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
const moderador = await conta('comunidade@loja.ao', 'Moderador', { role: 'manager', permissions: { manage_catalog: true } });
const caixa = await conta('caixa@loja.ao', 'Caixa', { role: 'manager', permissions: { manage_orders: true } });

const carregar = (quem, nome) => as(quem.id, `insert into storage.objects (bucket_id, name) values ('conversas', $1)`, [nome]);
const ve = async (quem, nome) => (await as(quem.id, `select 1 from storage.objects where bucket_id = 'conversas' and name = $1`, [nome])).length === 1;
const apaga = async (quem, nome) => (await as(quem.id, `delete from storage.objects where bucket_id = 'conversas' and name = $1 returning 1`, [nome])).length === 1;
const enviar = (quem, chat, texto, anexo = null) => um(quem.id, 'select public.community_chat_send($1, $2, null, $3)', [chat, texto, anexo]).then(Number);
const ler = (quem, chat) => um(quem.id, 'select public.community_chat_read($1)', [chat]);
const minhas = (quem, aberta = null) => um(quem.id, 'select public.community_chats_mine($1)', [aberta]);
const imagem = (caminho) => ({ caminho, largura: 800, altura: 600, outra: 'coisa' });
const NEGADO = /row-level security/;

// ---------------------------------------------------------------------------
// 1. O balde e a fotografia de cada pessoa
// ---------------------------------------------------------------------------
check('o balde é privado', (await q(`select public from storage.buckets where id = 'conversas'`))[0].public === false);
const retrato = `perfil/${ana.key}/foto-a1-b2.jpg`;
await carregar(ana, retrato);
await raises('ninguém carrega na pasta de outra pessoa', () => carregar(rui, `perfil/${ana.key}/foto-x-y.jpg`), NEGADO);
await raises('nem numa pasta inventada', () => carregar(rui, 'qualquer/foto-x-y.jpg'), NEGADO);
await raises('nem sem sessão', () => as(null, `insert into storage.objects (bucket_id, name) values ('conversas', $1)`, [`perfil/${ana.key}/foto-x-y.jpg`]), NEGADO);
await as(ana.id, `update public.profiles set community_photo = $2 where id = $1`, [ana.id, retrato]);
for (const mau of [`perfil/${rui.key}/foto-a1-b2.jpg`, 'https://mau.example/x.jpg', `perfil/${ana.key}/../x.jpg`]) {
  await raises(`a fotografia só pode ser um ficheiro meu (${mau.slice(0, 20)}…)`, () => as(ana.id, `update public.profiles set community_photo = $2 where id = $1`, [ana.id, mau]), /check/);
}
check('quem ainda não participa na comunidade: só o próprio e a equipa da comunidade lhe vêem a fotografia', await ve(ana, retrato) && await ve(moderador, retrato)
  && !(await ve(rui, retrato)) && !(await ve(caixa, retrato)));
await enviar(ana, 'sala', 'Bom dia!');
const [naSala] = await ler(rui, 'sala');
check('a fotografia vai com a mensagem', naSala.autor_foto === retrato, naSala);
const antiga = `perfil/${ana.key}/foto-a0-b0.jpg`;
await carregar(ana, antiga);
check('uma que já não está em uso só a vê quem a carregou', await ve(ana, antiga) && !(await ve(rui, antiga)));
check('ninguém lista a pasta das fotografias', (await as(rui.id, `select name from storage.objects where bucket_id = 'conversas' and name like 'perfil/%'`)).length === 1);
await apaga(ana, antiga);
check('depois de participar, quem tem conta vê o ficheiro; quem não tem, não', await ve(rui, retrato)
  && (await as(null, `select 1 from storage.objects where bucket_id = 'conversas'`)).length === 0);
check('a lista de leitores a quem escrever traz a fotografia', (await um(rui.id, 'select public.community_chat_people()')).find((p) => p.key === ana.key)?.photo === retrato);
await raises('só a equipa da comunidade retira a fotografia de outra pessoa', () => as(caixa.id, 'select public.community_photo_remove($1)', [ana.key]), /Só para quem gere/);
await as(moderador.id, 'select public.community_photo_remove($1)', [ana.key]);
check('retirada, deixa de aparecer', (await ler(rui, 'sala'))[0].autor_foto === '');
check('e a equipa pode apagar o ficheiro; outro leitor não', !(await apaga(rui, retrato)) && await apaga(moderador, retrato));

// ---------------------------------------------------------------------------
// 2. A imagem da sala
// ---------------------------------------------------------------------------
await raises('um leitor não carrega a imagem da sala', () => carregar(ana, 'sala/foto-s-1.jpg'), NEGADO);
await raises('nem a muda', () => as(ana.id, `select public.community_room_photo('sala/foto-s-1.jpg')`), /Só para quem gere/);
await carregar(moderador, 'sala/foto-s-1.jpg');
await as(moderador.id, `select public.community_room_photo('sala/foto-s-1.jpg')`);
const salaDeRui = (await minhas(rui))[0];
check('todos a vêem no ícone, e só a equipa pode mudá-la', salaDeRui.foto === 'sala/foto-s-1.jpg' && salaDeRui.pode_foto === false
  && (await minhas(moderador))[0].pode_foto === true && await ve(rui, 'sala/foto-s-1.jpg'), salaDeRui);
await carregar(moderador, 'sala/foto-s-2.jpg');
check('uma imagem da sala que não está em uso só a vê a equipa', await ve(moderador, 'sala/foto-s-2.jpg') && !(await ve(rui, 'sala/foto-s-2.jpg')));
await raises('não aceita um endereço de fora', () => as(moderador.id, `select public.community_room_photo('https://mau.example/x.jpg')`), /check/);

// ---------------------------------------------------------------------------
// 3. Imagens nas mensagens da comunidade
// ---------------------------------------------------------------------------
const daAna = `comunidade/sala/${ana.key}/foto-c-1.jpg`;
await raises('uma conta nova não carrega imagens para a sala', () => carregar(novo, `comunidade/sala/${novo.key}/foto-n-1.jpg`), NEGADO);
await raises('nem as envia', () => enviar(novo, 'sala', 'olhem', imagem(`comunidade/sala/${novo.key}/foto-n-1.jpg`)), /são dos Leitores/);
check('e o ecrã sabe-o', (await minhas(novo))[0].imagens === false && (await minhas(ana))[0].imagens === true);
await raises('ninguém carrega na pasta de outra pessoa', () => carregar(rui, daAna), NEGADO);
await carregar(ana, daAna);
check('antes de enviada, só quem a carregou a vê', await ve(ana, daAna) && !(await ve(rui, daAna)) && !(await ve(moderador, daAna)));
await raises('não se envia uma imagem de outra pessoa', () => enviar(rui, 'sala', 'minha', imagem(daAna)), /não chegou bem/);
await raises('nem uma que não foi carregada', () => enviar(ana, 'sala', 'olhem', imagem(`comunidade/sala/${ana.key}/foto-c-9.jpg`)), /não chegou bem/);
await raises('nem um caminho com voltas', () => enviar(ana, 'sala', 'olhem', imagem(`comunidade/sala/${ana.key}/../x/foto-c-1.jpg`)), /não chegou bem/);
const foto = await enviar(ana, 'sala', '', imagem(daAna));
const recebida = (await ler(rui, 'sala')).at(-1);
check('uma mensagem pode ser só a imagem, com as medidas e mais nada', recebida.corpo === '' && JSON.stringify(Object.keys(recebida.anexo).sort()) === '["altura","caminho","largura"]' && recebida.anexo.largura === 800, recebida);
check('na lista aparece «Fotografia»', (await minhas(rui))[0].ultima.corpo === 'Fotografia' && (await minhas(rui))[0].ultima.anexo === true);
check('o endereço da imagem não diz qual é a conta', !JSON.stringify(recebida).includes(ana.id));
check('depois de enviada, os leitores vêem-na', await ve(rui, daAna) && await ve(novo, daAna));
await raises('sem texto nem imagem não se envia', () => enviar(ana, 'sala', '  '), /Escreva a mensagem/);
for (const p of [rui, eva, novo]) await as(p.id, 'select public.community_chat_report($1)', [foto]);
check('oculta à terceira denúncia, deixa de se ver o ficheiro; a equipa ainda o vê', !(await ve(rui, daAna)) && await ve(moderador, daAna));
check('a fila da equipa traz a imagem', (await um(moderador.id, 'select public.community_chat_queue()'))[0].anexo.caminho === daAna);

await enviar(rui, 'sala', 'Boa tarde a todos.');
const chat = await um(ana.id, 'select public.community_chat_open($1)', [rui.key]);
await enviar(ana, chat, 'Olá, Rui.');
const privada = `comunidade/${chat}/${ana.key}/foto-p-1.jpg`;
check('numa privada, as imagens esperam pela resposta', (await minhas(ana, chat))[1].imagens === false);
await raises('antes disso, nem se carregam', () => carregar(ana, privada), NEGADO);
await enviar(rui, chat, 'Olá, Ana!');
check('depois da resposta, os dois podem', (await minhas(ana))[1].imagens === true && (await minhas(rui))[1].imagens === true);
await carregar(ana, privada);
const pm = await enviar(ana, chat, 'A capa do livro', imagem(privada));
check('só os dois vêem a imagem de uma privada', await ve(rui, privada) && !(await ve(eva, privada)) && !(await ve(moderador, privada)));
await as(rui.id, 'select public.community_chat_report($1)', [pm]);
check('denunciada, a equipa passa a vê-la', await ve(moderador, privada) && !(await ve(caixa, privada)));
await as(moderador.id, `select public.community_chat_moderate($1, 'mostrar')`, [pm]);
check('e deixa de a ver quando limpa a denúncia', !(await ve(moderador, privada)));
await as(ana.id, 'select public.community_chat_delete($1)', [pm]);
check('apagada a mensagem, o outro deixa de ver o ficheiro, e o autor pode apagá-lo', !(await ve(rui, privada)) && await apaga(ana, privada));

// ---------------------------------------------------------------------------
// 4. Os grupos da colportagem
// ---------------------------------------------------------------------------
const livraria = await conta('colportagem@loja.ao', 'Lúcia Livraria', { role: 'manager', permissions: { manage_colporteurs: true } });
await q(`insert into public.angola_provinces (id, name, slug) values ('huambo', 'Huambo', 'huambo') on conflict do nothing`);
const [mC] = await q(`insert into public.church_fields (name, kind) values ('Missão Centro', 'missao') returning id`);
const [dC] = await q(`insert into public.church_districts (field_id, name, province_id) values ($1, 'Distrito Central', 'huambo') returning id`, [mC.id]);
const [ig] = await q(`insert into public.churches (cn, name, district_id) values ('001', 'Igreja Central', $1) returning id`, [dC.id]);
const contas = {};
let n = 0;
for (const nome of ['Lina', 'Bento', 'Clara']) {
  const c = await conta(`${nome.toLowerCase()}@colportor.ao`, nome, { nivel: 'novo' });
  n += 1;
  const [k] = await q(`insert into public.colporteurs (code, full_name, phone, status, profile_id, church_id, start_date, photo)
    values ($1, $2, $3, 'activo', $4, $5, '2026-02-01', $6) returning id`, [`CPT-000${n}`, nome, `92320000${n}`, c.id, ig.id, nome === 'Bento' ? 'https://exemplo.invalid/bento.jpg' : '']);
  contas[nome] = { ...c, colp: k.id };
}
const { Lina, Bento, Clara } = contas;
const g = await um(livraria.id, 'select public.colportagem_grupo_gravar($1)', [{ nome: 'Esperança', field_id: mC.id, lider_id: Lina.colp, activo: true }]);
const grupo = typeof g === 'string' ? g : g.id;
await as(livraria.id, 'select public.colportagem_grupo_membro($1, $2, true)', [grupo, Bento.colp]);
const doGrupo = async (quem) => (await um(quem.id, 'select public.colportagem_conversas_minhas()')).find((c) => c.tipo === 'grupo');
const capa = `grupos/${grupo}/foto-g-1.jpg`;
check('o líder e a livraria podem mudar a imagem do grupo; um membro não', (await doGrupo(Lina)).pode_foto === true && (await doGrupo(livraria)).pode_foto === true
  && (await doGrupo(Bento)).pode_foto === false);
await raises('um membro não a carrega', () => carregar(Bento, capa), NEGADO);
await raises('nem a muda', () => as(Bento.id, 'select public.colportagem_grupo_foto($1, $2)', [grupo, capa]), /Só o líder/);
await carregar(Lina, capa);
await as(Lina.id, 'select public.colportagem_grupo_foto($1, $2)', [grupo, capa]);
check('os membros vêem-na no ícone; quem não é do grupo, não', (await doGrupo(Bento)).foto === capa && await ve(Bento, capa) && await ve(livraria, capa)
  && !(await ve(Clara, capa)) && !(await ve(rui, capa)));
await raises('não aceita a imagem de outro grupo', () => as(Lina.id, `select public.colportagem_grupo_foto($1, 'grupos/${mC.id}/foto-g-1.jpg')`, [grupo]), /check/);
const conversaDoGrupo = (await doGrupo(Bento)).id;
await as(Bento.id, 'select public.colportagem_enviar($1, $2)', [conversaDoGrupo, 'Bom dia, grupo.']);
const lidas = await um(Lina.id, 'select public.colportagem_mensagens_ler($1)', [conversaDoGrupo]);
check('no grupo, cada mensagem traz a fotografia de quem escreveu (a do colportor, se não pôs outra)', lidas.at(-1).autor_foto === 'https://exemplo.invalid/bento.jpg', lidas.at(-1));
await carregar(Bento, `perfil/${Bento.key}/foto-b-1.jpg`);
await as(Bento.id, `update public.profiles set community_photo = $2 where id = $1`, [Bento.id, `perfil/${Bento.key}/foto-b-1.jpg`]);
const colega = await um(Lina.id, 'select public.colportagem_conversa_directa($1)', [Bento.colp]);
check('com um colega, a fotografia dele no ícone', (await um(Lina.id, 'select public.colportagem_conversas_minhas()')).find((c) => c.id === colega).foto === `perfil/${Bento.key}/foto-b-1.jpg`);
check('e vêem o ficheiro os que conversam com ele: os do grupo e a livraria; outro leitor ou colportor não', await ve(Lina, `perfil/${Bento.key}/foto-b-1.jpg`)
  && await ve(livraria, `perfil/${Bento.key}/foto-b-1.jpg`) && !(await ve(rui, `perfil/${Bento.key}/foto-b-1.jpg`)) && !(await ve(Clara, `perfil/${Bento.key}/foto-b-1.jpg`)));
check('um colportor activo manda imagens na sala, mesmo com a conta nova', (await minhas(Bento))[0].imagens === true);
await as(Lina.id, `select public.colportagem_grupo_foto($1, '')`, [grupo]);
check('a imagem do grupo também se retira', (await doGrupo(Bento)).foto === '' && await apaga(Lina, capa));

// ---------------------------------------------------------------------------
// 5. Os pedidos à livraria
// ---------------------------------------------------------------------------
const pedido = await um(ana.id, `select public.support_create_thread('Pagamento', 'Bom dia')`);
const talao = `livraria/${pedido}/${ana.id}/foto-t-1.jpg`;
await raises('ninguém carrega no pedido de outra pessoa', () => carregar(rui, `livraria/${pedido}/${rui.id}/foto-t-1.jpg`), NEGADO);
await carregar(ana, talao);
await raises('uma mensagem não leva a imagem de outro pedido', () => as(ana.id, `insert into public.support_messages (thread_id, body, anexo) values ($1, 'Fotografia', $2)`,
  [pedido, { caminho: 'livraria/x/y/foto-t-1.jpg' }]), /não chegou bem/);
await as(ana.id, `insert into public.support_messages (thread_id, body, anexo) values ($1, 'Fotografia', $2)`, [pedido, imagem(talao)]);
check('o cliente e quem atende vêem a imagem; os outros não', await ve(ana, talao) && await ve(caixa, talao) && !(await ve(rui, talao)) && !(await ve(moderador, talao)));
check('fica na mensagem só o que se mostra', JSON.stringify(Object.keys((await q('select anexo from public.support_messages where anexo is not null'))[0].anexo).sort()) === '["altura","caminho","largura"]');
await q(`update public.support_threads set status = 'closed' where id = $1`, [pedido]);
await raises('num pedido resolvido já não se carrega', () => carregar(ana, `livraria/${pedido}/${ana.id}/foto-t-2.jpg`), NEGADO);

// ---------------------------------------------------------------------------
// 6. Conta apagada
// ---------------------------------------------------------------------------
const ficheiros = (await q('select public.conversas_ficheiros_da_conta($1) as f', [ana.id])).map((x) => x.f).sort();
check('a lista dos ficheiros da conta, para se apagarem com ela', JSON.stringify(ficheiros) === JSON.stringify([daAna, talao].sort()), ficheiros);
await raises('essa lista é só do servidor', () => as(ana.id, 'select public.conversas_ficheiros_da_conta($1)', [rui.id]), /permission denied/);

console.log(`imagens-nas-conversas: ${ok} certos, ${fail} falhados`);
process.exit(fail ? 1 : 0);
