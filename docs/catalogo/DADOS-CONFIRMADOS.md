# Dados do catálogo confirmados (2026-12-22)

O que a migração `20261222230000_catalogo_completo.sql` escreveu em cada produto, e de onde veio. A regra: **só entra o que
se confirmou**. O que não se confirmou está no fim, para completar com o livro na mão.

A migração vai pelo `id` do produto e só mexe no que ainda estava como em 2026-12-22: o que a loja corrigir no painel fica.
A prova está em `scripts/pglite/catalogo-completo.mjs`.

## De onde veio

| Prova | Produtos | O que permitiu preencher |
|---|---|---|
| ISBN: o nosso ISBN é o da página da editora | 97 | páginas e editora |
| Código: o código do artigo no KiGest é o código do produto na editora, e o título é o mesmo | 37 | ISBN, páginas e editora |
| Capa: título, autor e capa iguais, e a editora só tem uma edição | 26 | ISBN, páginas e editora |
| Capa impressa do livro | os autores e os nomes da lista em baixo | autor e nome |

A editora é a Casa Publicadora Brasileira (CPB): as páginas públicas da loja dela, que aceita consultas automáticas. Os
ISBN têm todos o dígito de controlo certo; os que a página da editora mostrava com o dígito errado ficaram de fora. Com
várias edições do mesmo título (brochura, capa dura) e sem código, o ISBN também ficou de fora: não se sabe qual é a da loja.
«Questões sobre Doutrina» tem 510 páginas segundo o Skoob, pelo mesmo ISBN.

## As prateleiras

Três géneros novos: **Vida Cristã & Crescimento** (oração, meditações, decisões, trabalho e dinheiro), **Histórias de Vida**
(biografias e testemunhos) e **Infantil & Juvenil** (os livros a que a editora dá uma idade até aos 16 anos). **Colportagem**,
que não tinha nenhum livro e a que a página inicial levava, ficou com os livros e folhetos de distribuição.

«Catálogo Geral» deixou de ser uma prateleira na loja: um link com ele mostra o catálogo inteiro. Ficam lá quatro produtos
que não se sabe o que são: «Viagem ao Desconhecido» (dois), «Mensagens e Mensageiros» e «Corte».

## Nomes corrigidos

| Estava | Ficou |
|---|---|
| BIBLIA SAGRADA LEÃO | Bíblia Sagrada Leão |
| BIBLIA SAGRADA ALMEIDA REVISTA ACTUALIZADA | Bíblia Sagrada Almeida Revista e Atualizada |
| BIBLIA SAGRA ROSA E CASTANHA | Bíblia Sagrada Rosa e Castanha |
| BIBLIA SAGRADA PEQUENA CAPA DURA | Bíblia Sagrada Pequena, capa dura |
| BIBLIA JESUS | Bíblia Jesus |
| BIBLIA SAGRADA PICOTADA | Bíblia Sagrada Picotada |
| BIBLIA SAGRADACOM FLORES | Bíblia Sagrada com Flores |
| BIBLIA SAGRADA COM FLORES BRANCA | Bíblia Sagrada com Flores, branca |
| Bíblia Sagrada com Concordancia ARC | Bíblia Sagrada com Concordância ARC |
| PATRITRIARCAS E PROFETAS | Patriarcas e Profetas |
| CREDENCIAIAS | Credenciais |
| 111 Dicas Para Estudante Bem Sucedidos | 111 Dicas para Ser um Estudante Bem-Sucedido |
| 250 Receitas que Prevem Cura | 250 Receitas que Previnem e Curam |
| Menopausa - A Renovação da Água | Menopausa - A Renovação da Águia |
| Esperança para Família Infantil | Esperança para a Família - Nosso Amiguinho |
| Por que Sai do Escritório | Por que Saí do Escritório |
| LIÇÃO DA ESCOLA SABATINA - Grandes Profecias Apocalípticas | Lição da Escola Sabatina - Grandes Profecias Apocalípticas |
| Daniel - Interpretação História e Teologia | Daniel - Interpretação, História e Teologia |
| Lenço de Lider Jovem | Lenço de Líder Jovem |
| Bloco de Folhetos Jesus Esta Voltando | Bloco de Folhetos Jesus Está Voltando |
| Folhetos em Papel Couche | Folhetos em Papel Couché |
| Lenço de Líder (Aventureiros ) | Lenço de Líder (Aventureiros) |

## Autores

| Livro | Estava | Ficou |
|---|---|---|
| 111 Dicas para Ser um Estudante Bem-Sucedido | — | Conrad S. Zygmont |
| 250 Receitas que Previnem e Curam | — | Jorge D. Pamplona Roger e Ester Malaxetxebarria |
| Sinta-se Bem | — | Lídia La Marca |
| Vida de Jesus | — | Ellen G. White |
| Patriarcas e Profetas | ELLEN WAITH | Ellen G. White |
| Reavivamento Verdadeiro - A Maior Necessidade da Igreja | Daniel Ports | Ellen G. White |
| Comprometidos com Nossa Identidade | Elmer A. Guzman (org.) | Artur A. Stele (org.) |
| Menopausa - A Renovação da Águia | Guici Helena Vaz Toledo | Gilce Helena Vaz Tolloto |
| Sexualidade Plena | Valéria Peixoto Mota | Valéria Peixoto Meira |
| Relacionamento Familiar | Augusto César Meira Santos | Augusto César Maia Santos |
| Segredos da Vitória no Amor — Como aumentar sua capacidade de dar e receber afeto | Eronides de Nicola | Eronildes de Nicolas |
| Ser Pai — Redescubra o significado da paternidade | Norbel Iagob (org.) | Norel Iacob (org.) |
| Igreja em Missão - Como Tornar sua Igreja Relevante na Comunidade | Jair Jonis Miranda | Jair Júnio Miranda |
| A Lógica da Fé - Respostas Inteligentes para Perguntas Difíceis sobre Nossas Crenças | Humberto Rasi e Lyndelle Chiomenti | Humberto M. Rasi e Nancy J. Vyhmeister (orgs.) |
| 9 Virtudes da Fé | Julian Melgosa e Amette Melgosa | Julián Melgosa e Annette Melgosa |
| Adventismo - Origem e Impacto do Movimento Milerita | George Knight | George R. Knight |
| Em Defesa da Bíblia - Por que Podemos Confiar nas Escrituras | Bryan Ball | Bryan W. Ball |
| Saúde & Bem-Estar — Segredos que podem mudar a sua vida | Mark A. Finley e Peter N. Landless | Mark Finley e Peter Landless |
| Bíblia Sagrada Leão | SCIEDADE BIBLICA BRAZIL | Sociedade Bíblica do Brasil |
| Nisto Cremos - As 28 Crenças Fundamentais da Igreja Adventista do Sétimo Dia | — | Igreja Adventista do Sétimo Dia |
| Declarações da Igreja | — | Igreja Adventista do Sétimo Dia |
| Manual da Igreja | — | Igreja Adventista do Sétimo Dia |
| Estarei Pronta no Sábado | — | Divisão Sul-Americana da Igreja Adventista |
| Como Conhecer a Vontade de Deus | Morris Venden | Morris L. Venden |
| Visões do Futuro — As sete ideias centrais da escatologia bíblica | Marcos De Benedicto | Marcos de Benedicto |

## ISBN preenchidos

| Código | Livro | ISBN | Páginas | Prova |
|---|---|---|---|---|
| LIV-105 | Esperança para Viver — O verdadeiro caminho da felicidade | 9788534511186 | 112 | capa |
| LIV-128 | Devocional da Família — Pedacinho do Céu | 9786589895794 | 376 | código |
| LIV-121 | Crer Faz Bem — Pesquisas comprovam os benefícios da espiritualidade cristã | 9788534522441 | 232 | código |
| LIV-114 | Revelação de Jesus Cristo — Comentário sobre o livro do Apocalipse | 9788534531252 | 608 | capa |
| LIV-104 | Sonhe Alto — Como dar o melhor de si mesmo | 9788534517898 | 224 | capa |
| LIV-102 | Além da Imaginação — Os surpreendentes mistérios da vida | 9788534521796 | 112 | capa |
| LIV-110 | Guia de Sobrevivência para o Tempo do Fim — Segurança e conforto durante o Armagedom | 9788534519632 | 112 | código |
| LIV-058 | A Mensagem de 1888 - Justificação pela Fé em Cristo a Natureza Humana de Jesus Perfeccionismo | 9788534508407 | 203 | capa |
| LIV-101 | Primeiro o Reino — Como uma pobre viúva nos ensina os princípios da verdadeira adoração | 9786589895350 | 120 | código |
| LIV-131 | O Altar da Família — Restaurando a comunhão com Deus | 9788534526876 | 208 | capa |
| LIV-236 | Conselhos sobre Saúde | 9788534534703 | 432 | código |
| LIV-207 | O Lar Adventista | 9786589448761 | 456 | código |
| LIV-262 | Temperança | 9788534533942 | 248 | código |
| LIV-232 | Conhecer Jesus é Tudo | 9788534501873 | 96 | código |
| LIV-255 | Movidos a Internet | 9788534530422 | 232 | código |
| LIV-231 | Mensageiro | 9788534520362 | 67 | código |
| LIV-199 | Conecte-se com Seu Filho | 9788534528412 | 168 | código |
| LIV-123 | Viver Para Deus — Redescubra a alegria da virtude cristã | 9788534531344 | 128 | código |
| LIV-073 | Por Trás do Véu | 9788534516778 | 136 | capa |
| LIV-071 | Por Que Não Sou Mais Espírita - O Testemunho de Alguém que Encontrou o Evangelho segundo a Bíblia | 9788534509305 | 32 | capa |
| LIV-076 | Uma Nova Era Segundo as Profecias de Daniel | 9788534505642 | 336 | capa |
| LIV-052 | O Líder Sábio - Lições de Liderança no Livro de Provérbios | 9786586391480 | 128 | capa |
| LIV-025 | Daniel Verso por Verso | 9788534509176 | 224 | capa |
| LIV-046 | A História da Vida - De Onde Viemos Para Onde Vamos | 9788534506281 | 224 | capa |
| LIV-030 | Os Dez Mandamentos - Princípios Divinos para Melhorar seus Relacionamentos | 9788534510141 | 96 | capa |
| LIV-191 | Profetas e Reis | 9786589448617 | 432 | código |
| LIV-220 | Patriarcas e Profetas | 9786589448600 | 672 | código |
| LIV-203 | No Princípio | 9788534524025 | 320 | código |
| LIV-134 | Proibido para Meninos, Indispensável para Meninas | 9788534529549 | 160 | capa |
| LIV-129 | Só para Jovens — Dicas para você aproveitar o melhor da vida | 9788534506342 | 162 | capa |
| LIV-248 | Em Busca de Esperança | 9788534523028 | 80 | código |
| LIV-119 | Guia Prático para Descobrir a Vontade de Deus | 9788534517263 | 168 | código |
| LIV-108 | Tempo de Esperança — 24 horas para você renovar suas energias | 9788534512275 | 112 | código |
| LIV-117 | Jesus Extremo — Paradoxos que dão vida | 9788534513753 | 80 | código |
| LIV-120 | O Reavivamento Prometido — Como receber a plenitude do Espírito Santo | 9788534513838 | 96 | código |
| LIV-237 | Saúde Total | 9788534518161 | 104 | código |
| LIV-216 | Pecado e Salvação | 9788534522540 | 232 | código |
| LIV-132 | Depois do Perdão — Experimente o fruto de uma vida santificada | 9788534521642 | 120 | código |
| LIV-139 | Natural Naturalmente — Renove sua culinária e ganhe mais saúde | 9788534522861 | 144 | código |
| LIV-254 | Experimente um Recomeço | 9788534523981 | 96 | código |
| LIV-225 | Juízo sem Medo | 9788534531481 | 152 | código |
| LIV-215 | Casamento — Princípios Bíblicos e Teológicos | 9788534521970 | 320 | código |
| LIV-240 | Saldo Extra | 9788534525978 | 224 | código |
| LIV-125 | Lágrimas — Como enfrentar a dor e superar o sofrimento | 9788534524155 | 272 | código |
| LIV-265 | Prazer em Conhecer Ellen White | 9788534526142 | 152 | código |
| LIV-234 | Serviço Cristão | 9788534528566 | 224 | código |
| LIV-247 | História da Redenção | 9786589448730 | 304 | código |
| LIV-103 | O Atirador Convertido — E outras histórias de salvação e milagres | 9788534536653 | 144 | código |
| LIV-054 | Lua de Mel - O que Você Sempre Quis Saber | 9788534507561 | 48 | capa |
| LIV-085 | O Sábado na Bíblia - Por que Deus Faz Questão de um Dia | 9788534512978 | 128 | capa |
| LIV-109 | Chuvas de Bênçãos — Liderança fiel até o fim | 9788534525404 | 64 | código |
| LIV-118 | A Descoberta — A experiência que revolucionou a vida de um cientista ateu | 9788534517836 | 160 | capa |
| LIV-140 | Nem Tudo Que Cai na Rede é Peixe — Como encontrar o verdadeiro amor | 9788534519625 | 96 | código |
| LIV-113 | Visões do Futuro — As sete ideias centrais da escatologia bíblica | 9788534536608 | 440 | capa |
| LIV-127 | Coração Restaurado — Transformação de vidas pelo amor | 9788534530675 | 264 | capa |
| LIV-137 | Proteja Sua Família — Os desafios de cada ciclo da vida | 9788534527187 | 104 | capa |
| LIV-112 | A Grande Extinção em Massa — Evidências e implicações da maior tragédia ambiental da história da Terra | 9786586391374 | 352 | capa |

## Por confirmar com o livro na mão

Ler o código de barras no KanGest, na ficha do artigo, chega para o ISBN: a ligação leva-o para o site.

**Sem autor (27).** Amor em Família — O segredo para a alegria no lar (LIV-149); Quebrando o Silêncio (LIV-192); Viagem ao Desconhecido Caderno de Actividade (LIV-261); Guiados por Deus (LIV-245); Guia do Ministério da Criança (LIV-219); Viagem ao Desconhecido Temas Semanais (LIV-209); 111 Dicas para Criar Filhos que Seguem a Deus (LIV-162); Corpo Saudável (LIV-285); Questões sobre Doutrina (Edição Anotada) - O Clássico Mais Polêmico da História do Adventismo (LIV-077); Futuro de Glória — Nossa vida será muito melhor (LIV-152); Anciãos Anciãs, Manual dos Anciãos Adventistas (LIV-178); Mente Positiva (LIV-184); 100 Anos de Missão, Fé e Esperança (LIV-238); Esperança para a Família - Nosso Amiguinho (LIV-250); Desfrutar da Vida (LIV-160); Corte (LIV-208); Guia de Secretaria da Igreja (LIV-269); Guia do Ancião (LIV-214); Guia do Diácono (LIV-196); Guia de Liberdade Religiosa (LIV-264); Manual Diáconos e Diaconisas (LIV-271); Kit de Comentários (LIV-217); Mensagens e Mensageiros (LIV-204); Meditação da Mulher (LIV-213); Meditação 2026 (LIV-229); Por que Saí do Escritório (LIV-242); Momentos de Paz — O descanso que traz calma para uma vida agitada (LIV-150).

**Sem ISBN (74).** A Igreja Sob Ataque (LIV-288); Conselhos sobre Regime Alimentar (LIV-257); Fé e Obras (LIV-249); 111 Dicas para Ser um Estudante Bem-Sucedido (LIV-210); No Deserto da Tentação (LIV-223); Patriarcas e Profetas (LIV-303); Chave da Virada (LIV-252); Inigualável (LIV-251); Orando como Nunca por Seu Marido (LIV-195); O Último Convite (LIV-202); Cartas a Jovens Namorados (LIV-241); Sombra e Realidade (LIV-222); Conselhos sobre Escola Sabatina (LIV-218); Orando Como Nunca por Seus Filhos (LIV-133); Sinais de Esperança (LIV-258); O Ciclo da Infelicidade (LIV-189); Evangelismo (LIV-190); A Fé de Jesus — Guia de estudos para a classe baptismal (LIV-142); A Igreja Remanescente (LIV-138); Amor em Família — O segredo para a alegria no lar (LIV-149); Esperança para a Família — O caminho para um final feliz (LIV-147); Comentário Bíblico Andrews — Colecção completa em 4 volumes (LIV-116); 95 Teses sobre Justificação pela Fé (LIV-004); O Grande Conflito (LIV-211); Chamados para Salvar (LIV-194); Nos Bastidores da Mídia (LIV-253); Como Lidar com as Emoções (LIV-243); Você e Deus (LIV-230); Livre das Garras do Sucesso (LIV-200); Quebrando o Silêncio (LIV-192); Bebê - Saúde para a Mamãe e Criança (COL-002); Mil Cairão ao Teu Lado (LIV-059); Estarei Pronta no Sábado (LIV-197); 7 Razões para Crer na Vida Eterna (LIV-088); Viagem ao Desconhecido Caderno de Actividade (LIV-261); Quando Tudo Falha (LIV-198); A Volta por Cima (LIV-221); Ira sob Controle (LIV-235); Ainda Existe Esperança — A solução para os problemas da vida (LIV-107); Eventos Finais (LIV-201); Mensagens aos Jovens (LIV-263); Vida e Ensinos (LIV-244); Guiados por Deus (LIV-245); Fundamentos da Educação Cristã (LIV-228); Simples Demais (LIV-260); Maravilhas da Criação (LIV-205); Guia do Ministério da Criança (LIV-219); Viagem ao Desconhecido Temas Semanais (LIV-209); Profecias Surpreendentes (LIV-226); Palavras de Esperança — Histórias da vida diária (LIV-141); Comece Hoje a Perder Peso (LIV-239); O Grande Conflito Infantil (LIV-256); Futuro de Glória — Nossa vida será muito melhor (LIV-152); Olhando para o Criador e Salvador — Meditações diárias (LIV-143); Nunca Vou Me Render — A resistência de um jovem polonês ao nazismo (LIV-126); Ser Pai — Redescubra o significado da paternidade (LIV-130); Segredos da Vitória no Amor — Como aumentar sua capacidade de dar e receber afeto (LIV-136); Ouvindo a Voz de Deus — Guia de estudos bíblicos (LIV-106); 100 Anos de Missão, Fé e Esperança (LIV-238); Esperança para a Família - Nosso Amiguinho (LIV-250); Declarações da Igreja (LIV-224); Corte (LIV-208); Guia do Ancião (LIV-214); Guia do Diácono (LIV-196); Guia de Liberdade Religiosa (LIV-264); Kit de Comentários (LIV-217); Manual da Igreja (LIV-246); Mensagens e Mensageiros (LIV-204); Meditação da Mulher (LIV-213); Meditação 2026 (LIV-229); Por que Saí do Escritório (LIV-242); Segredos do Bem-Estar Emocional — Depressão, estresse, ansiedade (LIV-146); Vida de Jesus (LIV-259); Momentos de Paz — O descanso que traz calma para uma vida agitada (LIV-150).

**Sem fotografia (11).** Bíblia Sagrada Leão (BIB-043); Bíblia Sagrada Almeida Revista e Atualizada (BIB-044); Credenciais (DID-001); Bíblia Sagrada Rosa e Castanha (BIB-045); Bíblia Sagrada Pequena, capa dura (BIB-046); Bíblia Jesus (BIB-047); Bíblia Sagrada Picotada (BIB-048); Bíblia Sagrada com Flores (BIB-049); Patriarcas e Profetas (LIV-303); Bíblia Sagrada com Flores, branca (BIB-050); Cartão (MAT-013).

**O mesmo produto duas vezes.** Tratado em 2026-12-23 (migração `20261223090000_livros_repetidos`): o repetido saiu da
loja, e nada foi apagado. Volta a publicar-se no painel, em Livros.

- «Patriarcas e Profetas»: fica o LIV-220 (12 em stock, com capa e ISBN); saiu o LIV-303 (1 em stock, criado à mão, sem capa).
- «Comentário Bíblico Andrews — Colecção completa em 4 volumes»: fica o LIV-116; saiu o «Kit de Comentários» (LIV-217), que
  tinha a fotografia da mesma caixa. Os dois têm 2 em stock e códigos diferentes no KiGest: a contar na prateleira.
