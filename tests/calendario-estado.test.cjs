const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function iniciarCalendario(dataInicial = new Date(2026, 0, 1), ajustarRespostas) {
  const elementos = new Map();
  function criarElemento() {
    const listeners = {};
    return {
      value: '', style: {}, textContent: '', children: [],
      set innerHTML(valor) { this.children = []; },
      appendChild(elemento) { this.children.push(elemento); },
      setAttribute() {}, removeAttribute() {},
      addEventListener(tipo, listener) {
        (listeners[tipo] ||= []).push(listener);
      },
      async disparar(tipo) {
        for (const listener of listeners[tipo] || []) {
          await listener({ target: this });
        }
      },
    };
  }
  const document = {
    getElementById(id) {
      if (!elementos.has(id)) elementos.set(id, criarElemento());
      return elementos.get(id);
    },
    createElement: criarElemento,
    addEventListener() {},
  };
  const renderizacoes = [];
  const respostas = {
    'anos.json': { anos: Array.from({ length: 13 }, (_, i) => 2016 + i) },
    '2025.json': { 2025: { events: [{ titulo: 'Evento de teste', inicio: '2025-05-01T10:00:00', fim: '2025-05-01T11:00:00' }] } },
  };
  if (ajustarRespostas) ajustarRespostas(respostas);
  const contexto = vm.createContext({
    document, window: {}, URL,
    console: { log() {}, info() {}, warn() {}, error() {} },
    alert(mensagem) { assert.fail(mensagem); },
    async fetch(url) {
      const dados = respostas[path.basename(url)];
      return { ok: !!dados, json: async () => dados };
    },
  });
  // dados.js declara o estado compartilhado; a carga real é trocada por um registro das renderizações.
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../Calendario/dados.js'), 'utf8'), contexto);
  contexto.dataAtual = dataInicial;
  contexto.carregarEvents = () => { renderizacoes.push(new Date(contexto.dataAtual)); };
  for (const arquivo of ['controleCalendario.js', 'buscaEventos.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../Calendario', arquivo), 'utf8'), contexto);
  }
  const limites = vm.runInContext('inicializarControleCalendario(carregarEvents)', contexto);
  return { contexto, renderizacoes, limites, elemento: id => document.getElementById(id) };
}

async function buscar(app) {
  app.elemento('buscaEvento').value = 'Evento de teste';
  await app.elemento('btnBuscar').disparar('click');
  assert.equal(app.contexto.dataAtual.getFullYear(), 2025);
  assert.equal(app.contexto.dataAtual.getMonth(), 4);
}

test('seletor de mês atualiza a data exibida após buscar', async () => {
  const app = iniciarCalendario();
  await buscar(app);
  app.elemento('selectMes').value = '7';
  await app.elemento('selectMes').disparar('change');
  assert.equal(app.renderizacoes.at(-1).getFullYear(), 2025);
  assert.equal(app.renderizacoes.at(-1).getMonth(), 6);
});

test('seletor de ano atualiza a data exibida após buscar', async () => {
  const app = iniciarCalendario();
  await buscar(app);
  app.elemento('selectAno').value = '2024';
  await app.elemento('selectAno').disparar('change');
  assert.equal(app.renderizacoes.at(-1).getFullYear(), 2024);
  assert.equal(app.renderizacoes.at(-1).getMonth(), 4);
});

test('Hoje restaura a data exibida e limpa a busca', async () => {
  const app = iniciarCalendario();
  await buscar(app);
  await app.elemento('btnHoje').disparar('click');
  const hoje = new Date();
  assert.equal(app.renderizacoes.at(-1).getFullYear(), hoje.getFullYear());
  assert.equal(app.renderizacoes.at(-1).getMonth(), hoje.getMonth());
  assert.equal(app.elemento('buscaEvento').value, '');
  assert.equal(app.elemento('listboxBusca').style.display, 'none');
  assert.equal(vm.runInContext('termoBuscaGlobal', app.contexto), '');
});

test('controles continuam sincronizados após apagar a busca', async () => {
  const app = iniciarCalendario();
  await buscar(app);
  app.elemento('buscaEvento').value = '';
  await app.elemento('buscaEvento').disparar('input');
  // Apagar o texto remove o filtro, mas não volta para o mês atual.
  assert.equal(vm.runInContext('termoBuscaGlobal', app.contexto), '');
  assert.equal(app.renderizacoes.at(-1).getFullYear(), 2025);
  assert.equal(app.renderizacoes.at(-1).getMonth(), 4);
  app.elemento('selectAno').value = '2023';
  await app.elemento('selectAno').disparar('change');
  assert.equal(app.renderizacoes.at(-1).getFullYear(), 2023);
  assert.equal(app.renderizacoes.at(-1).getMonth(), 4);
  assert.equal(app.renderizacoes.at(-1).getDate(), 1);
});

test('limites vêm de anos.json e do primeiro evento, e os seletores respeitam esses limites', async () => {
  const app = iniciarCalendario(new Date(2026, 0, 1), respostas => {
    respostas['2016.json'] = { 2016: { events: [
      { titulo: 'Primeiro', inicio: '2016-08-03T18:30:00', fim: '2016-08-03T20:00:00' },
      { modelo: true, titulo: 'Modelo', inicio: '2016-01-01T00:00:00', fim: '2016-01-02T00:00:00' },
    ] } };
  });
  await app.limites;
  assert.deepEqual(app.elemento('selectAno').children.map(op => op.value), Array.from({ length: 13 }, (_, i) => 2016 + i));
  app.elemento('selectAno').value = '2016';
  await app.elemento('selectAno').disparar('change');
  app.elemento('selectMes').value = '1';
  await app.elemento('selectMes').disparar('change');
  assert.equal(app.renderizacoes.at(-1).getFullYear(), 2016);
  assert.equal(app.renderizacoes.at(-1).getMonth(), 7);
  assert.equal(app.elemento('selectMes').value, 8);
  vm.runInContext('mudarMes(-1)', app.contexto);
  assert.equal(app.renderizacoes.at(-1).getMonth(), 7);
  vm.runInContext('mudarAno(20)', app.contexto);
  assert.equal(app.renderizacoes.at(-1).getFullYear(), 2028);
  assert.equal(app.renderizacoes.at(-1).getMonth(), 11);
});

test('botão Filtros alterna o atributo hidden e o aria-expanded', () => {
  const app = iniciarCalendario();
  const filtros = app.elemento('filtro-categorias');
  const botao = app.elemento('btnToggleFiltros');
  const atributos = {};
  botao.setAttribute = (nome, valor) => { atributos[nome] = valor; };
  filtros.hidden = true;
  botao.disparar('click');
  assert.equal(filtros.hidden, false);
  assert.equal(atributos['aria-expanded'], 'true');
  assert.equal(filtros.style.display, undefined);
  botao.disparar('click');
  assert.equal(filtros.hidden, true);
  assert.equal(atributos['aria-expanded'], 'false');
});

test('inicialização usa o primeiro dia do mês', () => {
  const app = iniciarCalendario(new Date(2026, 0, 31));
  assert.equal(app.contexto.dataAtual.getMonth(), 0);
  assert.equal(app.contexto.dataAtual.getDate(), 1);
});

for (const dia of [29, 30, 31]) {
  test(`avançar de janeiro no dia ${dia} chega a fevereiro`, () => {
    const app = iniciarCalendario();
    app.contexto.dataAtual = new Date(2026, 0, dia);
    vm.runInContext('mudarMes(1)', app.contexto);
    assert.equal(app.renderizacoes.at(-1).getMonth(), 1);
    assert.equal(app.renderizacoes.at(-1).getDate(), 1);
  });
}

test('voltar de 31 de março chega a fevereiro', () => {
  const app = iniciarCalendario();
  app.contexto.dataAtual = new Date(2026, 2, 31);
  vm.runInContext('mudarMes(-1)', app.contexto);
  assert.equal(app.renderizacoes.at(-1).getMonth(), 1);
  assert.equal(app.renderizacoes.at(-1).getDate(), 1);
});

test('selecionar fevereiro a partir de 31 de janeiro preserva o mês escolhido', async () => {
  const app = iniciarCalendario();
  app.contexto.dataAtual = new Date(2026, 0, 31);
  app.elemento('selectMes').value = '2';
  await app.elemento('selectMes').disparar('change');
  assert.equal(app.renderizacoes.at(-1).getMonth(), 1);
  assert.equal(app.renderizacoes.at(-1).getDate(), 1);
});

for (const controle of ['seta', 'seletor']) {
  test(`troca de ano por ${controle} em 29/02 preserva fevereiro`, async () => {
    const app = iniciarCalendario();
    app.contexto.dataAtual = new Date(2024, 1, 29);
    if (controle === 'seta') {
      vm.runInContext('mudarAno(1)', app.contexto);
    } else {
      app.elemento('selectAno').value = '2025';
      await app.elemento('selectAno').disparar('change');
    }
    assert.equal(app.renderizacoes.at(-1).getFullYear(), 2025);
    assert.equal(app.renderizacoes.at(-1).getMonth(), 1);
    assert.equal(app.renderizacoes.at(-1).getDate(), 1);
  });
}

test('sugestão da busca abre fevereiro mesmo partindo de dia 31', async () => {
  const app = iniciarCalendario(undefined, respostas => {
    respostas['2025.json'] = { 2025: { events: [
      { titulo: 'Evento fevereiro', inicio: '2025-02-15T10:00:00', fim: '2025-02-15T11:00:00' },
    ] } };
  });
  app.contexto.dataAtual = new Date(2026, 0, 31);
  app.elemento('buscaEvento').value = 'Evento fevereiro';
  await app.elemento('buscaEvento').disparar('input');
  await app.elemento('listboxBusca').children[0].disparar('click');
  assert.equal(app.renderizacoes.at(-1).getFullYear(), 2025);
  assert.equal(app.renderizacoes.at(-1).getMonth(), 1);
  assert.equal(app.renderizacoes.at(-1).getDate(), 1);
});

test('navegação mensal atravessa a virada do ano nos dois sentidos', () => {
  const app = iniciarCalendario();
  app.contexto.dataAtual = new Date(2025, 11, 31);
  vm.runInContext('mudarMes(1)', app.contexto);
  assert.equal(app.contexto.dataAtual.getFullYear(), 2026);
  assert.equal(app.contexto.dataAtual.getMonth(), 0);
  vm.runInContext('mudarMes(-1)', app.contexto);
  assert.equal(app.contexto.dataAtual.getFullYear(), 2025);
  assert.equal(app.contexto.dataAtual.getMonth(), 11);
  assert.equal(app.contexto.dataAtual.getDate(), 1);
});
