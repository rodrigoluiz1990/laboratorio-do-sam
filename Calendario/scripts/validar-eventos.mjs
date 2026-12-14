import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const objeto = valor => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const texto = valor => typeof valor === 'string' && valor.trim().length > 0;
// Os valores entram em atributos HTML entre aspas duplas no calendário.
// Apóstrofos continuam aceitos em links: são válidos em URLs e existem em registros históricos.
const proibidoLink = /["<>`\\\s]/, proibidoImagem = /["'<>`\\\s]/;
export const CATEGORIAS_RAID = new Set(['raid', 'raid_hour', 'raid_mega', 'raid_mega_super', 'raid_shadow', 'dynamax', 'gigantamax']);
export const linkPokebattler = link => typeof link === 'string' && link.startsWith('https://www.pokebattler.com/') && linkSeguro(link);

export function linkSeguro(link) {
  if (typeof link !== 'string' || proibidoLink.test(link)) return false;
  try { return ['http:', 'https:'].includes(new URL(link).protocol); } catch { return false; }
}

export function imagemSegura(img) {
  if (typeof img !== 'string' || proibidoImagem.test(img)) return false;
  if (/^(?:\.\.\/)?Assets\/[^?#]+$/.test(img)) return !img.split('/').slice(img.startsWith('../') ? 1 : 0).some(parte => parte === '..' || parte === '.' || parte === '');
  try { return new URL(img).protocol === 'https:'; } catch { return false; }
}

// Datas locais do calendário. Não permite a normalização silenciosa de 31/02.
export function dataHoraValida(valor) {
  if (typeof valor !== 'string') return false;
  const partes = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(valor);
  if (!partes) return false;
  const [ano, mes, dia, hora, minuto, segundo] = partes.slice(1).map(Number);
  if (ano < 1000 || mes < 1 || mes > 12 || dia < 1 || hora > 24 || minuto > 59 || segundo > 59) return false;
  if (hora === 24 && (minuto !== 0 || segundo !== 0)) return false;
  return dia <= new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

export function validarCalendario(diretorio) {
  const resultado = { anos: 0, registros: 0, modelos: 0, erros: [], avisos: [] };
  function registrar(tipo, arquivo, campo, mensagem) {
    resultado[tipo].push({ arquivo, campo, mensagem });
  }
  function ler(arquivo) {
    try {
      return JSON.parse(readFileSync(path.join(diretorio, arquivo), 'utf8').replace(/^\uFEFF/, ''));
    } catch (erro) {
      registrar('erros', arquivo, '$', `Não foi possível ler o JSON: ${erro.message}`);
      return null;
    }
  }
  function validarLink(link, arquivo, campo, tipo = 'erros') {
    if (link === undefined || link === '') return;
    try {
      if (typeof link !== 'string' || !linkSeguro(link)) throw new Error();
    } catch {
      registrar(tipo, arquivo, campo, 'O link deve ser uma URL HTTP ou HTTPS válida, sem aspas, espaços ou < >.');
    }
  }
  function validarImagem(img, arquivo, campo, tipo = 'erros') {
    if (img === undefined || img === '') return;
    if (!imagemSegura(img)) registrar(tipo, arquivo, campo, 'A imagem deve ser um caminho em ../Assets/ ou uma URL HTTPS, sem aspas, espaços ou < >.');
  }

  const indice = ler('anos.json');
  const meta = ler('meta.json');
  const raids = ler('raids.json');
  const categorias = new Set(['season', 'go_pass']);
  if (!objeto(meta?.meta?.categorias)) {
    registrar('erros', 'meta.json', '$.meta.categorias', 'Informe o objeto de categorias.');
  } else {
    Object.keys(meta.meta.categorias).forEach(categoria => categorias.add(categoria));
  }

  const catalogo = new Map();
  if (!objeto(raids)) {
    registrar('erros', 'raids.json', '$', 'O catálogo deve ser um objeto de categorias.');
  } else {
    for (const [categoria, lista] of Object.entries(raids)) {
      const referencias = new Map();
      catalogo.set(categoria, referencias);
      if (!Array.isArray(lista)) {
        registrar('erros', 'raids.json', `$.${categoria}`, 'A categoria deve ser uma lista.');
        continue;
      }
      lista.forEach((item, i) => {
        const campo = `$.${categoria}[${i}]`;
        if (!objeto(item) || Object.keys(item).length !== 1) {
          registrar('erros', 'raids.json', campo, 'Cada item deve conter exatamente uma referência.');
          return;
        }
        const [ref, dados] = Object.entries(item)[0];
        if (referencias.has(ref)) registrar('erros', 'raids.json', campo, `Referência duplicada: ${ref}.`);
        referencias.set(ref, dados);
        if (!texto(ref) || !objeto(dados) || !texto(dados.titulo)) {
          registrar('erros', 'raids.json', campo, 'A referência precisa de um nome e de um título válido.');
        }
        validarLink(dados?.link, 'raids.json', `${campo}.${ref}.link`);
        // Regra do dono: o link do catálogo de raids aponta sempre para o Pokebattler (montagem de times).
        if (objeto(dados) && !linkPokebattler(dados.link)) {
          registrar('erros', 'raids.json', `${campo}.${ref}.link`, 'O link da raid deve apontar para o Pokebattler (https://www.pokebattler.com/…).');
        }
        validarImagem(dados?.img, 'raids.json', `${campo}.${ref}.img`);
      });
    }
  }

  if (!Array.isArray(indice?.anos)) {
    registrar('erros', 'anos.json', '$.anos', 'Informe uma lista de anos.');
    return resultado;
  }
  if (!indice.anos.length) registrar('erros', 'anos.json', '$.anos', 'A lista de anos está vazia.');
  const vistos = new Set();
  // Mesmo registro em dois arquivos anuais: o calendário já carrega o ano anterior, então a cópia duplica o evento na tela.
  const repetidos = new Map();
  const nome = valor => String(valor || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const ano of indice.anos) {
    if (!Number.isInteger(ano) || ano < 1000 || ano > 9999) {
      registrar('erros', 'anos.json', '$.anos', `Ano inválido: ${JSON.stringify(ano)}.`);
      continue;
    }
    if (vistos.has(ano)) {
      registrar('erros', 'anos.json', '$.anos', `Ano repetido: ${ano}.`);
      continue;
    }
    vistos.add(ano);
    const arquivo = `${ano}.json`;
    const dados = ler(arquivo);
    if (!objeto(dados) || !objeto(dados[ano]) || Object.keys(dados).length !== 1) {
      registrar('erros', arquivo, '$', `O arquivo deve conter apenas o objeto "${ano}".`);
      continue;
    }
    resultado.anos++;
    for (const [categoria, lista] of Object.entries(dados[ano])) {
      const campoCategoria = `$.${ano}.${categoria}`;
      if (!categorias.has(categoria)) registrar('erros', arquivo, campoCategoria, 'Categoria não reconhecida em meta.json.');
      if (!Array.isArray(lista)) {
        registrar('erros', arquivo, campoCategoria, 'A categoria deve ser uma lista.');
        continue;
      }
      lista.forEach((evento, i) => {
        resultado.registros++;
        const campo = `${campoCategoria}[${i}]`;
        if (!objeto(evento)) {
          registrar('erros', arquivo, campo, 'O evento deve ser um objeto.');
          return;
        }
        if (evento.modelo !== undefined && typeof evento.modelo !== 'boolean') {
          registrar('erros', arquivo, `${campo}.modelo`, 'Use true ou false para a marcação de modelo.');
        }
        const tipo = evento.modelo === true ? 'avisos' : 'erros';
        const inicioAvisos = resultado.avisos.length;
        if (evento.modelo === true) {
          resultado.modelos++;
        }
        let referencia;
        if (evento.ref !== undefined) {
          // Hora Lendária aceita refs das reides comuns e também de Megas e Sombrosas
          const bases = categoria === 'raid_hour' ? ['raid', 'raid_mega', 'raid_mega_super', 'raid_shadow'] : [categoria];
          const categoriaRef = bases.join('/');
          referencia = bases.map(base => catalogo.get(base)?.get(evento.ref)).find(Boolean);
          if (!texto(evento.ref) || !referencia) registrar(tipo, arquivo, `${campo}.ref`, `Referência não encontrada em ${categoriaRef}: ${JSON.stringify(evento.ref)}.`);
        }
        if (![evento.titulo_alt, evento.titulo, referencia?.titulo].some(texto)) {
          registrar(tipo, arquivo, `${campo}.titulo`, 'Informe um título ou uma referência com título.');
        }
        for (const chave of ['titulo', 'titulo_alt']) {
          if (evento[chave] !== undefined && typeof evento[chave] !== 'string') registrar(tipo, arquivo, `${campo}.${chave}`, 'O título deve ser texto.');
        }
        const inicioValido = dataHoraValida(evento.inicio);
        const fimValido = dataHoraValida(evento.fim);
        if (!inicioValido) registrar(tipo, arquivo, `${campo}.inicio`, 'Data inválida. Use AAAA-MM-DDTHH:mm:ss com dia e horário existentes.');
        if (!fimValido) registrar(tipo, arquivo, `${campo}.fim`, 'Data inválida. Use AAAA-MM-DDTHH:mm:ss com dia e horário existentes.');
        if (inicioValido && fimValido) {
          const inicio = Date.parse(`${evento.inicio}Z`);
          const fim = Date.parse(`${evento.fim}Z`);
          if (fim < inicio) registrar(tipo, arquivo, `${campo}.fim`, 'O término é anterior ao início.');
          if (fim < Date.UTC(ano, 0, 1) || inicio >= Date.UTC(ano + 1, 0, 1)) {
            registrar(tipo, arquivo, campo, `O intervalo do evento não alcança o ano ${ano}.`);
          }
        }
        if (evento.modelo !== true && (evento.ref || evento.titulo)) {
          const chave = JSON.stringify([categoria, evento.ref || nome(evento.titulo), evento.inicio, evento.fim]);
          const outro = repetidos.get(chave);
          if (outro !== undefined && outro !== ano) registrar('avisos', arquivo, campo, `Evento repetido também em ${outro}.json. Mantenha-o só no arquivo do ano em que começa (o calendário carrega o ano anterior).`);
          else repetidos.set(chave, ano);
        }
        // Registro com ref em categoria de raid usa o link do catálogo (Pokebattler); um link próprio seria ignorado.
        if (CATEGORIAS_RAID.has(categoria) && evento.ref !== undefined && evento.link !== undefined) {
          registrar(tipo, arquivo, `${campo}.link`, 'Registro de raid com "ref" não deve ter "link": o link vem de raids.json (Pokebattler).');
        }
        validarLink(evento.link, arquivo, `${campo}.link`, tipo);
        validarImagem(evento.img, arquivo, `${campo}.img`, tipo);
        // Aviso, não erro: há registros futuros aguardando o nome completo da fonte.
        for (const chave of ['titulo', 'titulo_alt']) {
          if (typeof evento[chave] === 'string' && /:\s*$/.test(evento[chave])) registrar('avisos', arquivo, `${campo}.${chave}`, 'Título incompleto: termina com ":".');
        }
        if (evento.modelo === true) {
          const pendencias = resultado.avisos.splice(inicioAvisos);
          const detalhes = pendencias.map(item => `${item.campo}: ${item.mensagem}`).join(' ');
          registrar('avisos', arquivo, campo, `Modelo preservado.${detalhes ? ` ${detalhes}` : ' Remova "modelo": true quando confirmado.'}`);
        }
      });
    }
  }
  return resultado;
}

const executadoDiretamente = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDiretamente) {
  const diretorio = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const resultado = validarCalendario(diretorio);
  for (const [tipo, rotulo] of [['erros', 'ERRO'], ['avisos', 'AVISO']]) {
    for (const item of resultado[tipo]) console.log(`${rotulo} ${item.arquivo} ${item.campo}: ${item.mensagem}`);
  }
  console.log(`\n${resultado.anos} anos; ${resultado.registros} registros; ${resultado.modelos} modelos; ${resultado.erros.length} erros; ${resultado.avisos.length} avisos.`);
  process.exitCode = resultado.erros.length ? 1 : 0;
}
