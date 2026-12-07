export function montarSeletorImagem(input){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const botao=el('button','Buscar');botao.type='button';botao.title='Buscar imagem ou ícone';botao.setAttribute('aria-label','Buscar imagem ou ícone');botao.setAttribute('aria-haspopup','dialog');
 const label=input.closest('label'),linha=el('div');linha.className='imagem-com-busca';label.append(linha);linha.append(input,botao);
 const modal=el('dialog');modal.className='modal-imagens';modal.setAttribute('aria-label','Escolher imagem ou ícone');label.after(modal);
 const topo=el('div');topo.className='modal-topo';const fechar=el('button','Fechar');fechar.type='button';topo.append(el('h2','Escolher imagem ou ícone'),fechar);modal.append(topo);
 const campo=(nome)=>{const label=el('label',nome),input=el('input');label.append(input);modal.append(label);return input;};
 const busca=campo('Pesquisar na pasta Assets');busca.type='search';busca.placeholder='Nome do Pokémon, evento ou ícone';
 const aviso=el('p');aviso.setAttribute('role','status');const grade=el('div');grade.className='grade-imagens';modal.append(aviso,grade);
 const mais=el('button','Mostrar mais');mais.type='button';modal.append(mais);
 const url=campo('Ou informar URL / caminho da imagem');url.placeholder='https://… ou ../Assets/imagem.png';
 const previa=el('div');previa.className='previa-imagem';const testar=el('button','Visualizar'),usar=el('button','Usar esta imagem');testar.type=usar.type='button';usar.disabled=true;modal.append(testar,usar,previa);
 let imagens=[],limite=96;
 const normalizar=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 function escolher(valor){input.value=valor;input.dispatchEvent(new Event('input',{bubbles:true}));modal.close();}
 function listar(){const termos=normalizar(busca.value).split(/\s+/).filter(Boolean),lista=imagens.filter(i=>termos.every(t=>normalizar(i.nome).includes(t)));grade.replaceChildren();aviso.textContent=`${lista.length} imagens encontradas.`;mais.hidden=lista.length<=limite;for(const item of lista.slice(0,limite)){const b=el('button');b.type='button';const img=el('img');img.src=item.img;img.alt='';img.loading='lazy';img.onerror=()=>{img.remove();b.disabled=true;};b.title=item.nome;b.setAttribute('aria-label',item.nome);b.append(img);b.onclick=()=>escolher(item.img);grade.append(b);}}
 busca.oninput=()=>{limite=96;listar();};mais.onclick=()=>{limite+=96;listar();};
 url.oninput=()=>{usar.disabled=true;previa.replaceChildren();};
 testar.onclick=()=>{usar.disabled=true;previa.replaceChildren();try{const valor=url.value.trim(),u=new URL(valor,document.baseURI);if(!valor||!['http:','https:'].includes(u.protocol))throw Error();const img=el('img');img.alt='Prévia da imagem';img.onload=()=>{if(url.value.trim()===valor){usar.disabled=false;usar.onclick=()=>escolher(valor);}};img.onerror=()=>previa.replaceChildren(el('p','Não foi possível carregar esta imagem. Confira o endereço.'));img.src=u.href;previa.append(img);}catch{previa.append(el('p','Informe uma URL HTTP(S) ou um caminho de imagem válido.'));}};
 botao.onclick=async()=>{modal.showModal();busca.focus();url.value=input.value;usar.disabled=true;previa.replaceChildren();aviso.textContent='Carregando imagens…';try{const r=await fetch('/api/imagens',{cache:'no-store'});if(!r.ok)throw Error();const dados=await r.json();if(!Array.isArray(dados.imagens))throw Error();imagens=dados.imagens;limite=96;listar();}catch{imagens=[];grade.replaceChildren();mais.hidden=true;aviso.textContent='Para pesquisar Assets, reinicie o servidor de revisão e abra a página em http://127.0.0.1:8890/admin/eventos.html. Você também pode informar uma URL abaixo.';}};
 fechar.onclick=()=>modal.close();modal.addEventListener('close',()=>botao.focus());
 for(const tipo of ['input','change'])modal.addEventListener(tipo,e=>e.stopPropagation());
}
