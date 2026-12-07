const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const contexto = vm.createContext({ Date, Math });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../Calendario/lua-cheia.js'), 'utf8'), contexto);

test('calcula picos de lua cheia próximos às efemérides de referência', () => {
  // Referências UTC: Dittobase/GO Hub, novembro e dezembro de 2026 e janeiro de 2027.
  for (const [ano, mes, esperado] of [[2026, 10, '2026-11-24T14:53:00Z'], [2026, 11, '2026-12-24T01:28:00Z'], [2027, 0, '2027-01-22T12:17:00Z']]) {
    const instante = contexto.luasCheiasDoMes(ano, mes)[0];
    assert.ok(instante);
    assert.ok(Math.abs(instante - new Date(esperado)) < 5 * 60 * 1000, instante.toISOString());
  }
});

test('encontra duas luas cheias no mesmo mês quando ocorrem', () => {
  // Agosto de 2023 teve dois picos, inclusive no horário de Brasília.
  assert.equal(contexto.luasCheiasDoMes(2023, 7).length, 2);
});

test('arquivos anuais contêm todos os picos de 2026 a 2028', () => {
  const calendario = path.join(__dirname, '../Calendario');
  const indice = JSON.parse(fs.readFileSync(path.join(calendario, 'anos.json'), 'utf8'));
  for (const ano of [2026, 2027, 2028]) {
    assert.ok(indice.anos.includes(ano));
    const dados = JSON.parse(fs.readFileSync(path.join(calendario, `${ano}.json`), 'utf8'));
    const luas = dados[ano].lua_cheia;
    assert.ok(luas.length >= 12 && luas.length <= 13);
    assert.ok(luas.every(lua => lua.titulo === 'Lua Cheia' && !Number.isNaN(Date.parse(lua.pico_utc))));
    assert.equal(new Set(luas.map(lua => lua.pico_utc)).size, luas.length);
  }
  const pico = JSON.parse(fs.readFileSync(path.join(calendario, '2028.json'), 'utf8'))['2028'].lua_cheia[0];
  assert.ok(Math.abs(new Date(pico.pico_utc) - new Date('2028-01-12T04:02:00Z')) < 5 * 60 * 1000);
});
