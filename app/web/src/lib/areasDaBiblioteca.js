// Livraria Editora Adventista — Desenvolvido por Valentino Canguele · 926 445 277 · valentinocanguele@gmail.com
// © 2026 Valentino Canguele. Todos os direitos reservados. Proibido copiar, alterar ou redistribuir sem autorização escrita do autor.

// À parte de lib/biblioteca.js, que fala com a base de dados: a capa desenhada e o HTML do arranque (arranque/topos.js) só
// precisam disto.

/** As áreas, pela ordem em que aparecem. As mesmas chaves da restrição `downloads_area`. `cor`: a capa desenhada. */
export const AREAS = [
  { id: 'ellen-white', nome: 'Ellen G. White', frase: 'Caminho a Cristo, O Grande Conflito e toda a sua obra', cor: 'petroleo' },
  { id: 'biblia', nome: 'Estudo da Bíblia', frase: 'Comentários, introduções e exegese', cor: 'indigo' },
  { id: 'doutrina', nome: 'Doutrina e teologia', frase: 'O que a Bíblia ensina, tema a tema', cor: 'ameixa' },
  { id: 'salvacao', nome: 'Salvação e vida de Cristo', frase: 'A cruz, a graça, o santuário', cor: 'carmim' },
  { id: 'profecia', nome: 'Profecia', frase: 'Daniel, Apocalipse e a esperança', cor: 'noite' },
  { id: 'sabado', nome: 'Sábado e lei de Deus', frase: 'História e teologia do dia do Senhor', cor: 'ocre' },
  { id: 'historia', nome: 'História da igreja', frase: 'Reforma, pioneiros e movimento adventista', cor: 'castanho' },
  { id: 'biografias', nome: 'Biografias', frase: 'Vidas de fé, contadas de perto', cor: 'azeitona' },
  { id: 'missao', nome: 'Missão e ministério', frase: 'Evangelismo, África, pregação', cor: 'floresta' },
  { id: 'vida', nome: 'Vida cristã e família', frase: 'Oração, lar e devoção', cor: 'rosa' },
  { id: 'adoracao', nome: 'Adoração e música', frase: 'Hinos, culto e louvor', cor: 'violeta' },
  { id: 'educacao', nome: 'Educação', frase: 'Ensinar para a vida', cor: 'azul' },
  { id: 'saude', nome: 'Saúde', frase: 'Corpo são, temperança e alimentação', cor: 'verde' },
  { id: 'liberdade', nome: 'Liberdade religiosa', frase: 'Consciência, Igreja e Estado', cor: 'ardosia' },
];
const AREA = Object.fromEntries(AREAS.map((a) => [a.id, a]));
export const areaDe = (id) => AREA[id] || null;
