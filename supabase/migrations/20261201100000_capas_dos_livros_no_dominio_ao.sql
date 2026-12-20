-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

-- As capas de todos os livros no POS do KanGest (o dono, 1/12: «antes de fechar, colocar imagens em todos os livros do
-- POS do KanGest»).
--
-- O KanGest traz a capa de cada artigo do produto do site com a mesma referência, e só de origens conhecidas: o site
-- (`site_url`, https://livrariaadventista.ao) e o Supabase (app/kangest-sistema/src-tauri/src/sinc/capas.rs). A 1/12,
-- 250 dos 357 livros à venda tinham a capa noutro endereço, e o POS mostrava a capa desenhada:
--   * 220 em https://livrariaadventista.com/… (o domínio antigo: o catálogo do KIGEST foi gravado com ele);
--   * 30 com o caminho relativo /images/capas/…, que o KanGest não sabe de onde é.
-- São os mesmos ficheiros, servidos pelo .ao: os 281 endereços (com os ocultos) foram conferidos um a um a 1/12, e todos
-- responderam 200 com uma imagem. O site mostra as capas do próprio domínio pelo caminho (api/EcommerceApi.js,
-- `resolveBookCover`), por isso nada muda nele.
--
-- Os duplicados ocultos que os postos ainda usam (a referência antiga do KIGEST, sem capa) recebem a capa do livro à
-- venda com o mesmo título: 7 com o título igual e 5 com um erro de escrita, por pares de `kigest_ref` conferidos à mão.
--
-- A mudança sobe o `updated` de cada livro (gatilho set_updated). O KanGest recebe-os outra vez nas novidades e, com o
-- endereço novo, tenta a capa outra vez (uma capa que falhou só se tenta com outro endereço). Os gatilhos do stock e
-- dos preços não correm: só muda a capa. Cenário: scripts/pglite/capas-dos-livros.mjs.

-- 1. O domínio antigo passa ao .ao.
update public.stock_books
   set cover = regexp_replace(cover, '^https?://(www\.)?livrariaadventista\.com/', 'https://livrariaadventista.ao/', 'i')
 where cover ~* '^https?://(www\.)?livrariaadventista\.com/';

-- 2. O caminho relativo passa ao endereço completo no .ao.
update public.stock_books
   set cover = 'https://livrariaadventista.ao' || cover
 where cover like '/%' and cover not like '//%';

-- 3. Os duplicados ocultos sem capa recebem a do livro à venda com o mesmo título (depois do passo 1, já no .ao).
update public.stock_books d
   set cover = a.cover
  from public.stock_books a,
       (values
          -- o título igual
          ('00010', '14878'),       -- Profetas e Reis
          ('000201', '14456'),      -- O Lar Adventista
          ('00023244', '000408'),   -- Folheto Impacto
          ('000390', '000457'),     -- Manual da Igreja
          ('000506', '00019'),      -- Conselhos sobre Mordomia
          ('11764', '123'),         -- Profecias Surpreendentes
          ('27072026', '000502'),   -- O Grande Conflito
          -- com um erro de escrita no duplicado
          ('14869', '00018'),       -- O Desejado de Todas as Nações («NOÇOES»)
          ('19958', '0010'),        -- A Ciência do Bom Viver
          ('2236666', '55556666'),  -- Edificadores («EDIFICADODORES»)
          ('27082026', '0002010'),  -- Testemunhos para a Igreja Vol. 1 («VLM 1»)
          ('555999', '33339999')    -- Cordeirinho («CORDERINHO»)
       ) as par(oculto, a_venda)
 where d.kigest_ref = par.oculto
   and a.kigest_ref = par.a_venda
   and a.id <> d.id
   and not d.active
   and coalesce(d.cover, '') = ''
   and coalesce(d.cover_image, '') = ''
   and coalesce(a.cover, '') <> '';
