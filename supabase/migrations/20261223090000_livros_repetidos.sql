-- Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
-- © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.
--
-- O mesmo produto duas vezes na loja (2026-12-23, decisão do dono: «Corrigir e publicar»).
--
--   LIV-303 «Patriarcas e Profetas»: criado à mão, com o nome e a autora mal escritos, sem capa e sem ligação ao KiGest;
--           fica o LIV-220, com capa, ISBN e o mesmo preço.
--   LIV-217 «Kit de Comentários»: a fotografia é a da caixa do Comentário Bíblico Andrews em 4 volumes; fica o LIV-116, com
--           o nome certo, o organizador e a editora.
--
-- O repetido só deixa de aparecer na loja (`active`). Nada se apaga: a ficha, o stock, as encomendas antigas e a ligação ao
-- KanGest ficam, e publica-se outra vez no painel, em Livros, com um toque. Só se esconde se o que fica estiver à venda, e
-- só se ninguém lhe mudou entretanto o nome (era sinal de que afinal é outro produto).
with pares(repetido, nome, fica) as (values
  ('ve995t0q5qy7jeh', 'Patriarcas e Profetas', '51lc88fmuouvig7'),
  ('f7zqvi5d6r88deg', 'Kit de Comentários', 'boz2c56wdxxk3l0')
)
update public.stock_books b
   set active = false, updated = now()
  from pares p
  join public.stock_books f on f.id = p.fica and f.active
 where b.id = p.repetido and b.active and b.title = p.nome;
