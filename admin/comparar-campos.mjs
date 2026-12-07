import {montarSeletorImagem} from './escolher-imagem.mjs';
export const temValor = valor => valor !== undefined && valor !== null && String(valor).trim() !== '';

// Valores ausentes nunca apagam uma escolha. Remover exige uma ação explícita.
export function copiarValores(sugerido, origem, campos = Object.keys(origem)) {
 const resultado={...sugerido};
 for(const campo of campos)if(temValor(origem[campo]))resultado[campo]=String(origem[campo]);
 if(campos.includes('ref')&&temValor(origem.ref))resultado.titulo='';
 else if(campos.includes('titulo')&&temValor(origem.titulo))resultado.ref='';
 return resultado;
}

export function montarComparacao({container,controles,baixado,obterAtual,alterar}) {
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const nomes={ano:'Ano',categoria:'Categoria',ref:'Referência',titulo:'Título',titulo_alt:'Título alternativo',img:'Imagem',inicio:'Início',fim:'Fim',link:'Link'};
 const area=el('section');area.className='comparacao-campos';area.setAttribute('aria-label','Escolha dos valores por campo');
 const acoes=el('div');acoes.className='acoes-comparacao';
 const todosAtual=el('button','Usar todos os atuais'),todosBaixado=el('button','Usar todos os baixados');
 for(const b of [todosAtual,todosBaixado])b.type='button';acoes.append(todosAtual,todosBaixado);
 area.append(acoes);
 const linhas=[];
 const valores=()=>Object.fromEntries(Object.entries(controles).map(([k,input])=>[k,input.value]));
 function escolher(origem,campos){
  const resultado=copiarValores(valores(),origem,campos);
  for(const [k,input]of Object.entries(controles))input.value=resultado[k]??'';
  alterar();atualizar();
 }
 todosAtual.onclick=()=>escolher(obterAtual(),Object.keys(controles));
 todosBaixado.onclick=()=>escolher(baixado,Object.keys(controles));
 function imagem(valor){
  if(!temValor(valor))return null;
  try{const url=new URL(valor,document.baseURI);if(!['http:','https:'].includes(url.protocol))return null;
   const img=el('img');img.src=url.href;img.alt='Prévia da imagem';img.loading='lazy';img.onerror=()=>{img.replaceWith(el('small','Não foi possível carregar a imagem.'));};return img;
  }catch{return null;}
 }
 for(const [campo,input]of Object.entries(controles)){
  const linha=el('div');linha.className='linha-comparacao';const titulo=el('h3',nomes[campo]||campo);const situacao=el('small');titulo.append(situacao);linha.append(titulo);
  const escolhas=[];
  for(const nome of ['Atual','Baixado']){const celula=el('div');celula.className='valor-origem';const botao=el('button');botao.type='button';botao.setAttribute('aria-label',`Usar ${nome.toLowerCase()} em ${nomes[campo]}`);const legenda=el('strong',nome),texto=el('span'),preview=el('div');botao.append(legenda,texto,preview);celula.append(botao);linha.append(celula);escolhas.push({botao,texto,preview,ultimo:undefined});}
  const sugerido=el('div');sugerido.className='valor-sugerido';sugerido.append(el('strong','Sugerido'));
  // Mantém o controle já existente, seus rótulos, datalist e botão Traduzir.
  const wrapper=input.closest('label');
  for(const node of [...wrapper.childNodes])if(node.nodeType===3)node.remove();
  input.setAttribute('aria-label',`${nomes[campo]||campo} sugerido`);
  sugerido.append(wrapper);
  if(campo==='img')montarSeletorImagem(input);
  const limpar=el('button','Limpar campo');limpar.type='button';limpar.className='limpar-campo';limpar.onclick=()=>{input.value='';alterar();atualizar();};sugerido.append(limpar);
  const previewSugerido=el('div');if(campo==='img')sugerido.append(previewSugerido);
  linha.append(sugerido);area.append(linha);
  escolhas[0].botao.onclick=()=>escolher(obterAtual(),[campo]);escolhas[1].botao.onclick=()=>escolher(baixado,[campo]);
  linhas.push({campo,input,linha,situacao,escolhas,previewSugerido,ultimo:undefined});
 }
 container.append(area);
 function atualizar(){
  const atual=obterAtual();todosAtual.disabled=!Object.values(atual).some(temValor);todosBaixado.disabled=!Object.values(baixado).some(temValor);
  for(const l of linhas){const a=atual[l.campo],b=baixado[l.campo],ambos=temValor(a)&&temValor(b),iguais=ambos&&String(a)===String(b);
   l.situacao.textContent=iguais?'Valores iguais':ambos?'Valores diferentes':temValor(a)?'Sem valor baixado':temValor(b)?'Sem valor atual':'Não informado';
   l.linha.classList.toggle('valores-diferentes',ambos&&!iguais);
   for(const [i,valor]of [a,b].entries()){const c=l.escolhas[i];c.texto.textContent=temValor(valor)?String(valor):'Não informado';c.botao.disabled=!temValor(valor);c.botao.setAttribute('aria-pressed',String(temValor(valor)&&l.input.value===String(valor)));
    if(l.campo==='img'&&c.ultimo!==valor){c.ultimo=valor;c.preview.replaceChildren();const img=imagem(valor);if(img)c.preview.append(img);}
   }
   if(l.campo==='img'&&l.ultimo!==l.input.value){l.ultimo=l.input.value;l.previewSugerido.replaceChildren();const img=imagem(l.input.value);if(img)l.previewSugerido.append(img);}
  }
 }
 area.addEventListener('input',atualizar);area.addEventListener('change',atualizar);atualizar();
 return atualizar;
}
