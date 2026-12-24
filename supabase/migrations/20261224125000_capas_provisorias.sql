-- Os produtos que nunca tiveram fotografia deixam de dizer que têm capa.
--
-- Em Novembro, os artigos do KiGest sem fotografia receberam uma imagem com o título (scripts/catalogo/capa_tipografica.py): 82
-- ficheiros iguais, de moldura preta. Para o sistema eram capas a sério, e por isso o painel não os contava em «produtos sem
-- capa», o KanGest não enviava as fotografias tiradas ao balcão (só envia as dos produtos sem capa) e apareciam na loja à
-- frente dos que têm capa. Sem capa, a loja e o KanGest desenham uma com a cor do tema e o título (lib/capaGerada.js), e a
-- fotografia verdadeira entra assim que existir.
--
-- Reverter: update public.stock_books set cover = 'https://livrariaadventista.ao/images/capas/kigest/' || <ficheiro> (o ficheiro
-- de cada produto está em docs/catalogo/capas-kigest.json) e repor os ficheiros em app/web/public/images/capas/kigest.
update public.stock_books b
   set cover = ''
 where b.cover like '%/images/capas/kigest/%'
   and regexp_replace(b.cover, '^.*/|\.webp.*$', '', 'g') = any (array[
  '100-anos-de-missao-fe-e-esperanca', '101-segredos', '111-administrar-dinheiro',
  '111-dicas-para-criar-filhos-que-seguem-a-deus', '111-estudante', '250-receitas', 'a-saude-pelos-alimentos', 'abelhinhas',
  'amigos', 'anciaos-ancias-manual-dos-anciaos-adventistas', 'bandeja-de-santa-ceia', 'biblia-missionaria-eu-vou',
  'biblia-nova-semente', 'biblia-recomecar', 'biblia-sagrada-com-concordancia-arc', 'biblia-sagrada-nova-semente',
  'biblia-sagrada-ra-rosa', 'biblia-sagrada-se-o-filho-libertar', 'biblia-sagrada-semeando-a-palavra-que-transforma',
  'biblia-sagrada-sociedade-biblica-brasil', 'bloco-de-factura', 'bloco-de-folhetos-jesus-esta-voltando',
  'cartao-de-dedicacao-de-criancas', 'cartao-de-voto', 'cartoes-da-escola-sabatina', 'certificado-a4',
  'certificado-de-batismo', 'certificado-de-obreiros', 'certificado-do-ministerio-pessoal', 'certificado-honroso',
  'companheiro', 'cordeirinho', 'corpo-saudavel', 'corte', 'desfrutar-da-vida', 'edificadores', 'emblemas-de-ja-adultos',
  'envelope-de-dizimo', 'esperanca-para-familia-infantil', 'excursionista', 'folheto-impacto', 'folheto-momento-de-paz',
  'folhetos-amigos-para-sempre', 'folhetos-as-cinco-colunas-da-verdade', 'folhetos-em-papel-couche', 'guia',
  'guia-de-secretaria-da-igreja', 'guia-do-diacono', 'guia-do-ministerio-da-crianca', 'kit-de-comentarios',
  'lenco-de-lider-aventureiros', 'lenco-de-lider-jovem', 'livro-de-actas', 'livro-de-registo-de-casamento',
  'livro-de-registo-de-membro', 'luminares', 'manual-diaconos-e-diaconisas', 'maos-ajudadoras', 'meditacao-2026',
  'meditacao-da-mulher', 'mensagens-e-mensageiros', 'mente-positiva', 'novo-testamento-em-umbundo', 'passarinhos',
  'pesquisador', 'pioneiro', 'por-que-sai-do-escritorio', 'prendedor-de-lenco-de-jovem-adulto-ja',
  'prendedor-de-lenco-de-lider', 'quebrando-o-silencio', 'revista-esperanca-novo-tempo', 'revista-viva', 'sinta-se-bem',
  'suco-de-uva', 't-shirt-de-mordomia', 't-shirt-do-centenario', 'torsal', 'trimestrais',
  'viagem-ao-desconhecido-caderno-de-actividade', 'viagem-ao-desconhecido-temas-semanais', 'vida-de-jesus',
  'vinho-de-santa-ceia'
]);
