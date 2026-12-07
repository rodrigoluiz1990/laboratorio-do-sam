const {test}=require('node:test');
const assert=require('node:assert/strict');
const modulo=import('../admin/comparar-campos.mjs');
test('copiar fonte incompleta preserva imagem e valores escolhidos',async()=>{
 const {copiarValores}=await modulo;
 const atual={titulo:'Evento traduzido',img:'../Assets/passe.jpg',link:'antigo'};
 assert.deepEqual(copiarValores(atual,{img:null,titulo:'',link:'novo'}),{...atual,link:'novo'});
 assert.equal(atual.link,'antigo');
});
test('escolha por campo permite combinar titulo atual e datas baixadas',async()=>{
 const {copiarValores}=await modulo;
 const atual={titulo:'Evento traduzido',inicio:'2026-11-01T10:00:00'};
 assert.deepEqual(copiarValores(atual,{titulo:'English title',inicio:'2026-11-02T10:00:00'},['inicio']),{...atual,inicio:'2026-11-02T10:00:00'});
});
test('referencia e titulo respeitam exclusividade do registro',async()=>{
 const {copiarValores}=await modulo;
 assert.deepEqual(copiarValores({titulo:'Mega',ref:''},{ref:'mega_latias'},['ref']),{titulo:'',ref:'mega_latias'});
 assert.deepEqual(copiarValores({titulo:'',ref:'mega_latias'},{titulo:'Evento'},['titulo']),{titulo:'Evento',ref:''});
 assert.equal(copiarValores({ref:'mega_latias'},{ref:''},['ref']).ref,'mega_latias');
});
