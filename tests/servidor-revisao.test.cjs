const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
async function preparar(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'sam-servidor-test-')),dir=path.join(root,'Calendario');fs.mkdirSync(path.join(dir,'automacao'),{recursive:true});
 for(const [nome,dados]of Object.entries({'2026.json':{2026:{events:[]}},'meta.json':{meta:{categorias:{events:{}}}},'raids.json':{},'automacao/config.json':{anosPermitidos:[2026]}}))fs.writeFileSync(path.join(dir,nome),JSON.stringify(dados));
 const {criarServidor}=await import('../Calendario/scripts/servidor-revisao.mjs'),s=criarServidor({root});await new Promise(r=>s.listen(0,'127.0.0.1',r));
 t.after(async()=>{s.closeAllConnections();await new Promise(r=>s.close(r));fs.rmSync(root,{recursive:true,force:true});});
 const origin=`http://127.0.0.1:${s.address().port}`,{token}=await(await fetch(origin+'/api/sessao')).json();return {origin,token,dir};
}
const decisao={versao:1,decisoes:[{decisao:'aprovar',acao:'adicionar',ano:2026,categoria:'events',evento:{titulo:'Novo',inicio:'2026-11-20T10:00:00',fim:'2026-11-20T20:00:00'}}]};
test('recupera identificador ausente e aponta índice da rejeição inválida',async t=>{
 const {origin,token}=await preparar(t);
 const enviar=decisoes=>fetch(origin+'/api/salvar',{method:'POST',headers:{Origin:origin,'X-Revisao-Token':token,'Content-Type':'application/json'},body:JSON.stringify({versao:1,decisoes})});
 const antiga={...decisao.decisoes[0],decisao:'ignorar'};
 assert.equal((await enviar([antiga])).status,200);
 const prefs=await(await fetch(origin+'/api/preferencias')).json();assert.equal(Object.values(prefs.decisoes)[0],'ignorar');
 const r=await enviar([antiga,{decisao:'ignorar',evento:{titulo:'Problema'}}]);assert.equal(r.status,400);
 const erro=await r.json();assert.equal(erro.indiceDecisao,1);assert.match(erro.erro,/Problema/);
});
test('salva rejeição sem alterar calendário e permite restaurar pendência',async t=>{
 const {origin,token,dir}=await preparar(t),arquivo=path.join(dir,'2026.json'),antes=fs.readFileSync(arquivo,'utf8');
 const enviar=decisao=>fetch(origin+'/api/salvar',{method:'POST',headers:{Origin:origin,'X-Revisao-Token':token,'Content-Type':'application/json'},body:JSON.stringify({versao:1,decisoes:[{decisao,chaveProposta:'evento-original',evento:{inicio:'invalido'}}]})});
 const r=await enviar('ignorar');assert.equal(r.status,200);assert.equal((await r.json()).rejeitados,1);
 assert.equal((await(await fetch(origin+'/api/preferencias')).json()).decisoes['evento-original'],'ignorar');
 assert.equal(fs.readFileSync(arquivo,'utf8'),antes);
 assert.equal((await enviar('pendente')).status,200);
 assert.equal((await(await fetch(origin+'/api/preferencias')).json()).decisoes['evento-original'],'pendente');
});
test('lista apenas imagens de Assets com caminhos codificados',async t=>{
 const {origin,dir}=await preparar(t),assets=path.join(dir,'..','Assets');
 fs.mkdirSync(path.join(assets,'icones'),{recursive:true});
 fs.writeFileSync(path.join(assets,'icones','passe go.png'),'imagem');
 fs.writeFileSync(path.join(assets,'privado.txt'),'nao listar');
 const r=await fetch(origin+'/api/imagens');assert.equal(r.status,200);
 assert.deepEqual((await r.json()).imagens,[{nome:'icones/passe go.png',img:'../Assets/icones/passe%20go.png'}]);
});
test('salvamento local autenticado valida e grava com backup',async t=>{const {origin,token,dir}=await preparar(t);const r=await fetch(origin+'/api/salvar',{method:'POST',headers:{Origin:origin,'X-Revisao-Token':token,'Content-Type':'application/json'},body:JSON.stringify(decisao)});assert.equal(r.status,200);const result=await r.json();assert(fs.existsSync(path.join(result.backup,'2026.json')));assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'2026.json')))[2026].events[0].titulo,'Novo');});
test('decodifica UTF-8 dividido entre pedaços do corpo',async t=>{
 const {origin,token,dir}=await preparar(t),http=require('node:http');
 const corpo=Buffer.from(JSON.stringify({versao:1,decisoes:[{...decisao.decisoes[0],evento:{...decisao.decisoes[0].evento,titulo:'Ação Pokémon'}}]}),'utf8');
 const corte=corpo.indexOf(Buffer.from('ç','utf8'))+1;
 const status=await new Promise((ok,falha)=>{const req=http.request(origin+'/api/salvar',{method:'POST',headers:{Origin:origin,'X-Revisao-Token':token,'Content-Type':'application/json'}},res=>{res.resume();ok(res.statusCode);});req.on('error',falha);req.write(corpo.subarray(0,corte));setTimeout(()=>req.end(corpo.subarray(corte)),50);});
 assert.equal(status,200);
 assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'2026.json'),'utf8'))[2026].events[0].titulo,'Ação Pokémon');
});
test('recusa barra invertida e segmentos .. codificados no caminho',async t=>{
 const {origin,dir}=await preparar(t),http=require('node:http'),port=new URL(origin).port;
 fs.writeFileSync(path.join(dir,'..','privado.html'),'privado');
 // fetch normaliza "..", então o caminho bruto é enviado com http.request.
 const get=caminho=>new Promise((ok,falha)=>http.get({host:'127.0.0.1',port,path:caminho,headers:{Host:`127.0.0.1:${port}`}},res=>{res.resume();ok(res.statusCode);}).on('error',falha));
 assert.equal(await get('/Calendario/2026.json'),200);
 for(const caminho of ['/Calendario/..%5C..%5CCalendario%5C2026.json','/admin/..%5Cprivado.html','/Assets/%2E%2E/Assets/a.png','/Calendario%5C2026.json'])assert.equal(await get(caminho),404,caminho);
});
test('recusa outra origem, token ausente, arquivos privados e eventos inválidos',async t=>{const {origin,token,dir}=await preparar(t);for(const headers of [{Origin:'https://outro.site','X-Revisao-Token':token},{Origin:origin}]){assert.equal((await fetch(origin+'/api/salvar',{method:'POST',headers,body:JSON.stringify(decisao)})).status,403);}assert.equal((await fetch(origin+'/.git/config')).status,404);const ruim=structuredClone(decisao);ruim.decisoes[0].evento.inicio='invalido';assert.equal((await fetch(origin+'/api/salvar',{method:'POST',headers:{Origin:origin,'X-Revisao-Token':token},body:JSON.stringify(ruim)})).status,400);assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'2026.json')))[2026].events,[]);});
