const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const codigo = fs.readFileSync(path.join(__dirname, '../Avaliacao/avaliacao.js'), 'utf8');
const CAMPOS_TEXTO = ['xp', 'stardust'];
const CAMPOS_NUMERO = ['iv100', 'traje', 'insignia', 'regionais', 'lendario', 'shiny', 'mitico', 'exclusivo', 'efeito', 'espaco_pokemon', 'espaco_itens'];

function iniciar(valores = {}, { conta2016 = false } = {}) {
  const classes = new Set();
  let focado = null;
  let envio = null;
  const campo = (nome, type) => ({
    id: nome, name: nome, type, value: valores[nome] ?? '', atributos: {}, validity: { badInput: false },
    setAttribute(atributo, valor) { this.atributos[atributo] = valor; },
    focus() { focado = this; },
  });
  const formulario = { conta2016: { checked: conta2016 }, addEventListener: (tipo, fn) => { envio = fn; } };
  for (const nome of CAMPOS_TEXTO) formulario[nome] = campo(nome, 'text');
  for (const nome of CAMPOS_NUMERO) formulario[nome] = campo(nome, 'number');
  const resultado = {
    textContent: 'Clique em Avaliar',
    classList: { add: nome => classes.add(nome), remove: nome => classes.delete(nome), contains: nome => classes.has(nome) },
  };
  const rotulos = { xp: 'Pontos de experiência:', stardust: 'Poeira estelar:', shiny: 'Shiny:' };
  const contexto = vm.createContext({
    document: {
      getElementById: id => ({ formulario, resultado })[id] ?? null,
      querySelector(seletor) {
        const id = /for="([^"]+)"/.exec(seletor)?.[1];
        return rotulos[id] ? { textContent: rotulos[id] } : null;
      },
    },
  });
  vm.runInContext(codigo, contexto);
  return {
    formulario, resultado, contexto,
    focado: () => focado,
    enviar() {
      const evento = { prevenido: false, preventDefault() { this.prevenido = true; } };
      envio(evento);
      return evento;
    },
    converter: (texto, milhar) => vm.runInContext(`converterQuantidade(${JSON.stringify(texto)}, ${milhar !== false})`, contexto),
  };
}

test('converte separadores de milhar e rejeita negativos, decimais e texto', () => {
  const app = iniciar();
  assert.equal(app.converter('5.000.000'), 5000000);
  assert.equal(app.converter('5,000,000'), 5000000);
  assert.equal(app.converter(' 5 000 000 '), 5000000);
  assert.equal(app.converter('1234567'), 1234567);
  assert.equal(app.converter(''), 0);
  for (const invalido of ['-5', '-5.000', '1.5', '12.34.567', 'abc', '5e6', 'NaN', '1.000,50']) {
    assert.ok(Number.isNaN(app.converter(invalido)), `${invalido} deveria ser rejeitado`);
  }
  // Campos type="number" usam ponto como decimal: "1.500" não pode virar 1500
  assert.ok(Number.isNaN(app.converter('1.500', false)));
  assert.equal(app.converter('15', false), 15);
});

test('mantém o cálculo original e aceita XP e poeira com pontos de milhar', () => {
  const app = iniciar({ xp: '5.000.000', stardust: '1.000.000', shiny: '3', lendario: '2', espaco_pokemon: '100' }, { conta2016: true });
  const evento = app.enviar();
  assert.equal(evento.prevenido, true);
  // 5e6*0.00002 + 1e6*0.0001 + 3*10 + 2*5 + 1.5 + 100*0.076
  const esperado = 100 + 100 + 30 + 10 + 1.5 + 7.6;
  assert.equal(app.resultado.textContent, 'R$ ' + esperado.toFixed(2));
  assert.equal(app.resultado.classList.contains('erro'), false);
});

test('valor inválido mostra mensagem, marca o campo e não calcula', () => {
  const app = iniciar({ xp: '1000', stardust: '-10' });
  app.enviar();
  assert.match(app.resultado.textContent, /Valor inválido em "Poeira estelar"/);
  assert.equal(app.resultado.classList.contains('erro'), true);
  assert.equal(app.formulario.stardust.atributos['aria-invalid'], 'true');
  assert.equal(app.formulario.xp.atributos['aria-invalid'], 'false');
  assert.equal(app.focado(), app.formulario.stardust);

  app.formulario.stardust.value = '10';
  app.enviar();
  assert.equal(app.resultado.textContent, 'R$ 0.02');
  assert.equal(app.resultado.classList.contains('erro'), false);
});

test('texto não numérico em campo type="number" não vira zero', () => {
  const app = iniciar();
  app.formulario.shiny.validity.badInput = true;
  app.enviar();
  assert.match(app.resultado.textContent, /Valor inválido em "Shiny"/);
});
