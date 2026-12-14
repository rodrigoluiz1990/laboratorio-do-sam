const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

test('Passe GO de dezembro/2026 termina depois de começar', () => {
  const dados = JSON.parse(fs.readFileSync(path.join(__dirname, '../Calendario/2026.json'), 'utf8'));
  const passe = dados['2026'].go_pass.find(ev => ev.titulo === 'Passe Go: Dezembro');
  assert.ok(passe);
  assert.ok(new Date(passe.fim) > new Date(passe.inicio));
});

function elemento(tag = 'div') {
  return {
    tagName: tag.toUpperCase(), children: [], style: {}, classList: { add() {} },
    set innerHTML(valor) { this.children = []; },
    appendChild(filho) { this.children.push(filho); },
  };
}

const descendentes = el => el.children.flatMap(filho => [filho, ...descendentes(filho)]);

// Carrega os arquivos reais do repositório para o mês informado.
async function carregarMesReal(ano, mes) {
  const elementos = new Map();
  const contexto = vm.createContext({
    URL,
    console: { log() {}, info() {}, warn() {}, error(erro) { assert.fail(String(erro)); } },
    document: {
      getElementById(id) {
        if (!elementos.has(id)) elementos.set(id, elemento());
        return elementos.get(id);
      },
      createElement: elemento,
    },
    async fetch(url) {
      const arquivo = path.join(__dirname, '..', url.replace('../', ''));
      if (!fs.existsSync(arquivo)) return { ok: false };
      const dados = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
      return { ok: true, json: async () => dados };
    },
    formatarData: valor => valor,
    renderizarCalendario() {},
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../Calendario/dados.js'), 'utf8'), contexto);
  contexto.dataAtual = new Date(ano, mes, 1);
  await vm.runInContext('carregarEvents()', contexto);
  const destaque = id => descendentes(elementos.get(id)).find(el => el.tagName === 'STRONG')?.textContent;
  return { contexto, eventos: dia => vm.runInContext(`events["${dia}"]`, contexto) || [], destaque };
}

test('eventos e destaques que atravessam a virada do ano aparecem em janeiro', async () => {
  const app = await carregarMesReal(2026, 0);
  // "Ano Novo 2026" está só em 2025.json.
  assert.ok(app.eventos('2026-01-02').some(ev => ev.texto.titulo === 'Ano Novo 2026'));
  assert.equal(app.destaque('eventoSeason'), 'Passos Preciosos');
  assert.ok(app.destaque('go_pass'));
});

test('dia de Megarreides de Hoenn mostra o evento com ícone de evento e as megarreides do dia', async () => {
  const app = await carregarMesReal(2022, 11);
  const eventos = app.eventos('2022-12-03');
  const evento = eventos.find(ev => ev.texto.titulo === 'Rumo ao dia de Megarreides de Hoenn');
  assert.ok(evento);
  assert.equal(evento.categoria, 'events');
  assert.equal(evento.img, '../Assets/icon-event2.png');
  for (const nome of ['Sceptile', 'Blaziken', 'Swampert']) {
    const raid = eventos.find(ev => ev.texto.titulo === `Mega Raid: ${nome}`);
    assert.ok(raid, `Mega ${nome} ausente`);
    assert.equal(raid.categoria, 'raid_mega');
    assert.equal(raid.link, `https://www.pokebattler.com/raids/${nome.toUpperCase()}_MEGA`);
  }
});

test('horas lendárias de Mega Latias e Mega Latios aparecem no calendário', async () => {
  const app = await carregarMesReal(2025, 8);
  const eventos = app.eventos('2025-09-17');
  for (const nome of ['Latias', 'Latios']) {
    const evento = eventos.find(ev => ev.texto.titulo === `Hora Lendária: Mega ${nome}`);
    assert.ok(evento, `Evento de ${nome} ausente`);
    assert.equal(evento.categoria, 'raid_hour');
    assert.equal(evento.link, `https://www.pokebattler.com/raids/${nome.toUpperCase()}_MEGA`);
    assert.match(evento.texto.horario, /18:00.*19:00/);
  }
});
