const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const modulo = import('../Calendario/scripts/sincronizar-eventos.mjs');
const config = {anosPermitidos:[2026],diasPassados:30,diasFuturos:90,goHub:false,aliases:{'New Event':'Evento Novo'}};
const evento = (titulo='Evento Novo',link='') => ({titulo,inicio:'2026-11-20T10:00:00',fim:'2026-11-20T20:00:00',link});
const item = (link='https://leekduck.com/events/new/') => ({idFonte:'id-estavel',categoria:'events',evento:evento('New Event',link)});
const entrada = (rows=[]) => ({anuais:{2026:{events:rows}},catalogo:{},config,estado:{versao:1,eventos:{}},itens:[item()],hoje:'2026-11-16'});
const card = '<span class="event-header-item-wrapper" data-event-occurrence-id="novo" data-event-type="event" data-event-start-date-check="2026-11-20T10:00:00" data-event-start-local-time="true" data-event-end-date="2026-11-20T20:00:00" data-event-local-time="true"><a href="/events/new/"><h2>New Event</h2></a></span>';

test('adiciona uma vez, mantém estado estável e não modifica a entrada',async()=>{
 const {planejar}=await modulo, input=entrada(), original=structuredClone(input);
 const p=planejar(input);
 assert.equal(p.alteracoes.length,1); assert.equal(p.dados[2026].events[0].titulo,'Evento Novo');
 assert.deepEqual(input,original);
 const again=planejar({...input,anuais:p.dados,estado:p.estado});
 assert.deepEqual(again.alteracoes,[]); assert.deepEqual(again.estado,p.estado);
});
test('preenche link vazio/genérico e acompanha mudança de URL pelo identificador',async()=>{
 const {planejar}=await modulo;
 for(const link of ['', 'https://pokemongohub.net/']) {
   const input=entrada([evento('Evento Novo',link)]), p=planejar(input);
   assert.equal(p.alteracoes[0].acao,'link'); assert.equal(p.dados[2026].events.length,1);
   const next=planejar({...input,anuais:p.dados,estado:p.estado,itens:[item('https://leekduck.com/events/new-details/')]});
   assert.equal(next.dados[2026].events[0].link,'https://leekduck.com/events/new-details/');
 }
});
test('preserva links manuais, inclusive modificados depois da primeira consulta',async()=>{
 const {planejar}=await modulo, input=entrada([evento()]), p=planejar(input);
 p.dados[2026].events[0].link='https://pokemongo.com/news/meu-link';
 const next=planejar({...input,anuais:p.dados,estado:p.estado});
 assert.deepEqual(next.alteracoes,[]);
 const again=planejar({...input,anuais:next.dados,estado:next.estado,itens:[item('https://leekduck.com/events/changed/')]});
 assert.deepEqual(again.alteracoes,[]);
});
test('não deduz identidade somente por data, nem sobrescreve horários/modelos',async()=>{
 const {planejar}=await modulo;
 for (const e of [evento('Nome traduzido desconhecido'), {...evento(),fim:'2026-11-20T19:00:00'}, {...evento(),modelo:true}]) {
  const input=entrada([e]), p=planejar(input);
  assert.deepEqual(p.alteracoes,[]); assert.equal(p.pendencias.length,1); assert.deepEqual(p.dados,input.anuais);
 }
});
test('links de raids continuam no catálogo e raids desconhecidas exigem revisão',async()=>{
 const {planejar}=await modulo;
 const input=entrada(); input.catalogo={raid:[{raid_mewtwo:{titulo:'Raid: Mewtwo',link:'https://www.pokebattler.com/raids/MEWTWO'}}]};
 input.itens=[{...item(),categoria:'raid',evento:evento('Raid: Mewtwo','https://leekduck.com/events/mewtwo/')}];
 let p=planejar(input); assert.equal(p.dados[2026].raid[0].ref,'raid_mewtwo'); assert.equal(p.dados[2026].raid[0].link,undefined);
 input.itens[0].evento.titulo='Raid: Desconhecido'; p=planejar(input); assert.equal(p.alteracoes.length,0); assert.equal(p.pendencias.length,1);
});
test('exclui anos fora do escopo e mantém rotações Max de vários dias para revisão',async()=>{
 const {planejar}=await modulo, input=entrada();
 input.itens[0].evento.inicio='2027-01-01T10:00:00'; input.itens[0].evento.fim='2027-01-02T20:00:00';
 assert.equal(planejar(input).alteracoes.length,0);
 input.itens=[{categoria:'dynamax',evento:{ref:'dmax_x',inicio:'2026-11-16T06:00:00',fim:'2026-11-22T21:00:00'}}];
 assert.match(planejar(input).pendencias[0].motivo,/segunda-feira/);
});
test('RSS não cria eventos sem datas e rejeita HTML de bloqueio',async()=>{
 const {planejar,artigosRss}=await modulo;
 assert.throws(()=>artigosRss('<html>Just a moment</html>'));
 const artigos=artigosRss('<rss><channel><item><title><![CDATA[New Event]]></title><link>https://pokemongohub.net/post/event/new/</link></item><item><title>Ruim</title><link>javascript:alert(1)</link></item></channel></rss>');
 assert.equal(artigos.length,1);
 const input={...entrada([evento()]),itens:[],artigos};
 assert.equal(planejar(input).alteracoes[0].acao,'link');
 assert.equal(planejar({...input,anuais:{2026:{events:[]}}}).alteracoes.length,0);
});
test('RSS devolve URL normalizada, decodifica entidades numéricas e recusa links inseguros',async()=>{
 const {artigosRss}=await modulo;
 const item=(titulo,link)=>`<item><title>${titulo}</title><link>${link}</link></item>`;
 const artigos=artigosRss('<rss><channel>'+item('Trainer&#8217;s Event &#x2014; &amp; more','https://pokemongohub.net/post/event/a" onmouseover="x/')+item('Outro','https://pokemongohub.net/post/event/it\'s ok/')+item('&lt;script&gt;','https://pokemongohub.net/post/x/')+'</channel></rss>');
 assert.deepEqual(artigos,[
  {titulo:'Trainer’s Event — & more',link:'https://pokemongohub.net/post/event/a%22%20onmouseover=%22x/'},
  {titulo:'Outro',link:'https://pokemongohub.net/post/event/it%27s%20ok/'}
 ]);
});
test('busca repete 429/5xx e falhas de rede, mas não 4xx definitivos',async()=>{
 const {buscar}=await modulo;
 const resposta=(status,body='ok')=>({ok:status<400,status,text:async()=>body,headers:{get:()=>null}});
 const sequencia=lista=>{let n=0;const f=async()=>{const r=lista[n++];if(r instanceof Error)throw r;return r;};f.chamadas=()=>n;return f;};
 let obter=sequencia([resposta(503),new Error('ECONNRESET'),resposta(200,'html')]);
 assert.equal(await buscar('u',{obter,espera:0}),'html'); assert.equal(obter.chamadas(),3);
 obter=sequencia([resposta(404)]);
 await assert.rejects(buscar('u',{obter,espera:0}),/HTTP 404$/); assert.equal(obter.chamadas(),1);
 obter=sequencia([resposta(429),resposta(429),resposta(429)]);
 await assert.rejects(buscar('u',{obter,espera:0}),/HTTP 429 \(após 3 tentativas\)/);
});
test('falha do Leek Duck gera ::error:: e código de saída; RSS apenas aviso',async()=>{
 const {avaliarFalhas}=await modulo;
 const r=avaliarFalhas([{fonte:'https://leekduck.com/events/',erro:'HTTP 503\nx'}]);
 assert.equal(r.codigo,1); assert.match(r.linhas[0],/^::error title=.*::https:\/\/leekduck\.com\/events\/: HTTP 503 x$/);
 const rss=avaliarFalhas([{fonte:'https://pokemongohub.net/feed/',erro:'HTTP 403'}]);
 assert.equal(rss.codigo,0); assert.match(rss.linhas[0],/^::warning /);
});
test('anos vêm da janela de consulta; anosPermitidos apenas restringe',async()=>{
 const {planejar}=await modulo, {anosDaJanela}=await import('../admin/ano-evento.mjs');
 const livre={diasPassados:30,diasFuturos:90};
 assert.deepEqual(anosDaJanela(livre,'2027-06-01'),[2027]);
 assert.deepEqual(anosDaJanela(livre,'2026-12-20'),[2026,2027]);
 assert.deepEqual(anosDaJanela(livre,'2027-01-10'),[2026,2027]);
 assert.deepEqual(anosDaJanela({...livre,anosPermitidos:[2026]},'2026-12-20'),[2026]);
 const input={...entrada(),config:{...config,anosPermitidos:undefined},hoje:'2026-12-20',anuais:{2026:{events:[]},2027:{events:[]}}};
 input.itens[0].evento.inicio='2027-01-05T10:00:00'; input.itens[0].evento.fim='2027-01-05T20:00:00';
 const p=planejar(input);
 assert.equal(p.dados[2027].events.length,1); assert.equal(p.dados[2026].events.length,0);
});
test('título editado no PR é revinculado por datas e link da fonte',async()=>{
 const {planejar}=await modulo, input=entrada(), p=planejar(input);
 p.dados[2026].events[0].titulo='Título revisado no PR';
 const next=planejar({...input,anuais:p.dados,estado:p.estado});
 assert.deepEqual(next.pendencias,[]); assert.deepEqual(next.alteracoes,[]);
 assert.match(Object.values(next.estado.eventos)[0].identidade,/Título revisado no PR/);
 // Sem o mesmo link, continua exigindo revisão manual.
 p.dados[2026].events[0].link='https://pokemongo.com/news/manual';
 assert.match(planejar({...input,anuais:p.dados,estado:p.estado}).pendencias[0].motivo,/Vínculo alterado/);
});
test('estado descarta vínculos de eventos encerrados antes da janela',async()=>{
 const {planejar}=await modulo, input=entrada();
 input.estado={versao:1,eventos:{velho:{identidade:JSON.stringify(['events','Antigo','2026-01-01T10:00:00','2026-01-02T10:00:00']),linkFonte:null,linkGerenciado:null}}};
 const p=planejar(input);
 assert.equal(p.estado.eventos.velho,undefined); assert.equal(Object.keys(p.estado.eventos).length,1);
});
function preparar(t) {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sam-diario-test-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(dir,'automacao'));
 for(const [name,data] of Object.entries({'automacao/config.json':config,'automacao/estado.json':{versao:1,eventos:{}},'2026.json':{2026:{events:[]}},'2016.json':{naoAlterar:true},'meta.json':{meta:{categorias:{events:{}}}},'raids.json':{}}))fs.writeFileSync(path.join(dir,name),JSON.stringify(data));
 return dir;
}
test('prévia preserva arquivos; aplicação validada faz backup e segunda execução não duplica',async t=>{
 const {executar}=await modulo, dir=preparar(t), p=path.join(dir,'2026.json'), original=fs.readFileSync(p,'utf8');
 const opts={diretorio:dir,html:card,hoje:'2026-11-16'};
 const preview=await executar(opts); assert.equal(preview.alteracoes.length,1); assert.equal(fs.readFileSync(p,'utf8'),original);
 await executar({...opts,aplicar:true}); const atual=fs.readFileSync(p,'utf8');
 assert.equal(JSON.parse(atual)[2026].events.length,1);
 const again=await executar({...opts,aplicar:true}); assert.equal(again.alteracoes.length,0); assert.equal(fs.readFileSync(p,'utf8'),atual);
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'2016.json'))),{naoAlterar:true});
 assert(fs.readdirSync(path.join(dir,'importacoes/diaria')).some(n=>n.startsWith('backup-')));
});
test('lê configuração, estado e calendário salvos com BOM',async t=>{
 const {executar}=await modulo, dir=preparar(t);
 for(const nome of ['automacao/config.json','automacao/estado.json','2026.json']){const p=path.join(dir,nome);fs.writeFileSync(p,'\uFEFF'+fs.readFileSync(p,'utf8'));}
 const r=await executar({diretorio:dir,html:card,hoje:'2026-11-16'}); assert.equal(r.alteracoes.length,1);
});
test('falha de rede ou mudança no HTML mantém os dados e gera relatório',async t=>{
 const {executar}=await modulo, dir=preparar(t), p=path.join(dir,'2026.json'), original=fs.readFileSync(p,'utf8');
 for(const obter of [async()=>{throw new Error('HTTP 403');},async()=>'<html>Nova estrutura</html>']) {
  const r=await executar({diretorio:dir,aplicar:true,obter,hoje:'2026-11-16'});
  // ScrapedDuck e HTML do Leek Duck falham: sem fonte de eventos.
  assert.equal(r.falhas.length,2); assert.equal(r.fontes.eventosFonte,null); assert.equal(r.alteracoes.length,0); assert.equal(fs.readFileSync(p,'utf8'),original);
 }
});
test('edição concorrente durante a consulta impede sobrescrita',async t=>{
 const {executar}=await modulo, dir=preparar(t), p=path.join(dir,'2026.json');
 const obter=async()=>{fs.writeFileSync(p,JSON.stringify({2026:{events:[evento('Manual')]}}));return card;};
 await assert.rejects(executar({diretorio:dir,aplicar:true,obter,hoje:'2026-11-16'}),/alterado durante/);
 assert.equal(JSON.parse(fs.readFileSync(p))[2026].events[0].titulo,'Manual');
});
test('validação recusada não grava proposta nem estado',async t=>{
 const {executar}=await modulo, dir=preparar(t), p=path.join(dir,'2026.json');
 const original=fs.readFileSync(p,'utf8'), state=fs.readFileSync(path.join(dir,'automacao/estado.json'),'utf8');
 fs.writeFileSync(path.join(dir,'meta.json'),JSON.stringify({meta:{categorias:{raid:{}}}}));
 await assert.rejects(executar({diretorio:dir,aplicar:true,html:card,hoje:'2026-11-16'}),/Proposta inválida/);
 assert.equal(fs.readFileSync(p,'utf8'),original);
 assert.equal(fs.readFileSync(path.join(dir,'automacao/estado.json'),'utf8'),state);
});
const traducoes={nomes:{'Azurill Hatch Day':'Dia de Chocar Ovos: Azurill'},pokemon:['grookey','scorbunny','sobble','voltorb','pikachu']};
test('tradução por dicionário/padrões preserva Pokémon e marca títulos não confirmados',async()=>{
 const {traduzir}=await modulo, opts={aliases:{'Into the Wild':'Natureza Selvagem'},traducoes};
 assert.deepEqual(traduzir('Hora do Holofote: Grookey, Scorbunny, and Sobble','Grookey, Scorbunny, and Sobble Spotlight Hour',opts),{titulo:'Hora do Holofote: Grookey, Scorbunny e Sobble',confirmado:true});
 assert.deepEqual(traduzir('Hora do Holofote: Voltorb and Hisuian Voltorb','',opts),{titulo:'Hora do Holofote: Voltorb e Voltorb de Hisui',confirmado:true});
 assert.deepEqual(traduzir('Dia da Comunidade: December','',opts),{titulo:'Dia da Comunidade: Dezembro',confirmado:true});
 assert.deepEqual(traduzir('Passe Go: May','',opts),{titulo:'Passe Go: Maio',confirmado:true});
 assert.deepEqual(traduzir('Hatch Day','Hatch Day',opts),{titulo:'Dia de Chocar Ovos',confirmado:true});
 assert.deepEqual(traduzir('[Canceled] Max Monday','[Canceled] Max Monday',opts),{titulo:'[Cancelado] Segundas Max',confirmado:true});
 assert.deepEqual(traduzir('Dia de Chocar Ovos: Azurill','Azurill Hatch Day',opts),{titulo:'Dia de Chocar Ovos: Azurill',confirmado:true});
 assert.deepEqual(traduzir('Into the Wild','Into the Wild',opts),{titulo:'Natureza Selvagem',confirmado:true});
 // Pokémon desconhecido, palavra em inglês ou nome sem prefixo conhecido: não confirma.
 for(const t of ['Hora do Holofote: Grookey and Friends','Twilight Trails','Minior Showers: Leonids 2026','Hora do Holofote: Rowlet','adidas × Pokémon Timed Research'])assert.equal(traduzir(t,t,opts).confirmado,false,t);
});
test('título sem tradução confirmada vira pendência; traduzido é adicionado',async()=>{
 const {planejar}=await modulo, input={...entrada(),traducoes};
 input.itens=[{idFonte:'a',tituloFonte:'Twilight Trails',categoria:'events',evento:evento('Twilight Trails','https://leekduck.com/events/a/')},
  {idFonte:'b',tituloFonte:'Grookey, Scorbunny, and Sobble Spotlight Hour',categoria:'spotlights',evento:evento('Hora do Holofote: Grookey, Scorbunny, and Sobble','https://leekduck.com/events/b/')}];
 input.anuais={2026:{events:[],spotlights:[]}};
 const p=planejar(input);
 assert.deepEqual(p.pendencias.map(x=>[x.titulo,x.motivo]),[['Twilight Trails','Título sem tradução confirmada']]);
 assert.equal(p.dados[2026].events.length,0); assert.equal(p.dados[2026].spotlights[0].titulo,'Hora do Holofote: Grookey, Scorbunny e Sobble');
});
const catalogoRaids={
 raid:[{raid_cresselia:{titulo:'Raid: Cresselia'}},{raid_darkrai:{titulo:'Raid: Darkrai'}},{raid_deoxys_normal:{titulo:'Raid: Deoxys (Normal)'}},{raid_deoxys_ataque:{titulo:'Raid: Deoxys (Ataque)'}},{raid_deoxys_defesa:{titulo:'Raid: Deoxys (Defesa)'}},{raid_deoxys_velocidade:{titulo:'Raid: Deoxys (Velocidade)'}},
  {raid_tornadus_incarnate:{titulo:'Raid: Tornadus (Incarnado)'}},{raid_tornadus_therian:{titulo:'Raid: Tornadus (Therian)'}},{raid_thundurus_therian:{titulo:'Raid: Thundurus (Therian)'}},{raid_landorus_therian:{titulo:'Raid: Landorus (Therian)'}},{raid_kyurem_black:{titulo:'Raid: Kyurem Preto'}},{raid_kyurem_white:{titulo:'Raid: Kyurem Branco'}},{raid_mewtwo_armadura:{titulo:'Raid: Mewtwo (Armadura)'}},{raid_giratina_origem:{titulo:'Raid: Giratina (Origem)'}},{raid_zacian_coroado:{titulo:'Raid: Zacian (Espada Coroada)'}}],
 raid_mega:[{mega_charizard_x:{titulo:'Mega Raid: Charizard X'}},{mega_charizard_y:{titulo:'Mega Raid: Charizard Y'}}],
 raid_shadow:[{shadow_tornadus:{titulo:'Raid Sombrosa: Tornadus'}},{shadow_darkrai:{titulo:'Raid Sombrosa: Darkrai'}}],
 dynamax:[{dmax_toxtricity_amped:{titulo:'Dynamax: Toxtricity (Aguda)'}},{dmax_toxtricity_low_key:{titulo:'Dynamax: Toxtricity (Grave)'}}],
 gigantamax:[{gmax_toxtricity_amped:{titulo:'Gigantamax: Toxtricity (Amped)'}}]
};
test('raids com vários chefes ou formas viram uma referência por Pokémon',async()=>{
 const {padronizarRaids}=await import('../Calendario/scripts/fontes-eventos.mjs');
 const refs=(categoria,titulo)=>padronizarRaids({categoria,evento:{titulo,inicio:'2026-11-25T18:00:00',fim:'2026-11-25T19:00:00',link:'l'}},catalogoRaids).map(i=>i.evento.ref||null);
 assert.deepEqual(refs('raid','Raid: Cresselia and Darkrai'),['raid_cresselia','raid_darkrai']);
 assert.deepEqual(refs('raid','Raid: Cresselia e Darkrai'),['raid_cresselia','raid_darkrai']);
 assert.deepEqual(refs('raid_hour','Hora Lendária: Deoxys (Normal, Defense, Attack, and Speed Formes)'),['raid_deoxys_normal','raid_deoxys_defesa','raid_deoxys_ataque','raid_deoxys_velocidade']);
 assert.deepEqual(refs('raid','Raid: Tornadus (Therian Forme), Kyurem (Black), and White Kyurem'),['raid_tornadus_therian','raid_kyurem_black','raid_kyurem_white']);
 assert.deepEqual(refs('raid','Raid: Tornadus (Incarnate Forme)'),['raid_tornadus_incarnate']);
 assert.deepEqual(refs('raid','Raid: Tornadus, Thundurus e Landorus (Therian Formes)'),['raid_tornadus_therian','raid_thundurus_therian','raid_landorus_therian']);
 assert.deepEqual(refs('raid','Raid: Armored Mewtwo and Giratina (Origin Forme)'),['raid_mewtwo_armadura','raid_giratina_origem']);
 assert.deepEqual(refs('raid','Raid: Zacian (Crowned Sword)'),['raid_zacian_coroado']);
 assert.deepEqual(refs('raid_mega','Mega Raid: Charizard X and Mega Charizard Y'),['mega_charizard_x','mega_charizard_y']);
 assert.deepEqual(refs('raid_shadow','Raid Sombrosa: Tornadus (Incarnate Forme) and Darkrai'),['shadow_tornadus','shadow_darkrai']);
 assert.deepEqual(refs('dynamax','Dynamax: Toxtricity (Amped Form) and Toxtricity (Low Key Form)'),['dmax_toxtricity_amped','dmax_toxtricity_low_key']);
 assert.deepEqual(refs('gigantamax','Gigantamax: Toxtricity (Amped Form)'),['gmax_toxtricity_amped']);
 const hora=padronizarRaids({categoria:'raid_hour',evento:{titulo:'Hora Lendária: Cresselia and Darkrai',inicio:'a',fim:'b'}},catalogoRaids);
 assert.deepEqual(hora.map(i=>i.evento.titulo_alt),['Hora Lendária: Cresselia','Hora Lendária: Darkrai']);
 // Basta um nome sem referência única (ou forma desconhecida) para manter o item inteiro pendente.
 for(const [c,t] of [['raid','Raid: Cresselia and Mewtwo'],['raid','Raid: Deoxys (Normal and Mystery Formes)'],['raid','Raid: Kyurem'],['raid','Raid: Cresselia and Cresselia'],['raid_shadow','Raid Sombrosa: Tornadus (Therian Forme)']])assert.deepEqual(refs(c,t),[null],t);
});
test('raid hour com dois chefes adiciona só a referência que falta',async()=>{
 const {planejar}=await modulo, input={...entrada(),catalogo:catalogoRaids};
 const e={inicio:'2026-11-18T18:00:00',fim:'2026-11-18T19:00:00'};
 input.anuais={2026:{raid_hour:[{ref:'raid_cresselia',...e,titulo_alt:'Hora Lendária: Cresselia'}]}};
 input.itens=[{idFonte:'rh',tituloFonte:'Cresselia and Darkrai Raid Hour',categoria:'raid_hour',evento:{titulo:'Hora Lendária: Cresselia and Darkrai',...e,link:'https://leekduck.com/events/raidhour20261118/'}}];
 const p=planejar(input);
 assert.deepEqual(p.pendencias,[]); assert.deepEqual(p.alteracoes.map(a=>a.evento.ref),['raid_darkrai']);
 assert.deepEqual(p.dados[2026].raid_hour.map(r=>r.ref).sort(),['raid_cresselia','raid_darkrai']);
});
// USNO simulado: mesmo formato de /api/moon/phases/year (UT, minutos).
const usnoJson=(ano,luas)=>JSON.stringify({apiversion:'4.0.1',phasedata:[{year:ano,month:1,day:7,phase:'New Moon',time:'20:24'},...luas.map(([month,day,time])=>({year:ano,month,day,phase:'Full Moon',time}))]});
const usnoDe=r=>{const d=new Date(r.pico_utc);return [d.getUTCMonth()+1,d.getUTCDate(),d.toISOString().slice(11,16)];};
test('lua cheia: adiciona com confirmação do USNO, relata divergência e não sobrescreve',async()=>{
 const {planejar}=await modulo, {gerarLuasCheias,luasUsno}=await import('../Calendario/scripts/lua-cheia.mjs');
 const calculadas=gerarLuasCheias(2026), nov=calculadas.find(l=>l.inicio.startsWith('2026-11')), dez=calculadas.find(l=>l.inicio.startsWith('2026-12'));
 assert.deepEqual(Object.keys(nov),['titulo','inicio','fim','pico_utc','link']);
 assert.equal(nov.titulo,'Lua Cheia'); assert.equal(nov.inicio,nov.fim); assert.equal(nov.inicio,'2026-11-24T11:53:00');
 // Todas confirmadas, exceto dezembro (USNO 37 min depois); novembro já existe com horário divergente.
 const oficiais=luasUsno(usnoJson(2026,calculadas.filter(l=>l!==dez).map(usnoDe).concat([[12,24,'02:05']])));
 const existente={...nov,inicio:'2026-11-24T12:30:00',fim:'2026-11-24T12:30:00',pico_utc:'2026-11-24T15:30:00.000Z'};
 const input={...entrada(),anuais:{2026:{events:[],lua_cheia:[existente]}},itens:[],usno:{2026:oficiais}};
 const p=planejar(input);
 assert.equal(p.dados[2026].lua_cheia.length,calculadas.length-1);
 assert.deepEqual(p.dados[2026].lua_cheia.find(l=>l.inicio.startsWith('2026-11')),existente);
 assert.deepEqual(p.dados[2026].lua_cheia.map(l=>l.inicio),[...p.dados[2026].lua_cheia.map(l=>l.inicio)].sort());
 assert.equal(p.alteracoes.length,calculadas.length-2); assert(p.alteracoes.every(a=>a.categoria==='lua_cheia'&&/^USNO /.test(a.confirmacao)));
 assert.deepEqual(p.pendencias.map(x=>x.motivo).sort(),[
  'Lua cheia existente (2026-11-24T15:30:00.000Z) diverge do cálculo em mais de 10 min. Não será sobrescrita.',
  'Lua cheia sem confirmação oficial: USNO diverge mais de 10 min.',
  'USNO lista lua cheia sem pico calculado correspondente.']);
 // USNO indisponível: nada é escrito, tudo vira pendência.
 const sem=planejar({...input,usno:{2026:null}});
 assert.deepEqual(sem.dados[2026].lua_cheia,[existente]); assert.equal(sem.alteracoes.length,0);
 assert.equal(sem.pendencias.filter(x=>/USNO indisponível/.test(x.motivo)).length,calculadas.length-1);
 // Segunda execução sobre o resultado não duplica.
 const again=planejar({...input,anuais:p.dados});
 assert.equal(again.alteracoes.length,0); assert.deepEqual(again.dados,p.dados);
 // Registro existente igual ao cálculo, mas o USNO discorda: só relata.
 const jan=calculadas[0], usnoJan=luasUsno(usnoJson(2026,calculadas.slice(1).map(usnoDe).concat([[1,3,'10:40']])));
 const div=planejar({...input,anuais:{2026:{events:[],lua_cheia:[jan]}},usno:{2026:usnoJan}});
 assert.deepEqual(div.dados[2026].lua_cheia[0],jan);
 assert.equal(div.pendencias.filter(x=>/diverge do USNO/.test(x.motivo)).length,1);
 assert.throws(()=>luasUsno('{"error":"x"}'),/USNO/); assert.throws(()=>luasUsno('<html>'));
});
test('executar consulta o USNO só com luaCheia; falha do USNO é aviso e não grava luas',async t=>{
 const {executar,avaliarFalhas}=await modulo, {gerarLuasCheias}=await import('../Calendario/scripts/lua-cheia.mjs'), dir=preparar(t), p=path.join(dir,'2026.json');
 fs.writeFileSync(path.join(dir,'automacao/config.json'),JSON.stringify({...config,luaCheia:true}));
 fs.writeFileSync(path.join(dir,'meta.json'),JSON.stringify({meta:{categorias:{events:{},lua_cheia:{}}}}));
 const original=fs.readFileSync(p,'utf8'), urls=[], luas=gerarLuasCheias(2026).map(usnoDe);
 const ok=async url=>{urls.push(url);return usnoJson(2026,luas);};
 const r=await executar({diretorio:dir,html:card,hoje:'2026-11-16',obter:ok});
 assert.deepEqual(urls,['https://aa.usno.navy.mil/api/moon/phases/year?year=2026']);
 assert.equal(r.alteracoes.filter(a=>a.categoria==='lua_cheia').length,luas.length); assert.equal(fs.readFileSync(p,'utf8'),original);
 await executar({diretorio:dir,html:card,hoje:'2026-11-16',obter:ok,aplicar:true});
 assert.equal(JSON.parse(fs.readFileSync(p,'utf8'))[2026].lua_cheia.length,luas.length);
 fs.writeFileSync(p,original);
 const falha=await executar({diretorio:dir,html:card,hoje:'2026-11-16',aplicar:true,obter:async()=>{throw new Error('HTTP 503');}});
 assert.equal(JSON.parse(fs.readFileSync(p,'utf8'))[2026].lua_cheia,undefined);
 assert.equal(falha.falhas.length,1); assert.equal(avaliarFalhas(falha.falhas).codigo,0);
 assert(falha.pendencias.some(x=>/USNO indisponível/.test(x.motivo)));
});

// ---- Eventos que viram o ano: ficam só no arquivo do ano de início ----
test('evento que vira o ano não é duplicado no arquivo seguinte; novo entra no ano de início',async()=>{
 const {planejar}=await modulo;
 const virada={inicio:'2026-12-30T06:00:00',fim:'2027-01-05T22:00:00'}, passe={titulo:'Passe Go: Dezembro',inicio:'2026-12-01T10:00:00',fim:'2027-01-05T10:00:00',link:'https://leekduck.com/events/go-pass-december/'};
 const input={...entrada(),config:{...config,anosPermitidos:undefined},hoje:'2026-12-03',catalogo:{raid_mega:[{mega_falinks:{titulo:'Mega Raid: Falinks'}}]},
  anuais:{2026:{events:[],go_pass:[passe],raid_mega:[{ref:'mega_falinks',...virada}]},2027:{events:[]}}};
 input.itens=[{idFonte:'falinks',categoria:'raid_mega',evento:{titulo:'Mega Raid: Falinks',...virada,link:'https://leekduck.com/events/mega-falinks/'}},
  {idFonte:'passe',categoria:'go_pass',evento:{...passe}},
  {idFonte:'ano-novo',categoria:'events',evento:{titulo:'New Event',inicio:'2026-12-29T10:00:00',fim:'2027-01-04T20:00:00',link:'https://leekduck.com/events/new-years/'}}];
 const p=planejar(input);
 assert.deepEqual(p.pendencias,[]);
 assert.deepEqual(p.alteracoes.map(a=>[a.acao,a.ano,a.categoria]),[['adicionar',2026,'events']]);
 assert.deepEqual(p.dados[2027],{events:[]});
 // Segunda execução não repete nada.
 assert.deepEqual(planejar({...input,anuais:p.dados,estado:p.estado}).alteracoes,[]);
});
test('ano anterior à janela só é comparado: registro existente evita proposta; ausente vira pendência',async()=>{
 const {planejar}=await modulo;
 const temporada={titulo:'Destinos dos Sonhos',inicio:'2026-12-01T10:00:00',fim:'2027-03-01T10:00:00',link:'https://leekduck.com/events/daydream-destinations/'};
 const base={...entrada(),config:{...config,anosPermitidos:undefined,aliases:{'Daydream Destinations':'Destinos dos Sonhos'}},hoje:'2027-02-15',
  itens:[{idFonte:'s',tituloFonte:'Daydream Destinations',categoria:'season',evento:{titulo:'Daydream Destinations',inicio:temporada.inicio,fim:temporada.fim,link:'https://leekduck.com/events/daydream-destinations/'}}]};
 let p=planejar({...base,anuais:{2026:{season:[temporada]},2027:{season:[]}}});
 assert.deepEqual(p.alteracoes,[]); assert.deepEqual(p.pendencias,[]); assert.deepEqual(p.dados[2026].season,[temporada]);
 p=planejar({...base,anuais:{2026:{season:[]},2027:{season:[]}}});
 assert.deepEqual(p.alteracoes,[]); assert.match(p.pendencias[0].motivo,/fora do escopo.*começa em 2026/);
 // Cópia legada idêntica nos dois arquivos conta como um único evento.
 p=planejar({...base,hoje:'2026-12-20',anuais:{2026:{season:[temporada]},2027:{season:[temporada]}}});
 assert.deepEqual(p.alteracoes,[]); assert.deepEqual(p.pendencias,[]);
});
test('executar lê o ano anterior só para comparar e não o reescreve',async t=>{
 const {executar}=await modulo, dir=preparar(t), anterior=path.join(dir,'2025.json');
 const existente={titulo:'Evento Novo',inicio:'2025-12-20T10:00:00',fim:'2026-03-01T20:00:00'};
 fs.writeFileSync(anterior,JSON.stringify({2025:{events:[existente]}}));
 const html=card.replace('2026-11-20T10:00:00',existente.inicio).replace('2026-11-20T20:00:00',existente.fim);
 const r=await executar({diretorio:dir,html,hoje:'2026-02-15',aplicar:true});
 assert.deepEqual(r.alteracoes,[]); assert.deepEqual(r.pendencias,[]);
 assert.deepEqual(JSON.parse(fs.readFileSync(anterior,'utf8')),{2025:{events:[existente]}});
});

// ---- ScrapedDuck (principal) + HTML do Leek Duck (reserva) ----
const sdItem=(o={})=>({eventID:'e1',name:'New Event',eventType:'event',heading:'Event',link:'https://leekduck.com/events/new/',image:'https://cdn.leekduck.com/x.jpg',start:'2026-11-20T10:00:00.000',end:'2026-11-20T20:00:00.000',extraData:{generic:{hasSpawns:false}},...o});
const sdJson=(...itens)=>JSON.stringify(itens.length?itens:[sdItem()]);
test('ScrapedDuck: datas locais mantidas, com Z convertidas; extraData completa nomes; imagem ignorada',async()=>{
 const {extrairScrapedDuck,classificar}=await import('../Calendario/scripts/fontes-eventos.mjs');
 const boss=n=>({name:n,image:'https://cdn.leekduck.com/i.png',canBeShiny:true});
 const itens=extrairScrapedDuck(sdJson(
  sdItem(),
  sdItem({eventID:'gbl',name:'Great League',eventType:'go-battle-league',link:'https://leekduck.com/events/gbl/',start:'2026-12-01T21:00:00.000Z',end:'2026-12-08T21:00:00.000Z'}),
  sdItem({eventID:'r',name:'Tornadus, Thundurus, and Landorus (Therian Formes) in 5-star Raid Battles',eventType:'raid-battles',link:'https://leekduck.com/events/trio/',extraData:{raidbattles:{bosses:[boss('Tornadus (Therian)'),boss('Thundurus (Therian)'),boss('Landorus (Therian)')]}}}),
  sdItem({eventID:'c',name:'Pokémon Champions Celebration 5-star Raid Battles',eventType:'raid-battles',link:'https://leekduck.com/events/champions/',extraData:{raidbattles:{bosses:[boss('Latias'),boss('Latios')]}}}),
  sdItem({eventID:'s',name:'Plusle and Minun Spotlight Hour',eventType:'pokemon-spotlight-hour',link:'https://leekduck.com/events/spot/',extraData:{spotlight:{name:'Plusle',list:[{name:'Plusle'},{name:'Minun'}]}}}),
  sdItem({eventID:'d',name:'December Community Day 2026',eventType:'community-day',link:'https://leekduck.com/events/cd/',extraData:{communityday:{spawns:[{name:'Vulpix'},{name:'Grookey'}]}}}),
  sdItem({eventID:'j',name:'January Community Day',eventType:'community-day',link:'https://leekduck.com/events/cdj/',extraData:{communityday:{spawns:[{name:'Spheal'}]}}}),
  sdItem({eventID:'n',name:'Shadow Dialga in Shadow Raids',eventType:'raid-battles',link:'https://leekduck.com/events/dialga/',start:null,end:null}),
  sdItem({eventID:'x',name:'Fora',link:'https://evil.example/events/x/'}),
  sdItem({eventID:'h',name:'Http',link:'http://leekduck.com/events/x/'}),
  sdItem({eventID:'i',name:'<img src=x>',link:'https://leekduck.com/events/i/'})));
 const por=id=>itens.find(i=>i.idFonte===id);
 assert.deepEqual(por('e1').evento,{titulo:'New Event',inicio:'2026-11-20T10:00:00',fim:'2026-11-20T20:00:00',link:'https://leekduck.com/events/new/'});
 assert.equal(por('gbl').evento.inicio,'2026-12-01T18:00:00'); assert.equal(por('gbl').categoria,null);
 assert.equal(por('r').evento.titulo,'Raid: Tornadus (Therian), Thundurus (Therian), and Landorus (Therian)');
 assert.deepEqual([por('c').categoria,por('c').evento.titulo],['raid','Raid: Latias and Latios']);
 assert.equal(por('s').evento.titulo,'Hora do Holofote: Plusle and Minun');
 assert.deepEqual([por('d').categoria,por('d').evento.titulo],['community_day','Dia da Comunidade']);
 assert.equal(por('j').evento.titulo,'Dia da Comunidade: Spheal');
 for(const id of ['n','x','h','i']){assert.equal(por(id).evento,undefined,id); assert.ok(por(id).problema,id);}
 assert.ok(!JSON.stringify(itens).includes('cdn.leekduck.com'));
 assert.deepEqual(classificar('community-day','December Community Day 2026'),['community_day','Dia da Comunidade']);
 assert.deepEqual(classificar('community-day','Vulpix Community Day 2027'),['community_day','Dia da Comunidade: Vulpix']);
 // Esquema inválido: a fonte inteira é recusada (o HTML assume).
 for(const ruim of ['<html>','{}','[]',JSON.stringify([{...sdItem(),name:5}]),JSON.stringify([{...sdItem(),start:123}]),JSON.stringify([{...sdItem(),extraData:[]}])])assert.throws(()=>extrairScrapedDuck(ruim),/ScrapedDuck/,ruim);
});
test('ScrapedDuck + HTML: datas divergentes viram pendência; sem data usa o HTML; só no HTML também entra',async()=>{
 const {extrairScrapedDuck,extrairEventos,combinarFontes}=await import('../Calendario/scripts/fontes-eventos.mjs');
 const cartao=(id,link,ini,fim)=>card.replace('"novo"',`"${id}"`).replace('/events/new/',link).replace('2026-11-20T10:00:00',ini).replace('2026-11-20T20:00:00',fim);
 const html=extrairEventos(cartao('a','/events/new/','2026-11-20T10:00:00','2026-11-20T21:00:00')+cartao('b','/events/sem-data/','2026-11-21T10:00:00','2026-11-21T20:00:00')+cartao('c','/events/so-html/','2026-11-22T10:00:00','2026-11-22T20:00:00'));
 const sd=extrairScrapedDuck(sdJson(sdItem(),sdItem({eventID:'b',link:'https://leekduck.com/events/sem-data/',start:null,end:null})));
 const r=combinarFontes(sd,html);
 assert.equal(r.length,3);
 assert.match(r[0].problema,/Datas divergentes/); assert.equal(r[0].evento.fim,'2026-11-20T20:00:00');
 assert.equal(r[1].idFonte,'b'); assert.equal(r[1].evento.inicio,'2026-11-21T10:00:00');
 assert.equal(r[2].idFonte,'c');
 assert.deepEqual(combinarFontes(null,html),html); assert.deepEqual(combinarFontes(sd,null),sd);
 // Divergência não é aplicada: vira pendência.
 const {planejar}=await modulo, p=planejar({...entrada(),itens:[r[0]]});
 assert.deepEqual(p.alteracoes,[]); assert.match(p.pendencias[0].motivo,/Datas divergentes/);
});
test('executar: ScrapedDuck principal, HTML reserva com aviso; ambas fora = erro',async t=>{
 const {executar,avaliarFalhas}=await modulo, dir=preparar(t);
 const rotas=(sd,html)=>async url=>{const v=url.includes('ScrapedDuck')?sd:url.startsWith('https://leekduck.com/')?html:null;if(v instanceof Error||v===null)throw v||new Error('HTTP 404');return v;};
 let r=await executar({diretorio:dir,hoje:'2026-11-16',obter:rotas(sdJson(),card)});
 assert.equal(r.fontes.eventosFonte,'ScrapedDuck + Leek Duck'); assert.equal(r.alteracoes.length,1); assert.deepEqual(r.falhas,[]);
 r=await executar({diretorio:dir,hoje:'2026-11-16',obter:rotas(new Error('HTTP 503'),card)});
 assert.equal(r.fontes.eventosFonte,'Leek Duck (HTML)'); assert.equal(r.alteracoes.length,1);
 let a=avaliarFalhas(r.falhas,r.fontes.eventosFonte); assert.equal(a.codigo,0); assert.match(a.linhas[0],/^::warning /);
 r=await executar({diretorio:dir,hoje:'2026-11-16',obter:rotas('[{"x":1}]',new Error('HTTP 403'))});
 a=avaliarFalhas(r.falhas,r.fontes.eventosFonte); assert.equal(r.falhas.length,2); assert.equal(a.codigo,1); assert(a.linhas.every(l=>/^::error /.test(l)));
 // Arquivo local: só as fontes informadas (sem rede).
 r=await executar({diretorio:dir,hoje:'2026-11-16',json:sdJson(),obter:async()=>{throw new Error('sem rede');}});
 assert.equal(r.fontes.eventosFonte,'ScrapedDuck'); assert.deepEqual(r.falhas,[]);
});
// ---- Evento contínuo na fonte guardado em partes; lista "ignorar" da configuração ----
const cdDez={idFonte:'december-communityday2026',tituloFonte:'December Community Day 2026',categoria:'community_day',evento:{titulo:'Dia da Comunidade',inicio:'2026-12-12T14:00:00',fim:'2026-12-13T17:00:00',link:'https://leekduck.com/events/december-communityday2026/'}};
const dia=(d,o={})=>({titulo:'Dia da Comunidade',inicio:`2026-12-${d}T14:00:00`,fim:`2026-12-${d}T17:00:00`,link:'https://pokemongo.com/pt-BR/news/community-day-december-2026',...o});
test('representado por partes: só suprime pendência, nunca adiciona nem altera',async()=>{
 const {planejar}=await modulo, base={...entrada(),hoje:'2026-12-03',itens:[cdDez]};
 const ok=(rows)=>planejar({...base,anuais:{2026:{events:[],community_day:rows}}});
 let p=ok([dia(13),dia(12)]);
 assert.deepEqual(p.pendencias,[]); assert.deepEqual(p.alteracoes,[]); assert.deepEqual(p.dados[2026].community_day,[dia(13),dia(12)]);
 assert.deepEqual(p.representados.map(r=>[r.titulo,r.motivo]),[['December Community Day 2026','Representado por 2 registros']]);
 assert.deepEqual(p.estado.eventos,{});
 // Família pelo título ("Dia da Comunidade: X" conta) ou pelo link; partes não precisam ser contínuas.
 assert.equal(ok([dia(12,{titulo:'Dia da Comunidade: Dezembro'}),dia(13)]).pendencias.length,0);
 assert.equal(ok([dia(12,{titulo:'Dia da Comunidade: Vulpix'}),dia(13,{titulo:'Dia da Comunidade: Grookey'})]).representados.length,1);
 assert.equal(ok([dia(12,{titulo:'Outro',link:cdDez.evento.link}),dia(13,{titulo:'Outro 2',link:cdDez.evento.link})]).pendencias.length,0);
 // Não cobre o dia de término, só uma parte, parte fora do intervalo ou outra família: continua pendente.
 for(const rows of [[dia(12),dia(12,{inicio:'2026-12-12T18:00:00',fim:'2026-12-12T19:00:00'})],[dia(12),dia(13,{fim:'2026-12-13T18:00:00'})],
  [dia(13,{inicio:'2026-12-12T15:00:00'})],[dia(12),dia(13,{titulo:'Dia de Reides'})]]){
  const r=ok(rows); assert.equal(r.pendencias.length,1,JSON.stringify(rows)); assert.deepEqual(r.representados,[]); assert.deepEqual(r.alteracoes,[]);
 }
 // Sem registro nenhum, segue o fluxo normal (adiciona).
 assert.equal(ok([]).alteracoes.length,1);
});
test('representado por partes em raids: mesma ref, registros por dia em anos diferentes',async()=>{
 const {planejar}=await modulo, semana={inicio:'2026-12-28T06:00:00',fim:'2027-01-03T22:00:00'};
 const input={...entrada(),config:{...config,anosPermitidos:undefined},hoje:'2026-12-20',catalogo:catalogoRaids,
  itens:[{idFonte:'cd',categoria:'raid',evento:{titulo:'Raid: Cresselia and Darkrai',...semana,link:'https://leekduck.com/events/semana/'}}],
  anuais:{2026:{raid:[{ref:'raid_cresselia',inicio:'2026-12-28T10:00:00',fim:'2026-12-28T20:00:00'},{ref:'raid_darkrai',inicio:'2026-12-27T10:00:00',fim:'2026-12-30T20:00:00'}]},2027:{raid:[{ref:'raid_cresselia',inicio:'2027-01-03T10:00:00',fim:'2027-01-03T20:00:00'}]}}};
 const p=planejar(input);
 // Cresselia: 28/12 e 03/01 (representada por partes). Darkrai: registro que começa antes da semana não conta → pendente, sem adicionar.
 assert.deepEqual(p.representados.map(r=>[r.evento.ref,r.motivo]),[['raid_cresselia','Representado por 2 registros']]);
 assert.deepEqual(p.alteracoes,[]); assert.deepEqual(p.pendencias.map(x=>[x.evento.ref,x.motivo]),[['raid_darkrai','Chefe sem registro na escala diária']]);
});
test('escala diária: raid com vários chefes representada pelo grupo; chefes ausentes ficam pendentes',async()=>{
 const {planejar}=await modulo, nomes=['latias','latios','heatran','cobalion','terrakion','virizion','regieleki','regidrago'];
 const link='https://leekduck.com/events/pokemon-champions-celebration-5-star-raid-battles-december-2026/', pend='Chefe sem registro na escala diária';
 const cat={raid:nomes.map(n=>({['raid_'+n]:{titulo:'Raid: '+n[0].toUpperCase()+n.slice(1)}}))};
 const fonte={idFonte:'champions-5',tituloFonte:'Pokémon Champions Celebration 5-star Raid Battles',categoria:'raid',evento:{titulo:'Raid: Latias, Latios, Heatran, Cobalion, Terrakion, Virizion, Regieleki, and Regidrago',inicio:'2026-12-09T06:00:00',fim:'2026-12-15T22:00:00',link}};
 // Cada chefe num só dia (09: Latias e Latios ... 15: Regidrago).
 const dias={latias:9,latios:9,heatran:10,cobalion:11,terrakion:12,virizion:13,regieleki:14,regidrago:15};
 const reg=n=>({ref:'raid_'+n,inicio:`2026-12-${String(dias[n]).padStart(2,'0')}T06:00:00`,fim:`2026-12-${String(dias[n]).padStart(2,'0')}T22:00:00`});
 const escala=nomes.map(reg), sem=(...f)=>escala.filter(r=>!f.includes(r.ref.slice(5)));
 const ignorar=[{fonte:link,categoria:'raid',ate:'2026-12-15',motivo:'Aguardando escala diária'}];
 const plano=(rows,hoje='2026-12-03',ig)=>planejar({...entrada(),hoje,catalogo:cat,config:{...config,ignorar:ig},anuais:{2026:{raid:rows}},itens:[fonte]});
 let p=plano(escala);
 assert.deepEqual(p.pendencias,[]); assert.deepEqual(p.alteracoes,[]); assert.deepEqual(p.dados[2026].raid,escala); assert.deepEqual(p.estado.eventos,{});
 assert.deepEqual(p.representados.map(r=>[r.titulo,r.motivo,r.evento.refs.length]),[[fonte.tituloFonte,'Representado pela escala diária (8 registros)',8]]);
 // Parcial: só os ausentes ficam pendentes (inclusive sem o último dia); nada é adicionado para a semana inteira.
 for(const [rows,faltam] of [[sem('cobalion','virizion'),['cobalion','virizion']],[sem('regidrago'),['regidrago']],[[reg('heatran')],nomes.filter(n=>n!=='heatran')]]){
  p=plano(rows); assert.deepEqual(p.pendencias.map(x=>[x.evento.ref,x.motivo]),faltam.map(n=>['raid_'+n,pend])); assert.deepEqual(p.alteracoes,[]); assert.deepEqual(p.representados,[]);
 }
 // Todos presentes mas sem registro no dia de término: fluxo normal (pendência), sem adicionar.
 p=plano([...sem('regidrago'),{...reg('regidrago'),inicio:'2026-12-14T06:00:00',fim:'2026-12-14T22:00:00'}]);
 assert.equal(p.pendencias.length,8); assert.deepEqual(p.alteracoes,[]); assert.deepEqual(p.representados,[]);
 // Sem escala: comportamento atual (ignorado até a data; sem a regra, propõe a semana).
 p=plano([],'2026-12-03',ignorar); assert.equal(p.ignorados.length,8); assert.deepEqual(p.alteracoes,[]); assert.deepEqual(p.pendencias,[]);
 assert.equal(plano([]).alteracoes.length,8);
 // Depois do "ate", a escala publicada cobre o evento.
 p=plano(escala,'2026-12-16',ignorar);
 assert.deepEqual(p.ignorados,[]); assert.equal(p.ignorarExpirados.length,1); assert.deepEqual(p.pendencias,[]); assert.deepEqual(p.alteracoes,[]);
 assert.deepEqual(p.representados.map(r=>r.motivo),['Representado pela escala diária (8 registros)']);
});
test('ignorar: sem pendência nem proposta, com motivo; filtros, expiração e validação',async()=>{
 const {planejar,regrasIgnorar}=await modulo, link='https://leekduck.com/events/champions/';
 const champions={idFonte:'champions-id',tituloFonte:'Pokémon Champions Celebration 5-star Raid Battles',categoria:'raid',evento:{titulo:'Raid: Cresselia and Darkrai',inicio:'2026-12-09T06:00:00',fim:'2026-12-15T22:00:00',link}};
 const base={...entrada(),hoje:'2026-12-03',catalogo:catalogoRaids,anuais:{2026:{raid:[]}},itens:[champions,{...item(),evento:{...evento('New Event','https://leekduck.com/events/new/'),inicio:'2026-12-09T10:00:00',fim:'2026-12-09T20:00:00'}}]};
 const com=(ignorar,hoje='2026-12-03')=>planejar({...base,hoje,config:{...config,ignorar}});
 let p=com([{fonte:link,ate:'2026-12-15',motivo:'Aguardando escala diária'}]);
 assert.deepEqual(p.alteracoes.map(a=>a.categoria),['events']); assert.deepEqual(p.pendencias,[]);
 assert.deepEqual(p.ignorados.map(i=>[i.evento.ref,i.motivo,i.ate]),[['raid_cresselia','Aguardando escala diária','2026-12-15'],['raid_darkrai','Aguardando escala diária','2026-12-15']]);
 // Por eventID, link sem barra final e filtro por ref.
 assert.equal(com([{fonte:'champions-id',motivo:'x'}]).ignorados.length,2);
 p=com([{fonte:'https://leekduck.com/events/champions',ref:'raid_darkrai',motivo:'x'}]);
 assert.deepEqual(p.ignorados.map(i=>i.evento.ref),['raid_darkrai']); assert.deepEqual(p.alteracoes.filter(a=>a.categoria==='raid').map(a=>a.evento.ref),['raid_cresselia']);
 assert.equal(com([{fonte:link,categoria:'raid_mega',motivo:'x'}]).ignorados.length,0);
 // Item com problema (sem evento) também pode ser ignorado.
 assert.deepEqual(planejar({...base,config:{...config,ignorar:[{fonte:'quebrado',motivo:'x'}]},itens:[{idFonte:'quebrado',problema:'Data ausente'}]}).pendencias,[]);
 // "ate" inclusivo; depois disso a regra deixa de valer e é relatada como expirada.
 assert.equal(com([{fonte:link,ate:'2026-12-15',motivo:'x'}],'2026-12-15').ignorados.length,2);
 p=com([{fonte:link,ate:'2026-12-15',motivo:'Aguardando'}],'2026-12-16');
 assert.equal(p.ignorados.length,0); assert.deepEqual(p.ignorarExpirados,[{fonte:link,ate:'2026-12-15',motivo:'Aguardando'}]);
 for(const [ruim,msg] of [[{},/lista/],[[null],/ignorar\[0\] deve ser um objeto/],[[{fonte:link}],/ignorar\[0\] precisa de "motivo"/],[[{fonte:link,motivo:' '}],/motivo/],
  [[{motivo:'x'}],/"fonte"/],[[{fonte:'https://evil.example/events/x/',motivo:'x'}],/leekduck/],[[{fonte:link,motivo:'x',ate:'15/12/2026'}],/AAAA-MM-DD/],
  [[{fonte:link,motivo:'x',ate:'2026-02-30'}],/AAAA-MM-DD/],[[{fonte:link,motivo:'x',ref:'Raid X'}],/"ref" inválido/],[[{fonte:link,motivo:'x',ignorar:true}],/campo desconhecido "ignorar"/]])
  assert.throws(()=>regrasIgnorar(ruim,'2026-12-03'),msg,JSON.stringify(ruim));
});
test('executar: configuração "ignorar" inválida falha antes da rede; relatório lista ignorados, partes e expirados',async t=>{
 const {executar}=await modulo, dir=preparar(t), cfg=path.join(dir,'automacao/config.json');
 let chamadas=0;
 fs.writeFileSync(cfg,JSON.stringify({...config,ignorar:[{fonte:'x'}]}));
 await assert.rejects(executar({diretorio:dir,hoje:'2026-11-16',obter:async()=>{chamadas++;return card;}}),/ignorar\[0\] precisa de "motivo"/); assert.equal(chamadas,0);
 fs.writeFileSync(cfg,JSON.stringify({...config,ignorar:[{fonte:'https://leekduck.com/events/new/',motivo:'Teste <b>',ate:'2026-12-31'},{fonte:'velho',motivo:'Antigo',ate:'2026-01-01'}]}));
 const r=await executar({diretorio:dir,hoje:'2026-11-16',html:card});
 assert.deepEqual(r.alteracoes,[]); assert.deepEqual(r.pendencias,[]); assert.equal(r.ignorados.length,1); assert.equal(r.ignorarExpirados.length,1);
 const md=fs.readFileSync(r.relatorio,'utf8');
 assert.match(md,/## Ignorados\n\n- New Event \(2026-11-20T10:00:00 → 2026-11-20T20:00:00\): Teste b \(até 2026-12-31\)\n- EXPIRADO em 2026-01-01: velho \(Antigo\)/);
 assert.match(md,/## Representados por partes \(informativo\)/);
 assert.equal(fs.existsSync(path.join(dir,'importacoes/diaria/pendencias.md')),false);
});
test('pendências: arquivo da issue só existe com pendências, sanitizado e limitado',async t=>{
 const {executar,textoPendencias}=await modulo, dir=preparar(t), arq=path.join(dir,'importacoes/diaria/pendencias.md');
 const corpo=textoPendencias([{titulo:'<b>@alguem</b> `x`',evento:{inicio:'2026-11-20T10:00:00',fim:'2026-11-20T20:00:00'},motivo:'linha1\nlinha2'}],'2026-11-16');
 assert.ok(!/[<>]/.test(corpo)); assert.equal((corpo.match(/`/g)||[]).length,6); assert.match(corpo,/```text\n- b@alguem\/b x \(2026-11-20T10:00:00 → 2026-11-20T20:00:00\): linha1 linha2\n```/);
 const muitos=Array.from({length:2000},(_,i)=>({titulo:'Evento '+i+' '.repeat(50),motivo:'Título sem tradução confirmada'}));
 const grande=textoPendencias(muitos,'2026-11-16');
 assert.ok(grande.length<=60000); assert.match(grande,/pendência\(s\) omitida\(s\)/); assert.match(grande,/```\n\n\d+ pendência/);
 await executar({diretorio:dir,hoje:'2026-11-16',html:card.replace('New Event','Unknown Thing')});
 assert.match(fs.readFileSync(arq,'utf8'),/Unknown Thing \(2026-11-20T10:00:00 → 2026-11-20T20:00:00\): Título sem tradução confirmada/);
 await executar({diretorio:dir,hoje:'2026-11-16',html:card});
 assert.equal(fs.existsSync(arq),false);
});
