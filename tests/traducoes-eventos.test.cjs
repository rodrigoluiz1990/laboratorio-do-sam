const {test}=require('node:test'),assert=require('node:assert/strict');
const modulo=import('../admin/traducoes-eventos.mjs');
test('traduz Raid Day sem alterar Pokémon ou a categoria Super Mega',async()=>{
 const {traduzirTitulo}=await modulo;
 assert.equal(traduzirTitulo('Raid Day'),'Dia de Reides');
 assert.equal(traduzirTitulo('raid day'),'Dia de Reides');
 assert.equal(traduzirTitulo('Lapras Raid Day'),'Dia de Reides: Lapras');
 assert.equal(traduzirTitulo('Raid Day: Lapras'),'Dia de Reides: Lapras');
 assert.equal(traduzirTitulo('Mega Raid Day'),'Dia de Megarreides');
 assert.equal(traduzirTitulo('Super Mega Raid Day'),'Dia de Super Megarreides');
 // Mesma grafia da categoria nos arquivos anuais ("Segundas Max: Pikachu").
 assert.equal(traduzirTitulo('[Canceled] Max Monday'),'[Cancelado] Segundas Max');
});
test('traduções preservam nomes de Pokémon e usam aliases confirmados',async()=>{const {traduzirTitulo}=await modulo;assert.equal(traduzirTitulo('Into the Wild'),'Natureza Selvagem');assert.equal(traduzirTitulo('Hora do Holofote: Grookey, Scorbunny, and Sobble'),'Hora do Holofote: Grookey, Scorbunny e Sobble');assert.equal(traduzirTitulo('Dia da Comunidade: December'),'Dia da Comunidade: Dezembro');assert.equal(traduzirTitulo('Nome desconhecido'),'Nome desconhecido');assert.equal(traduzirTitulo('New Event',{'New Event':'Nome revisado'}),'Nome revisado');});
test('nomes seguem a grafia dos arquivos anuais',async()=>{
 const {traduzirTitulo}=await modulo;
 for(const [en,pt] of [['December Community Day','Dia da Comunidade'],['December Community Day 2026','Dia da Comunidade'],['Vulpix Community Day','Dia da Comunidade: Vulpix'],['Vulpix Community Day Classic','Dia da Comunidade Clássico: Vulpix'],
  ['Riolu Hatch Day','Dia de Chocar Ovos: Riolu'],['Hatch Day','Dia de Chocar Ovos'],['Dynamax Deino during Max Monday','Segundas Max: Deino'],['Wimpod Spotlight Hour','Hora do Holofote: Wimpod'],
  ['Plusle and Minun Spotlight Hour','Hora do Holofote: Plusle e Minun'],['Oddish Research Day','Dia de Pesquisa: Oddish']])assert.equal(traduzirTitulo(en),pt,en);
 for(const en of ['Wimpod Spotlight Hour','December Community Day'])assert.doesNotMatch(traduzirTitulo(en),/Hora de Holofote|Comunitário|de Dezembro/);
});
