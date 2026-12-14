// buscaEventos.js
// Estado compartilhado (dataAtual, termoBuscaGlobal) e regra de correspondência ficam em dados.js.

const inputBusca = document.getElementById("buscaEvento");
const listbox = document.getElementById("listboxBusca");

let eventosBusca = [];            // Um item por evento, já ordenado
let promessaEventosBusca = null;  // Lista montada uma única vez
let resultadosSugestoes = [];
let sugestoesExibidas = 0;
let indiceSugestaoAtiva = -1;
let versaoBusca = 0;
const tamanhoLoteSugestoes = 10;

// Monta a lista da busca: um item por evento (não por dia), sem modelos,
// com refs resolvidas em qualquer categoria e o ícone calculado uma vez.
// Ordem: próximos/em andamento por data de início; depois os passados, do mais recente ao mais antigo.
function coletarEventosParaBusca(dados = dadosGlobais) {
  const metaCategorias = metaGlobais?.meta?.categorias || {};
  const agora = Date.now();

  const lista = coletarEventos(dados, { raidsData: raidsGlobais, metaCategorias })
    .filter(evento => evento.titulo)
    .map(evento => ({
      titulo: evento.titulo,
      tituloExibido: evento.tituloExibido,
      categoria: evento.categoria,
      textoBusca: evento.textoBusca,
      img: imagemSegura(evento.img) || "../Assets/icon-default.png",
      inicio: evento.inicio,
      passado: evento.fim.getTime() < agora,
      ano: evento.inicio.getFullYear(),
      mes: evento.inicio.getMonth(),
    }));

  // Sugestões da data mais recente para a mais antiga
  return lista.sort((a, b) => b.inicio - a.inicio);
}

// Carrega os dados e monta a lista apenas na primeira busca
function obterEventosBusca() {
  if (!promessaEventosBusca) {
    promessaEventosBusca = carregarDadosGlobaisBusca().then(dados => {
      eventosBusca = coletarEventosParaBusca(dados);
      // Lista vazia (falha de carregamento) não fica memorizada.
      if (!eventosBusca.length) promessaEventosBusca = null;
      return eventosBusca;
    });
    promessaEventosBusca.catch(() => { promessaEventosBusca = null; });
  }
  return promessaEventosBusca;
}

function filtrarEventosBusca(lista, termo) {
  return lista.filter(ev => correspondeBusca(ev.textoBusca, termo));
}

// Vai para o mês do evento e aplica o termo como filtro do calendário
function irParaEvento(ev, termo) {
  versaoBusca++;
  fecharSugestoes();
  termoBuscaGlobal = termo;
  navegarPara(ev.ano, ev.mes);
}

// Busca pelo texto digitado (botão Buscar ou Enter sem sugestão ativa)
async function executarBusca() {
  const termoBusca = inputBusca.value.trim();
  if (!termoBusca) return;

  const resultados = filtrarEventosBusca(await obterEventosBusca(), termoBusca);

  if (resultados.length === 0) {
    alert("Evento não encontrado");
    return;
  }

  // 👉 vai para o mês da próxima ocorrência ou, se não houver, da mais recente
  const proximos = resultados.filter(ev => !ev.passado);
  irParaEvento(proximos.length ? proximos[proximos.length - 1] : resultados[0], termoBusca);
}

// Evento click do botão Buscar
document.getElementById("btnBuscar").addEventListener("click", executarBusca);

// =====================
// SUGESTÕES (COMBOBOX)
// =====================
function fecharSugestoes() {
  listbox.style.display = "none";
  inputBusca.setAttribute("aria-expanded", "false");
  inputBusca.removeAttribute("aria-activedescendant");
  indiceSugestaoAtiva = -1;
}

function abrirSugestoes() {
  listbox.style.display = "block";
  inputBusca.setAttribute("aria-expanded", "true");
}

// Único listener de digitação: qualquer edição desfaz o filtro da busca anterior
// (sem mudar o mês exibido) e atualiza as sugestões.
inputBusca.addEventListener("input", async () => {
  const versao = ++versaoBusca;
  resultadosSugestoes = [];
  sugestoesExibidas = 0;
  listbox.innerHTML = "";
  listbox.scrollTop = 0;
  fecharSugestoes();

  if (termoBuscaGlobal || dataDestacada) {
    termoBuscaGlobal = "";
    dataDestacada = "";
    carregarEvents();
  }

  const termo = inputBusca.value.trim();
  if (termo.length < 2) return;

  // 🔥 garante que os dados existam
  const lista = await obterEventosBusca();
  if (versao !== versaoBusca) return;

  resultadosSugestoes = filtrarEventosBusca(lista, termo);
  if (resultadosSugestoes.length === 0) return;

  abrirSugestoes();
  adicionarSugestoes();
});

function criarItemSugestao(ev, indice) {
  const item = document.createElement("div");
  item.className = "listbox-item";
  item.id = `sugestao-busca-${indice}`;
  item.setAttribute("role", "option");
  item.setAttribute("aria-selected", "false");

  const icone = document.createElement("div");
  icone.className = "listbox-icon";
  const img = document.createElement("img");
  img.src = ev.img;
  img.className = "listbox-icon";
  img.alt = "";
  icone.appendChild(img);

  const conteudo = document.createElement("div");
  conteudo.className = "listbox-conteudo";
  const titulo = document.createElement("div");
  titulo.className = "listbox-categoria";
  titulo.textContent = ev.tituloExibido || ev.titulo;
  conteudo.appendChild(titulo);

  const data = document.createElement("div");
  data.className = "listbox-data";
  data.textContent = ev.inicio.toLocaleDateString("pt-BR");

  item.appendChild(icone);
  item.appendChild(conteudo);
  item.appendChild(data);

  item.addEventListener("click", () => selecionarSugestao(ev));
  return item;
}

function adicionarSugestoes() {
  const fim = Math.min(sugestoesExibidas + tamanhoLoteSugestoes, resultadosSugestoes.length);
  for (let i = sugestoesExibidas; i < fim; i++) {
    listbox.appendChild(criarItemSugestao(resultadosSugestoes[i], i));
  }
  sugestoesExibidas = fim;
}

// A sugestão escolhida leva ao dia do evento e o destaca, sem filtrar os demais eventos
function selecionarSugestao(ev) {
  inputBusca.value = ev.tituloExibido || ev.titulo;
  const i = ev.inicio;
  dataDestacada = `${i.getFullYear()}-${String(i.getMonth() + 1).padStart(2, "0")}-${String(i.getDate()).padStart(2, "0")}`;
  rolarAteDestaque = true;
  irParaEvento(ev, "");
}

// Marca a sugestão ativa (aria-activedescendant), carregando o próximo lote se preciso
function ativarSugestao(indice) {
  if (!resultadosSugestoes.length) return;
  indice = Math.max(0, Math.min(indice, resultadosSugestoes.length - 1));
  while (indice >= sugestoesExibidas) adicionarSugestoes();

  listbox.children[indiceSugestaoAtiva]?.setAttribute("aria-selected", "false");
  indiceSugestaoAtiva = indice;
  const item = listbox.children[indice];
  item.setAttribute("aria-selected", "true");
  inputBusca.setAttribute("aria-activedescendant", item.id);
  item.scrollIntoView?.({ block: "nearest" });
}

inputBusca.addEventListener("keydown", (e) => {
  const aberta = listbox.style.display === "block";

  switch (e.key) {
    case "ArrowDown":
      if (!resultadosSugestoes.length) return;
      e.preventDefault();
      if (!aberta) abrirSugestoes();
      ativarSugestao(indiceSugestaoAtiva + 1);
      break;
    case "ArrowUp":
      if (!aberta) return;
      e.preventDefault();
      ativarSugestao(indiceSugestaoAtiva - 1);
      break;
    case "Enter":
      e.preventDefault();
      if (aberta && indiceSugestaoAtiva >= 0) {
        selecionarSugestao(resultadosSugestoes[indiceSugestaoAtiva]);
      } else {
        executarBusca();
      }
      break;
    case "Escape":
      if (aberta) {
        e.preventDefault();
        fecharSugestoes();
      }
      break;
  }
});

listbox.addEventListener("scroll", () => {
  if (listbox.scrollTop + listbox.clientHeight >= listbox.scrollHeight - 30) {
    adicionarSugestoes();
  }
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".search-container")) {
    fecharSugestoes();
  }
});
