const {test}=require('node:test'),assert=require('node:assert/strict');
test('ano segue datas e preserva ano válido em evento que cruza dezembro',async()=>{
 const {anoDoEvento}=await import('../admin/ano-evento.mjs');
 assert.equal(anoDoEvento({inicio:'2027-01-02T10:00:00',fim:'2027-01-02T20:00:00'},2026),2027);
 assert.equal(anoDoEvento({inicio:'2026-12-25T10:00:00',fim:'2027-01-02T20:00:00'},2027),2027);
 assert.equal(anoDoEvento({},2026),2026);
});
test('revisão usa anos da janela mais anosRevisao, ou a lista explícita',async()=>{
 const {anosDaRevisao}=await import('../admin/ano-evento.mjs');
 assert.deepEqual(anosDaRevisao({diasPassados:30,diasFuturos:90,anosRevisao:[2025]},'2027-12-20'),[2025,2027,2028]);
 assert.deepEqual(anosDaRevisao({anosPermitidos:[2026],anosRevisao:[2027]},'2030-01-01'),[2026,2027]);
});
test('normaliza links HTTP(S) e preserva caminhos de Assets e valores inválidos',async()=>{
 const {normalizarUrl}=await import('../admin/ano-evento.mjs');
 assert.equal(normalizarUrl("https://Exemplo.com/New Year's"),'https://exemplo.com/New%20Year%27s');
 assert.equal(normalizarUrl('../Assets/a.png'),'../Assets/a.png');
 assert.equal(normalizarUrl('javascript:alert(1)'),'javascript:alert(1)');
});
