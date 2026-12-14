const assert = require('node:assert/strict');
const { test } = require('node:test');
const iniciar = require('./helpers/calendario.cjs');

const periodo = (dia, horas = '10:00:00', fimDia = dia) => ({ inicio: `${dia}T${horas}`, fim: `${fimDia}T18:00:00` });
const textos = (app, el) => app.descendentes(el).map(filho => filho.textContent).filter(Boolean);
const celula = (app, dia) => app.obter('calendario').children.filter(el => el.classList.contains('day-cell'))[dia - 1];
const sugestoes = app => app.obter('listboxBusca').children.map(item => item.children[1].children[0].textContent);

test('eventos e destaques são escolhidos pelas datas, inclusive na virada do ano, sem modelos', async () => {
  const app = await iniciar({ ajustarRespostas(r) {
    const virada = { titulo: 'Virada', ...periodo('2025-12-30', '10:00:00', '2026-01-03') };
    r['2025.json']['2025'].events.push(virada);
    r['2025.json']['2025'].season = [{ titulo: 'Temporada antiga', inicio: '2025-12-02T10:00:00', fim: '2026-03-03T10:00:00', img: '../Assets/a.png' }];
    Object.assign(r['2026.json']['2026'], {
      // Repetido no arquivo de 2026: não pode duplicar.
      events: [...r['2026.json']['2026'].events, virada,
        { modelo: true, titulo: 'Modelo evento', ...periodo('2026-01-05') }],
      go_pass: [
        { modelo: true, titulo: 'Modelo passe', inicio: '2026-01-01T00:00:00', fim: '2026-12-31T00:00:00' },
        { titulo: 'Passe Dezembro', inicio: '2025-12-02T10:00:00', fim: '2026-01-08T10:00:00' },
        { titulo: 'Passe Janeiro', inicio: '2026-01-08T10:00:00', fim: '2026-02-03T10:00:00' },
        { titulo: 'Passe Abril', inicio: '2026-03-31T10:00:00', fim: '2026-05-05T10:00:00' },
      ],
    });
  } });
  await app.acionar('selectMes', 'change', '1');
  const dia2 = textos(app, celula(app, 2));
  assert.equal(dia2.filter(texto => texto === 'Virada').length, 1);
  assert.ok(textos(app, celula(app, 3)).includes('Virada'));
  assert.ok(!app.descendentes(app.obter('calendario')).some(el => el.textContent === 'Modelo evento'));
  assert.ok(textos(app, app.obter('eventoSeason')).includes('Temporada antiga'));
  // Maior sobreposição com janeiro vence a ordem do JSON.
  assert.ok(textos(app, app.obter('go_pass')).includes('Passe Janeiro'));
  // Começa no dia 31 às 10:00: ainda pertence a março (fim do mês exclusivo).
  await app.acionar('selectMes', 'change', '3');
  assert.ok(textos(app, app.obter('go_pass')).includes('Passe Abril'));
});

test('carga lenta de um mês anterior não sobrescreve o mês escolhido depois', async () => {
  let liberar;
  const portao = new Promise(resolve => { liberar = resolve; });
  const app = await iniciar({
    fetchAtrasado: nome => (nome === '2024.json' ? portao : undefined),
    ajustarRespostas(r) {
      r['anos.json'].anos = [2023, 2024, 2025, 2026];
      r['2024.json'] = { 2024: { events: [{ titulo: 'Evento antigo', ...periodo('2024-09-10') }] } };
    },
  });
  await app.acionar('selectAno', 'change', '2024');
  await app.acionar('selectAno', 'change', '2026');
  liberar();
  await app.aguardar();
  assert.equal(app.obter('selectAno').value, 2026);
  assert.equal(app.obter('mesAno').textContent, 'Setembro de 2026');
  assert.ok(app.executar('Object.keys(events)').every(dia => dia.startsWith('2026-')));
  assert.ok(!app.descendentes(app.obter('calendario')).some(el => el.textContent === 'Evento antigo'));
});

test('dados do JSON são exibidos como texto e links/imagens inseguros são descartados', async () => {
  const titulo = '<img src=x onerror=alert(1)>';
  const app = await iniciar({ ajustarRespostas(r) {
    r['2026.json']['2026'].events.push(
      { titulo, link: 'javascript:alert(1)', img: 'javascript:alert(1)', ...periodo('2026-09-20') },
      { titulo: 'Seguro', link: 'https://exemplo.com/evento', img: 'https://exemplo.com/i.png', ...periodo('2026-09-21') },
    );
    r['2026.json']['2026'].season = [{ titulo: '<b>Temporada</b>', link: 'javascript:alert(2)', img: '//exemplo.com/x.png', inicio: '2026-09-01T10:00:00', fim: '2026-12-01T10:00:00' }];
  } });
  const [inseguro] = app.descendentes(celula(app, 20)).filter(el => el.classList.contains('event'));
  assert.ok(!app.descendentes(inseguro).some(el => el.tagName === 'A' || el.tagName === 'IMG'));
  assert.ok(app.descendentes(inseguro).some(el => el.tagName === 'STRONG' && el.textContent === titulo));
  const link = app.descendentes(celula(app, 21)).find(el => el.tagName === 'A');
  assert.equal(link.href, 'https://exemplo.com/evento');
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener noreferrer');
  assert.equal(app.descendentes(link).find(el => el.tagName === 'IMG').src, 'https://exemplo.com/i.png');
  const season = app.obter('eventoSeason');
  assert.ok(!app.descendentes(season).some(el => el.tagName === 'A' || el.tagName === 'IMG'));
  assert.ok(textos(app, season).includes('<b>Temporada</b>'));
});

test('busca resolve refs de qualquer categoria, ignora modelos e lista um item por evento em ordem', async () => {
  const app = await iniciar({ ajustarRespostas(r) {
    r['raids.json'].raid_mega = [{ mega_teste: { titulo: 'Mega Teste', img: '../Assets/mega.png' } }];
    Object.assign(r['2026.json']['2026'], {
      raid_mega: [{ ref: 'mega_teste', ...periodo('2026-10-02') }],
      research: [
        { modelo: true, titulo: 'Ordem modelo', ...periodo('2026-10-03') },
        { titulo: 'Ordem passado antigo', ...periodo('2026-01-01', '10:00:00', '2026-01-05') },
        { titulo: 'Ordem passado recente', ...periodo('2026-08-01') },
        { titulo: 'Ordem futuro distante', ...periodo('2026-12-01') },
        { titulo: 'Ordem futuro próximo', ...periodo('2026-10-01', '10:00:00', '2026-10-09') },
      ],
    });
  } });
  await app.acionar('buscaEvento', 'input', 'Mega Teste');
  assert.deepEqual(sugestoes(app), ['Mega Teste']);
  assert.equal(app.obter('listboxBusca').children[0].children[0].children[0].src, '../Assets/mega.png');
  await app.acionar('buscaEvento', 'input', 'Ordem');
  assert.deepEqual(sugestoes(app), ['Ordem futuro distante', 'Ordem futuro próximo', 'Ordem passado recente', 'Ordem passado antigo']);
  // Cada arquivo anual é buscado uma vez, mesmo com calendário e busca usando os dados.
  await app.acionar('btnBuscar', 'click');
  await app.acionar('selectMes', 'change', '1');
  for (const arquivo of ['anos.json', '2025.json', '2026.json']) {
    assert.equal(app.requisicoes.filter(nome => nome === arquivo).length, 1, arquivo);
  }
});

test('sugestões funcionam como combobox pelo teclado', async () => {
  const app = await iniciar();
  const input = app.obter('buscaEvento');
  const lista = app.obter('listboxBusca');
  await app.acionar('buscaEvento', 'input', 'teste');
  assert.equal(input.getAttribute('aria-expanded'), 'true');
  await app.tecla('ArrowDown');
  await app.tecla('ArrowDown');
  await app.tecla('ArrowUp');
  assert.equal(input.getAttribute('aria-activedescendant'), lista.children[0].id);
  assert.equal(lista.children[0].getAttribute('aria-selected'), 'true');
  assert.equal(lista.children[1].getAttribute('aria-selected'), 'false');
  await app.tecla('Escape');
  assert.equal(lista.style.display, 'none');
  assert.equal(input.getAttribute('aria-expanded'), 'false');
  assert.equal(input.getAttribute('aria-activedescendant'), null);
  await app.tecla('ArrowDown');
  await app.tecla('Enter');
  // Escolher a sugestão leva ao dia do evento sem filtrar o calendário
  assert.equal(app.executar('termoBuscaGlobal'), '');
  assert.ok(app.executar('dataDestacada'));
  assert.equal(app.obter('selectMes').value, 5);
  // Enter sem sugestão ativa executa a busca pelo texto digitado.
  await app.acionar('buscaEvento', 'input', 'Raid de teste');
  await app.acionar('selectAno', 'change', '2025');
  await app.tecla('Escape');
  await app.tecla('Enter');
  assert.equal(app.executar('termoBuscaGlobal'), 'Raid de teste');
  assert.equal(app.obter('selectAno').value, 2026);
});

test('rótulo do dia inclui a abreviação do dia da semana', async () => {
  const app = await iniciar({ toque: true });
  const rotulo = celula(app, 1).children[0];
  assert.equal(rotulo.className, 'day-label');
  assert.deepEqual(rotulo.children.map(el => el.textContent), ['Ter', 1]);
});

test('meta.json e raids.json são baixados uma vez em chamadas simultâneas e falhas permitem nova tentativa', async () => {
  let respostas;
  const app = await iniciar({ ajustarRespostas(r) { respostas = r; } });
  const contar = nome => app.requisicoes.filter(arquivo => arquivo === nome).length;
  // Página recém-aberta: calendário e notificações pedem os dois arquivos ao mesmo tempo.
  app.executar('promessaMeta = null; promessaRaids = null;');
  app.requisicoes.length = 0;
  const [meta1, meta2, raids1, raids2] = await app.executar('Promise.all([carregarMeta(), carregarMeta(), carregarRaids(), carregarRaids()])');
  assert.equal(contar('meta.json'), 1);
  assert.equal(contar('raids.json'), 1);
  assert.equal(meta1, meta2);
  assert.equal(raids1, raids2);
  assert.equal(app.executar('metaGlobais'), meta1);
  assert.equal(app.executar('raidsGlobais'), raids1);

  app.executar('promessaMeta = null;');
  const meta = respostas['meta.json'];
  delete respostas['meta.json'];
  assert.equal(await app.executar('carregarMeta()'), null);
  respostas['meta.json'] = meta;
  assert.equal(await app.executar('carregarMeta()'), meta);
  assert.equal(contar('meta.json'), 3);
});

test('ícones dos filtros de categoria são decorativos, pois o nome aparece ao lado', async () => {
  const app = await iniciar();
  const labels = app.obter('filtro-categorias').children;
  assert.ok(labels.length > 0);
  for (const label of labels) {
    const icone = app.descendentes(label).find(el => el.tagName === 'IMG');
    assert.equal(icone.alt, '');
    assert.ok(app.descendentes(label).some(el => el.tagName === 'SPAN' && el.textContent));
  }
});
