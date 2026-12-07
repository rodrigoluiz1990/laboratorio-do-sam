const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const mod=import('../Calendario/scripts/aplicar-revisao.mjs');
const e={titulo:'Evento',inicio:'2026-11-16T10:00:00',fim:'2026-11-16T20:00:00',link:'https://example.com'};
function preparar(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sam-revisao-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));fs.mkdirSync(path.join(dir,'automacao'));for(const [p,v]of Object.entries({'automacao/config.json':{anosPermitidos:[2026]},'2026.json':{2026:{events:[e]}},'raids.json':{},'meta.json':{meta:{categorias:{events:{}}}}}))fs.writeFileSync(path.join(dir,p),JSON.stringify(v));return dir;}
const decisao=()=>({decisao:'aprovar',acao:'substituir',ano:2026,categoria:'events',alvo:{ano:2026,categoria:'events',evento:e},evento:{...e,titulo:'Ajustado'}});
test('erro da validação final indica a proposta mesmo após reordenar eventos',async t=>{
 const dir=preparar(t),{aplicarRevisao}=await mod,d=decisao();d.evento.inicio='2026-02-30T10:00:00';
 assert.throws(()=>aplicarRevisao({versao:1,decisoes:[{decisao:'pendente'},d]},{diretorio:dir}),erro=>{assert.equal(erro.indiceDecisao,1);assert.match(erro.message,/Ajustado/);return true;});
});
test('direciona evento do próximo ano e move registro preservando os demais',async t=>{
 const dir=preparar(t),{aplicarRevisao}=await mod;
 fs.writeFileSync(path.join(dir,'automacao/config.json'),JSON.stringify({anosPermitidos:[2026],anosRevisao:[2027]}));
 const outro={...e,titulo:'Existente',inicio:'2027-02-01T10:00:00',fim:'2027-02-01T20:00:00'};
 fs.writeFileSync(path.join(dir,'2027.json'),JSON.stringify({2027:{events:[outro]}}));
 const d=decisao();d.evento={...e,inicio:'2027-01-01T10:00:00',fim:'2027-01-01T20:00:00'};
 aplicarRevisao({versao:1,decisoes:[d]},{diretorio:dir,aplicar:true});
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'2026.json')))[2026].events,[]);
 const rows=JSON.parse(fs.readFileSync(path.join(dir,'2027.json')))[2027].events;
 assert.equal(rows.length,2);assert(rows.some(x=>x.titulo==='Existente'));assert(rows.some(x=>x.inicio===d.evento.inicio));
});
test('erro de duplicação identifica evento, datas, categoria e orienta a correção',async t=>{
 const dir=preparar(t),{aplicarRevisao}=await mod;
 assert.throws(()=>aplicarRevisao({versao:1,decisoes:[{...decisao(),acao:'adicionar',evento:e}]},{diretorio:dir}),erro=>{
  assert.equal(erro.indiceDecisao,0);for(const trecho of ['Evento duplicado','"Evento"','Calendario/2026.json','events','16/11/2026 10:00:00','Substituir registro existente','Nenhuma alteração'])assert(erro.message.includes(trecho));return true;
 });
 const novo={...e,titulo:'Novo'};
 assert.throws(()=>aplicarRevisao({versao:1,decisoes:[{...decisao(),acao:'adicionar',evento:novo},{...decisao(),acao:'adicionar',evento:novo}]},{diretorio:dir}),/outra proposta aprovada/);
});
test('valida sem escrever e aplica somente aprovados com backup',async t=>{const dir=preparar(t),{aplicarRevisao}=await mod,p=path.join(dir,'2026.json'),antes=fs.readFileSync(p,'utf8');const r={versao:1,decisoes:[decisao(),{...decisao(),decisao:'ignorar'}]};aplicarRevisao(r,{diretorio:dir});assert.equal(fs.readFileSync(p,'utf8'),antes);const result=aplicarRevisao(r,{diretorio:dir,aplicar:true});assert.equal(JSON.parse(fs.readFileSync(p))[2026].events[0].titulo,'Ajustado');assert.equal(fs.readFileSync(path.join(result.backup,'2026.json'),'utf8'),antes);});
test('alvo desatualizado, duplicação e ano histórico não são gravados',async t=>{const dir=preparar(t),{aplicarRevisao}=await mod,p=path.join(dir,'2026.json'),antes=fs.readFileSync(p,'utf8');for(const d of [{...decisao(),alvo:{ano:2026,categoria:'events',evento:{...e,titulo:'Outro'}}},{...decisao(),acao:'adicionar',evento:e},{...decisao(),ano:2016}])assert.throws(()=>aplicarRevisao({versao:1,decisoes:[d]},{diretorio:dir,aplicar:true}));assert.equal(fs.readFileSync(p,'utf8'),antes);});
test('remoção exige alvo exato e decisões repetidas são recusadas',async t=>{const dir=preparar(t),{aplicarRevisao}=await mod,d={...decisao(),acao:'remover'};assert.throws(()=>aplicarRevisao({versao:1,decisoes:[d,d]},{diretorio:dir}));aplicarRevisao({versao:1,decisoes:[d]},{diretorio:dir,aplicar:true});assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'2026.json')))[2026].events,[]);});
test('recusa mesmo nome com período sobreposto, mas aceita períodos separados',async t=>{
 const dir=preparar(t),{aplicarRevisao}=await mod,add=evento=>({...decisao(),acao:'adicionar',alvo:undefined,evento});
 assert.throws(()=>aplicarRevisao({versao:1,decisoes:[add({...e,titulo:' evento ',inicio:'2026-11-16T12:00:00',fim:'2026-11-17T10:00:00'})]},{diretorio:dir}),erro=>{assert.equal(erro.indiceDecisao,0);assert.match(erro.message,/período sobreposto/);return true;});
 assert.equal(aplicarRevisao({versao:1,decisoes:[add({...e,inicio:'2026-11-17T10:00:00',fim:'2026-11-17T20:00:00'})]},{diretorio:dir}).quantidade,1);
});
test('lê JSON com BOM, aceita pico_utc ISO UTC e normaliza links',async t=>{
 const dir=preparar(t),{aplicarRevisao}=await mod,p=path.join(dir,'2026.json');
 const lua={titulo:'Lua Cheia',inicio:'2026-11-24T11:53:00',fim:'2026-11-24T11:53:00',pico_utc:'2026-11-24T14:53:43.470Z'};
 fs.writeFileSync(p,'\uFEFF'+JSON.stringify({2026:{events:[e],lua_cheia:[lua]}}));
 fs.writeFileSync(path.join(dir,'meta.json'),'\uFEFF'+JSON.stringify({meta:{categorias:{events:{},lua_cheia:{}}}}));
 const sub=evento=>({decisao:'aprovar',acao:'substituir',ano:2026,categoria:'lua_cheia',alvo:{ano:2026,categoria:'lua_cheia',evento:lua},evento});
 for(const pico_utc of ['2026-11-24 14:53','2026-02-30T10:00:00Z',123])assert.throws(()=>aplicarRevisao({versao:1,decisoes:[sub({...lua,pico_utc})]},{diretorio:dir}),/pico_utc/);
 aplicarRevisao({versao:1,decisoes:[sub({...lua,pico_utc:'2026-11-24T14:54:00.000Z',link:"https://pokemongo.fandom.com/wiki/New_Year's_2027"})]},{diretorio:dir,aplicar:true});
 const salvo=JSON.parse(fs.readFileSync(p,'utf8'))[2026].lua_cheia[0];
 assert.equal(salvo.pico_utc,'2026-11-24T14:54:00.000Z');assert.equal(salvo.link,'https://pokemongo.fandom.com/wiki/New_Year%27s_2027');
});
test('recusa link e imagem que quebrariam atributos HTML',async t=>{
 const dir=preparar(t),{aplicarRevisao}=await mod;
 for(const [campo,valor,msg] of [['link','javascript:alert(1)',/Link inválido/],['img','../Assets/x.png" onerror="alert(1)',/Imagem inválida/],['img','http://example.com/a.png',/Imagem inválida/],['img','../Assets/../admin/x.png',/Imagem inválida/],['img','javascript:alert(1)',/Imagem inválida/]])
  assert.throws(()=>aplicarRevisao({versao:1,decisoes:[{...decisao(),evento:{...e,titulo:'Ajustado',[campo]:valor}}]},{diretorio:dir}),msg);
 assert.equal(aplicarRevisao({versao:1,decisoes:[{...decisao(),evento:{...e,titulo:'Ajustado',img:'../Assets/icones/passe%20go.png'}}]},{diretorio:dir}).quantidade,1);
});
test('datas inválidas recusam o lote inteiro',async t=>{const dir=preparar(t),{aplicarRevisao}=await mod,d=decisao();d.evento.inicio='2026-02-30T10:00:00';assert.throws(()=>aplicarRevisao({versao:1,decisoes:[d]},{diretorio:dir,aplicar:true}),/inválida/);assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'2026.json')))[2026].events[0].titulo,'Evento');});
test('duplicação também é verificada no arquivo do ano vizinho (evento que vira o ano)',async t=>{
 const dir=preparar(t),{aplicarRevisao}=await mod;
 const virada={titulo:'Passe Go: Dezembro',inicio:'2025-12-02T10:00:00',fim:'2026-01-08T10:00:00'};
 fs.writeFileSync(path.join(dir,'2025.json'),JSON.stringify({2025:{events:[virada]}}));
 const add={...decisao(),acao:'adicionar',alvo:undefined,evento:{...virada}};
 assert.throws(()=>aplicarRevisao({versao:1,decisoes:[add]},{diretorio:dir}),erro=>{assert.match(erro.message,/em Calendario\/2025\.json/);return true;});
 // Ano vizinho só é lido: um evento distinto continua aceito e 2025.json não é reescrito.
 const antes=fs.readFileSync(path.join(dir,'2025.json'),'utf8');
 assert.equal(aplicarRevisao({versao:1,decisoes:[{...add,evento:{...virada,titulo:'Outro'}}]},{diretorio:dir,aplicar:true}).quantidade,1);
 assert.equal(fs.readFileSync(path.join(dir,'2025.json'),'utf8'),antes);
});
