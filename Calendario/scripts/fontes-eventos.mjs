// Parser compartilhado pelo importador manual e pela rotina diaria.
import { dataHoraValida } from './validar-eventos.mjs';

export const FONTE = 'https://leekduck.com/events/';
const normalizar = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const meses = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const mesesPt = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

export function texto(value = '') {
  return value.replace(/<[^>]*>/g, '').replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (match, code) => {
    if (code.startsWith('#')) {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2),16) : +code.slice(1);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '}[code.toLowerCase()];
  }).replace(/\s+/g,' ').trim();
}

export function dataDaFonte(value, local) {
  if (local === 'true') {
    if (!dataHoraValida(value)) throw new Error('Data local ausente ou inválida');
    return value;
  }
  if (local !== 'false' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/.test(value || '') || !dataHoraValida(value.slice(0,19))) {
    throw new Error('Data sem horário/fuso explícito');
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('Fuso inválido');
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

export function classificar(tipo, titulo) {
  if (tipo === 'raid-hour') return ['raid_hour', titulo.replace(/(.+?) Raid Hour$/i,'Hora Lendária: $1')];
  if (/spotlight-hour/.test(tipo)) return ['spotlights', titulo.replace(/(.+?) Spotlight Hour$/i,'Hora do Holofote: $1')];
  // "December Community Day 2026": a recapitulação de dezembro é só "Dia da Comunidade"; o ano da fonte é descartado.
  if (tipo === 'community-day') return ['community_day', titulo.replace(/\s+\d{4}$/,'').replace(/^December Community Day$/i,'Dia da Comunidade').replace(/(.+?) Community Day Classic$/i,'Dia da Comunidade Clássico: $1').replace(/(.+?) Community Day$/i,'Dia da Comunidade: $1')];
  if (tipo === 'max-mondays') return ['max_monday', titulo.replace(/^(?:Dynamax )?(.+?) during Max Monday$/i,'Segundas Max: $1')];
  if (tipo === 'go-pass') return ['go_pass', titulo.replace(/^GO Pass:/,'Passe Go:').replace(new RegExp(meses.join('|'),'g'), m=>mesesPt[meses.indexOf(m)])];
  if (tipo === 'season') return ['season',titulo];
  if (tipo === 'raid-battles') {
    if (/^Shadow .+ in Shadow Raids$/i.test(titulo)) return ['raid_shadow',titulo.replace(/^Shadow (.+) in Shadow Raids$/i,'Raid Sombrosa: $1')];
    if (/^Mega .+ in Mega Raids$/i.test(titulo)) return ['raid_mega',titulo.replace(/^Mega (.+) in Mega Raids$/i,'Mega Raid: $1')];
    if (/ in (?:5-star|five-star) Raid Battles$/i.test(titulo)) return ['raid',titulo.replace(/(.+) in (?:5-star|five-star) Raid Battles$/i,'Raid: $1')];
    return [null,titulo];
  }
  if (tipo === 'max-battles') {
    if (/^Gigantamax /i.test(titulo)) return ['gigantamax',titulo.replace(/^Gigantamax /i,'Gigantamax: ').replace(/ Max Battle (?:Day|Weekend)$/i,'')];
    if (/^Dynamax /i.test(titulo)) return ['dynamax',titulo.replace(/^Dynamax /i,'Dynamax: ')];
    return [null,titulo];
  }
  if (tipo === 'event' || tipo === 'research') {
    if (/Research Day|Hatch Day|Catch Mastery|Limited Research/i.test(titulo)) return ['research',titulo.replace(/(.+) Research Day$/i,'Dia de Pesquisa: $1').replace(/(.+) Hatch Day$/i,'Dia de Chocar Ovos: $1')];
    // Raid Days podem ter Pokémon/formas não descritos no título: revisão manual.
    if (/Raid Day|Raid Weekend|Max Battle/i.test(titulo)) return [null,titulo];
    return ['events',titulo];
  }
  return [null,titulo];
}

export function extrairEventos(html) {
  const starts = [...html.matchAll(/<(?:span|div)\b[^>]*\bclass=["'][^"']*\bevent-header-item-wrapper\b[^"']*["'][^>]*>/gi)];
  if (!starts.length) throw new Error('A fonte não trouxe cartões de eventos reconhecíveis. Nenhum dado foi gravado no calendário.');
  const seen = new Set(), ocorrencias = new Set(), result = [];
  for (let i=0;i<starts.length;i++) {
    const match = starts[i], attrs = Object.fromEntries([...match[0].matchAll(/([\w-]+)\s*=\s*["']([^"']*)["']/g)].map(m=>[m[1],texto(m[2])]));
    const ocorrencia = attrs['data-event-occurrence-id'];
    if (ocorrencia && ocorrencias.has(ocorrencia)) continue;
    const body = html.slice(match.index + match[0].length, starts[i+1]?.index ?? html.length);
    const original = texto(body.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1]);
    const href = body.match(/<a\b[^>]*href=["']([^"']+)["']/i)?.[1];
    let item = {idFonte:ocorrencia || href,tituloFonte:original,tipoFonte:attrs['data-event-type'],fonte:FONTE};
    try {
      const url = new URL(texto(href),FONTE);
      if (url.origin !== new URL(FONTE).origin || !url.pathname.startsWith('/events/') || url.pathname === '/events/') throw new Error('Link de evento ausente ou inesperado');
      if (!original || /[<>]/.test(original)) throw new Error('Título ausente ou inválido');
      const inicio = dataDaFonte(attrs['data-event-start-date-check'],attrs['data-event-start-local-time']);
      const fim = dataDaFonte(attrs['data-event-end-date'],attrs['data-event-local-time']);
      if (fim < inicio) throw new Error('Término anterior ao início');
      const [categoria,titulo] = classificar(item.tipoFonte || '',original);
      item = {...item,categoria,evento:{titulo,inicio,fim,link:url.href}};
      const key = [url.href,inicio,fim].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      if (ocorrencia) ocorrencias.add(ocorrencia);
      if (!categoria) item.problema = 'Categoria não reconhecida com segurança; classifique manualmente na prévia.';
    } catch(e) { item.problema=e.message; }
    result.push(item);
  }
  return result;
}

// ScrapedDuck (github.com/bigfoott/ScrapedDuck): JSON gerado a partir do Leek Duck. Fonte principal; o HTML é a reserva.
export const FONTE_SD = 'https://raw.githubusercontent.com/bigfoott/ScrapedDuck/data/events.json';
// Link canônico de evento do Leek Duck (só https://leekduck.com/events/...); usado para casar as duas fontes.
export function linkEvento(valor) {
  const u = new URL(valor);
  if (u.protocol !== 'https:' || u.hostname !== 'leekduck.com' || u.port || u.username || u.password || !u.pathname.startsWith('/events/') || u.pathname === '/events/') throw new Error('Link de evento ausente ou inesperado');
  return u.origin + u.pathname.replace(/\/?$/,'/');
}
// Sem "Z"/fuso = horário local do evento (mantido); com fuso = convertido para São Paulo, como no HTML.
function dataSd(valor) {
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d{1,3})?(Z|[+-]\d\d:\d\d)?$/.exec(typeof valor === 'string' ? valor : '');
  if (!m) throw new Error('Data ausente ou inválida na fonte');
  return m[2] ? dataDaFonte(m[1] + m[2], 'false') : dataDaFonte(m[1], 'true');
}
const nomeSeguro = n => typeof n === 'string' && /^[\p{L}\p{N}][\p{L}\p{N} .'’()♀♂-]{0,59}$/u.test(n.trim());
// Nomes de extraData (Pokémon); qualquer nome fora do padrão invalida a lista inteira (mantém o título da fonte).
const nomesExtra = lista => Array.isArray(lista) && lista.length && lista.every(x => nomeSeguro(x?.name)) ? [...new Set(lista.map(x => x.name.trim()))] : null;
const juntar = n => n.length < 3 ? n.join(' and ') : n.slice(0,-1).join(', ') + ', and ' + n.at(-1);
const PREFIXOS_FONTE = /^(Raid|Hora Lendária|Mega Raid|Raid Sombrosa|Dynamax|Gigantamax|Hora do Holofote|Dia da Comunidade(?: Clássico)?):\s*/;

export function extrairScrapedDuck(json) {
  let lista;
  try {lista = JSON.parse(json);} catch {throw new Error('ScrapedDuck não retornou JSON válido');}
  if (!Array.isArray(lista) || !lista.length) throw new Error('ScrapedDuck: lista de eventos ausente');
  const result = [], seen = new Set();
  for (const [i, raw] of lista.entries()) {
    // Esquema mínimo de cada item; um item fora do padrão invalida a fonte inteira (o HTML assume).
    const valido = raw && typeof raw === 'object' && !Array.isArray(raw) && ['eventID','name','eventType','heading','link'].every(k => typeof raw[k] === 'string' && raw[k].length <= 300)
      && raw.eventID && raw.name && raw.eventType && ['start','end'].every(k => raw[k] === null || typeof raw[k] === 'string')
      && (raw.extraData == null || (typeof raw.extraData === 'object' && !Array.isArray(raw.extraData)));
    if (!valido) throw new Error(`ScrapedDuck: item ${i} fora do esquema esperado`);
    const original = texto(raw.name), x = raw.extraData || {};
    let item = {idFonte:raw.eventID,tituloFonte:original,tipoFonte:raw.eventType,fonte:FONTE_SD};
    try {
      const link = linkEvento(raw.link);
      item.link = link;
      if (!original || /[<>]/.test(original)) throw new Error('Título ausente ou inválido');
      const inicio = dataSd(raw.start), fim = dataSd(raw.end);
      if (fim < inicio) throw new Error('Término anterior ao início');
      let [categoria, titulo] = classificar(raw.eventType, original);
      const chefes = nomesExtra(x.raidbattles?.bosses);
      // Raid Battles fora dos padrões do título (ex.: "Pokémon Champions Celebration 5-star Raid Battles"): só com chefes listados.
      if (!categoria && raw.eventType === 'raid-battles' && chefes) {
        if (/\bShadow Raids?$/i.test(original)) [categoria, titulo] = ['raid_shadow','Raid Sombrosa: '];
        else if (/\bMega Raids?$/i.test(original)) [categoria, titulo] = ['raid_mega','Mega Raid: '];
        else if (/\b(?:5|five)-star Raid Battles$/i.test(original)) [categoria, titulo] = ['raid','Raid: '];
      }
      // extraData completa o título com os nomes listados pela fonte (chefes, Pokémon do Holofote, Dia da Comunidade de espécie única).
      const prefixo = titulo.match(PREFIXOS_FONTE)?.[0];
      const spot = nomesExtra(x.spotlight?.list) || (nomeSeguro(x.spotlight?.name) ? [x.spotlight.name.trim()] : null);
      const spawns = nomesExtra(x.communityday?.spawns);
      if (prefixo && PREFIXO_RAID[categoria] && chefes) titulo = prefixo + juntar(chefes);
      else if (prefixo && categoria === 'spotlights' && spot) titulo = prefixo + juntar(spot);
      else if (prefixo && categoria === 'community_day' && spawns?.length === 1 && new RegExp(`^${prefixo}(?:${meses.join('|')})$`).test(titulo)) titulo = prefixo + spawns[0];
      item = {...item,categoria,evento:{titulo,inicio,fim,link}};
      const key = [link,inicio,fim].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      if (!categoria) item.problema = 'Categoria não reconhecida com segurança; classifique manualmente na prévia.';
    } catch(e) { item.problema = e.message; }
    result.push(item);
  }
  return result;
}

// ScrapedDuck é a principal; o HTML do Leek Duck completa itens sem data e confere as datas do mesmo evento (link).
export function combinarFontes(sd, html) {
  if (!sd) return html || [];
  if (!html) return sd;
  const porLink = new Map();
  for (const h of html) if (h.evento) porLink.set(linkEvento(h.evento.link), [...(porLink.get(linkEvento(h.evento.link)) || []), h]);
  const usados = new Set(), result = [];
  for (const s of sd) {
    const pares = s.link ? porLink.get(s.link) || [] : [];
    pares.forEach(h => usados.add(h));
    if (!s.evento) {result.push(...(pares.length ? pares : [s])); continue;}
    if (pares.length && !pares.some(h => h.evento.inicio === s.evento.inicio && h.evento.fim === s.evento.fim)) {
      result.push({...s,problema:`Datas divergentes entre ScrapedDuck (${s.evento.inicio} → ${s.evento.fim}) e Leek Duck (${pares.map(h => h.evento.inicio + ' → ' + h.evento.fim).join('; ')}). Nada será aplicado.`});
      continue;
    }
    result.push(s);
  }
  // Eventos que só o HTML já mostra (ScrapedDuck ainda não atualizado) também entram.
  return result.concat(html.filter(h => h.evento && !usados.has(h)));
}

function tituloExistente(evento,categoria,catalogo) {
  return evento.titulo_alt || evento.titulo || catalogo[categoria === 'raid_hour' ? 'raid' : categoria]?.find(r=>r[evento.ref])?.[evento.ref]?.titulo || '';
}

// Formas da fonte (inglês) → grafias usadas nos títulos do catálogo de raids ('$' = nome do Pokémon).
// Incarnate/Altered também aceitam o nome sem forma (Raid Sombrosa: Tornadus).
const FORMAS = {origin:['$ (Origem)'],altered:['$ (Alterada)','$'],incarnate:['$ (Incarnado)','$'],therian:['$ (Therian)'],
  normal:['$ (Normal)'],attack:['$ (Ataque)'],defense:['$ (Defesa)'],speed:['$ (Velocidade)'],armored:['$ (Armadura)'],
  'crowned sword':['$ (Espada Coroada)'],'crowned shield':['$ (Escudo Coroado)'],crowned:['$ (Espada Coroada)','$ (Escudo Coroado)'],
  black:['$ Preto'],white:['$ Branco'],'dawn wings':['$ (Asas Alvorada)'],'dusk mane':['$ (Juba Crepúsculo)'],
  'douse drive':['$ (Hídrico)'],'shock drive':['$ (Elétrico)'],'burn drive':['$ (Incendiário)'],'chill drive':['$ (Criogênico)'],
  amped:['$ (Aguda)','$ (Amped)'],'low key':['$ (Grave)','$ (Low Key)'],'single strike':['$ (Estilo Decisivo)'],'rapid strike':['$ (Estilo Fluido)'],
  alolan:['$ de Alola'],galarian:['$ de Galar'],hisuian:['$ de Hisui'],paldean:['$ de Paldea']};
const PREFIXO_RAID = {raid:'Raid: ',raid_hour:'Raid: ',raid_mega:'Mega Raid: ',raid_mega_super:'Super Mega Raid: ',raid_shadow:'Raid Sombrosa: ',dynamax:'Dynamax: ',gigantamax:'Gigantamax: '};
// Divide "A, B, and C" / "A e B" sem quebrar o conteúdo entre parênteses.
const dividir = s => s.replace(/\([^)]*\)/g,m=>m.replace(/,/g,'\u0001').replace(/ and | e /g,m=>m.replace(/ /g,'\u0002'))).split(/,\s*(?:(?:and|e)\s+)?|\s+(?:and|e)\s+/i).map(p=>p.replace(/\u0001/g,',').replace(/\u0002/g,' ').trim()).filter(Boolean);
const semSufixo = f => f.trim().replace(/\s+(?:Formes?|Forms?|Style)$/i,'').toLowerCase();
// "Deoxys (Normal, Defense, Attack, and Speed Formes)" → Deoxys em cada forma; "Black Kyurem" ou "Kyurem (Black)" → variantes do catálogo.
function variantes(nome) {
  const lista = nome.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (lista) {
    const formas = dividir(lista[2]).map(semSufixo);
    if (formas.length > 1) return formas.map(f => FORMAS[f] ? FORMAS[f].map(t=>t.replace('$',lista[1])) : null);
    return [FORMAS[formas[0]] ? FORMAS[formas[0]].map(t=>t.replace('$',lista[1])) : [nome]];
  }
  const antes = Object.keys(FORMAS).sort((a,b)=>b.length-a.length).find(f => nome.toLowerCase().startsWith(f+' '));
  return [antes ? FORMAS[antes].map(t=>t.replace('$',nome.slice(antes.length+1))) : [nome]];
}

export function padronizarRaids(item, catalogo) {
  const c=item.categoria, e=item.evento;
  if (!e || e.ref || !PREFIXO_RAID[c]) return [item];
  const categoria=c==='raid_hour'?'raid':c;
  const chave=t=>normalizar(t.replace(/^Hora Lendária:/i,'Raid:').replace(/\(Origin Forme\)|Giratina Origem/gi,m=>m==='Giratina Origem'?'Giratina (Origem)':'(Origem)').replace(/\s*\((?:Incarnate Forme|Forma Encarnada)\)/gi,''));
  const entradas=(catalogo[categoria]||[]).flatMap(r=>Object.entries(r));
  const titulo=(e.titulo||'').replace(/ Max Battle (?:Day|Weekend)$/i,'');
  const m=titulo.match(/^(?:Raid|Hora Lendária|Mega Raid|Super Mega Raid|Raid Sombrosa|Dynamax|Gigantamax|Dia de Batalhas (?:Dinamax|Gigamax)):\s*(.+)$/i);
  // Cada nome precisa apontar para exatamente uma ref; qualquer dúvida mantém o item original (pendência).
  let grupos=[[titulo]];
  // "Tornadus, Thundurus, and Landorus (Therian Formes)": forma única no plural vale para todos os nomes.
  const distribuir=nomes=>{const f=nomes.at(-1).match(/\s*\(([^(),]+ (?:Formes|Forms))\)$/);return f&&nomes.length>1&&nomes.slice(0,-1).every(n=>!/[()]/.test(n))?nomes.map((n,i)=>(i<nomes.length-1?n:n.slice(0,-f[0].length))+` (${f[1]})`):nomes;};
  if (m) grupos=distribuir(dividir(m[1])).flatMap(nome=>variantes(nome.replace(/^(?:Mega|Shadow|Dynamax|Gigantamax)\s+/i,''))).map(v=>v&&v.map(t=>PREFIXO_RAID[c]+t));
  const encontrados=grupos.map(g=>!g?[]:[...new Map(g.flatMap(t=>entradas.filter(([,v])=>chave(v.titulo)===chave(t)))).entries()]);
  if(!encontrados.length||encontrados.some(r=>r.length!==1)||new Set(encontrados.map(r=>r[0][0])).size!==encontrados.length)return [item];
  return encontrados.map(([ [ref,valor] ])=>({...item,fonte:e.link||item.fonte,evento:{ref,inicio:e.inicio,fim:e.fim,...(c==='raid_hour'?{titulo_alt:valor.titulo.replace(/^Raid:/,'Hora Lendária:')}:{})}}));
}

export function comparar(item, dados, catalogo = {}) {
  if (!item.evento) return {status:'invalido',motivo:item.problema};
  if (!item.categoria) return {status:'revisar',motivo:item.problema};
  const e = item.evento;
  const identidade = normalizar(tituloExistente(e,item.categoria,catalogo));
  let conflito, sobreposicao;
  for (const [categoria,lista] of Object.entries(dados)) {
    if (!Array.isArray(lista)) continue;
    for (const old of lista) {
      const sameLink = !!e.link && old.link?.replace(/\/$/,'') === e.link.replace(/\/$/,'');
      const sameName = identidade && identidade === normalizar(tituloExistente(old,categoria,catalogo));
      const overlap = old.inicio?.slice(0,10) <= e.fim.slice(0,10) && old.fim?.slice(0,10) >= e.inicio.slice(0,10);
      if ((sameLink || sameName) && overlap) {
        const resultado = {status:old.inicio === e.inicio && old.fim === e.fim && categoria === item.categoria ? 'existente' : 'revisar',motivo:'Evento já representado: '+tituloExistente(old,categoria,catalogo)+' ('+old.inicio+' → '+old.fim+'). Não será sobrescrito.'};
        if (resultado.status === 'existente') return resultado;
        conflito ||= resultado;
      }
      if (categoria === item.categoria && overlap && !(e.ref && old.ref && e.ref!==old.ref)) {
        sobreposicao ||= {status:'revisar',motivo:'Há outro evento da categoria no mesmo período: '+tituloExistente(old,categoria,catalogo)+'. Confira nomes traduzidos e possíveis duplicações.'};
      }
    }
  }
  return conflito || sobreposicao || {status:'novo',motivo:'Sem coincidência identificada. Confira nome, categoria e horários antes de aprovar.'};
}

export function montarPrevia(itens, ano, mes, dados, catalogo) {
  const inicio = `${ano}-${String(mes).padStart(2,'0')}-01T00:00:00`;
  const fim = `${ano}-${String(mes).padStart(2,'0')}-${new Date(Date.UTC(ano,mes,0)).getUTCDate()}T23:59:59`;
  const candidatos = itens.flatMap(i=>padronizarRaids(i,catalogo||{})).filter(i=>!i.evento || i.evento.inicio <= fim && i.evento.fim >= inicio);
  return {versao:1,fonte:FONTE,geradoEm:new Date().toISOString(),ano,mes,itens:candidatos.map((item,index)=>({id:index+1,aprovado:false,...item,...comparar(item,dados,catalogo)}))};
}

