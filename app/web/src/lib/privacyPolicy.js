// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

/**
 * Política de privacidade. O texto descreve o que o sistema faz de facto (levantado do código
 * e das migrações em 2026-11-07; os direitos na própria conta — descarregar e apagar — em
 * 2026-11-08); quem mudar o que se recolhe ou para onde vai, muda aqui também. Os contactos vêm
 * das Configurações, para não ficarem desactualizados.
 *
 * Blocos: { p: 'texto' } ou { list: ['…'] }. No texto, `[rótulo](/caminho)` vira link interno.
 * Os apps para iPhone e Android (docs/APPS.md) mostram este mesmo texto: o que só existe neles
 * (entrar com a Apple, as notificações do telemóvel, o trajeto de quem entrega com o ecrã apagado)
 * está aqui também, e tem de bater com o manifesto de privacidade do iPhone
 * (app/mobile/ios/App/App/PrivacyInfo.xcprivacy) e com a ficha das lojas.
 */

export const PRIVACY_UPDATED = '24 de Dezembro de 2026';
export const PRIVACY_PATH = '/privacidade';

/** Contactos para pedidos sobre dados: o email e o telefone das Configurações, se existirem. */
export function privacyContacts(settings = {}) {
  const email = String(settings.contact_email || '').trim();
  const phone = String(settings.contact_phone || '').trim();
  const address = String(settings.contact_address || '').trim();
  return { email, phone, address, name: String(settings.site_name || '').trim() || 'Livraria Adventista' };
}

export function privacySections(settings = {}) {
  const c = privacyContacts(settings);
  const contactLine = [
    c.email && `pelo email ${c.email}`,
    c.phone && `pelo telefone ${c.phone}`,
    'pela página [Falar connosco](/contact)',
  ].filter(Boolean).join(', ');

  return [
    {
      id: 'quem-somos',
      title: 'Quem somos',
      blocks: [
        { p: `Esta política explica que dados pessoais a ${c.name} trata na loja online, na comunidade de leitores e no atendimento, para que servem, com quem são partilhados e como pode exercer os seus direitos, nos termos da Lei n.º 22/11, de 17 de Junho (Lei da Protecção de Dados Pessoais).` },
        { p: `Somos o responsável pelo tratamento. Para qualquer pedido sobre os seus dados, contacte-nos ${contactLine}.${c.address ? ` Morada: ${c.address}.` : ''}` },
      ],
    },
    {
      id: 'dados',
      title: 'Que dados recolhemos e para quê',
      blocks: [
        { p: '**Conta.** Nome, email, telefone e, se quiser, uma fotografia. Se entrar com o Google, recebemos dele o nome, o email e a fotografia. Se entrar com a Apple (na app para iPhone e iPad), recebemos o email e, só na primeira vez, o nome; se escolher esconder o email, a Apple dá-nos um endereço de reencaminhamento, e os emails da loja chegam-lhe por ele. A palavra-passe é guardada cifrada pelo serviço de contas e ninguém da equipa a consegue ver. Guardamos também uma descrição resumida do navegador e do sistema de cada aparelho de onde entra, só para o avisar quando há um acesso a partir de um aparelho novo.' },
        { p: '**Encomendas.** Para entregar, cobrar e provar a entrega:' },
        { list: [
          'nome, email e telefone;',
          'morada de entrega (província, município, localidade, rua e ponto de referência) e notas;',
          'as coordenadas da morada, só se as partilhar no checkout;',
          'o contacto de um familiar, só se o indicar;',
          'o método de pagamento, a referência e o comprovativo da transferência que nos enviar (o ficheiro fica guardado em privado e só o vê a equipa que trata das encomendas e dos pagamentos);',
          'na recepção, o nome e o número do documento de quem recebe e a assinatura digital.',
        ] },
        { p: 'Pode comprar sem criar conta: nesse caso, a encomenda acompanha-se pelo número e pelo email ou telefone da compra.' },
        { p: '**Atendimento e assistente.** As mensagens que nos envia no chat, nos pedidos de ajuda e por email. O assistente automático usa um serviço de inteligência artificial (Google Gemini ou DeepSeek, conforme a configuração da loja), ao qual enviamos o texto da conversa, o seu primeiro nome e o número e o estado das suas encomendas; nunca o email, o telefone ou a morada. As conversas do assistente feitas sem conta e que não passaram a pedido de ajuda são apagadas ao fim de 90 dias.' },
        { p: '**Avaliações de livros.** O nome e a fotografia do perfil aparecem publicamente junto da avaliação.' },
        { p: '**Lista de desejos e sugestões.** Os livros que guarda e os que vê com sessão iniciada, para lhe sugerirmos outros (página [Para si](/sugestoes)).' },
        { p: '**[Cliente da casa](/cliente-da-casa).** Com a conta, guardamos o que nos pedir para tratar por si: o carrinho por acabar, para o abrir noutro aparelho; os livros que quer receber sempre; os autores e os temas que segue; os livros que nos pediu para procurar; e os vales que tem. Se convidar um amigo, ou entrar por um convite, guardamos quem convidou quem: quem convida vê só quantos amigos entraram e quantos compraram, nunca os nomes.' },
        { p: '**Mensagens sobre as suas compras.** Escrevemos-lhe quando acontece o que nos pediu (está na hora de repor um livro, chegou um do autor que segue, tem um vale) e, no máximo uma vez por semana, quando deixou um carrinho por acabar, para saber o que achou de um livro ou quando não compra há algum tempo ou no aniversário da primeira compra. Chegam à sua conta e, se quiser, por email. Por WhatsApp ou SMS, só se o ligar. Escolhe tudo em [Perfil → Cliente da casa](/profile?tab=casa), e no WhatsApp basta responder SAIR.' },
        { p: '**WhatsApp, Messenger e comentários no Facebook.** Quando nos escreve por lá, recebemos a mensagem, o nome que usa nessa rede e o número (no WhatsApp) ou o identificador que a Meta lhe dá para falar connosco (no Messenger). O assistente responde primeiro, com o mesmo serviço de inteligência artificial do site, ao qual enviamos só o texto da conversa; se pedir uma pessoa, passa à equipa. Se o número for o da sua conta, a conversa fica ligada a ela. Dos comentários nas publicações da nossa Página guardamos o nome e o texto. A equipa pode mostrar um comentário na página do livro: aparece só o primeiro nome.' },
        { p: '**Biblioteca.** Com a conta, guardamos os livros da sua estante, a página em que vai, as suas notas, os planos de leitura e os dias em que leu, para continuar em qualquer aparelho e para os lembretes que pedir. Só você os vê. As estrelas e os gostos contam nos totais de cada livro, sem o seu nome; o que escrever na conversa de um livro é uma publicação da comunidade. Se ligar um plano ao calendário do telemóvel, criamos um endereço secreto só com os dias de leitura, que pode trocar quando quiser (o antigo deixa de funcionar). Sem conta, a leitura fica só no seu navegador. Alguns livros abrem no site de quem os publica (por exemplo, o Centro White), e as capas dos clássicos vêm do Internet Archive: esses serviços vêem o endereço IP do seu aparelho e têm a sua própria política.' },
        { p: '**Newsletter e campanhas.** O email com que subscreve. Se nos deu o seu contacto, por exemplo numa loja, podemos enviar-lhe novidades por email ou WhatsApp, e oferecer-lhe um livro da Biblioteca por email se já comprou connosco, tem conta ou confirmou a newsletter. Cada email de novidades tem um link para deixar de receber, e pode pedir-nos que deixemos de o contactar a qualquer momento.' },
        { p: '**Notificações.** Se activar as notificações no navegador ou na app, guardamos o endereço técnico que o navegador ou o telemóvel nos dá (na app, o identificador do aparelho da Apple ou da Google) para lhe enviar avisos de encomendas, de atendimento, da comunidade e das novidades da app. Desligá-las no perfil apaga esse endereço.' },
        { p: '**KanGest.** Ao abrir a página do [KanGest](/kangest) com a sua conta, ou ao instalá-lo com ela, criamos uma autorização com o seu nome, a versão, o número de computadores que ligou e as datas. Quem gere a loja vê-a e pode revogá-la.' },
        { p: '**Segurança.** O endereço IP é usado durante pouco tempo para travar tentativas repetidas (por exemplo, palavras-passe erradas seguidas) e é apagado automaticamente.' },
        { p: '**Funcionamento do site.** Para encontrarmos avarias e sabermos se o site está rápido, o navegador envia-nos quanto tempo cada página demorou a aparecer e a responder, e os erros técnicos que aconteçam, com a página (sem números de encomenda nem outros identificadores), o tipo de aparelho (telemóvel ou computador), o tipo de rede e a versão do site. Não vai nada que o identifique: nem a conta, nem o email, nem o endereço IP.' },
        { p: '**Localização na página das lojas.** Só é pedida quando carrega em "lojas perto de mim", e fica no seu navegador: serve para ordenar as lojas pela distância e não nos é enviada.' },
        { p: '**Localização de quem entrega.** Quem entrega uma encomenda (a equipa ou um colportor) pode carregar em "Partilhar a minha localização" para o cliente ver o caminho até à entrega. Enquanto partilha, o telemóvel envia a posição de alguns em alguns segundos; na app, continua com o ecrã apagado até à entrega ou até carregar em "Parar de partilhar", com o aviso do sistema à vista (o indicador azul no iPhone, a notificação no Android). O cliente vê só o primeiro nome de quem entrega e a posição da última hora. As posições apagam-se 7 dias depois de a partilha parar.' },
      ],
    },
    {
      id: 'comunidade',
      title: 'Comunidade de leitores',
      blocks: [
        { p: 'A [comunidade](/comunidade) é um espaço público. Antes de publicar, saiba o que fica visível e o que não fica.' },
        { p: '**Visível para qualquer pessoa, mesmo sem conta:**' },
        { list: [
          'o nome do seu perfil, ao lado de cada publicação, resposta e citação;',
          'o que escreve: o texto, a citação e a página, os links e o livro que escolher;',
          'a data de cada publicação e o número de gostos e de respostas;',
          'o seu perfil de leitor: o nome, desde quando é leitor (mês e ano), quantas publicações e respostas fez, quantos gostos recebeu, quantos livros comentou e os selos "Equipa da Livraria" ou "Membro fundador" (quem publicou nos três primeiros meses da comunidade);',
          'o seu nível de leitor ("Leitor", "Leitor assíduo" ou "Leitor de honra"), ao lado do nome. O número de livros que comprou não é mostrado.',
        ] },
        { p: '**Níveis de leitor.** Criar publicações é para os membros da Comunidade de Leitores: entra-se ao pagar o primeiro livro, ou ao fim de algum tempo a participar sem comprar (por omissão, conta com 30 dias e 5 dias diferentes a usar o site). Para isso contamos os livros das suas encomendas pagas e, enquanto a conta for nova, guardamos os dias em que usou o site com a conta — só a data, nunca as páginas que viu. Esses dias apagam-se quando entra na comunidade. O nível e o que falta para o seguinte estão no seu [perfil](/profile).' },
        { p: 'As publicações têm um endereço próprio e podem aparecer em motores de pesquisa. Quando alguém partilha esse endereço, por exemplo no WhatsApp, a pré-visualização mostra o seu nome, o início do texto e a capa do livro. Os perfis de leitor pedem aos motores de pesquisa que não os mostrem.' },
        { p: '**Nunca é mostrado:** o email, o telefone, a fotografia da sua conta, as encomendas nem o identificador da sua conta. O endereço do seu perfil de leitor usa um código aleatório.' },
        { p: '**Fica privado:** de quem gostou (cada pessoa vê só os seus gostos; os outros vêem apenas o número) e as denúncias, que só a equipa vê. Quem é denunciado não sabe quem o denunciou.' },
        { p: '**Bloquear.** Pode bloquear uma pessoa no menu "⋯" de qualquer publicação ou resposta dela: deixa de ver o que ela escreve, em qualquer aparelho com a sua conta. A lista de quem bloqueou só a vê você, em [Perfil → Segurança e privacidade](/profile?tab=security), onde também desbloqueia; quem é bloqueado não é avisado.' },
        { p: '**Moderação.** Publica-se logo, sem revisão prévia. A equipa pode fixar publicações, marcar respostas oficiais e ocultar o que não respeita as regras. Com três denúncias, uma publicação fica oculta até a equipa decidir. Para proteger quem lê, o nome do site de cada link (nunca o resto do endereço nem quem o escreveu) é verificado num filtro de sites maliciosos e de conteúdo adulto da Cloudflare.' },
        { p: '**Mensagens.** Na [sala dos leitores](/comunidade/mensagens), o que escreve vê-o, com o seu nome, qualquer pessoa com conta. Uma conversa privada é só dos dois: a equipa não a lê, e só vê uma mensagem se um dos dois a denunciar. Cada um vê se a sua mensagem já foi lida. O aviso de uma mensagem diz quem escreveu, nunca o texto. As últimas mensagens, e o que escreveu e ainda não enviou, ficam também guardadas no seu aparelho, para abrirem sem Internet, até sair da conta. Os outros leitores só o encontram para lhe escrever se já participou na comunidade; pode deixar de receber mensagens privadas em [Perfil → Notificações](/profile?tab=notifications).' },
        { p: '**Fotografias e imagens nas conversas.** Só aparece uma fotografia sua nas conversas se a puser lá, e pode trocá-la ou retirá-la quando quiser. Vêem-na as pessoas com quem conversa e, se participar na comunidade, os leitores com conta. Um colportor que não ponha nenhuma aparece aos colegas com a do cartão. As imagens que envia ficam num espaço fechado e só as vê quem vê a mensagem: na sala, quem tem conta; em privado, os dois; num pedido, você e a equipa que atende. São reduzidas no seu aparelho antes de seguirem, e a localização guardada na fotografia não vai com elas.' },
        { p: '**Avisos.** Avisamo-lo no site, e por notificação se a tiver activa, quando alguém lhe responde, numa publicação ou na sala dos leitores, gosta das suas publicações ou lhe escreve em privado. Pode desligar estes avisos em [Perfil → Notificações](/profile?tab=notifications).' },
        { p: '**Apagar.** Pode apagar qualquer publicação ou resposta sua a qualquer momento, no menu "⋯" da publicação; apagar uma publicação apaga também as respostas a ela. Se a sua conta for apagada, as suas publicações, respostas e gostos são apagados com ela.' },
        { p: 'Não publique dados pessoais seus nem de outras pessoas, como telefones, moradas ou documentos.' },
      ],
    },
    {
      id: 'colportagem',
      title: 'Colportagem',
      blocks: [
        { p: '**Candidatura a colportor.** Quem se candidata em [Ser colportor](/colportor/candidatura) dá-nos o nome, o telefone, o email (opcional), a província, o município, a igreja, o pastor ou ancião que o recomenda, como quer trabalhar, as horas por semana, a escola (se for estudante) e, se quiser, a motivação. Usamo-los para avaliar a candidatura e partilhamo-los com o pastor do distrito para confirmar a recomendação. A equipa pode apagar uma candidatura que não foi aprovada, e pode pedir-nos que a apaguemos.' },
        { p: '**Colportores aprovados.** Guardamos o código de colportor, a ligação à conta, os livros entregues e devolvidos, os relatórios semanais (horas, visitas, vendas), a conta corrente e os pagamentos, para gerir a consignação e pagar as percentagens. Vê-os a equipa com a permissão de Colportagem; cada colportor vê os seus na [área do colportor](/colportor).' },
        { p: '**A missão do colportor.** O Departamento de Publicações da missão a que pertence a igreja do colportor (Missão Centro, Litoral ou Sul) acompanha o seu trabalho: vê a ficha (sem a poder mudar), os relatórios com os interessados, as horas de trabalho e as fotografias das folhas, para os confirmar ou devolver antes de a livraria os validar. Não vê a conta corrente, as percentagens, as comissões nem as vendas no site.' },
        { p: '**Horas de trabalho e relatório em papel.** Na área do colportor, «Começar o trabalho» guarda a hora de início, as pausas e a de fim, os números que o colportor vai contando (visitas, orações, literatura, estudos bíblicos e interessados) e, se o escrever, o local. Sem Internet ficam no telemóvel até a ligação voltar. A fotografia da folha do relatório em papel fica guardada num espaço privado, junto do relatório. Na aplicação Android, os números escritos na folha são lidos no próprio telemóvel, pelo leitor de texto do Google (ML Kit, dos Google Play Services): a fotografia não sai do telemóvel para essa leitura, e o colportor confere os números antes de enviar. Vêem as horas e as fotografias o próprio, a equipa da Colportagem e a missão.' },
        { p: '**Interessados.** No relatório semanal, o colportor pode registar o nome, o telefone e o bairro de quem lhe pediu estudos bíblicos, uma visita ou oração, com o acordo dessa pessoa, para a equipa o encaminhar ao pastor do distrito. Estes contactos só a equipa e a missão do colportor os vêem.' },
        { p: '**Grupos e conversas.** Nos grupos de colportores, os membros vêem o nome, a fotografia e as horas de cada um, e os totais do grupo; as vendas, as visitas e os estudos de cada colportor só os vêem ele, a equipa e a missão. Nas conversas da área do colportor guardamos o texto, quem o escreveu e quando: as de um grupo lêem-nas os membros, a equipa da Colportagem e a missão do grupo; as com a equipa, o colportor, a equipa da Colportagem e a sua missão; as entre dois colportores, só os dois (não aparecem no painel da livraria nem da missão).' },
        { p: '**Compras com o código de um colportor.** Se comprar pelo link de um colportor ou escrever o código dele no checkout, a encomenda fica ligada a ele para lhe pagarmos a percentagem. O colportor vê apenas o número, a data, o valor e o estado da encomenda; nunca o seu nome, email, telefone ou morada. O código fica guardado no seu navegador durante 30 dias.' },
        { p: '**Entregas feitas por um colportor.** Uma encomenda paga para entrega ao domicílio pode ser entregue pelo colportor mais próximo da sua morada. Para o escolher usamos o município de entrega e, se a partilhar no checkout, a sua localização. O colportor só vê o seu nome, o telefone, a morada, o contacto próximo, a nota da encomenda e a localização **depois de aceitar a entrega**; antes, vê apenas a zona e os livros. Quem recebe a encomenda assina e pode indicar o número do Bilhete de Identidade, como numa entrega feita pela loja. Os colportores registam a sua própria localização para receberem as entregas mais próximas; só a equipa e o próprio a vêem. Com a permissão de localização já dada e as entregas ligadas, o site ou a aplicação actualiza-a ao abrir, no máximo de 6 em 6 horas; nunca pede a permissão sozinho. Durante uma entrega, depois de carregar em «Partilhar», a posição vai para o cliente enquanto a entrega dura, e na aplicação Android também com o ecrã apagado, com o aviso «A partilhar a localização» na barra.' },
        { p: '**Igrejas e pastores.** O registo das igrejas, dos distritos e dos pastores (nome, cargo, distrito e telefone) é usado pela equipa para organizar a colportagem. No formulário de candidatura aparecem só os nomes das igrejas e dos pastores de cada distrito, sem contactos.' },
      ],
    },
    {
      id: 'partilha',
      title: 'Com quem partilhamos',
      blocks: [
        { p: 'Não vendemos os seus dados. Partilhamo-los apenas com os serviços de que precisamos para a loja funcionar, que os tratam por nossa conta:' },
        { list: [
          'Supabase: base de dados, contas e ficheiros (fotografias, capas, materiais);',
          'Cloudflare: alojamento do site, estatísticas de visitas sem cookies e o filtro de links da comunidade;',
          'o serviço de email configurado pela loja (Brevo, Cloudflare ou SendGrid), para os emails de conta, encomendas e atendimento;',
          'Meta (WhatsApp Business, Messenger e a nossa Página do Facebook), quando nos escreve ou comenta por lá, ou quando ligou os avisos por WhatsApp. O site não tem botões nem código do Facebook a seguir quem o visita: as ligações para partilhar só abrem quando lhes toca;',
          'PRO2SMS, para enviar SMS: o número de telemóvel e o texto da mensagem (o código para confirmar o telefone e, se a loja o usar, avisos da encomenda);',
          'Google: entrada com a conta Google, tipos de letra do site, mapas das lojas e, se for o caso, o assistente (Gemini);',
          'OpenStreetMap, para os mapas das lojas quando não se usa o do Google;',
          'DeepSeek, se for o serviço de inteligência artificial escolhido para o assistente;',
          'o serviço de notificações do seu navegador (Google, Apple ou Mozilla) ou do seu telemóvel (Apple Push Notification service no iPhone, Firebase Cloud Messaging da Google no Android), para entregar os avisos;',
          'Apple, quando entra com a conta Apple na app para iPhone e iPad;',
          'a empresa de transporte, quando a entrega não é feita pela nossa equipa: nome, telefone e morada de entrega.',
        ] },
        { p: 'Alguns destes serviços têm servidores fora de Angola. Escolhemos fornecedores com medidas de segurança reconhecidas e enviamos-lhes só o necessário para cada tarefa. Também podemos ter de fornecer dados a autoridades, quando a lei o exigir.' },
      ],
    },
    {
      id: 'prazos',
      title: 'Durante quanto tempo guardamos',
      blocks: [
        { list: [
          'Conta, lista de desejos e preferências: enquanto tiver conta.',
          'Carrinho por acabar: 60 dias depois da última mudança, ou até encomendar. Lembretes, autores que segue, livros que procura e vales: até os retirar ou a sua conta ser apagada.',
          'Registo das mensagens automáticas que lhe enviámos (qual e quando, para não repetir): 3 anos.',
          'Conversas por WhatsApp e Messenger: um ano depois da última mensagem, ou até a conta a que estão ligadas ser apagada. Comentários do Facebook: enquanto lá estiverem; apagados lá, saem também daqui.',
          'Encomendas, comprovativos de pagamento e de entrega: durante o tempo que a lei fiscal e comercial exige.',
          'Publicações da comunidade: até as apagar ou a sua conta ser apagada.',
          'Mensagens da comunidade: até as apagar ou a sua conta ser apagada. Uma conversa privada apaga-se inteira com a conta de qualquer dos dois. Uma mensagem denunciada fica à vista da equipa até ela decidir, mesmo que o autor a apague. As imagens saem com a mensagem, e a sua fotografia com a conta.',
          'Conversas do assistente sem conta e sem pedido de ajuda: 90 dias.',
          'Candidaturas a colportor: enquanto estiverem em análise, ou até pedir que as apaguemos; fichas, relatórios, horas de trabalho, fotografias das folhas e contas dos colportores: enquanto colaborar connosco e, depois, durante o tempo que a lei fiscal e comercial exige.',
          'Conversas da colportagem: enquanto o colportor colaborar connosco. As conversas com a equipa e com colegas apagam-se com a ficha do colportor; numa conversa de grupo, as mensagens ficam no grupo com o nome de quem as escreveu.',
          'Estante, notas e planos de leitura: até os apagar ou a sua conta ser apagada.',
          'Newsletter e campanhas: até deixar de as querer receber ou apagar a conta.',
          'Endereços IP para segurança: pouco tempo, apagados automaticamente.',
          'Medições de velocidade e erros técnicos do site: 30 dias.',
        ] },
      ],
    },
    {
      id: 'direitos',
      title: 'Os seus direitos',
      blocks: [
        { p: 'Tem direito a saber que dados temos sobre si, a corrigi-los, a pedir que sejam apagados, a opor-se ao envio de comunicações de marketing e a retirar um consentimento que nos tenha dado.' },
        { list: [
          'Corrigir o nome, o telefone e a fotografia: em [Perfil → Dados pessoais](/profile?tab=settings).',
          'Desligar avisos e notificações: em [Perfil → Notificações](/profile?tab=notifications). As mensagens sobre as compras: em [Perfil → Cliente da casa](/profile?tab=casa).',
          'Apagar publicações e mensagens da comunidade: no menu "⋯" de cada uma.',
          'Descarregar uma cópia dos seus dados (perfil, encomendas, pagamentos, lista de desejos, vales e lembretes, avaliações, comunidade, leitura, avisos e conversas de apoio): em [Perfil → Segurança e privacidade](/profile?tab=security), num ficheiro JSON.',
          'Apagar a conta: no mesmo sítio. Saem o perfil, a lista de desejos, as publicações, os gostos e as mensagens da comunidade, a leitura e os avisos, e deixa de receber novidades; as encomendas ficam, porque a lei obriga a guardá-las, e continuam a poder ser rastreadas com o número e o email. As contas da equipa e dos colportores apagam-se pela administração.',
          `Sem conta, ou se preferir: contacte-nos ${contactLine}. Podemos pedir-lhe que confirme a identidade antes de responder.`,
        ] },
        { p: 'Se achar que não tratámos bem os seus dados, pode apresentar queixa à Agência de Protecção de Dados (APD).' },
      ],
    },
    {
      id: 'navegador',
      title: 'Cookies e armazenamento no navegador',
      blocks: [
        { p: 'Não usamos cookies de publicidade nem de seguimento. O site guarda no seu navegador apenas o necessário para funcionar: a sessão iniciada, o carrinho, a lista de desejos de quem não tem conta, os livros vistos recentemente e preferências como avisos já fechados. As estatísticas de visitas da Cloudflare não usam cookies. Pode apagar estes dados nas definições do navegador; o carrinho e a sessão perdem-se.' },
      ],
    },
    {
      id: 'seguranca',
      title: 'Segurança',
      blocks: [
        { p: 'O site funciona só em ligação cifrada (HTTPS). Na base de dados, cada pessoa só consegue ler os seus próprios dados, e a equipa só vê o que precisa para o seu trabalho. Quem gere a loja pode activar a verificação em dois passos, que passa então a ser exigida em cada acesso ao painel. Nenhum sistema é infalível: se soubermos de uma falha que afecte os seus dados, avisamo-lo.' },
      ],
    },
    {
      id: 'menores',
      title: 'Menores',
      blocks: [
        { p: 'Quem tem menos de 18 anos deve criar conta, comprar e publicar na comunidade com a autorização dos pais ou do encarregado de educação.' },
      ],
    },
    {
      id: 'alteracoes',
      title: 'Alterações a esta política',
      blocks: [
        { p: `Quando mudarmos esta política, actualizamos a data no topo da página. Se a mudança for importante, avisamos no site ou por email. Última actualização: ${PRIVACY_UPDATED}.` },
      ],
    },
  ];
}

/**
 * Divide um texto em pedaços simples: texto, **negrito** e [link](/caminho). Só caminhos
 * internos viram link; qualquer outra coisa fica como texto.
 */
export function inlineParts(text) {
  const parts = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((\/[^)\s]*)\)/g;
  let last = 0;
  let m;
  const source = String(text || '');
  while ((m = re.exec(source))) {
    if (m.index > last) parts.push({ text: source.slice(last, m.index) });
    if (m[1]) parts.push({ text: m[1], bold: true });
    else if (/^\/(?!\/)/.test(m[3])) parts.push({ text: m[2], href: m[3] });
    else parts.push({ text: m[2] });
    last = re.lastIndex;
  }
  if (last < source.length) parts.push({ text: source.slice(last) });
  return parts;
}
