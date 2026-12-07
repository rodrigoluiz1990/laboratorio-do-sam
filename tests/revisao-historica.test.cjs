const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function ano(numero) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, `../Calendario/${numero}.json`), 'utf8'))[numero];
}

test('a revisão preserva Safaris, campeonatos mundiais e Área Selvagem', () => {
  assert.ok(ano(2018).events.some(e => e.titulo === 'Zona Safari: Tainan'));
  assert.ok(ano(2024).events.some(e => e.titulo === 'Safari City: São Paulo'));
  assert.ok(ano(2018).events.some(e => /Campeonato Mundial Pokémon 2018/.test(e.titulo)));
  assert.ok(ano(2024).events.some(e => /Área Selvagem do Pokémon GO 2024: Fukuoka/.test(e.titulo)));
  assert.ok(!ano(2024).events.some(e => /Festival of Lights 2024 \(India\)/.test(e.titulo)));
});

test('os eventos históricos adicionados têm uma ocorrência com as datas confirmadas', () => {
  const exemplos = [
    [2019, 'events', 'Meltan Brilhante está de volta', '2019-04-24T17:00:00'],
    [2020, 'research', 'Semana de Ultradesbloqueio do Dragão: Pesquisa temporária de reposição', '2020-08-21T08:00:00'],
    [2021, 'events', 'Dia de Bidoof', '2021-07-01T10:00:00'],
    [2024, 'events', 'Pokémon GO Tour: Sinnoh - Los Angeles', '2024-02-16T09:00:00'],
    [2025, 'events', 'GO Fest 2025: Osaka', '2025-05-31T09:00:00'],
  ];
  for (const [numero, categoria, titulo, inicio] of exemplos) {
    assert.equal(ano(numero)[categoria].filter(e => e.titulo === titulo && e.inicio === inicio).length, 1, titulo);
  }
});
