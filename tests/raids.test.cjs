const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const codigo = fs.readFileSync(path.join(__dirname, '../Raids/raids.js'), 'utf8');

class Elemento {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.style = {};
    this.dataset = {};
    this.atributos = {};
    this.listeners = {};
    this.className = '';
    this._texto = '';
  }
  set innerHTML(valor) { assert.fail(`HTML não deve ser interpretado: ${valor}`); }
  get textContent() { return this._texto + this.children.map(filho => filho.textContent).join(''); }
  set textContent(valor) { this._texto = String(valor); this.children = []; }
  get classList() {
    const el = this;
    const lista = () => el.className.split(' ').filter(Boolean);
    return {
      contains: nome => lista().includes(nome),
      toggle(nome, ligar) {
        const atual = lista().filter(c => c !== nome);
        el.className = (ligar ? [...atual, nome] : atual).join(' ');
      },
    };
  }
  setAttribute(nome, valor) { this.atributos[nome] = String(valor); }
  getAttribute(nome) { return this.atributos[nome] ?? null; }
  appendChild(filho) { this.children.push(filho); }
  replaceChildren(...filhos) { this.children = filhos; }
  addEventListener(tipo, fn) { this.listeners[tipo] = fn; }
  descendentes() { return this.children.flatMap(filho => filho instanceof Elemento ? [filho, ...filho.descendentes()] : []); }
}

function carregar({ fetch } = {}) {
  const grupos = new Elemento('div');
  const preloader = new Elemento('div');
  const botoes = ['todas', 'ativas', 'futuras', 'terminadas'].map((filtro, i) => {
    const botao = new Elemento('button');
    botao.className = i === 0 ? 'filtro-btn ativo' : 'filtro-btn';
    botao.dataset.filtro = filtro;
    botao.setAttribute('aria-pressed', String(i === 0));
    return botao;
  });
  let aoCarregar;
  const contexto = vm.createContext({
    URL, Map, Promise, Date, Number, Object, Array, Math,
    window: { location: { hostname: 'localhost' } },
    console: { error() {} },
    fetch: fetch || (async () => ({ ok: false })),
    document: {
      createElement: tag => new Elemento(tag),
      createTextNode: texto => ({ textContent: texto }),
      getElementById: id => ({ grupos, preloader })[id],
      querySelectorAll: seletor => seletor === '.filtro-btn' ? botoes : [],
      addEventListener: (tipo, fn) => { aoCarregar = fn; },
    },
  });
  vm.runInContext(codigo, contexto);
  return {
    grupos, preloader, botoes,
    carregarDados: () => aoCarregar(),
    executar: expressao => vm.runInContext(expressao, contexto),
    contexto,
  };
}

function raid(dados) {
  return { nome: 'Mewtwo', dataInicio: '2026-01-01', dataFim: '2026-01-10', status: 'TERMINADA', statusClass: 'status-terminada', diasPassados: 5, link: '', ...dados };
}

test('nome com HTML vira texto e links não http(s) são descartados', () => {
  const app = carregar();
  const criarItem = app.executar('criarItem');
  const malicioso = '<img src=x onerror=alert(1)>';

  const semLink = criarItem(raid({ nome: malicioso, link: 'javascript:alert(1)' }));
  const nome = semLink.children[0];
  assert.equal(nome.className, 'pkm-nome');
  assert.equal(nome.textContent, malicioso);
  assert.equal(nome.descendentes().some(el => el.tagName === 'a' || el.tagName === 'img'), false);

  for (const link of ['data:text/html,oi', 'não é url', '//exemplo.com']) {
    const item = criarItem(raid({ link }));
    assert.equal(item.descendentes().some(el => el.tagName === 'a'), false, link);
  }

  const comLink = criarItem(raid({ nome: malicioso, link: 'https://leekduck.com/raid?a="b"' }));
  const a = comLink.descendentes().find(el => el.tagName === 'a');
  assert.equal(a.href, 'https://leekduck.com/raid?a=%22b%22');
  assert.equal(a.target, '_blank');
  assert.equal(a.rel, 'noopener noreferrer');
  assert.equal(a.textContent, malicioso);
});

test('mensagem de erro é inserida como texto', async () => {
  const app = carregar({ fetch: async () => { throw new Error('<b>falhou</b>'); } });
  await app.carregarDados();
  const [erro] = app.grupos.children;
  assert.equal(erro.className, 'erro-carregamento');
  assert.equal(erro.children[1].textContent, '<b>falhou</b>');
  assert.equal(app.preloader.style.display, 'none');
});

test('dias no singular e no plural', () => {
  const app = carregar();
  const textoDias = app.executar('textoDias');
  assert.equal(textoDias(raid({ status: 'ATIVA', diasRestantes: 1 })), '1 dia');
  assert.equal(textoDias(raid({ status: 'ATIVA', diasRestantes: 3 })), '3 dias');
  assert.equal(textoDias(raid({ status: 'FUTURA', diasRestantes: 1 })), 'em 1 dia');
  assert.equal(textoDias(raid({ status: 'TERMINADA', diasPassados: 1 })), '1 dia');
  assert.equal(textoDias(raid({ status: 'TERMINADA', diasPassados: 0 })), '0 dias');
});

test('carrega os grupos e os filtros atualizam aria-pressed', async () => {
  const respostas = {
    '../Calendario/anos.json': { anos: [2026] },
    '../Calendario/raids.json': { raid: [{ 'mewtwo': { titulo: 'Raid: Mewtwo', link: 'https://exemplo.com/mewtwo' } }] },
    '../Calendario/2026.json': { 2026: { raid: [{ ref: 'mewtwo', data_inicio: '2026-01-01', data_fim: '2026-01-10' }] } },
  };
  const app = carregar({ fetch: async url => ({ ok: url in respostas, json: async () => respostas[url] }) });
  await app.carregarDados();
  const [grupo] = app.grupos.children;
  assert.equal(grupo.className, 'grupo fade-in');
  assert.equal(grupo.textContent.includes('Mewtwo'), true);
  assert.equal(app.preloader.style.display, 'none');

  app.botoes[2].listeners.click();
  assert.deepEqual(app.botoes.map(b => b.getAttribute('aria-pressed')), ['false', 'false', 'true', 'false']);
  assert.deepEqual(app.botoes.map(b => b.classList.contains('ativo')), [false, false, true, false]);
});

test('ícone do grupo é decorativo, pois o título aparece ao lado', () => {
  const app = carregar();
  const criarGrupo = app.executar('criarGrupo');
  const grupo = criarGrupo([raid()], 'Raids', '../Assets/icon-raid.png');
  const icone = grupo.descendentes().find(el => el.tagName === 'img');
  assert.equal(icone.alt, '');
  assert.ok(grupo.textContent.includes('Raids'));
});
