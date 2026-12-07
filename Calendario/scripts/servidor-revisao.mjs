import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {aplicarRevisao} from './aplicar-revisao.mjs';
import {chaveProposta} from '../../admin/preferencias-revisao.mjs';
const raiz=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');

export function criarServidor({root=raiz}={}) {
 const token=randomBytes(32).toString('hex');
 const arquivoPreferencias=path.join(root,'Calendario/importacoes/revisao/preferencias.json');
 const lerPreferencias=()=>fs.existsSync(arquivoPreferencias)?JSON.parse(fs.readFileSync(arquivoPreferencias,'utf8')):{};
 const responder=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 const servidor=http.createServer(async(req,res)=>{
  const host=`127.0.0.1:${servidor.address().port}`,origin=`http://${host}`;
  if(req.headers.host!==host){res.writeHead(403).end();return;}
  const url=new URL(req.url,origin);
  if(url.pathname==='/api/sessao'&&req.method==='GET'){responder(res,200,{token});return;}
  if(url.pathname==='/api/preferencias'&&req.method==='GET'){try{responder(res,200,{decisoes:lerPreferencias()});}catch{responder(res,500,{erro:'Não foi possível ler as preferências.'});}return;}
  if(url.pathname==='/api/imagens'&&req.method==='GET'){
   try{
    const arquivos=[],base=path.join(root,'Assets');
    const visitar=dir=>{for(const entry of fs.readdirSync(dir,{withFileTypes:true})){if(entry.isSymbolicLink())continue;const p=path.join(dir,entry.name);if(entry.isDirectory())visitar(p);else if(entry.isFile()&&/\.(png|jpe?g|webp|gif|svg)$/i.test(entry.name)){const nome=path.relative(base,p).split(path.sep).join('/');arquivos.push({nome,img:'../Assets/'+nome.split('/').map(encodeURIComponent).join('/')});}}};
    if(fs.existsSync(base)&&!fs.lstatSync(base).isSymbolicLink())visitar(base);
    responder(res,200,{imagens:arquivos.sort((a,b)=>a.nome.localeCompare(b.nome))});
   }catch{responder(res,500,{erro:'Não foi possível listar as imagens de Assets.'});}
   return;
  }
  if(url.pathname==='/api/salvar'&&req.method==='POST'){
   if(req.headers.origin!==origin||req.headers['x-revisao-token']!==token){responder(res,403,{erro:'Acesso permitido somente pela página local de revisão.'});return;}
   try{
    // Junta os bytes antes de decodificar: um caractere UTF-8 pode vir dividido entre dois pedaços.
    const partes=[];let total=0;for await(const chunk of req){total+=chunk.length;if(total>2*1024*1024)throw new Error('Revisão excede o limite de 2 MB');partes.push(chunk);}
    const revisao=JSON.parse(Buffer.concat(partes).toString('utf8'));
    if(revisao?.versao!==1||!Array.isArray(revisao.decisoes)||!revisao.decisoes.length)throw new Error('Nenhuma decisão para salvar.');
    const preferencias=new Map(Object.entries(lerPreferencias()));let rejeitados=0;
    for(const [indice,d] of revisao.decisoes.entries()){
     try{
     if(!d||typeof d!=='object')throw new Error('Proposta inválida.');
     if(!['aprovar','ignorar','pendente'].includes(d.decisao))throw new Error('Decisão inválida.');
     if(!d.chaveProposta&&d.propostaOriginal&&typeof d.propostaOriginal==='object')d.chaveProposta=chaveProposta(d.propostaOriginal);
     if(!d.chaveProposta&&d.categoria&&d.evento?.inicio&&d.evento?.fim&&(d.evento.titulo||d.evento.ref))d.chaveProposta=chaveProposta({categoria:d.categoria,evento:d.evento});
     if(d.chaveProposta!==undefined&&(typeof d.chaveProposta!=='string'||d.chaveProposta.length>20000))throw new Error('Identificador de proposta inválido.');
     if(d.decisao==='ignorar'&&!d.chaveProposta)throw new Error('Não foi possível identificar a proposta rejeitada. Recarregue a prévia atualizada e rejeite novamente.');
     if(d.chaveProposta)preferencias.set(d.chaveProposta,d.decisao==='ignorar'?'ignorar':'pendente');
     if(d.decisao==='ignorar')rejeitados++;
     }catch(e){e.indiceDecisao=indice;e.message=`Proposta ${indice+1} — ${d?.evento?.titulo||d?.evento?.ref||d?.propostaOriginal?.titulo||'sem título'}: ${e.message}`;throw e;}
    }
    // Persiste as preferências antes da validação do calendário: rejeitar não altera eventos.
    fs.mkdirSync(path.dirname(arquivoPreferencias),{recursive:true});
    const temp=arquivoPreferencias+'.tmp';fs.writeFileSync(temp,JSON.stringify(Object.fromEntries(preferencias),null,2));fs.renameSync(temp,arquivoPreferencias);
    const resultado=revisao.decisoes.some(d=>d.decisao==='aprovar')?aplicarRevisao(revisao,{diretorio:path.join(root,'Calendario'),aplicar:true}):{quantidade:0,backup:null,aplicado:false};
    resultado.rejeitados=rejeitados;
    responder(res,200,resultado);
   }catch(e){responder(res,400,{erro:e.message,indiceDecisao:e.indiceDecisao});}
   return;
  }
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  try{
   const nome=decodeURIComponent(url.pathname==='/'?'/admin/eventos.html':url.pathname);
   // %5C vira "\" no Windows e %2E%2E escapa da pasta: recusa antes de montar o caminho.
   if(/[\\\0]/.test(nome)||nome.split('/').some(parte=>parte==='..'||parte==='.'))throw new Error();
   // Somente os arquivos necessários à revisão; não expõe .git ou configurações privadas.
   if(!/^\/(?:admin\/[^/]+\.(?:html|css|js|mjs)|css\/calendario\.css|Assets\/.+\.(?:png|jpg|jpeg|webp|gif|svg)|Calendario\/(?:\d{4}\.json|meta\.json|raids\.json|automacao\/config\.json|importacoes\/diaria\/previa\.json))$/i.test(nome))throw new Error();
   const arquivo=path.resolve(root,'.'+nome),real=fs.realpathSync(arquivo),base=fs.realpathSync(root);
   if(!real.startsWith(base+path.sep))throw new Error();
   const tipos={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif'};
   res.writeHead(200,{'Content-Type':tipos[path.extname(real).toLowerCase()]||'application/octet-stream','Cache-Control':'no-store'});res.end(fs.readFileSync(real));
  }catch{res.writeHead(404).end();}
 });
 return servidor;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const servidor=criarServidor();servidor.on('error',e=>{console.error(e.message);process.exitCode=1;});
 servidor.listen(8890,'127.0.0.1',()=>console.log('Abra http://127.0.0.1:8890/admin/eventos.html\nSalvar grava somente os aprovados no projeto local, com backup. Ctrl+C encerra.'));
}
