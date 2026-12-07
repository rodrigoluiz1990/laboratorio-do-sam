const {test}=require('node:test');
const assert=require('node:assert/strict');
const modulo=import('../admin/busca-registros.mjs');
const registros=[
 {ano:2026,categoria:'events',evento:{titulo:'Natureza Selvagem',inicio:'2026-11-09T10:00:00',fim:'2026-11-13T20:00:00'}},
 {ano:2026,categoria:'raid',evento:{ref:'latias',inicio:'2026-11-09T10:00:00',fim:'2026-11-13T20:00:00'}},
 {ano:2025,categoria:'events',evento:{titulo:'Natureza Selvagem',inicio:'2025-11-09T10:00:00',fim:'2025-11-13T20:00:00'}}
];
test('busca reconhece tradução e prioriza a ocorrência no período',async()=>{
 const {buscarRegistros}=await modulo;
 const lista=buscarRegistros(registros,{categoria:'events',evento:{titulo:'Into the Wild',inicio:'2026-11-09T10:00:00',fim:'2026-11-13T20:00:00'}});
 assert.equal(lista[0].index,0);assert(lista[0].motivos.includes('Mesmo nome ou tradução'));assert(lista[0].motivos.includes('Mesmo período'));
});
test('filtros preservam índice original e busca aceita nome do catálogo e acentos',async()=>{
 const {buscarRegistros}=await modulo;
 const lista=buscarRegistros(registros,{evento:{}},{ano:2026,categoria:'raid',texto:'LÁTÍAS',catalogo:{latias:{titulo:'Latias'}}});
 assert.deepEqual(lista.map(r=>r.index),[1]);
 assert.equal(buscarRegistros(registros,{evento:{}},{texto:'inexistente'}).length,0);
});
test('mesma referência tem prioridade e filtros podem ser ampliados',async()=>{
 const {buscarRegistros}=await modulo;
 assert.equal(buscarRegistros(registros,{evento:{ref:'latias'}})[0].index,1);
 assert.equal(buscarRegistros(registros,{evento:{}},{ano:2026,categoria:'events'}).length,1);
 assert.equal(buscarRegistros(registros,{evento:{}}).length,3);
});
