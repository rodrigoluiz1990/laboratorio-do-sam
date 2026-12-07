const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function iniciar(opcoes = {}) {
  const estado = {
    api: 'ok', imagem: 'ok', sorteio: 0, slug: 'bulbasaur',
    nomes: { en: 'Bulbasaur', ja: 'フシギダネ', fr: 'Bulbizarre' },
    ...opcoes,
  };
  const elementos = {};
  const requisicoes = [];
  const timers = new Map();
  let timerId = 0;
  function elemento() {
    const classes = new Set();
    return {
      value: '', style: {}, disabled: true,
      classList: { add: nome => classes.add(nome), remove: nome => classes.delete(nome), contains: nome => classes.has(nome) },
      addEventListener(tipo, fn) { this[tipo] = fn; },
      removeAttribute(nome) { if (nome === 'src') this.endereco = undefined; },
      set src(url) {
        this.endereco = url;
        if (estado.imagem === 'pendente') return;
        queueMicrotask(() => estado.imagem === 'erro' ? this.onerror?.() : this.onload?.());
      },
    };
  }
  const contexto = vm.createContext({
    AbortController,
    Math: { floor: Math.floor, random: () => estado.sorteio },
    document: { getElementById: id => elementos[id] ||= elemento() },
    console: { error() {} },
    setTimeout(fn) { timers.set(++timerId, fn); return timerId; },
    clearTimeout: id => timers.delete(id),
    async fetch(url, { signal }) {
      requisicoes.push(url);
      if (estado.api === 'conexao') throw new Error('Sem conexão');
      if (estado.api === 'pendente') {
        return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('Abortado'))));
      }
      const id = Number(url.split('/').at(-2));
      return {
        ok: estado.api !== 'http', status: 503,
        // Mesmo formato da PokeAPI: names é uma lista de { name, language: { name, url } }.
        json: async () => estado.api === 'invalida' ? {} : {
          id, name: estado.slug,
          names: Object.entries(estado.nomes).map(([idioma, nome]) => ({
            name: nome, language: { name: idioma, url: `https://pokeapi.co/api/v2/language/${idioma}/` },
          })),
        },
      };
    },
  });
  const pronto = vm.runInContext(fs.readFileSync(path.join(__dirname, '../quem_e_esse_pokemon/quem_e_esse_pokemon.js'), 'utf8'), contexto);
  return {
    pronto, estado, elementos, requisicoes, timers,
    proximo: () => elementos.nextBtn.click(),
    esperar: () => new Promise(resolve => setImmediate(resolve)),
    expirar() { const [id, fn] = timers.entries().next().value; timers.delete(id); fn(); },
  };
}

test('inicia com uma requisição de espécie e libera a resposta após a imagem', async () => {
  const app = iniciar({ imagem: 'pendente' });
  await app.esperar();
  assert.equal(app.requisicoes.length, 1);
  assert.match(app.requisicoes[0], /pokemon-species\/1\/$/);
  assert.equal(app.elementos.submitBtn.disabled, true);
  assert.equal(app.elementos.pokeImg.style.visibility, 'hidden');
  app.elementos.pokeImg.onload();
  await app.pronto;
  assert.equal(app.elementos.submitBtn.disabled, false);
  assert.equal(app.elementos.pokeImg.style.visibility, 'visible');
  assert.equal(app.elementos.pokeImg.alt, 'Pokémon misterioso');
  assert.equal(app.timers.size, 0);
});

test('cache evita repetir a consulta de uma espécie e sorteia até a 9ª geração (1025)', async () => {
  const app = iniciar();
  await app.pronto;
  await app.proximo();
  assert.equal(app.requisicoes.length, 1);
  app.estado.sorteio = 0.999999;
  await app.proximo();
  assert.equal(app.requisicoes.length, 2);
  assert.match(app.requisicoes[1], /pokemon-species\/1025\/$/);
});

test('exibe o nome em inglês e aceita respostas sem acentos, espaços ou símbolos', async () => {
  const casos = [
    { slug: 'nidoran-f', en: 'Nidoran♀', respostas: ['nidoran f', 'NIDORAN♀', 'nidoran-f', 'Nidoranf'], errada: 'nidoran m' },
    { slug: 'mr-mime', en: 'Mr. Mime', respostas: ['mr mime', 'MrMime', 'mr. mime'], errada: 'mime jr' },
    { slug: 'flabebe', en: 'Flabébé', respostas: ['flabebe', 'Flabébé'], errada: 'floette' },
    { slug: 'farfetchd', en: 'Farfetch’d', respostas: ["farfetch'd", 'farfetchd'], errada: 'sirfetchd' },
  ];
  for (const caso of casos) {
    for (const resposta of caso.respostas) {
      const app = iniciar({ slug: caso.slug, nomes: { en: caso.en, 'ja-Hrkt': 'x' } });
      await app.pronto;
      app.elementos.answerInput.value = caso.errada;
      app.elementos.submitBtn.click();
      assert.equal(app.elementos.feedback.className, 'feedback wrong', `${caso.errada} não deveria valer`);
      app.elementos.answerInput.value = resposta;
      app.elementos.submitBtn.click();
      assert.equal(app.elementos.feedback.className, 'feedback correct', `${resposta} deveria valer`);
      assert.equal(app.elementos.feedback.textContent, '✅ É o ' + caso.en);
      assert.equal(app.elementos.pokeImg.alt, caso.en);
    }
  }
});

test('sem nome em inglês usa o identificador da espécie', async () => {
  const app = iniciar({ slug: 'bulbasaur', nomes: {} });
  await app.pronto;
  app.elementos.answerInput.value = 'Bulbasaur';
  app.elementos.submitBtn.click();
  assert.equal(app.elementos.feedback.textContent, '✅ É o bulbasaur');
});

test('Revelar mostra a resposta e encerra a rodada até o próximo Pokémon', async () => {
  const app = iniciar();
  await app.pronto;
  assert.equal(app.elementos.revealBtn.disabled, false);
  app.elementos.revealBtn.click();
  assert.equal(app.elementos.feedback.textContent, 'A resposta era: Bulbasaur');
  assert.equal(app.elementos.pokeImg.classList.contains('revealed'), true);
  assert.equal(app.elementos.submitBtn.disabled, true);
  assert.equal(app.elementos.revealBtn.disabled, true);
  app.elementos.answerInput.value = 'bulbasaur';
  app.elementos.answerInput.keydown({ key: 'Enter' });
  assert.equal(app.elementos.feedback.textContent, 'A resposta era: Bulbasaur');
  await app.proximo();
  assert.equal(app.elementos.revealBtn.disabled, false);
  assert.equal(app.elementos.pokeImg.classList.contains('hidden'), true);
});

test('cliques durante carregamento não iniciam rodadas concorrentes', async () => {
  const app = iniciar({ imagem: 'pendente' });
  await app.esperar();
  await app.proximo();
  await app.proximo();
  assert.equal(app.requisicoes.length, 1);
  app.elementos.pokeImg.onload();
  await app.pronto;
});

for (const api of ['http', 'conexao', 'invalida']) {
  test(`falha ${api} permite tentar novamente sem recarregar a página`, async () => {
    const app = iniciar({ api });
    await app.pronto;
    assert.equal(app.elementos.nextBtn.textContent, 'Tentar novamente');
    assert.equal(app.elementos.nextBtn.disabled, false);
    assert.equal(app.elementos.submitBtn.disabled, true);
    app.estado.api = 'ok';
    await app.proximo();
    assert.equal(app.elementos.submitBtn.disabled, false);
    assert.equal(app.elementos.feedback.textContent, '');
    assert.equal(app.requisicoes.length, 2);
  });
}

test('erro de imagem permite nova tentativa reutilizando os dados da espécie', async () => {
  const app = iniciar({ imagem: 'erro' });
  await app.pronto;
  assert.equal(app.elementos.nextBtn.textContent, 'Tentar novamente');
  assert.equal(app.elementos.pokeImg.style.visibility, 'hidden');
  app.estado.imagem = 'ok';
  await app.proximo();
  assert.equal(app.requisicoes.length, 1);
  assert.equal(app.elementos.submitBtn.disabled, false);
});

for (const tipo of ['api', 'imagem']) {
  test(`tempo limite de ${tipo} libera nova tentativa`, async () => {
    const app = iniciar({ [tipo]: 'pendente' });
    await app.esperar();
    app.expirar();
    await app.pronto;
    assert.equal(app.elementos.nextBtn.textContent, 'Tentar novamente');
    assert.equal(app.elementos.nextBtn.disabled, false);
    assert.equal(app.elementos.submitBtn.disabled, true);
    assert.equal(app.timers.size, 0);
  });
}

test('respostas e tecla Enter continuam funcionando e nova rodada oculta a imagem', async () => {
  const app = iniciar();
  await app.pronto;
  app.elementos.answerInput.value = 'errado';
  app.elementos.submitBtn.click();
  assert.equal(app.elementos.feedback.className, 'feedback wrong');
  app.elementos.answerInput.value = ' BULBASAUR ';
  app.elementos.answerInput.keydown({ key: 'Enter' });
  assert.equal(app.elementos.feedback.className, 'feedback correct');
  assert.equal(app.elementos.pokeImg.classList.contains('revealed'), true);
  await app.proximo();
  assert.equal(app.elementos.pokeImg.classList.contains('revealed'), false);
  assert.equal(app.elementos.pokeImg.classList.contains('hidden'), true);
  assert.equal(app.elementos.answerInput.value, '');
});
