import {traduzirTitulo} from './traducoes-eventos.mjs';
export const normalizar = valor => String(valor||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function buscarRegistros(registros,proposta,{texto='',ano='',categoria='',aliases={},catalogo={}}={}){
 const nomes=e=>[e.titulo,e.titulo_alt,e.ref,catalogo[e.ref]?.titulo].filter(Boolean).flatMap(v=>[normalizar(v),normalizar(traduzirTitulo(v,aliases))]);
 const pn=nomes(proposta.evento||{}),pe=proposta.evento||{};
 const termos=normalizar(texto).split(' ').filter(Boolean);
 return registros.map((r,index)=>{
  if(ano&&String(r.ano)!==String(ano)||categoria&&r.categoria!==categoria)return null;
  const rn=nomes(r.evento),hay=rn.join(' ');
  if(!termos.every(t=>hay.includes(t)))return null;
  let pontos=0;const motivos=[];
  if(pe.ref&&pe.ref===r.evento.ref){pontos+=100;motivos.push('Mesma referência');}
  if(pn.some(n=>rn.includes(n))){pontos+=70;motivos.push('Mesmo nome ou tradução');}
  else {const palavras=new Set(pn.join(' ').split(' ').filter(t=>t.length>3));const comuns=[...palavras].filter(t=>hay.split(' ').includes(t)).length;if(comuns){pontos+=Math.min(comuns*5,20);motivos.push('Nome semelhante');}}
  if(r.categoria===proposta.categoria){pontos+=10;motivos.push('Mesma categoria');}
  const a=Date.parse(pe.inicio),b=Date.parse(pe.fim),c=Date.parse(r.evento.inicio),d=Date.parse(r.evento.fim);
  if([a,b,c,d].every(Number.isFinite)&&a<=d&&c<=b){pontos+=30;motivos.push('Mesmo período');}
  else if(Number.isFinite(a)&&Number.isFinite(c)&&Math.abs(a-c)<=7*86400000){pontos+=10;motivos.push('Datas próximas');}
  return {index,registro:r,pontos,motivos};
 }).filter(Boolean).sort((a,b)=>b.pontos-a.pontos||a.index-b.index);
}

export function montarBusca({alvo,obterRegistros,proposta,aliases,catalogo,selecionar}){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const antigo=alvo.parentElement,compacto=el('div');compacto.className='registro-atual-compacto campo-alvo';antigo.replaceWith(compacto);antigo.classList.remove('campo-alvo');compacto.append(antigo);
 const abrir=el('button','Buscar registro');abrir.type='button';abrir.setAttribute('aria-haspopup','dialog');compacto.append(abrir);
 const modal=el('dialog');modal.className='modal-busca-registro';modal.setAttribute('aria-label','Buscar registro atual');compacto.append(modal);
 const topo=el('div');topo.className='modal-topo';const fechar=el('button','Fechar busca');fechar.type='button';topo.append(el('h2','Buscar registro atual'),fechar);modal.append(topo);
 const area=el('section');area.className='busca-registro';modal.append(area);
 fechar.onclick=()=>modal.close();modal.addEventListener('close',()=>abrir.focus());
 const selecionado=el('p'),filtros=el('div');filtros.className='filtros-registro';
 const campo=(nome,tag)=>{const label=el('label',nome),input=el(tag);label.append(input);filtros.append(label);return input;};
 const texto=campo('Buscar nome ou referência','input');texto.type='search';texto.placeholder='Digite parte do nome…';
 const ano=campo('Ano','select'),categoria=campo('Categoria','select');
 const options=(select,values)=>{select.append(new Option('Todos',''));for(const v of values)select.append(new Option(String(v),String(v)));};
 const registros=obterRegistros();options(ano,[...new Set(registros.map(r=>r.ano))].sort());options(categoria,[...new Set(registros.map(r=>r.categoria))].sort());
 ano.value=String(proposta.ano||proposta.evento?.inicio?.slice(0,4)||'');categoria.value=proposta.categoria||'';
 const todos=el('button','Buscar em todos os registros'),limpar=el('button','Desvincular registro');todos.type=limpar.type='button';
 const resultados=el('div');resultados.className='resultados-registro';const contagem=el('p');contagem.setAttribute('role','status');
 const acoes=el('div');acoes.className='acoes-comparacao';acoes.append(todos,limpar);area.append(selecionado,filtros,acoes,contagem,resultados);
 let limite=8;
 const nome=e=>e.titulo_alt||e.titulo||catalogo[e.ref]?.titulo||e.ref||'Sem título';
 const data=v=>v?String(v).replace(/^(\d{4})-(\d{2})-(\d{2})T/,'$3/$2/$1 ').replace(/:00$/,''):'Não informado';
 function atualizar(){
  const registros=obterRegistros(),r=alvo.value===''?null:registros[Number(alvo.value)];selecionado.textContent=r?`Selecionado: ${nome(r.evento)} · ${r.categoria} · ${data(r.evento.inicio)}`:'Nenhum registro selecionado.';limpar.disabled=!r;
  const lista=buscarRegistros(registros,proposta,{texto:texto.value,ano:ano.value,categoria:categoria.value,aliases,catalogo});
  contagem.textContent=lista.length?`${lista.length} registros encontrados. Exibindo ${Math.min(limite,lista.length)} por compatibilidade.`:'Nenhum registro encontrado. Amplie os filtros ou altere a busca.';resultados.replaceChildren();
  for(const item of lista.slice(0,limite)){
   const r=item.registro,card=el('details'),resumo=el('summary',`${nome(r.evento)} · ${r.categoria} · ${data(r.evento.inicio)} → ${data(r.evento.fim)}`);
   card.append(resumo,el('p',item.motivos.join(' · ')||'Resultado da busca'),el('pre',JSON.stringify(r.evento,null,2)));
   const usar=el('button','Selecionar este registro');usar.type='button';usar.onclick=()=>{alvo.value=String(item.index);selecionar();alvo.dispatchEvent(new Event('change',{bubbles:true}));modal.close();};card.append(usar);resultados.append(card);
  }
  if(lista.length>limite){const mais=el('button','Mostrar mais');mais.type='button';mais.onclick=()=>{limite+=20;atualizar();};resultados.append(mais);}
 }
 for(const input of [texto,ano,categoria])input.addEventListener(input===texto?'input':'change',e=>{e.stopPropagation();limite=8;atualizar();});
 todos.onclick=()=>{ano.value='';categoria.value='';limite=8;atualizar();};
 limpar.onclick=()=>{alvo.value='';alvo.dispatchEvent(new Event('change',{bubbles:true}));atualizar();};
 alvo.addEventListener('change',atualizar);
 abrir.onclick=()=>{atualizar();modal.showModal();texto.focus();};
 return atualizar;
}
