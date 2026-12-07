const {test}=require('node:test'),assert=require('node:assert/strict');
const modulo=import('../admin/preferencias-revisao.mjs');
test('reconhece tradução conhecida sem esconder mudanças de data ou link',async()=>{
 const {propostaJaAplicada}=await modulo;
 const e={titulo:'Into the Wild',inicio:'2026-11-09T10:00:00',fim:'2026-11-13T20:00:00',link:'https://example.com/event/wild'};
 const r=[{ano:2026,categoria:'events',evento:{...e,titulo:'Natureza Selvagem',img:'local.png'}}];
 assert(propostaJaAplicada({categoria:'events',evento:e},r));
 assert(!propostaJaAplicada({categoria:'events',evento:{...e,fim:'2026-11-14T20:00:00'}},r));
 assert(!propostaJaAplicada({categoria:'events',evento:{...e,link:'https://example.com/novo'}},r));
 assert(propostaJaAplicada({categoria:'events',evento:{...e,titulo:'Manual translation'}},r));
 const generico={...e,link:'https://example.com/'};
 assert(!propostaJaAplicada({categoria:'events',evento:{...generico,titulo:'Unrelated'}},[{...r[0],evento:generico}]));
 assert(!propostaJaAplicada({categoria:'events',evento:{...e,titulo:'Unrelated'}},[...r,{...r[0],evento:{...e,titulo:'Outro'}}]));
});
test('oculta eventos idênticos mas mantém mudanças e modelos para revisão',async()=>{
 const {propostaJaAplicada,chaveProposta}=await modulo;
 const item={categoria:'events',evento:{titulo:'Evento',inicio:'2026-11-20T10:00:00',fim:'2026-11-20T20:00:00',link:'https://example.com'}};
 const registros=[{ano:2026,categoria:'events',evento:{...item.evento,img:'local.png'}}];
 assert(propostaJaAplicada(item,registros));
 assert(!propostaJaAplicada({...item,evento:{...item.evento,link:'https://example.com/novo'}},registros));
 assert(!propostaJaAplicada(item,[{...registros[0],evento:{...item.evento,modelo:true}}]));
 assert.equal(chaveProposta({...item,ano:2026,acao:'adicionar'}),chaveProposta({...item,motivo:'Revisar'}));
});
test('rejeição persiste entre prévias e pode voltar a pendente',async()=>{
 const {preferenciasRevisao}=await modulo,mapa=new Map(),storage={getItem:k=>mapa.get(k),setItem:(k,v)=>mapa.set(k,v)};
 const item={ano:2026,categoria:'events',evento:{titulo:'Teste',inicio:'2026-11-20T10:00:00'}};
 preferenciasRevisao(storage).atualizar(item,'ignorar');
 const nova=preferenciasRevisao(storage);assert(nova.rejeitada({...item,motivo:'Nova consulta'}));
 assert(!nova.rejeitada({...item,evento:{...item.evento,link:'https://example.com/novo'}}));
 nova.atualizar(item,'pendente');assert(!preferenciasRevisao(storage).rejeitada(item));
});
test('ordem das propriedades não altera identidade e falha de gravação não finge sucesso',async()=>{
 const {chaveProposta,preferenciasRevisao}=await modulo;
 assert.equal(chaveProposta({evento:{titulo:'A',ref:'B'}}),chaveProposta({evento:{ref:'B',titulo:'A'}}));
 const prefs=preferenciasRevisao({getItem:()=>null,setItem:()=>{throw Error('Bloqueado');}}),item={evento:{titulo:'Teste'}};
 assert.throws(()=>prefs.atualizar(item,'ignorar'));assert(!prefs.rejeitada(item));
});
