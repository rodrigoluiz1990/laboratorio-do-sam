const {test}=require('node:test'),assert=require('node:assert/strict');
test('sugere categoria por título ou descrição em português e inglês',async()=>{
 const {sugerirCategoria}=await import('../admin/sugerir-categoria.mjs');
 for(const titulo of ['Eevee Community Day','Dia da Comunidade Clássico'])assert.equal(sugerirCategoria({evento:{titulo}}),'community_day');
 assert.equal(sugerirCategoria({categoria:'events',descricao:'Community Day',evento:{titulo:'Eevee'}}),'community_day');
 assert.equal(sugerirCategoria({evento:{titulo:'Super Mega Raid Day'}}),'raid_mega_super');
 assert.equal(sugerirCategoria({evento:{titulo:'Dia de Super Megarreides'}}),'raid_mega_super');
 assert.equal(sugerirCategoria({evento:{titulo:'Max Monday: Rhyhorn Dynamax'}}),'max_monday');
 assert.equal(sugerirCategoria({evento:{titulo:'Lapras Raid Day'}}),'raid');
});
test('preserva classificação específica e não inventa categoria para texto ambíguo',async()=>{
 const {sugerirCategoria}=await import('../admin/sugerir-categoria.mjs');
 assert.equal(sugerirCategoria({categoria:'raid_mega',evento:{titulo:'Raid Day'}}),'raid_mega');
 assert.equal(sugerirCategoria({descricao:'Community Day e Spotlight Hour'}),'');
 assert.equal(sugerirCategoria({categoria:'events',evento:{titulo:'Evento desconhecido'}}),'events');
});
