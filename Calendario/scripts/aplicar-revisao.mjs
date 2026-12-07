import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as igual} from 'node:util';
import {validarProposta} from './sincronizar-eventos.mjs';
import {linkSeguro,imagemSegura} from './validar-eventos.mjs';
import {anoDoEvento,anosDaRevisao,normalizarUrl} from '../../admin/ano-evento.mjs';
const raiz=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const semBom=raw=>raw.replace(/^\uFEFF/,'');
const ler=p=>JSON.parse(semBom(fs.readFileSync(p,'utf8')));
const nomeNormalizado=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');

export function aplicarRevisao(revisao,{diretorio=raiz,aplicar=false,hoje}={}) {
 if(revisao?.versao!==1||!Array.isArray(revisao.decisoes))throw new Error('Arquivo de decisões inválido');
 const config=ler(path.join(diretorio,'automacao/config.json'));
 config.anosPermitidos=anosDaRevisao(config,hoje).filter(ano=>fs.existsSync(path.join(diretorio,`${ano}.json`)));
 const originais=new Map(), dados={}, eventos=[];
 // Anos vizinhos existentes entram só na checagem de duplicação (eventos que viram o ano ficam no arquivo do ano de início).
 const vizinhos=config.anosPermitidos.length?[Math.min(...config.anosPermitidos)-1,Math.max(...config.anosPermitidos)+1].filter(ano=>fs.existsSync(path.join(diretorio,`${ano}.json`))):[];
 for(const ano of [...config.anosPermitidos,...vizinhos]){const p=path.join(diretorio,`${ano}.json`),raw=fs.readFileSync(p,'utf8');originais.set(p,raw);dados[ano]=JSON.parse(semBom(raw))[ano];}
 const anteriores=structuredClone(dados),categorias=new Set(['season','go_pass',...Object.keys(ler(path.join(diretorio,'meta.json')).meta.categorias)]);
 const usados=new Set();let quantidade=0;
 for(const [numero,original] of revisao.decisoes.entries()){
  const d={...original};
  if(d.decisao!=='aprovar')continue;
  try{
  if(!config.anosPermitidos.includes(d.ano)||!categorias.has(d.categoria)||!['adicionar','substituir','remover'].includes(d.acao))throw new Error('Ano, categoria ou operação inválida');
  if(d.acao!=='remover'){d.ano=anoDoEvento(d.evento,d.ano);if(!config.anosPermitidos.includes(d.ano))throw new Error(`O evento pertence a ${d.ano}. Habilite esse ano em anosRevisao e disponibilize Calendario/${d.ano}.json antes de salvar.`);}
  let oldRows,index;
  if(d.acao!=='adicionar'){
   if(!d.alvo||!config.anosPermitidos.includes(d.alvo.ano)||!categorias.has(d.alvo.categoria))throw new Error('Selecione um alvo de um ano habilitado');
   const key=JSON.stringify(d.alvo);
   if(usados.has(key))throw new Error('Duas decisões para o mesmo registro');usados.add(key);
   oldRows=dados[d.alvo.ano][d.alvo.categoria]||[];
   const matches=oldRows.map((e,i)=>igual(e,d.alvo.evento)?i:-1).filter(i=>i>=0);
   if(matches.length!==1)throw new Error('Registro alterado ou ambíguo. Recarregue a revisão.');index=matches[0];
  }
  if(d.acao!=='remover'){
   if(!d.evento||typeof d.evento!=='object'||Array.isArray(d.evento))throw new Error('Evento inválido');
   const e=d.evento={...d.evento};
   for(const k of ['link','img'])if(e[k])e[k]=normalizarUrl(e[k]);
   eventos[numero]=e;
   const permitidos=new Set(['titulo','titulo_alt','ref','inicio','fim','link','img','modelo','pico_utc']);
   if(Object.keys(e).some(k=>!permitidos.has(k))||['titulo','titulo_alt','ref'].some(k=>e[k]!==undefined&&(typeof e[k]!=='string'||/[<>]/.test(e[k]))))throw new Error('Campo inválido no evento');
   if(e.ref&&e.titulo)throw new Error('Use referência ou título, não os dois');
   if(e.link!==undefined&&e.link!==''&&!linkSeguro(e.link))throw new Error('Link inválido: use uma URL HTTP ou HTTPS, sem aspas, espaços ou < >.');
   if(e.img!==undefined&&e.img!==''&&!imagemSegura(e.img))throw new Error('Imagem inválida: use um caminho em ../Assets/ ou uma URL HTTPS, sem aspas, espaços ou < >.');
   if(e.pico_utc!==undefined&&!(typeof e.pico_utc==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(e.pico_utc)&&Number.isFinite(Date.parse(e.pico_utc))&&new Date(e.pico_utc).toISOString().slice(0,19)===e.pico_utc.slice(0,19)))throw new Error('pico_utc inválido: use AAAA-MM-DDTHH:mm:ss.sssZ (UTC).');
   // Ignora apenas o próprio alvo; não permite repetir o mesmo evento em outro cartão,
   // nem o mesmo nome/referência com intervalo sobreposto, inclusive em outro arquivo anual carregado.
   for(const [anoConflito,cats]of Object.entries(dados))for(const [cat,rows]of Object.entries(cats))for(const [i,old]of rows.entries()){
    if(rows===oldRows&&i===index)continue;
    // Cópia idêntica do registro substituído em outro arquivo (legado) não bloqueia a substituição.
    if(d.acao==='substituir'&&Number(anoConflito)!==d.alvo.ano&&igual(old,d.alvo.evento))continue;
    const mesmo=(e.ref&&e.ref===old.ref)||(!e.ref&&!old.ref&&!!nomeNormalizado(e.titulo)&&nomeNormalizado(e.titulo)===nomeNormalizado(old.titulo));
    const identico=old.inicio===e.inicio&&old.fim===e.fim,sobreposto=identico||(old.inicio<e.fim&&e.inicio<old.fim);
    if(cat===d.categoria&&mesmo&&sobreposto){
     const data=valor=>String(valor).replace(/^(\d{4})-(\d{2})-(\d{2})T/,'$3/$2/$1 ');
     const existente=(anteriores[anoConflito][cat]||[]).some(registro=>igual(registro,old));
     throw new Error([
      identico?`Evento duplicado na proposta ${numero+1}: "${e.titulo_alt||e.titulo||e.ref}".`:`Evento com o mesmo nome e período sobreposto na proposta ${numero+1}: "${e.titulo_alt||e.titulo||e.ref}" (${data(e.inicio)} a ${data(e.fim)}).`,
      `Operação: ${d.acao==='adicionar'?'Adicionar':'Substituir'}. Arquivo: Calendario/${d.ano}.json. Categoria: ${cat}.`,
      `Conflito com: "${old.titulo_alt||old.titulo||old.ref}"${old.ref?` (ref: ${old.ref})`:''}${Number(anoConflito)!==d.ano?`, em Calendario/${anoConflito}.json`:''}.`,
      `Início: ${data(old.inicio)}. Fim: ${data(old.fim)}.`,
      existente?'Esse registro já existe no calendário local.':'Esse registro foi incluído ou alterado por outra proposta aprovada neste salvamento.',
      existente?(d.acao==='adicionar'?'Para atualizar esse evento, escolha "Substituir registro existente" e selecione-o em "Registro atual". Se não houver mudança necessária, rejeite a sugestão.':'Confira o registro selecionado: a alteração coincide com outro evento existente. Selecione o evento correto ou rejeite a sugestão duplicada.'):'Revise as propostas aprovadas e mantenha somente uma alteração para esse evento.',
      'Nenhuma alteração deste salvamento foi gravada.'
     ].join('\n'));
    }
   }
  }
  if(oldRows)oldRows.splice(index,1);
  if(d.acao!=='remover'){
   const rows=dados[d.ano][d.categoria]||=[];
   const at=rows.findIndex(e=>e.inicio<d.evento.inicio);
   rows.splice(at<0?rows.length:at,0,structuredClone(d.evento));
  }
  quantidade++;
  }catch(erro){erro.indiceDecisao=numero;throw erro;}
 }
 if(!quantidade)throw new Error('Nenhuma decisão aprovada');
 try{validarProposta(diretorio,dados);}catch(erro){
  for(const falha of erro.errosValidacao||[]){
   const caminho=falha.campo.match(/^\$\.(\d{4})\.([\w]+)\[(\d+)\]/);
   if(!caminho)continue;
   const [,ano,categoria,posicao]=caminho,evento=dados[ano]?.[categoria]?.[Number(posicao)];
   const indice=revisao.decisoes.findIndex((d,i)=>d.decisao==='aprovar'&&d.acao!=='remover'&&d.categoria===categoria&&anoDoEvento(d.evento,d.ano)===Number(ano)&&igual(eventos[i]??d.evento,evento));
   if(indice>=0){erro.indiceDecisao=indice;erro.message=`Proposta ${indice+1} — ${evento.titulo||evento.ref}: ${falha.mensagem}\nArquivo: ${ano}.json. Categoria: ${categoria}. Campo: ${falha.campo}.\nNenhuma alteração no calendário foi gravada.`;break;}
  }
  throw erro;
 }
 const alterados=Object.keys(dados).filter(ano=>!igual(dados[ano],anteriores[ano]));
 let backup=null;
 if(aplicar&&alterados.length){
  for(const [p,raw]of originais)if(fs.readFileSync(p,'utf8')!==raw)throw new Error('Calendário mudou durante a aplicação');
  const dir=path.join(diretorio,'importacoes','revisao');fs.mkdirSync(dir,{recursive:true});backup=fs.mkdtempSync(path.join(dir,'backup-'));
  for(const ano of alterados)fs.writeFileSync(path.join(backup,`${ano}.json`),originais.get(path.join(diretorio,`${ano}.json`)));
  fs.writeFileSync(path.join(backup,'decisoes.json'),JSON.stringify(revisao,null,2)+'\n');
  try{for(const ano of alterados){const p=path.join(diretorio,`${ano}.json`);let raw=(JSON.stringify({[ano]:dados[ano]},null,2)+'\n').replace(/\{\n(?: +"[^\n]+\n)+ *\}/g,b=>{try{return JSON.stringify(JSON.parse(b));}catch{return b;}});if(originais.get(p).includes('\r\n'))raw=raw.replace(/\n/g,'\r\n');fs.writeFileSync(p,raw);}}
  catch(e){for(const ano of alterados){const p=path.join(diretorio,`${ano}.json`);fs.writeFileSync(p,originais.get(p));}throw e;}
 }
 return {quantidade,anos:alterados,aplicado:aplicar,backup};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const args=process.argv.slice(2);if(!args[0]||args.slice(1).some(a=>a!=='--aplicar'))throw new Error('Uso: node Calendario/scripts/aplicar-revisao.mjs "decisoes-calendario.json" [--aplicar]');const r=aplicarRevisao(ler(path.resolve(args[0])),{aplicar:args.includes('--aplicar')});console.log(JSON.stringify(r,null,2));console.log(r.aplicado?'Decisões aplicadas localmente.':'Validação concluída. Nenhum arquivo do calendário alterado.');}
 catch(e){console.error(e.message);process.exitCode=1;}
}
