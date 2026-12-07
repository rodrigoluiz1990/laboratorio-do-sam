// Histórico do commit: compara a árvore de trabalho (alterados + não rastreados) com HEAD e sugere
// a mensagem do commit no estilo do repositório e a mesma mensagem dividida em publicações para o X.
// Uso: node Calendario/scripts/gerar-historico.mjs [--base REF] [--json] [--so-commit|--so-x] [--numerar]
//      [--limite-detalhes N] [--hoje AAAA-MM-DD] [--dividir ARQUIVO|-]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const LIMITE_X = 280, PESO_URL = 23;
export const LIMITE_DETALHES = 3;      // "Adicionado evento X" só em meses com até N eventos/temporadas novos
export const LIMITE_ANOS_PASSADOS = 2; // mais anos anteriores corrigidos que isso viram "Corrigido eventos passados"
export const CATEGORIAS_DETALHE = {events:'evento', community_day:'evento', season:'temporada'};
export const CATEGORIAS_ANUAIS = {lua_cheia:'luas cheias'}; // geradas por ano inteiro: uma linha por categoria
const IMAGEM = /\.(png|jpe?g|gif|webp|svg|avif|ico)$/i;
const ANO_JSON = /^Calendario\/(\d{4})\.json$/;
const COBERTOS = new Set(['Calendario/raids.json', 'Calendario/meta.json', 'Calendario/anos.json']);

const doisDigitos = n => String(n).padStart(2, '0');
export const dataLocal = d => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
const semBom = t => String(t).replace(/^﻿/, '');
const normalizarTexto = t => semBom(t).replace(/\r\n?/g, '\n');
export const canon = v => Array.isArray(v) ? `[${v.map(canon).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',')}}` : JSON.stringify(v);
const tituloDoNome = slug => String(slug || '').split(/[-_]+/).filter(Boolean).map(p => p[0].toUpperCase() + p.slice(1)).join(' ');

// null = arquivo ausente; {erro} = JSON inválido; {json} = ok. Aceita BOM e CRLF.
export function lerJson(texto) {
  if (texto == null) return null;
  try { return {json: JSON.parse(semBom(texto))}; } catch (e) { return {erro: e.message}; }
}

// Registros {cat, rec} de um arquivo anual ({"2026": {categoria: [...]}}), sem os modelos.
export function registrosAno(json) {
  const saida = [];
  for (const ano of Object.values(json || {})) {
    if (!ano || typeof ano !== 'object' || Array.isArray(ano)) continue;
    for (const [cat, lista] of Object.entries(ano)) if (Array.isArray(lista))
      for (const rec of lista) if (rec && typeof rec === 'object' && rec.modelo !== true) saida.push({cat, rec});
  }
  return saida;
}

const chave = r => r.ref || r.titulo || '';
const mesDe = r => String(r.inicio || '').slice(0, 7);
const anoDe = r => String(r.inicio || r.fim || '').slice(0, 4);
// Pareia antigos/novos por fk; pares com conteúdo diferente viram "alterados". Devolve as sobras.
function parear(antigos, novos, fk, alterados) {
  const mapa = new Map(), sobra = [];
  for (const x of antigos) { const k = fk(x); if (!mapa.has(k)) mapa.set(k, []); mapa.get(k).push(x); }
  for (const y of novos) {
    const x = mapa.get(fk(y))?.shift();
    if (!x) sobra.push(y);
    else if (canon(x.rec) !== canon(y.rec) || x.cat !== y.cat) alterados.push({cat: y.cat, antes: x.rec, depois: y.rec});
  }
  return [[...mapa.values()].flat(), sobra];
}

// Identidade: categoria + (ref||titulo) + inicio + fim. Depois tenta parear título trocado (mesmas datas)
// e datas corrigidas (mesmo título no mesmo mês) antes de considerar adição/remoção.
export function compararEventos(antigos, novos) {
  const alterados = [];
  let a = antigos, n = novos;
  for (const fk of [
    x => x.cat + '|' + canon(x.rec),
    x => [x.cat, chave(x.rec), x.rec.inicio, x.rec.fim].join('|'),
    x => [x.cat, x.rec.ref || '', x.rec.inicio, x.rec.fim].join('|'),
    x => [x.cat, chave(x.rec), mesDe(x.rec)].join('|'),
  ]) [a, n] = parear(a, n, fk, alterados);
  return {adicionados: n, removidos: a, alterados};
}

export function juntarAnos(anos) {
  const l = [...new Set(anos)].filter(Boolean).sort();
  if (l.length > 2 && l.every((v, i) => !i || +v === +l[i - 1] + 1)) return `${l[0]} a ${l.at(-1)}`;
  return l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l.at(-1)}` : l.join('');
}

// Regras:
// - novo registro com início no mês atual/futuro → "Adicionado eventos de AAAA.MM" (mês do início);
//   iniciado em mês anterior mas ainda em andamento → conta no mês atual;
// - novo registro já encerrado de mês anterior, alterado ou removido → correção do ano do início;
// - correções de anos anteriores ao atual: até LIMITE_ANOS_PASSADOS anos, uma linha por ano;
//   acima disso, uma única "Corrigido eventos passados". Ano atual/futuros sempre "Corrigido eventos de AAAA".
export function linhasEventos(antigos, novos, {hoje = new Date(), limiteDetalhes = LIMITE_DETALHES, limiteAnosPassados = LIMITE_ANOS_PASSADOS} = {}) {
  const {adicionados, removidos, alterados} = compararEventos(antigos, novos);
  const dia = dataLocal(hoje), mesAtual = dia.slice(0, 7), anoAtual = dia.slice(0, 4);
  const meses = new Map(), anuais = new Map(), corrigidos = new Set();
  for (const {cat, rec} of adicionados) {
    const mes = mesDe(rec), fim = String(rec.fim || rec.inicio || '').slice(0, 10);
    if (CATEGORIAS_ANUAIS[cat]) { if (!anuais.has(cat)) anuais.set(cat, []); anuais.get(cat).push(anoDe(rec)); }
    else if (!/^\d{4}-\d\d$/.test(mes)) continue;
    else if (mes < mesAtual && fim < dia) corrigidos.add(anoDe(rec));
    else { const m = mes < mesAtual ? mesAtual : mes; if (!meses.has(m)) meses.set(m, []); meses.get(m).push({cat, rec}); }
  }
  for (const {rec} of removidos) corrigidos.add(anoDe(rec));
  for (const {antes, depois} of alterados) { corrigidos.add(anoDe(antes)); corrigidos.add(anoDe(depois)); }
  const adicao = [];
  for (const mes of [...meses.keys()].sort()) {
    adicao.push(`Adicionado eventos de ${mes.replace('-', '.')}`);
    const notaveis = meses.get(mes).filter(x => CATEGORIAS_DETALHE[x.cat] && x.rec.titulo).sort((x, y) => String(x.rec.inicio).localeCompare(String(y.rec.inicio)));
    if (notaveis.length <= limiteDetalhes) for (const x of notaveis) adicao.push(`Adicionado ${CATEGORIAS_DETALHE[x.cat]} ${String(x.rec.titulo).replace(/[\s:–—-]+$/, '')}`);
  }
  for (const [cat, anos] of anuais) adicao.push(`Adicionado ${CATEGORIAS_ANUAIS[cat]} de ${juntarAnos(anos)}`);
  const anos = [...corrigidos].filter(a => /^\d{4}$/.test(a)).sort(), passados = anos.filter(a => a < anoAtual);
  const correcao = (passados.length > limiteAnosPassados ? ['passados', ...anos.filter(a => a >= anoAtual)] : anos)
    .map(a => a === 'passados' ? 'Corrigido eventos passados' : `Corrigido eventos de ${a}`);
  return {adicao, correcao, resumo: {adicionados: adicionados.length, removidos: removidos.length, alterados: alterados.length}};
}

// raids.json: {categoria: [{ref: {titulo, link}}]}
export function registrosRaids(json) {
  const mapa = new Map();
  for (const [cat, lista] of Object.entries(json || {})) if (Array.isArray(lista))
    for (const item of lista) for (const [ref, v] of Object.entries(item || {})) mapa.set(ref, canon({cat, v}));
  return mapa;
}
export function linhasRaids(antes, depois) {
  const a = registrosRaids(antes), d = registrosRaids(depois);
  const novas = [...d.keys()].some(k => !a.has(k)), corrigidas = [...a].some(([k, v]) => d.get(k) !== v);
  return {adicao: novas ? ['Adicionado novas referências de raids'] : [], correcao: corrigidas ? ['Corrigido referências de raids'] : []};
}

export function linhasMeta(antes, depois) {
  const a = antes?.meta?.categorias || {}, d = depois?.meta?.categorias || {}, linhas = [];
  for (const k of Object.keys(d)) if (!a[k]) linhas.push(`Adicionado nova categoria ${d[k]?.label || k}`);
  for (const k of Object.keys(a)) if (!d[k]) linhas.push(`Removido categoria ${a[k]?.label || k}`);
  const comuns = Object.keys(d).filter(k => a[k]);
  if (comuns.some(k => a[k].icon !== d[k].icon)) linhas.push('Atualizado ícones do calendário');
  if (comuns.some(k => a[k].label !== d[k].label)) linhas.push('Atualizado nomes das categorias do calendário');
  if (!linhas.length && canon(antes) !== canon(depois)) linhas.push('Atualizado configurações do calendário');
  return linhas;
}

// Imagens novas/alteradas em Assets/. ctx: {registros: [{cat, rec}], categorias: meta.categorias}
export function linhaImagem(arquivo, {registros = [], categorias = {}} = {}, verbo = 'Adicionado') {
  const nome = arquivo.split('/').pop(), base = nome.replace(/\.[^.]+$/, '');
  const usa = r => typeof r.img === 'string' && r.img.split('/').pop() === nome;
  let m;
  if ((m = /^gopass-(\d{4})-(\d{2})/i.exec(base))) return `${verbo} imagem do Passe GO ${m[1]}.${m[2]}`;
  if ((m = /^season-(\d{4})-(\d{2})-?(.*)$/i.exec(base))) {
    const r = registros.find(x => x.cat === 'season' && usa(x.rec) && x.rec.titulo);
    return `${verbo} imagem da temporada ${r?.rec.titulo || tituloDoNome(m[3]) || `${m[1]}.${m[2]}`}`;
  }
  if ((m = /^icon-(.+)$/i.exec(base))) {
    const c = Object.values(categorias || {}).find(c => typeof c?.icon === 'string' && c.icon.split('/').pop() === nome);
    const r = registros.find(x => usa(x.rec) && x.rec.titulo);
    return `${verbo} ícone ${c?.label || r?.rec.titulo || tituloDoNome(m[1])}`;
  }
  return `${verbo} imagem ${nome}`;
}
const ordemImagem = a => { const n = a.split('/').pop(); return (/^gopass-/i.test(n) ? 0 : /^season-/i.test(n) ? 1 : /^icon-/i.test(n) ? 2 : 3) + n; };

// Versão do aplicativo MewName (link do APK em Calendario/calendario.html).
const VERSAO_MEWNAME = /MewName[^\s"'<>]*?v(\d+(?:\.\d+)+)/gi;
export function versaoMewName(texto) {
  const v = [...String(texto || '').matchAll(VERSAO_MEWNAME)].map(m => m[1]);
  return v.sort((x, y) => y.localeCompare(x, undefined, {numeric: true}))[0] || null;
}
const semVersaoMewName = t => normalizarTexto(t).replace(VERSAO_MEWNAME, m => m.replace(/v\d+(?:\.\d+)+$/, 'v#'));

const AREAS = [
  [/^\.github\/|^Calendario\/(scripts|automacao)\//, 'automação'],
  [/^tests\//, 'testes'],
  [/^admin\//, 'administração'],
  [/^md\/|\.md$/i, 'documentação'],
  [/^Raids\/|^css\/raids\.css$/, 'raids'],
  [/^(memory_game|puzzle|quem_e_esse_pokemon)\/|^css\/(puzzle|modal-game)\.css$/, 'jogos'],
  [/^Avaliacao\//, 'avaliação de conta'],
  [/^Calendario\/|^css\/calendario\.css$/, 'calendário'],
  [/^Assets\//, 'imagens'],
];
export const areaDe = arquivo => AREAS.find(([re]) => re.test(arquivo))?.[1] || 'site (geral)';
const ORDEM_AREAS = [...AREAS.map(a => a[1]), 'site (geral)'];

// fonte: {alterados(): [{status:'A'|'M'|'D', arquivo}], lerBase(arquivo), lerAtual(arquivo), arquivosCalendario()}
export function gerarHistorico(fonte, opcoes = {}) {
  const avisos = [], outros = [], cobertos = new Set();
  const alterados = fonte.alterados();
  const ler = (arquivo, lado) => {
    const r = lerJson(lado === 'base' ? fonte.lerBase(arquivo) : fonte.lerAtual(arquivo));
    if (r?.erro) avisos.push(`JSON inválido em ${arquivo} (${lado === 'base' ? 'versão base' : 'árvore de trabalho'}): ${r.erro}`);
    return r;
  };
  // Contexto atual para nomes de imagens: todos os arquivos anuais e meta.json.
  const registrosAtuais = (fonte.arquivosCalendario?.() || []).filter(a => ANO_JSON.test(a)).flatMap(a => registrosAno(lerJson(fonte.lerAtual(a))?.json));
  const categorias = lerJson(fonte.lerAtual('Calendario/meta.json'))?.json?.meta?.categorias || {};

  // Eventos: compara o conjunto de todos os anuais alterados (registros podem mudar de arquivo).
  const antigos = [], novos = [];
  for (const {arquivo} of alterados.filter(x => ANO_JSON.test(x.arquivo))) {
    const b = ler(arquivo, 'base'), w = ler(arquivo, 'atual');
    if (b?.erro || w?.erro) continue;
    antigos.push(...registrosAno(b?.json)); novos.push(...registrosAno(w?.json)); cobertos.add(arquivo);
  }
  const eventos = linhasEventos(antigos, novos, opcoes);
  const pares = arquivo => { const b = ler(arquivo, 'base'), w = ler(arquivo, 'atual'); return b?.erro || w?.erro ? null : [b?.json, w?.json]; };
  const mudou = arquivo => alterados.some(x => x.arquivo === arquivo);
  let raids = {adicao: [], correcao: []}, meta = [];
  if (mudou('Calendario/raids.json')) { const p = pares('Calendario/raids.json'); if (p) raids = linhasRaids(...p); }
  if (mudou('Calendario/meta.json')) { const p = pares('Calendario/meta.json'); if (p) meta = linhasMeta(...p); }

  const imagens = [], mewname = new Set();
  for (const {status, arquivo} of alterados) {
    if (cobertos.has(arquivo)) continue;
    if (COBERTOS.has(arquivo) && !avisos.some(a => a.includes(arquivo))) { cobertos.add(arquivo); continue; }
    if (/^Assets\//.test(arquivo) && IMAGEM.test(arquivo) && status !== 'D') {
      imagens.push([ordemImagem(arquivo), linhaImagem(arquivo, {registros: registrosAtuais, categorias}, status === 'A' ? 'Adicionado' : 'Atualizado')]);
      continue;
    }
    if (!IMAGEM.test(arquivo) && status !== 'D') {
      const antes = fonte.lerBase(arquivo), depois = fonte.lerAtual(arquivo);
      if (antes != null && depois != null) {
        const va = versaoMewName(antes), vd = versaoMewName(depois);
        if (vd && va !== vd) mewname.add(vd);
        if (normalizarTexto(antes) === normalizarTexto(depois)) continue; // só fim de linha/BOM
        if (vd && va !== vd && semVersaoMewName(antes) === semVersaoMewName(depois)) continue;
      }
    }
    outros.push({status, arquivo, area: areaDe(arquivo)});
  }
  const versao = [...mewname].sort((x, y) => y.localeCompare(x, undefined, {numeric: true}))[0];
  const commit = [
    ...eventos.adicao,
    ...imagens.sort((a, b) => a[0].localeCompare(b[0])).map(x => x[1]),
    ...raids.adicao, ...meta,
    ...(versao ? [`Atualizado aplicativo MewName para a versão ${versao}`] : []),
    ...eventos.correcao, ...raids.correcao,
  ];
  outros.sort((a, b) => ORDEM_AREAS.indexOf(a.area) - ORDEM_AREAS.indexOf(b.area) || a.arquivo.localeCompare(b.arquivo));
  return {commit: [...new Set(commit)], outros, avisos, resumo: eventos.resumo};
}

// Contagem ponderada do X (twitter-text v3): URL = 23; latim, pontuação geral = 1; emoji, CJK e demais = 2.
const FAIXAS_PESO_1 = [[0, 0x10FF], [0x2000, 0x200D], [0x2010, 0x201F], [0x2032, 0x2037]];
const URL = /(https?:\/\/\S+|www\.\S+)/i;
const segmentador = new Intl.Segmenter('pt', {granularity: 'grapheme'});
const pesoCodigo = c => FAIXAS_PESO_1.some(([i, f]) => c >= i && c <= f) ? 1 : 2;
export function tamanhoX(texto) {
  let total = 0;
  String(texto).normalize('NFC').split(URL).forEach((parte, i) => {
    if (i % 2) { total += PESO_URL; return; }
    for (const {segment} of segmentador.segment(parte))
      total += /\p{Extended_Pictographic}/u.test(segment) ? 2 : [...segment].reduce((s, ch) => s + pesoCodigo(ch.codePointAt(0)), 0);
  });
  return total;
}

// Agrupa linhas inteiras em publicações de até `limite`; uma linha nunca é quebrada entre publicações.
export function dividirPosts(linhas, {limite = LIMITE_X, numerar = false} = {}) {
  linhas = linhas.map(l => String(l).trim()).filter(Boolean);
  let reserva = 0, grupos = [];
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    grupos = []; let atual = [];
    for (const l of linhas) {
      if (atual.length && tamanhoX([...atual, l].join('\n')) > limite - reserva) { grupos.push(atual); atual = [l]; }
      else atual.push(l);
    }
    if (atual.length) grupos.push(atual);
    if (!numerar || grupos.length < 2) break;
    const nova = tamanhoX(`\n(${grupos.length}/${grupos.length})`);
    if (nova === reserva) break;
    reserva = nova;
  }
  return grupos.map((g, i) => {
    const texto = g.join('\n') + (numerar && grupos.length > 1 ? `\n(${i + 1}/${grupos.length})` : '');
    const tamanho = tamanhoX(texto);
    return {texto, tamanho, excede: tamanho > limite};
  });
}

export function criarFonteGit(raiz, base = 'HEAD') {
  const git = args => execFileSync('git', ['-c', 'core.quotepath=off', ...args], {cwd: raiz, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe']});
  try { git(['rev-parse', '--verify', '--quiet', `${base}^{commit}`]); }
  catch { throw new Error(`Referência git inválida: ${base}`); }
  return {
    alterados() {
      const campos = git(['diff', '--name-status', '--no-renames', '-z', base, '--']).split('\0'), lista = [];
      for (let i = 0; i + 1 < campos.length; i += 2) if (campos[i]) lista.push({status: campos[i][0] === 'A' || campos[i][0] === 'D' ? campos[i][0] : 'M', arquivo: campos[i + 1]});
      const vistos = new Set(lista.map(x => x.arquivo));
      for (const arquivo of git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0')) if (arquivo && !vistos.has(arquivo)) lista.push({status: 'A', arquivo});
      return lista;
    },
    lerBase(arquivo) { try { return git(['show', `${base}:${arquivo}`]); } catch { return null; } },
    lerAtual(arquivo) { try { return fs.readFileSync(path.join(raiz, arquivo), 'utf8'); } catch { return null; } },
    arquivosCalendario() { try { return fs.readdirSync(path.join(raiz, 'Calendario')).map(n => 'Calendario/' + n); } catch { return []; } },
  };
}

const SIMBOLO = {A: '+', M: '~', D: '-'};
export function formatarTexto({commit, outros = [], avisos = [], posts = [], resumo}, {soCommit = false, soX = false} = {}) {
  const titulo = t => [t, '-'.repeat(t.length)];
  const s = [];
  if (soCommit) return commit.join('\n');
  if (!soX) {
    s.push(...titulo('Mensagem do commit'), ...(commit.length ? commit : ['(nenhuma linha gerada automaticamente)']), '');
    if (resumo) s.push(`(registros de eventos: ${resumo.adicionados} novos, ${resumo.alterados} alterados, ${resumo.removidos} removidos)`, '');
    if (!soCommit && outros.length) {
      s.push(...titulo('Outros arquivos alterados (descrever manualmente)'));
      for (const area of [...new Set(outros.map(o => o.area))]) {
        s.push(`${area}:`);
        for (const o of outros.filter(o => o.area === area)) s.push(`  ${SIMBOLO[o.status] || '~'} ${o.arquivo}${o.status === 'A' ? ' (novo)' : o.status === 'D' ? ' (removido)' : ''}`);
      }
      s.push('');
    }
  }
  if (!soCommit) {
    s.push(...titulo('Publicações para o X'));
    posts.forEach((p, i) => s.push(`[${i + 1}/${posts.length}] ${p.tamanho}/${LIMITE_X} caracteres${p.excede ? ' — EXCEDE O LIMITE (linha longa demais)' : ''}`, p.texto, ''));
    if (!posts.length) s.push('(nada para publicar)', '');
  }
  if (avisos.length) s.push(...titulo('Avisos'), ...avisos.map(a => '- ' + a), '');
  return s.join('\n').trimEnd();
}

function argumentos(argv) {
  const o = {base: 'HEAD', json: false, numerar: false, soCommit: false, soX: false};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], valor = () => { if (argv[i + 1] == null) throw new Error(`Falta valor para ${a}`); return argv[++i]; };
    if (a === '--base') o.base = valor();
    else if (a === '--json') o.json = true;
    else if (a === '--numerar') o.numerar = true;
    else if (a === '--so-commit') o.soCommit = true;
    else if (a === '--so-x') o.soX = true;
    else if (a === '--limite-detalhes') o.limiteDetalhes = Number(valor());
    else if (a === '--hoje') { const v = valor(); if (!/^\d{4}-\d\d-\d\d$/.test(v)) throw new Error('--hoje deve ser AAAA-MM-DD'); o.hoje = new Date(v + 'T12:00:00'); }
    else if (a === '--dividir') o.dividir = valor();
    else throw new Error(`Opção desconhecida: ${a}\nUso: node Calendario/scripts/gerar-historico.mjs [--base REF] [--json] [--so-commit|--so-x] [--numerar] [--limite-detalhes N] [--hoje AAAA-MM-DD] [--dividir ARQUIVO|-]`);
  }
  return o;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const o = argumentos(process.argv.slice(2));
    let r;
    if (o.dividir) { // só divide um texto já pronto (ex.: a mensagem final editada) em publicações
      const texto = normalizarTexto(fs.readFileSync(o.dividir === '-' ? 0 : path.resolve(o.dividir), 'utf8'));
      r = {commit: texto.split('\n').map(l => l.trim()).filter(Boolean), outros: [], avisos: []};
      o.soX = !o.soCommit;
    } else {
      const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
      r = gerarHistorico(criarFonteGit(raiz, o.base), {hoje: o.hoje, limiteDetalhes: o.limiteDetalhes ?? LIMITE_DETALHES});
    }
    r.posts = dividirPosts(r.commit, {numerar: o.numerar});
    console.log(o.json ? JSON.stringify(r, null, 2) : formatarTexto(r, o));
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
