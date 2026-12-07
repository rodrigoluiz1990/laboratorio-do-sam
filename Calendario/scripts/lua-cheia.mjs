// Lua cheia: mesmo cálculo de Calendario/lua-cheia.js (Meeus), confirmado pelo US Naval Observatory.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arquivo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../lua-cheia.js');
const luasCheiasDoMes = new Function(fs.readFileSync(arquivo, 'utf8') + '\nreturn luasCheiasDoMes;')();
export const USNO = ano => `https://aa.usno.navy.mil/api/moon/phases/year?year=${ano}`;
export const LINK_LUA = 'https://www.dittobase.com/pokemon-go/full-moon';
export const TOLERANCIA_MIN = 10;
const HORA = 3600000;
// inicio/fim seguem o formato atual: horário de São Paulo, truncado no minuto.
const local = d => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(p=>[p.type,p.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00`;
};
const instante = r => Date.parse(r.pico_utc || '') || Date.parse((r.inicio || '') + '-03:00');

// Registros do ano (pela data de São Paulo), independentes do fuso da máquina.
export function gerarLuasCheias(ano) {
  const picos = new Map();
  for (let m = -1; m <= 12; m++) for (const d of luasCheiasDoMes(ano + Math.floor(m / 12), (m + 12) % 12)) picos.set(d.getTime(), d);
  return [...picos.values()].sort((a,b)=>a-b).map(d => ({titulo:'Lua Cheia',inicio:local(d),fim:local(d),pico_utc:d.toISOString(),link:LINK_LUA})).filter(r => r.inicio.startsWith(ano + '-'));
}

// Resposta de /api/moon/phases/year: horários em UT, precisão de minutos.
export function luasUsno(texto) {
  const j = JSON.parse(texto);
  if (!Array.isArray(j?.phasedata)) throw new Error('USNO não retornou fases reconhecíveis');
  const luas = j.phasedata.filter(f => f.phase === 'Full Moon').map(f => {
    if (!/^\d\d:\d\d$/.test(f.time || '') || ![f.year,f.month,f.day].every(Number.isInteger)) throw new Error('USNO retornou data inválida');
    const [h, min] = f.time.split(':').map(Number);
    return Date.UTC(f.year, f.month - 1, f.day, h, min);
  });
  if (!luas.length) throw new Error('USNO não listou luas cheias');
  return luas;
}

// Anos UT que o USNO precisa cobrir (a lua de 31/12 à noite em São Paulo cai no ano UT seguinte).
export const anosUsno = anos => [...new Set(anos.flatMap(ano => gerarLuasCheias(ano).map(r => new Date(r.pico_utc).getUTCFullYear())))].sort();

// Função pura sobre `dados` (já clonado): usno = {anoUT: [instantes] | null quando indisponível}.
export function planejarLuas({dados, anos, usno, tolerancia = TOLERANCIA_MIN}) {
  const alteracoes = [], pendencias = [], tol = tolerancia * 60000;
  const pendencia = (evento, motivo) => pendencias.push({titulo:'Lua Cheia ' + evento.inicio.slice(0,16), evento, motivo});
  for (const ano of anos) {
    if (!dados[ano]) continue;
    const tinha = Array.isArray(dados[ano].lua_cheia), geradas = gerarLuasCheias(ano), rows = dados[ano].lua_cheia ||= [], usados = new Set();
    for (const g of geradas) {
      const t = Date.parse(g.pico_utc);
      const old = rows.filter(r => Math.abs(instante(r) - t) < 36 * HORA).sort((a,b) => Math.abs(instante(a) - t) - Math.abs(instante(b) - t))[0];
      if (old) {
        // Registro existente nunca é sobrescrito: só a divergência é relatada.
        usados.add(old);
        const oficiais = usno[new Date(instante(old)).getUTCFullYear()];
        if (Math.abs(instante(old) - t) > tol) pendencia(g, `Lua cheia existente (${old.pico_utc || old.inicio}) diverge do cálculo em mais de ${tolerancia} min. Não será sobrescrita.`);
        else if (oficiais && !oficiais.some(u => Math.abs(u - instante(old)) <= tol)) pendencia(old, `Lua cheia existente diverge do USNO em mais de ${tolerancia} min. Não será sobrescrita.`);
        continue;
      }
      const oficiais = usno[new Date(t).getUTCFullYear()];
      if (!oficiais) {pendencia(g, 'Lua cheia sem confirmação oficial: USNO indisponível.'); continue;}
      const conf = oficiais.find(u => Math.abs(u - t) <= tol);
      if (conf === undefined) {pendencia(g, `Lua cheia sem confirmação oficial: USNO diverge mais de ${tolerancia} min.`); continue;}
      const at = rows.findIndex(r => instante(r) > t);
      const novo = {...g};
      rows.splice(at < 0 ? rows.length : at, 0, novo); usados.add(novo);
      alteracoes.push({acao:'adicionar', ano, categoria:'lua_cheia', evento:g, confirmacao:'USNO ' + new Date(conf).toISOString().slice(0,16) + 'Z'});
    }
    for (const r of rows) if (!usados.has(r)) pendencias.push({titulo:'Lua Cheia ' + String(r.inicio).slice(0,16), evento:r, motivo:'Registro de lua cheia sem pico calculado correspondente.'});
    for (const u of Object.values(usno).flat()) {
      if (u && local(new Date(u)).startsWith(ano + '-') && !geradas.some(g => Math.abs(Date.parse(g.pico_utc) - u) <= tol)) pendencias.push({titulo:'Lua Cheia (USNO) ' + new Date(u).toISOString().slice(0,16) + 'Z', motivo:'USNO lista lua cheia sem pico calculado correspondente.'});
    }
    if (!tinha && !rows.length) delete dados[ano].lua_cheia;
  }
  return {alteracoes, pendencias};
}
