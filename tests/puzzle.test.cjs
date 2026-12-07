const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function criarElemento() {
  const listeners = {};
  return {
    children: [], style: {}, dataset: {}, textContent: '',
    set innerHTML(valor) { this.children = []; },
    classList: { toggle() {} },
    setAttribute() {},
    appendChild(filho) { this.children.push(filho); },
    addEventListener(tipo, fn) { (listeners[tipo] ||= []).push(fn); },
    disparar(tipo) { for (const fn of listeners[tipo] || []) fn({ target: this, currentTarget: this }); },
    focus() {},
  };
}

function iniciarPuzzle() {
  const ids = ['puzzleBoard', 'btnReset', 'btnHelp', 'helpModal', 'puzzleStatus'];
  const elementos = Object.fromEntries(ids.map(id => [id, criarElemento()]));
  const thumbs = ['a', 'b'].map(nome => {
    const btn = criarElemento();
    btn.dataset = { img: `${nome}.png`, title: `Puzzle ${nome}` };
    return btn;
  });
  const imagens = [];
  let aoCarregar;
  const contexto = vm.createContext({
    document: {
      addEventListener(tipo, fn) { if (tipo === 'DOMContentLoaded') aoCarregar = fn; },
      getElementById: id => elementos[id],
      querySelectorAll: seletor => (seletor === '.thumb' ? thumbs : []),
      querySelector: () => criarElemento(),
      createElement: criarElemento,
    },
    window: { getComputedStyle: () => ({ width: '400px', height: '400px' }), addEventListener() {} },
    Image: class { constructor() { imagens.push(this); } },
    setTimeout, alert() {},
  });
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../puzzle/puzzle.js'), 'utf8'), contexto);
  aoCarregar();
  return { elementos, thumbs, imagens };
}

test('cliques rápidos nas miniaturas aplicam só a última imagem pedida', () => {
  const { elementos, thumbs, imagens } = iniciarPuzzle();
  const board = elementos.puzzleBoard;
  thumbs[0].disparar('click');
  thumbs[1].disparar('click');
  const [primeira, segunda] = imagens;
  Object.assign(segunda, { width: 200, height: 200 });
  segunda.onload();
  assert.equal(board.children.length, 16);
  assert.ok(board.children.every(tile => tile.style.backgroundImage === 'url(b.png)'));
  // A primeira termina depois: é ignorada, assim como um erro dela.
  Object.assign(primeira, { width: 100, height: 100 });
  primeira.onload();
  primeira.onerror();
  assert.ok(board.children.every(tile => tile.style.backgroundImage === 'url(b.png)'));
  assert.equal(elementos.puzzleStatus.textContent, '');
});

test('erro da imagem atual informa o usuário', () => {
  const { elementos, thumbs, imagens } = iniciarPuzzle();
  thumbs[0].disparar('click');
  imagens[0].onerror();
  assert.match(elementos.puzzleStatus.textContent, /Puzzle a/);
});
