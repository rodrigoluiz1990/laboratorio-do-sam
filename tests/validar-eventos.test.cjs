const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const modulo = import('../Calendario/scripts/validar-eventos.mjs');
const script = path.resolve(__dirname, '../Calendario/scripts/validar-eventos.mjs');

function preparar(t) {
  const diretorio = fs.mkdtempSync(path.join(os.tmpdir(), 'sam-validacao-'));
  // Apenas a pasta temporária criada por este teste é removida.
  t.after(() => fs.rmSync(diretorio, { recursive: true, force: true }));
  const evento = { titulo: 'Evento de teste', inicio: '2026-09-08T10:00:00', fim: '2026-09-08T18:00:00' };
  const dados = { 2026: { events: [evento] } };
  const gravar = (arquivo, valor) => fs.writeFileSync(path.join(diretorio, arquivo), JSON.stringify(valor));
  gravar('anos.json', { anos: [2026] });
  gravar('meta.json', { meta: { categorias: { events: {}, raid: {}, raid_hour: {} } } });
  gravar('raids.json', { raid: [{ raid_teste: { titulo: 'Raid de teste', link: 'https://www.pokebattler.com/raids/TESTE' } }] });
  gravar('2026.json', dados);
  return { diretorio, evento, dados, gravar, salvar: () => gravar('2026.json', dados) };
}

test('valida dias reais, anos bissextos e horários sem normalizar datas inválidas', async () => {
  const { dataHoraValida } = await modulo;
  for (const data of ['2024-02-29T10:00:00', '2026-09-08T23:59:59', '2026-09-08T24:00:00']) assert.equal(dataHoraValida(data), true, data);
  for (const data of ['', null, '2026-02-29T10:00:00', '2026-02-31T10:00:00', '2026-00-01T10:00:00', '2026-09-00T10:00:00', '2026-09-08T24:01:00', '2026-09-08T25:00:00', '2026-09-08T10:60:00', '2026-09-08T10:00:60', '2026-09-08']) assert.equal(dataHoraValida(data), false, String(data));
});

test('dados completos passam sem erros ou avisos', async t => {
  const f = preparar(t);
  const r = (await modulo).validarCalendario(f.diretorio);
  assert.equal(r.registros, 1);
  assert.deepEqual(r.erros, []);
  assert.deepEqual(r.avisos, []);
});

test('detecta término invertido e identifica arquivo e campo', async t => {
  const f = preparar(t);
  f.evento.fim = '2026-09-07T18:00:00'; f.salvar();
  const r = (await modulo).validarCalendario(f.diretorio);
  assert.ok(r.erros.some(e => e.arquivo === '2026.json' && e.campo.endsWith('.fim') && e.mensagem.includes('anterior')));
});

test('aceita virada do ano e equivalência de 24h com 0h do dia seguinte', async t => {
  const f = preparar(t);
  f.evento.inicio = '2025-12-31T24:00:00'; f.evento.fim = '2026-01-01T00:00:00'; f.salvar();
  assert.deepEqual((await modulo).validarCalendario(f.diretorio).erros, []);
});

test('evento de outro ano é erro quando não está marcado como modelo', async t => {
  const f = preparar(t);
  f.evento.inicio = '2025-09-08T10:00:00'; f.evento.fim = '2025-09-08T18:00:00'; f.salvar();
  assert.ok((await modulo).validarCalendario(f.diretorio).erros.some(e => e.mensagem.includes('não alcança')));
});

test('referências de horas lendárias usam o catálogo de raids', async t => {
  const f = preparar(t);
  delete f.evento.titulo; f.evento.ref = 'raid_teste';
  f.dados[2026] = { raid_hour: [f.evento] }; f.salvar();
  assert.deepEqual((await modulo).validarCalendario(f.diretorio).erros, []);
  f.evento.ref = 'raid_inexistente'; f.salvar();
  assert.ok((await modulo).validarCalendario(f.diretorio).erros.some(e => e.campo.endsWith('.ref')));
});

test('registro de raid com ref não pode ter link próprio; sem ref o link é permitido', async t => {
  const f = preparar(t);
  const raid = { ref: 'raid_teste', inicio: '2026-09-08T14:00:00', fim: '2026-09-08T17:00:00', link: 'https://pokemongo.fandom.com/wiki/Teste' };
  f.dados[2026] = { raid: [raid], raid_hour: [{ ...raid }], events: [{ ...f.evento, link: 'https://pokemongo.com/news/teste' }] }; f.salvar();
  let r = (await modulo).validarCalendario(f.diretorio);
  assert.deepEqual(r.erros.map(e => e.campo), ['$.2026.raid[0].link', '$.2026.raid_hour[0].link']);
  assert.ok(r.erros.every(e => e.arquivo === '2026.json' && e.mensagem.includes('raids.json')));
  delete raid.link; f.dados[2026].raid_hour = [{ titulo: 'Raid: Título', inicio: raid.inicio, fim: raid.fim, link: 'https://www.pokebattler.com/raids/TESTE' }]; f.salvar();
  r = (await modulo).validarCalendario(f.diretorio);
  assert.deepEqual(r.erros, []);
});

test('links do catálogo de raids devem apontar para o Pokebattler', async t => {
  const { validarCalendario, linkPokebattler } = await modulo;
  for (const link of ['https://www.pokebattler.com/raids/MEWTWO', 'https://www.pokebattler.com/max/DYNAMAX_EEVEE']) assert.equal(linkPokebattler(link), true, link);
  for (const link of [undefined, '', 'https://pokebattler.com/raids/MEWTWO', 'http://www.pokebattler.com/raids/MEWTWO', 'https://pokemongo.fandom.com/wiki/Mewtwo', 'https://www.pokebattler.com.evil.com/x', 'https://www.pokebattler.com/a"b']) assert.equal(linkPokebattler(link), false, String(link));
  const f = preparar(t);
  f.gravar('raids.json', { raid: [{ raid_a: { titulo: 'Raid: A', link: 'https://pokebattler.com/raids/A' } }, { raid_b: { titulo: 'Raid: B' } }, { raid_c: { titulo: 'Raid: C', link: 'https://www.pokebattler.com/raids/C' } }] });
  const r = validarCalendario(f.diretorio);
  assert.deepEqual(r.erros.map(e => [e.arquivo, e.campo]), [['raids.json', '$.raid[0].raid_a.link'], ['raids.json', '$.raid[1].raid_b.link']]);
});

test('modelos geram avisos e voltam à validação normal ao remover a marcação', async t => {
  const f = preparar(t);
  Object.assign(f.evento, { modelo: true, titulo: '', inicio: '', fim: '' }); f.salvar();
  let r = (await modulo).validarCalendario(f.diretorio);
  assert.equal(r.modelos, 1); assert.equal(r.erros.length, 0); assert.equal(r.avisos.length, 1);
  delete f.evento.modelo; f.salvar();
  r = (await modulo).validarCalendario(f.diretorio);
  assert.ok(r.erros.length > 0);
});

test('estrutura inválida e marcador não booleano não são silenciados', async t => {
  const f = preparar(t);
  f.evento.modelo = 'true'; f.dados[2026].inexistente = {}; f.salvar();
  const r = (await modulo).validarCalendario(f.diretorio);
  assert.ok(r.erros.some(e => e.campo.endsWith('.modelo')));
  assert.ok(r.erros.some(e => e.campo.endsWith('.inexistente')));
});

test('JSON malformado ou arquivo ausente produz diagnóstico', async t => {
  const f = preparar(t);
  fs.writeFileSync(path.join(f.diretorio, '2026.json'), '{');
  f.gravar('anos.json', { anos: [2026, 2027] });
  const r = (await modulo).validarCalendario(f.diretorio);
  assert.ok(r.erros.some(e => e.arquivo === '2026.json'));
  assert.ok(r.erros.some(e => e.arquivo === '2027.json'));
});

test('referências duplicadas e links executáveis são erros', async t => {
  const f = preparar(t);
  f.gravar('raids.json', { raid: [{ raid_teste: { titulo: 'A' } }, { raid_teste: { titulo: 'B' } }] });
  f.evento.link = 'javascript:alert(1)'; f.salvar();
  const r = (await modulo).validarCalendario(f.diretorio);
  assert.ok(r.erros.some(e => e.mensagem.includes('duplicada')));
  assert.ok(r.erros.some(e => e.campo.endsWith('.link')));
});

test('links e imagens que quebrariam atributos HTML são erros', async t => {
  const { validarCalendario, linkSeguro, imagemSegura } = await modulo;
  for (const link of ['https://a.com/x" onmouseover="y', 'https://a.com/<x>', 'https://a.com/a b', 'https://a.com/\tb', 'ftp://a.com/']) assert.equal(linkSeguro(link), false, link);
  for (const link of ['https://a.com/x', "https://pokemongo.fandom.com/wiki/Valentine's_Day_2019"]) assert.equal(linkSeguro(link), true, link);
  for (const img of ['../Assets/a.png', 'Assets/icones/passe%20go.png', 'https://cdn.example/a.png']) assert.equal(imagemSegura(img), true, img);
  for (const img of ['../Assets/a.png" onerror="x', "../Assets/a'.png", '../Assets/a b.png', '../Assets/../admin/a.png', '../Assets/', '../outros/a.png', '/Assets/a.png', 'http://a.com/a.png', 'javascript:alert(1)', 'data:image/png;base64,AA']) assert.equal(imagemSegura(img), false, img);
  const f = preparar(t);
  f.evento.link = 'https://a.com/x"y'; f.evento.img = '../Assets/x.png"onerror="y'; f.salvar();
  const r = validarCalendario(f.diretorio);
  assert.ok(r.erros.some(e => e.campo.endsWith('.link')));
  assert.ok(r.erros.some(e => e.campo.endsWith('.img')));
});

test('título terminado em ":" gera aviso de título incompleto', async t => {
  const f = preparar(t);
  f.evento.titulo = 'Dia da Comunidade:'; f.salvar();
  const r = (await modulo).validarCalendario(f.diretorio);
  assert.deepEqual(r.erros, []);
  assert.ok(r.avisos.some(e => e.campo.endsWith('.titulo') && e.mensagem.includes('incompleto')));
});

test('CLI retorna 0 para dados válidos/modelos e 1 para erros, sem alterar arquivos', t => {
  const f = preparar(t);
  const executar = () => spawnSync(process.execPath, [script, f.diretorio], { cwd: os.tmpdir(), encoding: 'utf8' });
  const original = fs.readFileSync(path.join(f.diretorio, '2026.json'), 'utf8');
  assert.equal(executar().status, 0);
  assert.equal(fs.readFileSync(path.join(f.diretorio, '2026.json'), 'utf8'), original);
  f.evento.inicio = ''; f.salvar();
  const falha = executar(); assert.equal(falha.status, 1); assert.match(falha.stdout, /ERRO.*inicio/);
  f.evento.modelo = true; f.salvar();
  assert.equal(executar().status, 0);
});

test('avisa quando o mesmo evento aparece em dois arquivos anuais', async t => {
  const f = preparar(t);
  const virada = { titulo: 'Passe Go: Dezembro', inicio: '2025-12-02T10:00:00', fim: '2026-01-08T10:00:00' };
  f.gravar('anos.json', { anos: [2025, 2026] });
  f.gravar('2025.json', { 2025: { events: [virada] } });
  f.dados[2026].events.push({ ...virada });
  f.salvar();
  const r = (await modulo).validarCalendario(f.diretorio);
  assert.deepEqual(r.erros, []);
  assert.equal(r.avisos.length, 1); assert.match(r.avisos[0].mensagem, /repetido também em 2025\.json/); assert.equal(r.avisos[0].arquivo, '2026.json');
});
