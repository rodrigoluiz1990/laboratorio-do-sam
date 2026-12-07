import {diasDoMes,apareceNoDia,destaque,horarioDoEvento,imagemDaProposta} from './calendario-revisao.mjs';
import {traduzirTitulo} from './traducoes-eventos.mjs';
import {montarComparacao} from './comparar-campos.mjs';
import {montarBusca} from './busca-registros.mjs';
import {preferenciasRevisao,chaveProposta,propostaJaAplicada} from './preferencias-revisao.mjs';
import {anoDoEvento,anosDaRevisao,normalizarUrl} from './ano-evento.mjs';
import {sugerirCategoria} from './sugerir-categoria.mjs';
const preferencias=preferenciasRevisao({getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)});
const $ = id => document.getElementById(id);
let mesAtual=new Date(new Date().getFullYear(),new Date().getMonth(),1),selecionado=null;
let nomesRefs={},configAtual={},catalogoAtual={},metaAtual={};
let registros=[], categorias=[], cartoes=[],proximoIdCartao=0;
let salvando=false;
let preferenciasSalvas={};
const tiposCalendario=new Set(['novo','alterado','excluido','pendencia','atual']);
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
async function json(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw new Error(`${url}: HTTP ${r.status}`);return r.json();}
function campo(box,nome,value='',tipo='text') {const label=el('label',nome), input=el('input');input.type=tipo;input.value=value;label.append(input);box.append(label);return input;}
function select(box,nome,options){const label=el('label',nome),s=el('select');for(const [value,text] of options){const o=el('option',text);o.value=value;s.append(o);}label.append(s);box.append(label);return s;}
async function carregar(previa){
 if(!Array.isArray(previa.alteracoes)||!Array.isArray(previa.pendencias))throw new Error('Formato de prévia inválido.');
 const config=await json('../Calendario/automacao/config.json'),meta=await json('../Calendario/meta.json');
 try{preferenciasSalvas=(await json('/api/preferencias')).decisoes||{};}catch{preferenciasSalvas={};}
 config.anosPermitidos=anosDaRevisao(config);
 const catalogo=await json('../Calendario/raids.json');
 nomesRefs=Object.assign({},...Object.values(catalogo).flat());configAtual=config;catalogoAtual=catalogo;
 metaAtual=meta.meta.categorias;
 $('categoria-filtro').replaceChildren();for(const c of ['', 'season','go_pass',...Object.keys(metaAtual)]){const o=el('option',c?metaAtual[c]?.label||({season:'Temporada',go_pass:'Passe GO'}[c]):'Todas');o.value=c;$('categoria-filtro').append(o);}
 categorias=['season','go_pass',...Object.keys(meta.meta.categorias)];registros=[];
 for(const ano of config.anosPermitidos){const dados=await json(`../Calendario/${ano}.json`);for(const [categoria,rows]of Object.entries(dados[ano]))for(const evento of rows)registros.push({ano,categoria,evento});}
 $('editor').close();$('editor-conteudo').replaceChildren();$('lista').replaceChildren();cartoes=[];selecionado=null;
 const items=[...previa.alteracoes.map(x=>({...x,tipo:x.acao==='link'?'link':'novo'})),...previa.pendencias.map(x=>({...x,tipo:'pendencia'}))];
 const chaves=new Set();let omitidos=0;
 for(const item of items){const chave=chaveProposta(item);if(propostaJaAplicada(item,registros,config.aliases)||chaves.has(chave)){omitidos++;continue;}chaves.add(chave);if(Object.hasOwn(preferenciasSalvas,chave))preferencias.atualizar(item,preferenciasSalvas[chave]);criarCartao(item,config,catalogo);}
 if(/^\d{4}-\d\d-\d\d$/.test(previa.hoje)){const [a,m]=previa.hoje.split('-').map(Number);mesAtual=new Date(a,m-1,1);}
 $('status').textContent=`Consulta: ${previa.hoje}. ${cartoes.length} itens para revisão. ${omitidos} propostas iguais ou repetidas omitidas.\n`+(previa.falhas||[]).map(f=>`${f.fonte}: ${f.erro}`).join('\n');$('exportar').disabled=false;filtrar();
}
function criarCartao(item,config=configAtual,catalogo=catalogoAtual){
  const article=el('article');article.dataset.tipo=item.tipo;
  const e=item.evento||{},nome=item.titulo||e.titulo||e.ref||'Evento sem dados';
  article.append(el('h2',nome));
  if(!item.manual)article.append(el('p',item.motivo|| (item.tipo==='link'?'Atualização de link':'Proposta de adição')));
  const detalhes=el('details'),resumo=el('summary','Comparação JSON e dados da fonte');detalhes.append(resumo,el('h3','Fonte'),el('pre',JSON.stringify(item.evento||{antes:item.antes,depois:item.depois},null,2)));
  const fonte=item.depois||e.link;
  const operacao=select(article,'Operação',[['adicionar','Adicionar evento'],['substituir','Substituir registro existente'],['remover','Remover registro existente']]);
  const alvo=select(article,'Registro atual (para substituir ou remover)',[['','Selecione explicitamente'],...registros.map((r,i)=>[String(i),`${r.ano} · ${r.categoria} · ${r.evento.titulo||r.evento.ref} · ${r.evento.inicio}`])]);
  const antes=el('pre','Nenhum registro selecionado.');detalhes.append(el('h3','Atual'),antes);
  const box=el('div');box.className='campos';article.append(box);
  box.append(operacao.parentElement,alvo.parentElement);alvo.parentElement.className='campo-alvo';
  const ano=select(box,'Ano',config.anosPermitidos.map(a=>[String(a),String(a)]));
  const anoInicial=anoDoEvento(e,item.ano||ano.value);if(config.anosPermitidos.includes(anoInicial))ano.value=String(anoInicial);
  const categoria=select(box,'Categoria',[['','Selecione'],...categorias.map(c=>[c,c])]);categoria.value=sugerirCategoria(item);
  const campos={};for(const k of ['titulo','ref','titulo_alt','inicio','fim','link','img'])campos[k]=campo(box,k==='img'?'Imagem (img)':k,e[k]||'');
  campos.img.placeholder='../Assets/imagem.jpg ou https://…';
  const traduzir=el('button','Traduzir');traduzir.type='button';traduzir.title='Traduzir nome para português';const avisoTraducao=el('p');avisoTraducao.className='aviso-traducao';avisoTraducao.setAttribute('role','status');
  const tituloLabel=campos.titulo.parentElement;tituloLabel.className='campo-titulo';const tituloLinha=el('div');tituloLinha.className='titulo-com-traducao';tituloLabel.append(tituloLinha);tituloLinha.append(campos.titulo,traduzir);
  box.replaceChildren(operacao.parentElement,alvo.parentElement,ano.parentElement,categoria.parentElement,campos.ref.parentElement,tituloLabel,campos.titulo_alt.parentElement,campos.img.parentElement,campos.inicio.parentElement,campos.fim.parentElement,campos.link.parentElement);
  traduzir.onclick=()=>{const input=campos.titulo.value?campos.titulo:campos.titulo_alt;const anterior=input.value;input.value=traduzirTitulo(anterior,config.aliases);avisoTraducao.textContent=input.value===anterior?'Nome sem tradução cadastrada. Você pode editar o título manualmente.':'Tradução sugerida. Confira o nome antes de aprovar.';if(input.value!==anterior){renderizar();}};article.append(avisoTraducao);
  article.append(el('p','Para raids com referência, preencha ref e deixe titulo vazio. Datas: AAAA-MM-DDTHH:mm:ss. Para dividir um evento em dias, exporte e aplique uma parte; depois revise novamente a outra data.'));
  const refs=el('datalist');refs.id='refs-'+proximoIdCartao++;
  for(const rows of Object.values(catalogo))for(const r of rows){const o=el('option');o.value=Object.keys(r)[0];refs.append(o);}campos.ref.setAttribute('list',refs.id);article.append(refs);
  const decisao={value:'pendente'};
  const propostaJson=el('pre');detalhes.append(el('h3','Proposta editada'),propostaJson);article.append(detalhes);
  if(fonte){try{const u=new URL(fonte);if(['http:','https:'].includes(u.protocol)){const a=el('a','Conferir fonte');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';article.append(a);}}catch{}}
  const atualizar=()=>{const r=alvo.value===''?null:registros[Number(alvo.value)];antes.textContent=r?JSON.stringify(r.evento,null,2):'Nenhum registro selecionado.';if(r){ano.value=String(r.ano);categoria.value=r.categoria;for(const k of Object.keys(campos))campos[k].value=r.evento[k]||'';campos.img.value=imagemDaProposta(r.evento,e);if(item.tipo==='link')campos.link.value=item.depois;}};
  alvo.addEventListener('change',atualizar);
  if(item.tipo==='link'){operacao.value='substituir';const candidates=registros.map((r,i)=>({r,i})).filter(({r})=>r.ano===item.ano&&r.categoria===item.categoria&&(r.evento.titulo||r.evento.ref)===item.titulo&&(r.evento.link||'')===item.antes);if(candidates.length===1){alvo.value=String(candidates[0].i);atualizar();}}

  const c={item,operacao,alvo,ano,categoria,campos,decisao,article,propostaJson};
  const comparar=el('div');box.after(comparar);
  const baixado=item.manual?{}:{...e,ano:item.ano||(e.inicio?.match(/^\d{4}-/)?Number(e.inicio.slice(0,4)):undefined),categoria:item.categoria,...(item.tipo==='link'?{link:item.depois}:{})};
  c.atualizarComparacao=montarComparacao({container:comparar,controles:{ano,categoria,titulo:campos.titulo,titulo_alt:campos.titulo_alt,ref:campos.ref,inicio:campos.inicio,fim:campos.fim,img:campos.img,link:campos.link},baixado,obterAtual:()=>{const r=alvo.value===''?null:registros[Number(alvo.value)];return r?{...r.evento,ano:r.ano,categoria:r.categoria}:{};},alterar:()=>{renderizar();}});

  c.atualizarBusca=montarBusca({alvo,obterRegistros:()=>registros,proposta:{...item,categoria:categoria.value,evento:{...e,titulo:e.titulo||item.titulo}},aliases:config.aliases,catalogo:nomesRefs,selecionar:()=>{if(operacao.value==='adicionar')operacao.value='substituir';}});
  article.addEventListener('input',()=>renderizar());article.addEventListener('change',()=>renderizar());
  if(preferencias.rejeitada(item))decisao.value='ignorar';
  $('lista').append(article);cartoes.push(c);return c;
 }
function filtrar(){renderizar();}
function eventoCartao(c){
 const alvo=c.alvo.value===''?null:registros[Number(c.alvo.value)];
 const evento={...(c.operacao.value==='substituir'?alvo?.evento:c.item.evento)};
 for(const [k,v]of Object.entries(c.campos)){if(v.value.trim())evento[k]=v.value.trim();else delete evento[k];}
 // Mesma normalização do servidor; valores inválidos seguem como digitados para a validação explicar o erro.
 for(const k of ['link','img'])if(evento[k])evento[k]=normalizarUrl(evento[k]);
 return evento;
}
function eventoExibido(c){return c.operacao.value==='remover'&&c.alvo.value!==''?registros[Number(c.alvo.value)].evento:eventoCartao(c);}
function tipoCartao(c){return destaque({acao:c.operacao.value,decisao:c.decisao.value,tipo:c.item.tipo});}
function nomeEvento(e){return e.titulo_alt||e.titulo||nomesRefs[e.ref]?.titulo||e.ref||'Evento sem título';}
const rotulos={novo:'+ Novo',alterado:'↻ Alterado',excluido:'− Exclusão proposta',pendencia:'? Revisar',ignorado:'Rejeitado'};
function abrir(c){
 c.atualizarBusca?.();
 const atual=$('editor-conteudo').firstElementChild;if(atual)$('lista').append(atual);
 selecionado=cartoes.indexOf(c);$('editor-conteudo').append(c.article);$('editor-titulo').textContent=nomeEvento(eventoCartao(c));
 if(!$('editor').open)$('editor').showModal();
 renderizar();
}
function localizar(c){
 $('busca').value='';$('categoria-filtro').value='';
 selecionado=cartoes.indexOf(c);const e=eventoExibido(c),inicio=e.inicio;
 if(!/^\d{4}-\d\d-\d\d/.test(inicio||'')){abrir(c);return;}
 const [a,m]=inicio.slice(0,10).split('-').map(Number);mesAtual=new Date(a,m-1,1);renderizar();
 requestAnimationFrame(()=>{const bloco=document.querySelector(`[data-cartao="${selecionado}"]`);bloco?.scrollIntoView({block:'center',behavior:'smooth'});bloco?.focus({preventScroll:true});});
}
function renderizar(){
 try{for(const c of cartoes)preferencias.atualizar(c.item,c.decisao.value);}catch{$('status').textContent='Não foi possível guardar as rejeições neste navegador. Verifique se o armazenamento local está permitido.';}
 const ativo=cartoes[selecionado];
 if(ativo&&ativo.operacao.value!=='remover'){const destino=anoDoEvento(eventoCartao(ativo),ativo.ano.value);if(configAtual.anosPermitidos?.includes(destino))ativo.ano.value=String(destino);}
 ativo?.atualizarComparacao?.();
 for(const b of document.querySelectorAll('[data-decisao]')){b.disabled=!ativo;b.setAttribute('aria-pressed',String(ativo?.decisao.value===b.dataset.decisao));}
 if(ativo){$('decisao-atual').textContent='('+{aprovar:'Aprovado',ignorar:'Rejeitado nesta revisão',pendente:'Aguardando revisão'}[ativo.decisao.value]+')';const atual=ativo.alvo.value===''?null:registros[Number(ativo.alvo.value)]?.evento;const proposta=ativo.operacao.value==='remover'?{acao:'remover',evento:atual}:eventoCartao(ativo);$('json-atual').textContent=atual?JSON.stringify(atual,null,2):ativo.operacao.value==='adicionar'?'Evento novo: ainda não existe um registro atual selecionado.':'Selecione o registro atual que deseja substituir ou remover.';$('json-proposta').textContent=JSON.stringify(proposta,null,2);ativo.propostaJson.textContent=JSON.stringify(proposta,null,2);}
 else $('decisao-atual').textContent='';
 $('salvar').disabled=salvando||!cartoes.length;
 const mesSelect=$('mes-escolhido'),anoSelect=$('ano-escolhido');
 if(!mesSelect.options.length)for(let m=0;m<12;m++){const nome=new Date(2026,m,1).toLocaleDateString('pt-BR',{month:'long'});const o=el('option',nome.charAt(0).toUpperCase()+nome.slice(1));o.value=String(m);mesSelect.append(o);}
 const anos=[mesAtual.getFullYear(),new Date().getFullYear(),...(configAtual.anosPermitidos||[]),...registros.map(r=>r.ano)];
 anoSelect.replaceChildren();for(let a=Math.min(2016,...anos);a<=Math.max(...anos)+2;a++){const o=el('option',String(a));o.value=String(a);anoSelect.append(o);}
 mesSelect.value=String(mesAtual.getMonth());anoSelect.value=String(mesAtual.getFullYear());
 $('mes').textContent=mesAtual.toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
 $('pendencias').replaceChildren();$('calendario').replaceChildren();
 const visiveis=cartoes.filter(c=>$('filtro').value==='todos'||($('filtro').value==='pendencia'?c.decisao.value==='pendente':tipoCartao(c)===$('filtro').value));
 $('contagem').textContent=`${cartoes.filter(c=>c.decisao.value==='pendente').length} pendentes · ${cartoes.filter(c=>c.decisao.value==='aprovar').length} aprovados · ${cartoes.filter(c=>c.decisao.value==='ignorar').length} rejeitados`;
 for(const c of visiveis){const e=eventoCartao(c),tipo=tipoCartao(c),button=el('button');button.className='atalho '+tipo;button.append(el('strong',nomeEvento(e)),el('span',`${rotulos[tipo]} · ${c.decisao.value==='aprovar'?'Aprovado':c.decisao.value==='ignorar'?'Rejeitado':'Pendente'}`),el('small',e.inicio?e.inicio.slice(0,10):'Sem data — editar'));button.onclick=()=>localizar(c);$('pendencias').append(button);}
 if(!visiveis.length)$('pendencias').append(el('p','Nenhum item neste filtro.'));
 $('destaques').replaceChildren();
 const visiveisCalendario=cartoes.filter(c=>tiposCalendario.has(tipoCartao(c)));
 for(let i=0;i<mesAtual.getDay();i++){const n=el('div');n.className='dia vazio';$('calendario').append(n);}
 for(const dia of diasDoMes(mesAtual.getFullYear(),mesAtual.getMonth())){
  const celula=el('section');celula.className='day-cell';celula.setAttribute('aria-label',dia);const label=el('div',String(Number(dia.slice(-2))));label.className='day-label';celula.append(label);
  const alvos=new Set(visiveisCalendario.filter(c=>c.alvo.value!==''&&c.decisao.value!=='ignorar').map(c=>Number(c.alvo.value)));
  for(const [i,r]of registros.entries())if(tiposCalendario.has('atual')&&!alvos.has(i)&&apareceNoDia(r.evento,dia)){const b=el('button','Atual · '+nomeEvento(r.evento));b.className='evento atual';b._registro=r;b.onclick=()=>{const d=el('article');d.append(el('h2',nomeEvento(r.evento)),el('pre',JSON.stringify(r.evento,null,2)));const editar=el('button','Editar ou propor exclusão');editar.onclick=()=>{const c=criarCartao({manual:true,tipo:'pendencia',categoria:r.categoria,evento:r.evento,motivo:'Revisão manual de evento cadastrado.'});c.operacao.value='substituir';c.alvo.value=String(i);c.alvo.dispatchEvent(new Event('change'));abrir(c);};d.append(editar);const atual=$('editor-conteudo').firstElementChild;if(atual&&cartoes.some(c=>c.article===atual))$('lista').append(atual);$('editor-conteudo').replaceChildren(d);$('editor-titulo').textContent='Evento atual';selecionado=null;renderizar();$('editor').showModal();};celula.append(b);}
  for(const c of visiveisCalendario){const e=eventoCartao(c),alvo=c.alvo.value===''?null:registros[Number(c.alvo.value)]?.evento;const exibido=c.operacao.value==='remover'&&alvo?alvo:e;if(!apareceNoDia(exibido,dia))continue;
   const idx=cartoes.indexOf(c),tipo=tipoCartao(c),b=el('button',`${rotulos[tipo]} · ${nomeEvento(exibido)}${c.decisao.value==='aprovar'?' ✓ Aprovado':''}`);b.className='evento '+tipo+(selecionado===idx?' selecionado':'');b.dataset.cartao=idx;b.onclick=()=>abrir(c);celula.append(b);
  }
  for(const b of [...celula.querySelectorAll('button')]){
   const idx=b.dataset.cartao,c=idx===undefined?null:cartoes[Number(idx)];const info=b._registro;
   const evento=c?eventoExibido(c):info?.evento,categoria=c?(c.operacao.value==='remover'&&c.alvo.value!==''?registros[Number(c.alvo.value)].categoria:c.categoria.value):info?.categoria;
   if(!evento)continue;
   if(($('categoria-filtro').value&&categoria!==$('categoria-filtro').value)||!nomeEvento(evento).toLocaleLowerCase().includes($('busca').value.toLocaleLowerCase())){b.remove();continue;}
   const badge=c?rotulos[tipoCartao(c)]+(c.decisao.value==='aprovar'?' ✓':''):'Atual';
   b.classList.add('event');b.replaceChildren();const imgUrl=categoria==='raid_hour'?metaAtual.raid_hour?.icon:evento.img||nomesRefs[evento.ref]?.img||metaAtual[categoria]?.icon||(categoria==='go_pass'?'../Assets/gopass.png':null);
   if(imgUrl){const img=el('img');img.src=imgUrl;img.alt='';img.onerror=()=>img.remove();b.append(img);}
   const titulo=el('div');titulo.append(el('strong',nomeEvento(evento)));b.append(titulo);
   const dataCurta=value=>{if(!value)return '';const [a,m,d]=value.slice(0,10).split('-');return `${d}/${m}/${a}`;};
   const horario=el('div',['season','go_pass'].includes(categoria)?`(${dataCurta(evento.inicio)} – ${dataCurta(evento.fim)})`:horarioDoEvento(evento,dia));horario.className='event-time';const status=el('small',badge);status.className='revisao-badge';b.append(horario,status);
   if(['season','go_pass'].includes(categoria)){if(!$('destaques').querySelector(`[data-chave="${c?'c'+idx:'r'+registros.indexOf(info)}"]`)){b.dataset.chave=c?'c'+idx:'r'+registros.indexOf(info);b.classList.add('evento-destaque');$('destaques').append(b);}else b.remove();}
  }
  $('calendario').append(celula);
 }
}
$('anterior').onclick=()=>{mesAtual=new Date(mesAtual.getFullYear(),mesAtual.getMonth()-1,1);renderizar();};
$('proximo').onclick=()=>{mesAtual=new Date(mesAtual.getFullYear(),mesAtual.getMonth()+1,1);renderizar();};
$('hoje').onclick=()=>{mesAtual=new Date(new Date().getFullYear(),new Date().getMonth(),1);renderizar();};
for(const id of ['mes-escolhido','ano-escolhido'])$(id).onchange=()=>{mesAtual=new Date(Number($('ano-escolhido').value),Number($('mes-escolhido').value),1);renderizar();};
$('busca').oninput=renderizar;$('categoria-filtro').onchange=renderizar;
for(const b of document.querySelectorAll('[data-tipo-calendario]'))b.onclick=()=>{const tipo=b.dataset.tipoCalendario;if(tiposCalendario.has(tipo))tiposCalendario.delete(tipo);else tiposCalendario.add(tipo);b.setAttribute('aria-pressed',String(tiposCalendario.has(tipo)));renderizar();};
for(const b of document.querySelectorAll('[data-decisao]'))b.onclick=()=>{const c=cartoes[selecionado];if(c){c.decisao.value=b.dataset.decisao;renderizar();}};
function layout(valor){document.querySelector('.calendar-wrapper').dataset.layout=valor;for(const b of document.querySelectorAll('.layout-button'))b.setAttribute('aria-pressed',String(b.dataset.layout===valor));}
for(const b of document.querySelectorAll('.layout-button'))b.onclick=()=>layout(b.dataset.layout);
layout(matchMedia('(hover: none) and (pointer: coarse)').matches?'linhas':'colunas');
$('fechar').onclick=()=>$('editor').close();
$('editor').addEventListener('close',()=>{const article=$('editor-conteudo').firstElementChild;if(article&&cartoes.some(c=>c.article===article))$('lista').append(article);else $('editor-conteudo').replaceChildren();renderizar();});
renderizar();
$('filtro').addEventListener('change',filtrar);
async function tentar(fn){try{await fn();}catch(e){$('status').textContent=e.message;}}
$('carregar').onclick=()=>tentar(async()=>carregar(await json('../Calendario/importacoes/diaria/previa.json')));
$('arquivo').onchange=()=>tentar(async()=>{const f=$('arquivo').files[0];if(f)await carregar(JSON.parse(await f.text()));});
function coletarDecisoes(){
 const decisoes=cartoes.map(c=>{
  const alvo=c.alvo.value===''?null:registros[Number(c.alvo.value)];
  const evento=eventoCartao(c);
  if(c.decisao.value==='aprovar'&&c.operacao.value!=='adicionar'&&!alvo)throw new Error('Selecione o registro atual para substituir/remover: '+(c.item.titulo||c.item.evento?.titulo));
  return {propostaOriginal:c.item,chaveProposta:chaveProposta(c.item),decisao:c.decisao.value,acao:c.operacao.value,ano:Number(c.ano.value),categoria:c.categoria.value,alvo,evento,fonte:c.item.depois||c.item.evento?.link||null};
 });
 if(!decisoes.length)throw new Error('Nenhuma decisão para salvar.');
 return decisoes;
}
$('exportar').onclick=()=>tentar(async()=>{
 const decisoes=coletarDecisoes();
 const url=URL.createObjectURL(new Blob([JSON.stringify({versao:1,decisoes},null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='decisoes-calendario.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 $('status').textContent='Decisões exportadas. Valide pelo terminal antes de aplicar. O calendário ainda não foi alterado.';
});
$('fechar-aviso-salvar').onclick=()=>{$('aviso-salvar').hidden=true;};
function avisarSalvamento(texto,tipo,cartao=null){
 $('aviso-salvar').hidden=false;$('aviso-salvar').dataset.tipo=tipo;
 $('aviso-salvar-texto').textContent=texto;$('status').textContent=texto;
 const ir=$('ir-evento-erro');ir.hidden=!cartao;ir.onclick=cartao?()=>{$('filtro').value='pendencia';$('aviso-salvar').hidden=true;localizar(cartao);}:null;
}
$('salvar').onclick=async()=>{
 if(salvando)return;
 let gravado=false;
 try{
 const decisoes=coletarDecisoes(),enviados=[...cartoes];salvando=true;$('salvar').disabled=true;
 $('salvar').textContent='Salvando…';
 avisarSalvamento('Salvando decisões…','progresso');
 let sessao;
 try{sessao=await json('/api/sessao');if(!sessao.token)throw new Error();}
 catch{renderizar();throw new Error('Para salvar pelo botão, execute node Calendario/scripts/servidor-revisao.mjs e abra http://127.0.0.1:8890/admin/eventos.html. O Live Server permite somente a prévia.');}
 try{
  const r=await fetch('/api/salvar',{method:'POST',headers:{'Content-Type':'application/json','X-Revisao-Token':sessao.token},body:JSON.stringify({versao:1,decisoes})});
  const resultado=await r.json();if(!r.ok){const erro=new Error(resultado.erro||'Falha ao salvar');if(Number.isInteger(resultado.indiceDecisao)){erro.cartao=enviados[resultado.indiceDecisao];if(erro.cartao){erro.cartao.decisao.value='pendente';$('filtro').value='pendencia';}}throw erro;}
  gravado=true;
  const manter=cartoes.filter(c=>c.decisao.value!=='aprovar').map(c=>({c,alvo:c.alvo.value===''?null:registros[Number(c.alvo.value)]}));
  $('editor').close();for(const c of cartoes.filter(c=>c.decisao.value==='aprovar'))c.article.remove();cartoes=manter.map(x=>x.c);selecionado=null;
  registros=[];
  for(const ano of configAtual.anosPermitidos){const dados=await json(`../Calendario/${ano}.json`);for(const [categoria,rows]of Object.entries(dados[ano]))for(const evento of rows)registros.push({ano,categoria,evento});}
  for(const {c,alvo}of manter){c.alvo.replaceChildren();for(const [value,text]of [['','Selecione explicitamente'],...registros.map((r,i)=>[String(i),`${r.ano} · ${r.categoria} · ${nomeEvento(r.evento)} · ${r.evento.inicio}`])]){const o=el('option',text);o.value=value;c.alvo.append(o);}const idx=alvo?registros.findIndex(r=>JSON.stringify(r)===JSON.stringify(alvo)):-1;c.alvo.value=idx<0?'':String(idx);}
  $('json-atual').textContent='Alterações salvas. Selecione outro evento para comparar.';$('json-proposta').textContent='Nenhuma proposta selecionada.';
  avisarSalvamento(`Salvo com sucesso! ${resultado.quantidade} alteração(ões) no calendário e ${resultado.rejeitados||0} rejeição(ões) registrada(s). Preferências salvas para as próximas prévias. Backup: ${resultado.backup||'sem alteração no calendário'}. Nenhuma publicação no GitHub.`,'sucesso');
 }finally{renderizar();}
 }catch(e){avisarSalvamento(gravado?`As alterações foram salvas, mas não foi possível atualizar a tela: ${e.message}. Recarregue a página antes de continuar.`:`Não foi possível confirmar o salvamento: ${e.message}${e.cartao?'\nA proposta voltou para Pendências. Corrija e aprove novamente.':''}`,'erro',e.cartao);}
 finally{salvando=false;$('salvar').textContent='Salvar decisões';renderizar();}
};
