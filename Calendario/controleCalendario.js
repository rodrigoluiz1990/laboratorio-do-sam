// controleCalendario.js

const nomesMeses = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

// Limites de navegação derivados de anos.json; null enquanto não carregam (sem restrição).
let limitesCalendario = null;

// Recarrega os eventos após navegar (definida em inicializarControleCalendario).
let recarregarEventos = () => carregarEvents();

// Única fonte do texto do mês/ano no cabeçalho (ex: "Agosto de 2025") e dos selects
function atualizarTextoMesAno(data = dataAtual) {
  const ano = data.getFullYear();
  const mes = data.getMonth();

  const mesAno = document.getElementById("mesAno");
  if (mesAno) {
    mesAno.textContent = `${nomesMeses[mes]} de ${ano}`;
    mesAno.style.display = "block";
  }

  const selectMes = document.getElementById("selectMes");
  const selectAno = document.getElementById("selectAno");
  if (selectMes) selectMes.value = mes + 1;
  if (selectAno) selectAno.value = ano;
}

// Recria as opções do select de ano
function preencherSelectAno(anoMin, anoMax) {
  const selectAno = document.getElementById("selectAno");
  selectAno.innerHTML = "";
  for (let ano = anoMin; ano <= anoMax; ano++) {
    const option = document.createElement("option");
    option.value = ano;
    option.textContent = ano;
    selectAno.appendChild(option);
  }
}

// Primeiro ano/mês com eventos e último ano publicado em anos.json
async function carregarLimitesCalendario() {
  try {
    const anos = [...await carregarListaAnos()].sort((a, b) => a - b);
    if (!anos.length) return null;

    const anoMin = anos[0];
    const anoMax = anos[anos.length - 1];

    // O primeiro mês vem do evento mais antigo do primeiro ano (ex.: agosto de 2016).
    let mesMin = 0;
    try {
      const bloco = await carregarAno(anoMin);
      const meses = Object.values(bloco || {})
        .filter(Array.isArray)
        .flat()
        .filter(registro => registro && !registro.modelo)
        .map(registro => new Date(registro.inicio))
        .filter(data => !Number.isNaN(data.getTime()) && data.getFullYear() === anoMin)
        .map(data => data.getMonth());
      if (meses.length) mesMin = Math.min(...meses);
    } catch (e) {
      console.warn(`Não foi possível ler o primeiro mês de ${anoMin}:`, e);
    }

    return { anoMin, mesMin, anoMax, mesMax: 11 };
  } catch (e) {
    console.warn("Não foi possível carregar os limites do calendário:", e);
    return null;
  }
}

// Mantém ano/mês dentro dos limites conhecidos
function limitarAoIntervalo(ano, mes) {
  if (!limitesCalendario) return [ano, mes];
  const { anoMin, mesMin, anoMax, mesMax } = limitesCalendario;
  const indice = Math.min(
    Math.max(ano * 12 + mes, anoMin * 12 + mesMin),
    anoMax * 12 + mesMax
  );
  return [Math.floor(indice / 12), indice % 12];
}

// Navega para o mês informado: limita, sincroniza cabeçalho e selects e recarrega os eventos
function navegarPara(ano, mes) {
  // Normaliza meses fora de 0..11 (ex.: mês -1 = dezembro do ano anterior).
  const alvo = new Date(ano, mes, 1);
  const [anoFinal, mesFinal] = limitarAoIntervalo(alvo.getFullYear(), alvo.getMonth());

  // Define o dia junto com o mês para não transbordar em meses mais curtos.
  dataAtual.setFullYear(anoFinal, mesFinal, 1);
  atualizarTextoMesAno(dataAtual);
  recarregarEventos();
}

// Inicializa selects e eventos do calendário (usa dataAtual global)
// Consulta a variável global também nos listeners: a busca pode substituir a Date.
// Devolve a Promise do carregamento dos limites (a primeira carga não precisa esperar).
function inicializarControleCalendario(recarregar) {
  if (typeof recarregar === "function") recarregarEventos = recarregar;

  dataAtual.setDate(1);
  const selectMes = document.getElementById("selectMes");
  const selectAno = document.getElementById("selectAno");
  const btnHoje = document.getElementById("btnHoje");

  // Até anos.json chegar, o select mostra só o ano exibido.
  preencherSelectAno(dataAtual.getFullYear(), dataAtual.getFullYear());
  atualizarTextoMesAno(dataAtual);

  // Evento para mudança de mês
  selectMes.addEventListener("change", () => {
    navegarPara(dataAtual.getFullYear(), parseInt(selectMes.value, 10) - 1);
  });

  // Evento para mudança de ano
  selectAno.addEventListener("change", () => {
    navegarPara(parseInt(selectAno.value, 10), dataAtual.getMonth());
  });

  // Evento botão Hoje (volta para o mês atual)
  btnHoje.addEventListener("click", () => {

    // 🔹 1. LIMPA BUSCA GLOBAL
    termoBuscaGlobal = "";
    dataDestacada = "";

    // 🔹 2. LIMPA INPUT
    const inputBusca = document.getElementById("buscaEvento");
    if (inputBusca) inputBusca.value = "";

    // 🔹 3. FECHA LISTBOX
    if (typeof fecharSugestoes === "function") fecharSugestoes();

    // 🔹 4. VOLTA PARA HOJE
    const hoje = new Date();
    navegarPara(hoje.getFullYear(), hoje.getMonth());
  });

  return carregarLimitesCalendario().then(limites => {
    if (!limites) return;
    limitesCalendario = limites;
    preencherSelectAno(limites.anoMin, limites.anoMax);

    const [ano, mes] = limitarAoIntervalo(dataAtual.getFullYear(), dataAtual.getMonth());
    if (ano !== dataAtual.getFullYear() || mes !== dataAtual.getMonth()) {
      navegarPara(ano, mes);
    } else {
      atualizarTextoMesAno(dataAtual);
    }
  });
}

// Função para mudar mês, atualiza selects, texto e recarrega eventos
function mudarMes(delta) {
  navegarPara(dataAtual.getFullYear(), dataAtual.getMonth() + delta);
}

// Função para mudar ano, atualiza selects, texto e recarrega eventos
function mudarAno(delta) {
  navegarPara(dataAtual.getFullYear() + delta, dataAtual.getMonth());
}

// Mostra/oculta os filtros pelo atributo hidden (o CSS define o display: flex)
const btnToggleFiltros = document.getElementById("btnToggleFiltros");
btnToggleFiltros.addEventListener("click", () => {
  const filtros = document.getElementById("filtro-categorias");
  filtros.hidden = !filtros.hidden;
  btnToggleFiltros.setAttribute("aria-expanded", String(!filtros.hidden));
});


// Expor funções globalmente para uso no HTML
window.inicializarControleCalendario = inicializarControleCalendario;
window.atualizarTextoMesAno = atualizarTextoMesAno;
window.mudarMes = mudarMes;
window.mudarAno = mudarAno;
