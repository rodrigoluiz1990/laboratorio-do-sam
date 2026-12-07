import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { FONTE, FONTE_SD, extrairEventos, extrairScrapedDuck, combinarFontes, linkEvento, padronizarRaids, comparar, texto } from './fontes-eventos.mjs';
import { validarCalendario, linkSeguro } from './validar-eventos.mjs';
import { anosDaJanela, normalizarUrl } from '../../admin/ano-evento.mjs';
import { traduzirTitulo, nomes as nomesAdmin } from '../../admin/traducoes-eventos.mjs';
import { USNO, luasUsno, anosUsno, planejarLuas } from './lua-cheia.mjs';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rss = 'https://pokemongohub.net/feed/';
const normalizar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ler = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const digest = s => createHash('sha256').update(s).digest('hex');
const serializar = obj => JSON.stringify(obj, null, 2) + '\n';
const identidade = (categoria, evento) => JSON.stringify([categoria, evento.ref || evento.titulo, evento.inicio, evento.fim]);
const generico = link => !link || /^https?:\/\/(?:www\.)?(?:pokemongohub\.net|leekduck\.com|pokemongo\.com)\/?(?:events\/?)?$/.test(link);
const protegido = e => !!e.ref || /(?:^|\.)pokebattler\.com$/i.test((() => {try { return new URL(e.link).hostname; } catch {return '';}})());

const mesesEn = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const mesesPt = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const regioes = {Alolan:'Alola',Galarian:'Galar',Hisuian:'Hisui',Paldean:'Paldea'};
// Prefixos já em português; depois deles só podem restar Pokémon, meses ou "e".
const PREFIXOS_PT = /^(?:Hora do Holofote|Dia da Comunidade(?: Clássico)?|Segundas Max|Passe Go|Dia de Chocar Ovos|Dia de Pesquisa|Dia de (?:Super )?Megarreides|Dia de Reides|Hora [lL]endária|Pesquisa Temporária|Pesquisa Especial)(?::\s*(.*))?$/;

// Só tradução exata: aliases da configuração, nomes oficiais confirmados, dicionário do admin e padrões conhecidos.
// confirmado=false quando sobra texto que não é nome de Pokémon (vira pendência em vez de entrar em inglês).
export function traduzir(titulo, fonte, {aliases = {}, traducoes = {}} = {}) {
  const exatos = {...nomesAdmin, ...(traducoes.nomes || {}), ...aliases};
  for (const t of [fonte, titulo]) {
    const k = t && Object.keys(exatos).find(k => normalizar(k) === normalizar(t));
    if (k) return {titulo:exatos[k], confirmado:true};
  }
  const pokemon = new Set((traducoes.pokemon || []).map(normalizar));
  const r = traduzirTitulo(String(titulo || ''))
    .replace(new RegExp(`\\b(?:${mesesEn.join('|')})\\b`,'g'), m => mesesPt[mesesEn.indexOf(m)])
    .replace(/\b(Alolan|Galarian|Hisuian|Paldean) ([^\s,()]+)/g, (m, reg, nome) => pokemon.has(normalizar(nome)) ? `${nome} de ${regioes[reg]}` : m);
  const m = r.replace(/^\[Cancelado\]\s*/,'').match(PREFIXOS_PT);
  const resto = m?.[1]?.trim();
  const confirmado = !!m && (!resto || resto.split(/\s*,\s*|\s+e\s+|\s*\/\s*/).every(p => mesesPt.includes(p) || pokemon.has(normalizar(p.replace(/\s+de (?:Alola|Galar|Hisui|Paldea)$/,'')))));
  return {titulo:r, confirmado};
}

// config.ignorar: [{fonte, motivo, ate?, categoria?, ref?}]. fonte = link do Leek Duck (https://leekduck.com/events/...)
// ou eventID do ScrapedDuck; categoria/ref restringem a parte do evento; "ate" (inclusive) expira a regra.
export function regrasIgnorar(lista, hoje) {
  if (lista === undefined) return {ativas:[], expiradas:[]};
  if (!Array.isArray(lista)) throw new Error('Configuração inválida: "ignorar" deve ser uma lista');
  const ativas = [], expiradas = [];
  lista.forEach((r, i) => {
    const erro = m => {throw new Error(`Configuração inválida: ignorar[${i}] ${m}`);};
    if (!r || typeof r !== 'object' || Array.isArray(r)) erro('deve ser um objeto');
    const extra = Object.keys(r).find(k => !['fonte','motivo','ate','categoria','ref'].includes(k));
    if (extra) erro(`tem campo desconhecido "${extra}"`);
    if (typeof r.fonte !== 'string' || !r.fonte.trim() || r.fonte.length > 300) erro('precisa de "fonte" (link do Leek Duck ou eventID)');
    let fonte = r.fonte.trim();
    if (/^https?:/i.test(fonte)) {try {fonte = linkEvento(fonte);} catch {erro('tem "fonte" fora de https://leekduck.com/events/...');}}
    if (typeof r.motivo !== 'string' || !r.motivo.trim()) erro('precisa de "motivo"');
    if (r.ate !== undefined && (typeof r.ate !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(r.ate) || !Number.isFinite(Date.parse(r.ate + 'T00:00:00Z')) || new Date(r.ate + 'T00:00:00Z').toISOString().slice(0,10) !== r.ate)) erro('tem "ate" fora do formato AAAA-MM-DD');
    for (const k of ['categoria','ref']) if (r[k] !== undefined && (typeof r[k] !== 'string' || !/^[a-z0-9_]+$/.test(r[k]))) erro(`tem "${k}" inválido`);
    const regra = {...r, fonte};
    (r.ate && r.ate < hoje ? expiradas : ativas).push(regra);
  });
  return {ativas, expiradas};
}

export function artigosRss(xml) {
  if (!/<rss\b/i.test(xml)) throw new Error('GO Hub não retornou RSS reconhecível');
  // texto() decodifica entidades nomeadas, decimais e hexadecimais (&#8217;, &#x2019;).
  const decode = s => texto(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
  return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].flatMap(([, body]) => {
    const titulo = decode(body.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
    const bruto = decode(body.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '');
    try {
      const u = new URL(bruto), link = normalizarUrl(u.href);
      if (u.protocol !== 'https:' || u.hostname !== 'pokemongohub.net' || !u.pathname.startsWith('/post/') || !linkSeguro(link) || !titulo || /[<>]/.test(titulo)) return [];
      return [{titulo, link}];
    } catch {return [];}
  });
}

// Função pura: não escreve arquivos nem consulta a rede.
export function planejar({anuais, catalogo, config, estado, itens, artigos = [], hoje, traducoes = {}, usno}) {
  if (estado.versao !== 1 || !estado.eventos || Array.isArray(estado.eventos)) throw new Error('Estado incompatível');
  const dados = structuredClone(anuais), proximoEstado = structuredClone(estado);
  const alteracoes = [], pendencias = [], representados = [], ignorados = [];
  const {ativas, expiradas} = regrasIgnorar(config.ignorar, hoje);
  const base = Date.parse(hoje + 'T12:00:00Z');
  if (!Number.isFinite(base)) throw new Error('Data de consulta inválida');
  const desde = new Date(base - config.diasPassados * 86400000).toISOString().slice(0,10);
  const ate = new Date(base + config.diasFuturos * 86400000).toISOString().slice(0,10);
  const dentro = e => e.fim?.slice(0,10) >= desde && e.inicio?.slice(0,10) <= ate;
  const anosJanela = anosDaJanela(config, hoje);
  // Convenção: o evento fica só no arquivo do ano em que começa (o calendário também carrega o ano anterior).
  // Outros anos carregados (ex.: o anterior à janela) servem apenas para comparação e não são alterados.
  const editavel = ano => anosJanela.includes(Number(ano));
  const todos = () => {const m = {}; for (const cats of Object.values(dados)) for (const [c, rows] of Object.entries(cats)) if (Array.isArray(rows)) (m[c] ||= []).push(...rows); return m;};
  const alias = (titulo, fonte) => traduzir(titulo, fonte, {aliases:config.aliases, traducoes});
  const RAIDS = ['raid','raid_hour','raid_mega','raid_shadow','raid_mega_super','dynamax','gigantamax'];
  const revisar = (item, motivo) => pendencias.push({titulo: item.tituloFonte || item.evento?.titulo || item.evento?.ref, evento: item.evento, motivo});
  // Ignorados pela configuração: nem pendência nem proposta; aparecem no relatório com o motivo.
  const ignorar = (original, item) => {
    const chaves = [original.idFonte, original.link, original.evento?.link].filter(Boolean).map(v => {try {return linkEvento(v);} catch {return v;}});
    const r = ativas.find(r => chaves.includes(r.fonte) && (!r.categoria || r.categoria === item.categoria) && (!r.ref || r.ref === item.evento?.ref));
    if (r) ignorados.push({titulo: item.tituloFonte || item.evento?.titulo, evento: item.evento, motivo: r.motivo, ate: r.ate || null});
    return !!r;
  };
  // Evento contínuo na fonte guardado em partes (ex.: Dia da Comunidade em dois dias): só suprime pendência/duplicação,
  // nunca adiciona ou altera. Exige 2+ registros da mesma família (ref nas raids; título/link nos demais) dentro do
  // intervalo da fonte, o primeiro no dia de início e o último no dia de término.
  const familia = t => normalizar(String(t || '').replace(/:.*$/, ''));
  const mesmaFamilia = (e, old) => e.ref ? old.ref === e.ref : !old.ref && ((!!e.link && !generico(e.link) && old.link?.replace(/\/$/,'') === e.link.replace(/\/$/,'')) ||
    (familia(old.titulo) === familia(e.titulo) && (normalizar(old.titulo) === normalizar(e.titulo) || !/:/.test(e.titulo) || !/:/.test(old.titulo))));
  const partes = (categoria, e) => {
    if (e.inicio.slice(0,10) === e.fim.slice(0,10)) return 0;
    const rows = [...new Map((todos()[categoria] || []).filter(old => mesmaFamilia(e, old) && old.inicio >= e.inicio && old.fim <= e.fim).map(old => [JSON.stringify(old), old])).values()];
    if (rows.length < 2) return 0;
    const ini = rows.map(r => r.inicio).sort()[0], fim = rows.map(r => r.fim).sort().at(-1);
    return ini.slice(0,10) === e.inicio.slice(0,10) && fim.slice(0,10) === e.fim.slice(0,10) ? rows.length : 0;
  };
  // Raid da fonte com vários chefes guardada como escala diária (cada dia 1+ chefes do grupo). Também nunca adiciona
  // nem altera: considera os registros das refs do grupo (mesma categoria) dentro do intervalo da fonte; "completo" exige
  // registro no dia de início, no de término e todos os chefes. Faltando chefe, só os ausentes ficam pendentes; com todos
  // presentes mas sem cobrir início/término, segue o fluxo normal (pendência). Sem registro nenhum: fluxo normal.
  const escala = (categoria, e, refs, base) => {
    if (refs.length < 2 || e.inicio.slice(0,10) === e.fim.slice(0,10)) return null;
    const rows = [...new Map((base[categoria] || []).filter(old => refs.includes(old.ref) && old.inicio >= e.inicio && old.fim <= e.fim).map(old => [JSON.stringify(old), old])).values()];
    if (!rows.length) return null;
    const ini = rows.map(r => r.inicio).sort()[0], fim = rows.map(r => r.fim).sort().at(-1), presentes = new Set(rows.map(r => r.ref));
    const cobre = ini.slice(0,10) === e.inicio.slice(0,10) && fim.slice(0,10) === e.fim.slice(0,10);
    return {n: rows.length, presentes, completo: cobre && refs.every(r => presentes.has(r))};
  };
  const vincular = (key, categoria, evento, link) => {
    proximoEstado.eventos[key] = {identidade: identidade(categoria, evento), linkFonte: link, linkGerenciado: evento.link || null};
  };
  function ajustarLink(evento, novo, anterior, detalhe) {
    if (protegido(evento) || !novo || novo === evento.link) return;
    if (!generico(evento.link) && !(anterior?.linkGerenciado === evento.link && anterior.linkFonte === evento.link)) return;
    const antes = evento.link || '';
    evento.link = novo;
    alteracoes.push({acao:'link', ...detalhe, antes, depois:novo});
  }
  for (const original of itens) {
    if (!original.evento) {if (!ignorar(original, original)) revisar(original, original.problema || 'Dados incompletos'); continue;}
    if (!dentro(original.evento)) continue;
    const traduzido = structuredClone(original), traducao = alias(traduzido.evento.titulo, original.tituloFonte);
    traduzido.evento.titulo = traducao.titulo;
    // Escala avaliada sobre o calendário anterior a este item da fonte (o que ele mesmo propõe não conta).
    const partesFonte = padronizarRaids(traduzido, catalogo), grupos = new Set(), antes = todos();
    for (const item of partesFonte) {
      const e = item.evento, categoria = item.categoria;
      if (ignorar(original, item)) continue;
      if (!categoria || item.problema) {revisar(item, item.problema || 'Categoria incerta'); continue;}
      const ano = Number(e.inicio.slice(0,4));
      const key = JSON.stringify(['leekduck', original.idFonte || original.evento.link, categoria, e.ref || '']);
      const anterior = proximoEstado.eventos[key];
      // Procura em todos os arquivos carregados que o evento alcança (do ano de início ao de término).
      const candidatos = Object.keys(dados).map(Number).filter(a => a >= ano && a <= Number(e.fim.slice(0,4))).flatMap(a => (dados[a][categoria] || []).map(old => ({ano:a, old})));
      let matches = candidatos.filter(({old}) => anterior ? identidade(categoria, old) === anterior.identidade :
        old.inicio === e.inicio && old.fim === e.fim && (e.ref ? e.ref === old.ref : !old.ref && normalizar(old.titulo) === normalizar(e.titulo)));
      if (anterior && !matches.length) {
        // Título editado no PR/manualmente: revincula só com mesmas datas e o mesmo link da fonte.
        const [, , inicio, fim] = JSON.parse(anterior.identidade), links = [anterior.linkFonte, anterior.linkGerenciado, original.evento.link].filter(Boolean);
        const outros = candidatos.filter(({old}) => old.inicio === inicio && old.fim === fim && links.includes(old.link));
        if (new Set(outros.map(({old}) => JSON.stringify(old))).size === 1) matches = outros;
      }
      // Cópias idênticas do mesmo registro em anos diferentes (legado) contam como um só evento.
      if (matches.length && new Set(matches.map(({old}) => JSON.stringify(old))).size === 1) {
        const old = matches[0].old;
        if (old.modelo || old.inicio !== e.inicio || old.fim !== e.fim) {revisar(item, 'Modelo ou mudança de datas exige revisão'); continue;}
        for (const m of matches) if (editavel(m.ano)) ajustarLink(m.old, original.evento.link, anterior, {ano:m.ano,categoria,titulo:m.old.titulo || m.old.ref});
        vincular(key, categoria, old, original.evento.link);
        continue;
      }
      if (anterior || matches.length > 1) {revisar(item, 'Vínculo alterado manualmente ou correspondência ambígua'); continue;}
      const refs = e.ref ? [...new Set(partesFonte.filter(i => i.categoria === categoria && i.evento?.ref && i.evento.inicio === e.inicio && i.evento.fim === e.fim).map(i => i.evento.ref))] : [];
      const g = escala(categoria, e, refs, antes);
      if (g && !g.presentes.has(e.ref)) {revisar(item, 'Chefe sem registro na escala diária'); continue;}
      if (g?.completo) {
        if (!grupos.has(categoria)) {grupos.add(categoria); representados.push({titulo: item.tituloFonte || e.titulo, evento: {inicio:e.inicio, fim:e.fim, refs}, motivo: `Representado pela escala diária (${g.n} registros)`});}
        continue;
      }
      const n = partes(categoria, e);
      if (n) {representados.push({titulo: item.tituloFonte || e.titulo || e.ref, evento: e, motivo: `Representado por ${n} registros`}); continue;}
      if (g && !refs.every(r => g.presentes.has(r))) continue; // presente numa escala incompleta: os que faltam já ficaram pendentes
      // Compara com todos os anos carregados (inclusive o anterior), não só com o arquivo de destino.
      const check = comparar(item, todos(), catalogo);
      if (check.status !== 'novo') {revisar(item, check.motivo); continue;}
      if (!editavel(ano)) {revisar(item, `Ano fora do escopo autorizado: o evento começa em ${ano}`); continue;}
      if (!dados[ano]) {revisar(item, 'Arquivo anual ainda não cadastrado'); continue;}
      if (RAIDS.includes(categoria) && !e.ref) {
        revisar(item, 'Raid sem referência confirmada no catálogo'); continue;
      }
      if (!e.ref && !traducao.confirmado) {revisar(item, 'Título sem tradução confirmada'); continue;}
      if (categoria === 'dynamax' && e.inicio.slice(0,10) !== e.fim.slice(0,10)) {
        revisar(item, 'Rotação Dinamax de vários dias: revisar preferência por segunda-feira'); continue;
      }
      const rows = dados[ano][categoria] ||= [];
      const at = rows.findIndex(old => old.inicio < e.inicio);
      rows.splice(at < 0 ? rows.length : at, 0, {...e});
      vincular(key, categoria, e, original.evento.link);
      alteracoes.push({acao:'adicionar',ano,categoria,evento:e});
    }
  }
  // RSS contém notícias, não horários confiáveis. Serve apenas para links com nome exato/alias.
  for (const artigo of artigos) {
    const encontrados = Object.entries(dados).filter(([ano]) => editavel(ano)).flatMap(([ano, categorias]) => Object.entries(categorias).flatMap(([categoria, rows]) => rows.filter(e => dentro(e) && !e.modelo && !protegido(e) && normalizar(e.titulo) === normalizar(alias(artigo.titulo).titulo)).map(e => ({ano:Number(ano),categoria,e}))));
    if (encontrados.length !== 1) continue;
    const {ano,categoria,e} = encontrados[0];
    ajustarLink(e, artigo.link, null, {ano,categoria,titulo:e.titulo});
  }
  // Lua cheia: calculada para os anos da janela; só entra com confirmação do USNO e nunca sobrescreve.
  if (usno) {
    const luas = planejarLuas({dados, anos:anosJanela, usno});
    alteracoes.push(...luas.alteracoes); pendencias.push(...luas.pendencias);
  }
  // Vínculos de eventos encerrados antes da janela não serão consultados de novo.
  for (const [key, v] of Object.entries(proximoEstado.eventos)) {
    try {if (String(JSON.parse(v.identidade)[3]).slice(0,10) < desde) delete proximoEstado.eventos[key];} catch {}
  }
  return {dados, estado:proximoEstado, alteracoes, pendencias, representados, ignorados,
    ignorarExpirados: expiradas.map(r => ({fonte:r.fonte, ate:r.ate, motivo:r.motivo}))};
}

// Repete falhas de rede, 429 e 5xx com espera crescente (Retry-After em segundos, quando informado).
export async function buscar(url, {obter=fetch, tentativas=3, espera=5000} = {}) {
  for (let i = 1; ; i++) {
    let erro, aguardar = espera * 2 ** (i - 1);
    try {
      const res = await obter(url, {signal:AbortSignal.timeout(25000), headers:{'User-Agent':'LaboratorioDoSam-Calendario/1.0'}});
      if (res.ok) return await res.text();
      erro = new Error(`HTTP ${res.status}`);
      if (res.status !== 429 && res.status < 500) throw erro;
      const retry = Number(res.headers?.get?.('retry-after'));
      if (Number.isFinite(retry) && retry > 0) aguardar = Math.min(retry * 1000, 60000);
    } catch (e) {
      if (e === erro && !/^HTTP (?:429|5\d\d)$/.test(e.message)) throw e;
      erro = e;
    }
    if (i >= tentativas) throw new Error(`${erro.message} (após ${tentativas} tentativas)`);
    await new Promise(r => setTimeout(r, aguardar));
  }
}

export function validarProposta(diretorio, dados) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sam-diario-validar-'));
  try {
    for (const nome of ['meta.json','raids.json']) fs.copyFileSync(path.join(diretorio,nome),path.join(tmp,nome));
    fs.writeFileSync(path.join(tmp,'anos.json'), serializar({anos:Object.keys(dados).map(Number)}));
    for (const [ano, registros] of Object.entries(dados)) fs.writeFileSync(path.join(tmp,`${ano}.json`),serializar({[ano]:registros}));
    const resultado = validarCalendario(tmp);
    if (resultado.erros.length){const erro=new Error('Proposta inválida: ' + JSON.stringify(resultado.erros));erro.errosValidacao=resultado.erros;throw erro;}
    return resultado;
  } finally {fs.rmSync(tmp,{recursive:true,force:true});}
}

// Corpo da issue "Pendências do calendário": texto já sanitizado dentro de bloco de código
// (sem menções, links ou HTML), limitado abaixo do máximo do GitHub (65536).
export function textoPendencias(pendencias, hoje, limite = 60000) {
  const safe = s => String(s ?? '').replace(/[<>`]/g,'').replace(/\r?\n/g,' ');
  const linhas = pendencias.map(p => '- ' + safe(p.titulo) + (p.evento?.inicio ? ` (${safe(p.evento.inicio)} → ${safe(p.evento.fim)})` : '') + ': ' + safe(p.motivo));
  const topo = `Consulta de ${safe(hoje)} (São Paulo): ${pendencias.length} pendência(s). Atualizada automaticamente; revise em admin/eventos.html.\n\n\`\`\`text\n`;
  let corpo = '', n = 0;
  for (const l of linhas) {if (topo.length + corpo.length + l.length + 200 > limite) break; corpo += l + '\n'; n++;}
  return topo + corpo + '```\n' + (n < linhas.length ? `\n${linhas.length - n} pendência(s) omitida(s) pelo limite de tamanho. Veja o artefato calendario-previa.\n` : '');
}

export async function executar({diretorio=raiz, aplicar=false, html, json, feed, hoje, obter=buscar} = {}) {
  hoje ||= new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
  const arquivos = new Map();
  const carregar = nome => {const p=path.join(diretorio,nome), raw=fs.readFileSync(p,'utf8'); arquivos.set(p,raw); return JSON.parse(raw.replace(/^\uFEFF/,''));};
  const config = carregar('automacao/config.json');
  if ((config.anosPermitidos !== undefined && (!Array.isArray(config.anosPermitidos) || !config.anosPermitidos.length || config.anosPermitidos.some(a=>!Number.isInteger(a)||a<2016||a>2100))) || !Number.isInteger(config.diasPassados) || config.diasPassados<0 || !Number.isInteger(config.diasFuturos) || config.diasFuturos<0) throw new Error('Configuração inválida');
  regrasIgnorar(config.ignorar,hoje); // erro claro antes de consultar a rede
  // Anos da janela (ou a restrição de anosPermitidos); arquivo anual ausente vira pendência.
  // O ano anterior à janela também é lido (só para comparação): eventos que viram o ano ficam no arquivo do ano de início.
  const janela = anosDaJanela(config,hoje), anosLidos = janela.length ? [janela[0]-1, ...janela] : [];
  const anuais = Object.fromEntries(anosLidos.filter(ano=>fs.existsSync(path.join(diretorio,`${ano}.json`))).map(ano=>[ano,carregar(`${ano}.json`)[ano]]));
  const catalogo = carregar('raids.json'), estado = carregar('automacao/estado.json');
  const traducoes = fs.existsSync(path.join(diretorio,'automacao/traducoes.json')) ? carregar('automacao/traducoes.json') : {};
  carregar('meta.json');
  const falhas = [];
  let artigos=[], usno, sd=null, pagina=null;
  // ScrapedDuck é a principal e o HTML do Leek Duck, a reserva (também confere datas). Com arquivo local, só os arquivos informados.
  const offline = html !== undefined || json !== undefined;
  if (!offline || json !== undefined) {
    try {sd=extrairScrapedDuck(json ?? await obter(FONTE_SD)); if (!sd.some(i=>i.evento)) throw new Error('Nenhum evento válido');}
    catch(e) {sd=null; falhas.push({fonte:FONTE_SD,erro:e.message});}
  }
  if (!offline || html !== undefined) {
    try {pagina=extrairEventos(html ?? await obter(FONTE)); if (!pagina.some(i=>i.evento)) throw new Error('Nenhum evento válido');}
    catch(e) {pagina=null; falhas.push({fonte:FONTE,erro:e.message});}
  }
  const itens = combinarFontes(sd, pagina);
  const fonteEventos = sd && pagina ? 'ScrapedDuck + Leek Duck' : sd ? 'ScrapedDuck' : pagina ? 'Leek Duck (HTML)' : null;
  if (config.goHub || feed !== undefined) {
    try {artigos=artigosRss(feed ?? await obter(rss));} catch(e) {falhas.push({fonte:rss,erro:e.message});}
  }
  if (config.luaCheia) {
    usno = {};
    for (const ano of anosUsno(janela.filter(ano=>anuais[ano]))) {
      try {usno[ano]=luasUsno(await obter(USNO(ano)));} catch(e) {usno[ano]=null; falhas.push({fonte:USNO(ano),erro:e.message});}
    }
  }
  const plano = planejar({anuais,catalogo,config,estado,itens,artigos,hoje,traducoes,usno});
  const validacao = validarProposta(diretorio,plano.dados);
  const dir = path.join(diretorio,'importacoes','diaria');
  fs.mkdirSync(dir,{recursive:true});
  const relatorio = {hoje,aplicar,fontes:{eventosFonte:fonteEventos,eventos:itens.length,artigos:artigos.length},falhas,alteracoes:plano.alteracoes,pendencias:plano.pendencias,representados:plano.representados,ignorados:plano.ignorados,ignorarExpirados:plano.ignorarExpirados,avisos:validacao.avisos};
  fs.writeFileSync(path.join(dir,'previa.json'),serializar(relatorio));
  // Existe somente quando há pendências: o workflow abre/atualiza a issue ou a fecha.
  const arquivoPendencias = path.join(dir,'pendencias.md');
  if (plano.pendencias.length) fs.writeFileSync(arquivoPendencias,textoPendencias(plano.pendencias,hoje));
  else fs.rmSync(arquivoPendencias,{force:true});
  const safe = s => String(s).replace(/[<>`]/g,'').replace(/\r?\n/g,' ');
  const md = '# Atualização do calendário\n\nConsulta: '+hoje+' (São Paulo). Fonte de eventos: '+(fonteEventos || 'nenhuma')+'. Revisar antes de mesclar.\n\n'+
    plano.alteracoes.map(a=>'- '+safe(JSON.stringify(a))).join('\n')+'\n\n## Pendências\n\n'+
    plano.pendencias.map(p=>'- '+safe(JSON.stringify(p))).join('\n')+'\n\n## Representados por partes (informativo)\n\n'+
    plano.representados.map(p=>'- '+safe(`${p.titulo} (${p.evento.inicio} → ${p.evento.fim}): ${p.motivo}`)).join('\n')+'\n\n## Ignorados\n\n'+
    plano.ignorados.map(p=>'- '+safe(`${p.titulo}${p.evento?.ref?' ['+p.evento.ref+']':''}${p.evento?.inicio?` (${p.evento.inicio} → ${p.evento.fim})`:''}: ${p.motivo}${p.ate?' (até '+p.ate+')':''}`)).join('\n')+
    plano.ignorarExpirados.map(r=>'\n- EXPIRADO em '+safe(r.ate)+': '+safe(r.fonte)+' ('+safe(r.motivo)+'). Remova ou renove em automacao/config.json.').join('')+'\n\n## Falhas nas fontes\n\n'+
    falhas.map(f=>'- '+safe(f.fonte+': '+f.erro)).join('\n')+'\n';
  fs.writeFileSync(path.join(dir,'relatorio.md'),md);
  const escritos = [];
  for (const [ano,dados] of Object.entries(plano.dados)) {
    if (JSON.stringify(anuais[ano]) === JSON.stringify(dados)) continue;
    let raw = serializar({[ano]:dados}).replace(/\{\n(?: +"[^\n]+\n)+ *\}/g,b=>{try{return JSON.stringify(JSON.parse(b));}catch{return b;}});
    const p = path.join(diretorio,`${ano}.json`);
    if (arquivos.get(p).includes('\r\n')) raw=raw.replace(/\n/g,'\r\n');
    escritos.push([p,raw]);
  }
  if (JSON.stringify(estado)!==JSON.stringify(plano.estado)) escritos.push([path.join(diretorio,'automacao/estado.json'),serializar(plano.estado)]);
  if (aplicar && escritos.length) {
    // Verifica também catálogo/configuração: nada pode mudar entre leitura e gravação.
    for (const [p,raw] of arquivos) if (digest(fs.readFileSync(p))!==digest(raw)) throw new Error('Arquivo alterado durante a consulta: '+p);
    const backup=fs.mkdtempSync(path.join(dir,'backup-'));
    for (const [p] of escritos) fs.writeFileSync(path.join(backup,path.basename(p)),arquivos.get(p));
    try {for (const [p,raw] of escritos) fs.writeFileSync(p,raw);}
    catch(e) {for (const [p] of escritos) fs.writeFileSync(p,arquivos.get(p)); throw e;}
  }
  return {...relatorio,arquivosPropostos:escritos.map(([p])=>path.relative(diretorio,p)),relatorio:path.join(dir,'relatorio.md')};
}

// Eventos vêm do ScrapedDuck ou, na falta dele, do HTML do Leek Duck. Sem nenhum dos dois a consulta
// não é confiável (erro), mesmo com o RSS disponível; a falha de só um deles é aviso.
export function avaliarFalhas(falhas, fonteEventos) {
  const linha = (tipo, titulo, f) => `::${tipo} title=${titulo}::${f.fonte}: ${String(f.erro).replace(/\r?\n/g,' ')}`;
  const eventos = f => f.fonte === FONTE || f.fonte === FONTE_SD, semEventos = !fonteEventos && falhas.some(eventos);
  return {codigo: semEventos ? 1 : 0, linhas: falhas.map(f => !eventos(f) ? linha('warning','Fonte complementar indisponível',f) :
    semEventos ? linha('error','Fonte de eventos indisponível',f) : linha('warning','Fonte de eventos indisponível; usando a outra fonte',f))};
}

async function main() {
  const options = {};
  for (let i=2;i<process.argv.length;i++) {
    const a=process.argv[i];
    if (a==='--aplicar') options.aplicar=true;
    else if (['--arquivo-html','--arquivo-json','--arquivo-rss','--hoje'].includes(a) && process.argv[i+1]) {
      const value=process.argv[++i];
      if(a==='--hoje') options.hoje=value;
      else options[{'--arquivo-html':'html','--arquivo-json':'json','--arquivo-rss':'feed'}[a]]=fs.readFileSync(value,'utf8');
    } else throw new Error('Uso: node Calendario/scripts/sincronizar-eventos.mjs [--aplicar] [--arquivo-json events.json] [--arquivo-html pagina.html] [--arquivo-rss feed.xml] [--hoje AAAA-MM-DD]');
  }
  const r=await executar(options);
  console.log(`Fonte de eventos: ${r.fontes.eventosFonte || 'nenhuma'}.\n${r.alteracoes.length} alterações propostas; ${r.pendencias.length} pendências; ${r.representados.length} representados por partes; ${r.ignorados.length} ignorados${r.ignorarExpirados.length?` (${r.ignorarExpirados.length} regra(s) de "ignorar" expirada(s))`:''}; ${r.falhas.length} fontes indisponíveis.\nRelatório: ${r.relatorio}\n${options.aplicar?'Propostas aplicadas na cópia local.':'Prévia: calendário preservado.'}`);
  const {codigo, linhas} = avaliarFalhas(r.falhas, r.fontes.eventosFonte);
  for (const linha of linhas) console.error(linha);
  if (codigo) process.exitCode = codigo;
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) main().catch(e=>{console.error(e.message);process.exitCode=1;});
