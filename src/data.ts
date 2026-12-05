export type Cat = 'Burgers' | 'Combos' | 'Porções' | 'Bebidas' | 'Sobremesas';
export interface Item { id: string; cat: Cat; name: string; desc: string; price: number; tag?: string }

export const CATS: Cat[] = ['Burgers', 'Combos', 'Porções', 'Bebidas', 'Sobremesas'];

export const MENU: Item[] = [
  { id: 'b1', cat: 'Burgers', name: 'Brasa Clássico', desc: 'Carne 160g na brasa, cheddar, alface, tomate e maionese da casa no pão brioche.', price: 28, tag: 'O mais pedido' },
  { id: 'b2', cat: 'Burgers', name: 'Arretado Duplo', desc: 'Duas carnes de 160g, cheddar duplo, bacon crocante e molho defumado.', price: 38 },
  { id: 'b3', cat: 'Burgers', name: 'Fornalha Bacon', desc: 'Carne 160g, bacon, cebola crocante e barbecue de rapadura.', price: 34 },
  { id: 'b4', cat: 'Burgers', name: 'Coalho na Brasa', desc: 'Carne 160g, queijo coalho assado, melaço de cana e rúcula.', price: 33 },
  { id: 'b5', cat: 'Burgers', name: 'Sol de Recife', desc: 'Carne de sol desfiada, queijo coalho, vinagrete e maionese de macaxeira.', price: 36, tag: 'Sabor da terra' },
  { id: 'b6', cat: 'Burgers', name: 'Frango Crocante', desc: 'Filé de frango empanado, queijo prato, alface e maionese de alho.', price: 27 },
  { id: 'b7', cat: 'Burgers', name: 'Veggie Brasa', desc: 'Hambúrguer de grão-de-bico e beterraba, queijo, tomate e rúcula.', price: 29 },
  { id: 'c1', cat: 'Combos', name: 'Combo Clássico', desc: 'Brasa Clássico + batata frita + refrigerante lata.', price: 39 },
  { id: 'c2', cat: 'Combos', name: 'Combo Duplo', desc: 'Arretado Duplo + batata frita + refrigerante lata.', price: 52, tag: 'Mata a fome' },
  { id: 'c3', cat: 'Combos', name: 'Combo Casal', desc: '2 burgers à escolha + batata grande + 2 refrigerantes lata.', price: 79 },
  { id: 'p1', cat: 'Porções', name: 'Batata Frita', desc: 'Crocante por fora, macia por dentro. Porção para dividir.', price: 18 },
  { id: 'p2', cat: 'Porções', name: 'Batata Cheddar e Bacon', desc: 'Batata coberta de cheddar cremoso e bacon em cubos.', price: 30 },
  { id: 'p3', cat: 'Porções', name: 'Mandioca Frita', desc: 'Macaxeira dourada com molho de alho.', price: 20 },
  { id: 'p4', cat: 'Porções', name: 'Anéis de Cebola', desc: 'Empanados na hora, com molho barbecue.', price: 22 },
  { id: 'd1', cat: 'Bebidas', name: 'Refrigerante Lata', desc: 'Lata 350ml, gelada.', price: 6 },
  { id: 'd2', cat: 'Bebidas', name: 'Suco Natural', desc: 'Caju, acerola ou maracujá. 400ml.', price: 9 },
  { id: 'd3', cat: 'Bebidas', name: 'Limonada com Hortelã', desc: 'Feita na hora, bem gelada. 500ml.', price: 10 },
  { id: 'd4', cat: 'Bebidas', name: 'Milkshake', desc: 'Chocolate, morango ou doce de leite. 400ml.', price: 18 },
  { id: 'd5', cat: 'Bebidas', name: 'Cerveja Long Neck', desc: 'Gelada, 355ml. Para maiores de 18 anos.', price: 12 },
  { id: 's1', cat: 'Sobremesas', name: 'Brownie com Sorvete', desc: 'Brownie quente de chocolate com bola de creme.', price: 18 },
  { id: 's2', cat: 'Sobremesas', name: 'Banana na Brasa', desc: 'Banana grelhada com canela, açúcar e sorvete de creme.', price: 16 },
  { id: 's3', cat: 'Sobremesas', name: 'Churros Recheado', desc: 'Doce de leite, canela e açúcar. 4 unidades.', price: 15 },
];

export const WA_NUMBER = '5500000000000';
export const WA_URL = `https://wa.me/${WA_NUMBER}`;
export const PORTFOLIO_URL = 'https://projetos.cassianjo.com.br';

export const brl = (n: number) => 'R$ ' + n.toFixed(2).replace('.', ',');

// monte seu burger
export const BUILD = {
  base: 22, // pão + 1 carne 120g + molho
  meats: [{ id: 'm2', name: 'Carne extra', price: 9 }],
  extras: [
    { id: 'x1', name: 'Cheddar', price: 4 },
    { id: 'x2', name: 'Queijo coalho', price: 5 },
    { id: 'x3', name: 'Bacon', price: 6 },
    { id: 'x4', name: 'Ovo', price: 3 },
    { id: 'x5', name: 'Cebola crocante', price: 3 },
    { id: 'x6', name: 'Picles', price: 2 },
    { id: 'x7', name: 'Tomate e alface', price: 2 },
  ],
  sauces: ['Maionese da casa', 'Barbecue de rapadura', 'Molho defumado', 'Maionese de alho'],
};
