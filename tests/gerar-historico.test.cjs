const {test} = require('node:test');
const assert = require('node:assert/strict');
const modulo = import('../Calendario/scripts/gerar-historico.mjs');

const hoje = new Date(2026, 11, 3, 12); // 03/12/2026
const ano = (a, categorias) => ({[a]: categorias});

test('eventos novos agrupados por mês; antigos encerrados e alterações viram correção', async () => {
  const {linhasEventos, registrosAno} = await modulo;
  const base = registrosAno(ano(2026, {
    events: [{titulo: 'Old Event', inicio: '2026-12-01T10:00:00', fim: '2026-12-07T20:00:00'}],
    raid: [{ref: 'raid_lugia', inicio: '2026-12-02T06:00:00', fim: '2026-12-08T22:00:00'}, {ref: 'raid_lugia', inicio: '2026-12-02T06:00:00', fim: '2026-12-08T22:00:00'}],
  }));
  const atual = registrosAno(ano(2026, {
    events: [
      {titulo: 'Evento Antigo', inicio: '2026-12-01T10:00:00', fim: '2026-12-07T20:00:00'}, // título traduzido
      {titulo: 'Festas de fim de ano 2026', inicio: '2026-12-22T10:00:00', fim: '2026-12-28T20:00:00'},
      {titulo: 'Evento esquecido', inicio: '2026-10-01T10:00:00', fim: '2026-10-05T20:00:00'}, // passado
      {titulo: 'Modelo', modelo: true, inicio: '2027-05-01T10:00:00', fim: '2027-05-02T10:00:00'},
    ],
    research: [{titulo: 'Pesquisa longa', inicio: '2026-11-16T22:00:00', fim: '2026-12-31T23:59:00'}], // em andamento
    community_day: [{titulo: 'Dia da Comunidade:', inicio: '2027-01-16T14:00:00', fim: '2027-01-16T17:00:00'}],
    raid: [{ref: 'raid_lugia', inicio: '2026-12-02T06:00:00', fim: '2026-12-08T22:00:00'}], // duplicata removida
    lua_cheia: [{titulo: 'Lua Cheia', inicio: '2026-12-23T22:28:00', fim: '2026-12-23T22:28:00'}],
  }));
  const r = linhasEventos(base, atual, {hoje});
  assert.deepEqual(r.adicao, [
    'Adicionado eventos de 2026.12',
    'Adicionado evento Festas de fim de ano 2026',
    'Adicionado eventos de 2027.01',
    'Adicionado evento Dia da Comunidade',
    'Adicionado luas cheias de 2026',
  ]);
  assert.deepEqual(r.correcao, ['Corrigido eventos de 2026']);
  assert.deepEqual(r.resumo, {adicionados: 5, removidos: 1, alterados: 1});
});

test('limite de detalhes e correções de vários anos passados', async () => {
  const {linhasEventos} = await modulo;
  const ev = (t, d) => ({cat: 'events', rec: {titulo: t, inicio: d + 'T10:00:00', fim: d + 'T20:00:00'}});
  const r = linhasEventos([ev('A', '2019-01-01'), ev('B', '2020-01-01'), ev('C', '2021-01-01')],
    [ev('A2', '2019-01-01'), ev('B2', '2020-01-01'), ev('C2', '2021-01-01'), ev('X', '2027-03-01'), ev('Y', '2027-03-02')], {hoje, limiteDetalhes: 1});
  assert.deepEqual(r.adicao, ['Adicionado eventos de 2027.03']);
  assert.deepEqual(r.correcao, ['Corrigido eventos passados']);
  const dois = linhasEventos([ev('A', '2024-01-01')], [ev('A', '2024-01-02'), ev('Z', '2025-02-01')], {hoje});
  assert.deepEqual(dois.correcao, ['Corrigido eventos de 2024', 'Corrigido eventos de 2025']);
});

test('raids.json e meta.json', async () => {
  const {linhasRaids, linhasMeta} = await modulo;
  const antes = {raid: [{raid_mewtwo: {titulo: 'Raid: Mewtwo', link: 'a'}}]};
  assert.deepEqual(linhasRaids(antes, {raid: [{raid_mewtwo: {titulo: 'Raid: Mewtwo', link: 'a'}}, {raid_mewtwo_armadura: {titulo: 'Raid: Mewtwo (Armadura)'}}]}),
    {adicao: ['Adicionado novas referências de raids'], correcao: []});
  assert.deepEqual(linhasRaids(antes, {raid: [{raid_mewtwo: {titulo: 'Reide: Mewtwo', link: 'a'}}]}), {adicao: [], correcao: ['Corrigido referências de raids']});
  const meta = c => ({meta: {categorias: c}});
  assert.deepEqual(linhasMeta(meta({raid: {label: 'Raid', icon: 'a.png'}}), meta({raid: {label: 'Raid', icon: 'b.png'}, lua_cheia: {label: 'Lua Cheia', icon: 'l.png'}})),
    ['Adicionado nova categoria Lua Cheia', 'Atualizado ícones do calendário']);
});

test('nome de imagem vira linha do commit', async () => {
  const {linhaImagem} = await modulo;
  const ctx = {
    registros: [{cat: 'season', rec: {titulo: 'Destinos dos Sonhos', img: '../Assets/season-2026-12-daydream-destinations.jpg'}},
      {cat: 'events', rec: {titulo: 'GO Fest: Megafinal', img: '../Assets/icon-go-fest-2026-mega-finale.png'}}],
    categorias: {lua_cheia: {label: 'Lua Cheia', icon: '../Assets/icon-lua-cheia.png'}},
  };
  assert.equal(linhaImagem('Assets/gopass-2026-12.jpg', ctx), 'Adicionado imagem do Passe GO 2026.12');
  assert.equal(linhaImagem('Assets/season-2026-12-daydream-destinations.jpg', ctx), 'Adicionado imagem da temporada Destinos dos Sonhos');
  assert.equal(linhaImagem('Assets/season-2027-03-new-hope.jpg', ctx), 'Adicionado imagem da temporada New Hope');
  assert.equal(linhaImagem('Assets/icon-lua-cheia.png', ctx), 'Adicionado ícone Lua Cheia');
  assert.equal(linhaImagem('Assets/icon-go-fest-2026-mega-finale.png', ctx), 'Adicionado ícone GO Fest: Megafinal');
  assert.equal(linhaImagem('Assets/icon-pokemon-day.png', {}), 'Adicionado ícone Pokemon Day');
  assert.equal(linhaImagem('Assets/fundo.webp', {}, 'Atualizado'), 'Atualizado imagem fundo.webp');
});

test('versão do MewName e JSON com BOM/CRLF ou inválido', async () => {
  const {versaoMewName, lerJson} = await modulo;
  assert.equal(versaoMewName('<a href="https://github.com/x/MewName/releases/download/v1.0.36/MewName-v1.0.36.apk">'), '1.0.36');
  assert.equal(versaoMewName('sem app'), null);
  assert.deepEqual(lerJson('﻿{\r\n"a": 1\r\n}').json, {a: 1});
  assert.ok(lerJson('{"a":').erro);
  assert.equal(lerJson(null), null);
});

test('contagem ponderada do X', async () => {
  const {tamanhoX} = await modulo;
  assert.equal(tamanhoX('Adicionado ícone — ok'), 21);
  assert.equal(tamanhoX('Veja https://exemplo.com/um/caminho/bem/comprido/mesmo'), 5 + 23);
  assert.equal(tamanhoX('🎉'), 2);
  assert.equal(tamanhoX('👨‍👩‍👧'), 2);
  assert.equal(tamanhoX('日本'), 4);
});

test('divide em publicações de até 280 sem quebrar linhas', async () => {
  const {dividirPosts, tamanhoX} = await modulo;
  const linhas = Array.from({length: 20}, (_, i) => `Adicionado evento número ${i + 1} com um título razoavelmente longo`);
  const posts = dividirPosts(linhas);
  assert.ok(posts.length > 1);
  assert.ok(posts.every(p => p.tamanho <= 280 && !p.excede && p.tamanho === tamanhoX(p.texto)));
  assert.deepEqual(posts.flatMap(p => p.texto.split('\n')), linhas);
  const numerados = dividirPosts(linhas, {numerar: true});
  assert.ok(numerados.every((p, i) => p.texto.endsWith(`\n(${i + 1}/${numerados.length})`) && p.tamanho <= 280));
  assert.deepEqual(dividirPosts(['curta'], {numerar: true}).map(p => p.texto), ['curta']);
  const longa = dividirPosts(['x'.repeat(300), 'y']);
  assert.equal(longa[0].excede, true);
  assert.equal(longa[1].texto, 'y');
});

test('gerarHistorico com fonte em memória', async () => {
  const {gerarHistorico} = await modulo;
  const base = {
    'Calendario/2026.json': JSON.stringify(ano(2026, {season: []})),
    'Calendario/raids.json': JSON.stringify({raid: []}),
    'Calendario/calendario.html': '<a href="MewName-v1.0.32.apk">\n',
    'Calendario/dados.js': 'a\n',
    'css/base.css': 'x\n',
  };
  const atual = {
    'Calendario/2026.json': '﻿' + JSON.stringify(ano(2026, {season: [{titulo: 'Destinos dos Sonhos', inicio: '2026-12-01T10:00:00', fim: '2027-03-01T10:00:00', img: '../Assets/season-2026-12-daydream-destinations.jpg'}]})),
    'Calendario/2027.json': '{ inválido',
    'Calendario/raids.json': JSON.stringify({raid: [{raid_x: {titulo: 'Raid: X'}}]}),
    'Calendario/calendario.html': '<a href="MewName-v1.0.36.apk">\r\n',
    'Calendario/dados.js': 'b\n',
    'css/base.css': 'x\r\n',
    'Assets/season-2026-12-daydream-destinations.jpg': '',
    'Assets/gopass-2026-12.jpg': '',
    'tests/novo.test.cjs': '',
  };
  const fonte = {
    alterados: () => [
      ...['Calendario/2026.json', 'Calendario/raids.json', 'Calendario/calendario.html', 'Calendario/dados.js', 'css/base.css'].map(arquivo => ({status: 'M', arquivo})),
      ...['Calendario/2027.json', 'Assets/season-2026-12-daydream-destinations.jpg', 'Assets/gopass-2026-12.jpg', 'tests/novo.test.cjs'].map(arquivo => ({status: 'A', arquivo})),
    ],
    lerBase: a => base[a] ?? null,
    lerAtual: a => atual[a] ?? null,
    arquivosCalendario: () => Object.keys(atual).filter(a => a.startsWith('Calendario/')),
  };
  const r = gerarHistorico(fonte, {hoje});
  assert.deepEqual(r.commit, [
    'Adicionado eventos de 2026.12',
    'Adicionado temporada Destinos dos Sonhos',
    'Adicionado imagem do Passe GO 2026.12',
    'Adicionado imagem da temporada Destinos dos Sonhos',
    'Adicionado novas referências de raids',
    'Atualizado aplicativo MewName para a versão 1.0.36',
  ]);
  assert.deepEqual(r.outros.map(o => `${o.area}:${o.arquivo}`), ['testes:tests/novo.test.cjs', 'calendário:Calendario/2027.json', 'calendário:Calendario/dados.js']);
  assert.equal(r.avisos.length, 1);
  assert.match(r.avisos[0], /Calendario\/2027\.json/);
});
