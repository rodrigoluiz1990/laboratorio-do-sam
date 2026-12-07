import {traduzirTitulo} from './traducoes-eventos.mjs';
const CHAVE='sam.revisao.rejeitados.v1';
function ordenar(valor){if(Array.isArray(valor))return valor.map(ordenar);if(valor&&typeof valor==='object')return Object.fromEntries(Object.keys(valor).sort().map(k=>[k,ordenar(valor[k])]));return valor;}
export function chaveProposta(item){
 return JSON.stringify(ordenar(item.evento?{categoria:item.categoria,evento:item.evento}:{ano:item.ano,categoria:item.categoria,titulo:item.titulo,antes:item.antes,depois:item.depois}));
}
export function propostaJaAplicada(item,registros,aliases={}){
 const nome=v=>traduzirTitulo(String(v||''),aliases).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 if(item.tipo==='link')return registros.some(r=>r.ano===item.ano&&r.categoria===item.categoria&&nome(r.evento.titulo||r.evento.ref)===nome(item.titulo)&&r.evento.link===item.depois);
 const e=item.evento;if(!e||!e.inicio||!e.fim||(!e.titulo&&!e.ref))return false;
 // Compara tudo o que a fonte informou; dados locais adicionais são preservados.
 const candidatos=registros.filter(r=>(!item.categoria||r.categoria===item.categoria)&&!r.evento.modelo&&Object.entries(e).filter(([k,v])=>!['titulo','titulo_alt'].includes(k)&&v!==undefined&&v!==null&&v!=='').every(([k,v])=>JSON.stringify(ordenar(r.evento[k]))===JSON.stringify(ordenar(v))));
 if(candidatos.some(r=>['titulo','titulo_alt'].every(k=>!e[k]||nome(r.evento[k])===nome(e[k]))))return true;
 // Tradução manual desconhecida: só reconhece pela mesma página específica,
 // com categoria, demais campos idênticos e um único registro correspondente.
 try{const u=new URL(e.link);return !!item.categoria&&candidatos.length===1&&!e.ref&&!candidatos[0].evento.ref&&['https:','http:'].includes(u.protocol)&&!/^\/(?:events?|feed)?\/?$/i.test(u.pathname);}catch{return false;}
}
export function preferenciasRevisao(storage){
 let rejeitados;
 try{const dados=JSON.parse(storage.getItem(CHAVE)||'[]');rejeitados=new Set(Array.isArray(dados)?dados.filter(x=>typeof x==='string').map(x=>{try{return chaveProposta(JSON.parse(x));}catch{return x;}}):[]);}catch{rejeitados=new Set();}
 return {
  rejeitada:item=>!item.manual&&rejeitados.has(chaveProposta(item)),
  atualizar(item,decisao){
   if(item.manual)return;
   const chave=chaveProposta(item),rejeitar=decisao==='ignorar';
   if(rejeitados.has(chave)===rejeitar)return;
   const novos=new Set(rejeitados);if(rejeitar)novos.add(chave);else novos.delete(chave);
   storage.setItem(CHAVE,JSON.stringify([...novos]));rejeitados=novos;
  }
 };
}
