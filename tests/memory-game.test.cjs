const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const codigo = fs.readFileSync(path.join(__dirname, '../memory_game/memory_game.js'), 'utf8');

function elemento(tag = 'div') {
  const classes = new Set();
  const listeners = {};
  return {
    tag, children: [], atributos: {}, textContent: '', value: '',
    style: { propriedades: {}, setProperty(nome, valor) { this.propriedades[nome] = valor; } },
    classList: {
      add: nome => classes.add(nome), remove: nome => classes.delete(nome), contains: nome => classes.has(nome),
    },
    set innerHTML(valor) { assert.equal(valor, '', 'o tabuleiro só deve ser limpo'); this.children = []; },
    setAttribute(nome, valor) { this.atributos[nome] = String(valor); },
    getAttribute(nome) { return this.atributos[nome] ?? null; },
    appendChild(filho) { this.children.push(filho); },
    addEventListener(tipo, fn) { listeners[tipo] = fn; },
    click() { listeners.click?.(); },
  };
}

function iniciar({ pares = '10' } = {}) {
  const timers = new Map();
  let proximoTimer = 0;
  const elementos = {};
  for (const id of ['board', 'moves', 'found', 'timer', 'startBtn']) elementos[id] = elemento();
  const opcaoCompleta = elemento('option');
  opcaoCompleta.value = '77';
  elementos.pairCount = Object.assign(elemento('select'), {
    value: pares,
    querySelector: seletor => seletor === 'option[data-completo]' ? opcaoCompleta : null,
  });
  const contexto = vm.createContext({
    Math,
    document: { getElementById: id => elementos[id], createElement: tag => elemento(tag) },
    setTimeout(fn, ms) { timers.set(++proximoTimer, { fn, ms }); return proximoTimer; },
    clearTimeout: id => timers.delete(id),
    setInterval: () => 0,
    clearInterval() {},
    alert() {},
  });
  vm.runInContext(codigo, contexto);
  const avaliar = expressao => vm.runInContext(expressao, contexto);
  return {
    elementos, opcaoCompleta, timers, avaliar,
    iniciarJogo: () => elementos.startBtn.click(),
    cartas: () => elementos.board.children,
    idDa: carta => carta.children[0].children[0].children[0].alt,
  };
}

test('opção "completo" e quantidade de pares respeitam as imagens disponíveis', () => {
  const app = iniciar({ pares: '81' });
  const total = app.avaliar('AVAILABLE_IDS.length');
  assert.equal(app.opcaoCompleta.value, String(total));
  assert.equal(app.opcaoCompleta.textContent, `${total} (completo)`);

  app.iniciarJogo();
  assert.equal(app.avaliar('pairCount'), total);
  assert.equal(app.cartas().length, total * 2);

  // Cada Pokémon aparece exatamente duas vezes (o embaralhamento não perde nem duplica cartas)
  const contagem = new Map();
  for (const carta of app.cartas()) contagem.set(app.idDa(carta), (contagem.get(app.idDa(carta)) || 0) + 1);
  assert.equal(contagem.size, total);
  assert.ok([...contagem.values()].every(n => n === 2));
});

test('cartas são botões com imagem descrita e estrutura completa', () => {
  const app = iniciar();
  app.iniciarJogo();
  assert.equal(app.cartas().length, 20);
  const carta = app.cartas()[0];
  assert.equal(carta.tag, 'button');
  assert.equal(carta.type, 'button');
  const [inner] = carta.children;
  assert.equal(inner.className, 'card-inner');
  assert.deepEqual(inner.children.map(filho => filho.className), ['card-front', 'card-back']);
  assert.match(inner.children[0].children[0].alt, /^Pokémon nº \d+$/);
  assert.equal(carta.getAttribute('aria-label'), 'Carta virada para baixo');
  carta.click();
  assert.equal(carta.classList.contains('flipped'), true);
  assert.equal(carta.getAttribute('aria-label'), app.idDa(carta));
});

test('reiniciar durante o atraso de cartas erradas cancela o timeout antigo', () => {
  const app = iniciar();
  app.iniciarJogo();
  const cartas = app.cartas();
  const primeira = cartas[0];
  const diferente = cartas.find(carta => app.idDa(carta) !== app.idDa(primeira));
  primeira.click();
  diferente.click();
  assert.equal(app.timers.size, 1);
  assert.equal([...app.timers.values()][0].ms, 800);
  assert.equal(app.avaliar('lock'), true);

  app.iniciarJogo();
  assert.equal(app.timers.size, 0, 'o timeout da partida anterior deve ser cancelado');
  assert.equal(app.avaliar('lock'), false);

  // Na nova partida, a primeira jogada funciona normalmente
  const nova = app.cartas()[0];
  nova.click();
  assert.equal(nova.classList.contains('flipped'), true);
  assert.equal(app.avaliar('first?.el'), nova);
});
