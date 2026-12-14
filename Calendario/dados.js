// dados.js

// =====================
// VARIÁVEIS GLOBAIS
// =====================
// dados.js é o primeiro script do calendário: o estado compartilhado com
// calendario.html, controleCalendario.js, buscaEventos.js e notificacoes.js fica aqui.
var dataAtual = new Date();    // Mês exibido (sempre no dia 1)
dataAtual.setDate(1);
var termoBuscaGlobal = "";     // Termo que filtra e destaca os eventos do calendário
var dataDestacada = "";        // Dia (AAAA-MM-DD) da sugestão escolhida, destacado sem filtrar
var rolarAteDestaque = false;  // Rola a página até o dia destacado na próxima renderização

let events = {};          // Eventos organizados por data (YYYY-MM-DD)
let dadosGlobais = {};    // JSON completo para busca global
let metaGlobais = null;
let raidsGlobais = null;

let versaoCarga = 0;             // Descarta cargas antigas quando a navegação muda durante um fetch
const cacheAnos = new Map();     // Ano -> Promise do bloco anual (calendário, busca e notificações)
let promessaListaAnos = null;    // anos.json
let promessaDadosBusca = null;   // Todos os anos, para a busca

// Apelidos aceitos pela busca em cada categoria (Ursaluna evolui na lua cheia).
const APELIDOS_CATEGORIA = {
  lua_cheia: ["Ursaluna"],
};

// O pico é um instante mundial; os demais eventos usam horários locais sem fuso.
function normalizarLuaCheia(ev, categoria) {
  if (categoria !== 'lua_cheia' || !ev.pico_utc) return ev;
  const pico = new Date(ev.pico_utc);
  if (Number.isNaN(pico.getTime())) return ev;
  const data = `${pico.getFullYear()}-${String(pico.getMonth() + 1).padStart(2, '0')}-${String(pico.getDate()).padStart(2, '0')}`;
  const hora = `${String(pico.getHours()).padStart(2, '0')}:${String(pico.getMinutes()).padStart(2, '0')}`;
  return { ...ev, inicio: `${data}T${hora}:00`, fim: `${data}T${hora}:00` };
}

// =====================
// SEGURANÇA DO CONTEÚDO
// =====================
// Os textos dos JSON entram sempre via textContent; links e imagens passam por estas validações.

// Aceita apenas links absolutos http(s); javascript:, data: etc. viram null.
function linkSeguro(link) {
  if (typeof link !== "string" || !link.trim()) return null;
  try {
    const url = new URL(link.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? link.trim() : null;
  } catch (e) {
    return null;
  }
}

// Aceita caminhos relativos do próprio site ou imagens https.
function imagemSegura(src) {
  if (typeof src !== "string") return null;
  const valor = src.trim();
  // O navegador ignora tabulações e quebras de linha ao interpretar URLs.
  const limpo = valor.replace(/[\t\n\r]/g, "");
  if (!limpo) return null;
  if (/^https:\/\//i.test(limpo)) return valor;
  // Relativo: sem esquema (javascript:, data:, http:) e sem "//" (protocolo relativo).
  if (!/^[a-z][a-z0-9+.-]*:/i.test(limpo) && !/^[\\/]{2}/.test(limpo)) return valor;
  return null;
}

// Link externo em nova aba, sem acesso ao window.opener.
function criarLinkExterno(href) {
  const a = document.createElement("a");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.style.color = "inherit";
  a.style.textDecoration = "none";
  return a;
}

// =====================
// CARREGAMENTO DOS JSON
// =====================
// meta.json e raids.json: a promessa fica memorizada para que chamadas simultâneas
// (calendário e notificações) façam um único download. Falhas resolvem null e
// saem do cache, para permitir nova tentativa.
let promessaMeta = null;
let promessaRaids = null;

function carregarMeta() {
  if (!promessaMeta) {
    const promessa = fetch("../Calendario/meta.json")
      .then(resp => {
        if (!resp.ok) throw new Error("Erro ao carregar meta.json");
        return resp.json();
      })
      .then(json => (metaGlobais = json))
      .catch(e => {
        console.error("Erro ao carregar meta.json:", e);
        if (promessaMeta === promessa) promessaMeta = null;
        return null;
      });
    promessaMeta = promessa;
  }
  return promessaMeta;
}

function carregarRaids() {
  if (!promessaRaids) {
    const promessa = fetch("../Calendario/raids.json")
      .then(resp => {
        if (!resp.ok) throw new Error("Erro ao carregar raids.json");
        return resp.json();
      })
      .then(json => (raidsGlobais = json))
      .catch(e => {
        console.error("Erro ao carregar raids.json:", e);
        if (promessaRaids === promessa) promessaRaids = null;
        return null;
      });
    promessaRaids = promessa;
  }
  return promessaRaids;
}

// O aplicativo Android pode fornecer todos os anos de uma vez ({ ano: bloco }).
function lerDadosAndroid() {
  if (typeof Android === "undefined" || typeof Android.getJson !== "function") return null;
  try {
    return JSON.parse(Android.getJson());
  } catch (e) {
    console.error("Erro ao obter JSON via Android.getJson():", e);
    return null;
  }
}

// Lista de anos publicados (anos.json), buscada uma única vez.
function carregarListaAnos() {
  if (!promessaListaAnos) {
    promessaListaAnos = fetch("../Calendario/anos.json")
      .then(resp => {
        if (!resp.ok) throw new Error("Não foi possível carregar ../Calendario/anos.json");
        return resp.json();
      })
      .then(({ anos }) => (anos || []).map(Number).filter(Number.isFinite));
    // Falhas não ficam no cache, para permitir nova tentativa.
    promessaListaAnos.catch(() => { promessaListaAnos = null; });
  }
  return promessaListaAnos;
}

// Bloco de um ano ({ categoria: [...] }); cada arquivo é buscado uma única vez
// e compartilhado entre calendário, busca e notificações.
function carregarAno(ano) {
  const chave = String(ano);
  if (!cacheAnos.has(chave)) {
    const url = `../Calendario/${chave}.json`;
    const promessa = fetch(url)
      .then(resp => {
        if (!resp.ok) throw new Error(`Não foi possível carregar ${url}`);
        return resp.json();
      })
      .then(json => json[chave] || json);
    promessa.catch(() => {
      if (cacheAnos.get(chave) === promessa) cacheAnos.delete(chave);
    });
    cacheAnos.set(chave, promessa);
  }
  return cacheAnos.get(chave);
}

// Todos os anos para a busca: carregados em paralelo e memorizados.
function carregarDadosGlobaisBusca() {
  if (!promessaDadosBusca) {
    promessaDadosBusca = (async () => {
      let anos;
      try {
        anos = await carregarListaAnos();
      } catch (e) {
        console.error("Erro ao carregar anos.json", e);
        promessaDadosBusca = null;
        return {};
      }

      const blocos = await Promise.all(anos.map(ano => carregarAno(ano).then(
        bloco => [ano, bloco],
        e => { console.warn(`Erro ao carregar ${ano}.json`, e); return null; }
      )));
      blocos.filter(Boolean).forEach(([ano, bloco]) => { dadosGlobais[ano] = bloco; });

      // Ícones e refs (raid_mega, dynamax...) dependem do meta.json e do raids.json.
      await Promise.all([carregarMeta(), carregarRaids()]);
      return dadosGlobais;
    })();
  }
  return promessaDadosBusca;
}

// Blocos do ano exibido e do anterior: eventos que atravessam a virada do ano
// costumam estar só no arquivo do ano em que começam.
async function carregarDadosCalendario(ano) {
  const android = lerDadosAndroid();
  if (android) return android;

  let publicados = null;
  try {
    publicados = await carregarListaAnos();
  } catch (e) {
    console.warn("anos.json indisponível; tentando os arquivos diretamente:", e);
  }

  const anos = [ano - 1, ano].filter(a => !publicados || publicados.includes(a));
  const blocos = await Promise.all(anos.map(a => carregarAno(a).then(
    bloco => [a, bloco],
    e => { console.warn(`JSON do ano ${a} não existe, o calendário ficará sem esses eventos:`, e); return null; }
  )));
  return Object.fromEntries(blocos.filter(Boolean));
}

// =====================
// RESOLUÇÃO DOS EVENTOS
// =====================
function resolverImagemEvento(evOriginal, evResolvido, categoria, metaCategorias) {

  // 1️⃣ Hora Lendária SEMPRE usa ícone da categoria
  if (categoria === "raid_hour") {
    return metaCategorias?.raid_hour?.icon || null;
  }

  // 2️⃣ imagem definida diretamente no ano.json
  if (evOriginal?.img) return evOriginal.img;

  // 3️⃣ imagem vinda da referência (raids.json, etc)
  if (evResolvido?.img) return evResolvido.img;

  // 4️⃣ ícone padrão da categoria
  if (metaCategorias?.[categoria]?.icon) {
    return metaCategorias[categoria].icon;
  }

  return null;
}


function buscarPorRef(lista, ref) {
  if (!Array.isArray(lista)) return null;

  for (const item of lista) {
    if (item && item[ref]) {
      return item[ref];
    }
  }
  return null;
}

// Bases consultadas por uma Hora Lendária: as reides comuns e, depois, Megas e Sombrosas.
const BASES_RAID_HOUR = ["raid", "raid_mega", "raid_mega_super", "raid_shadow"];

// Resolve a ref de um registro em raids.json: raid_hour procura nas BASES_RAID_HOUR;
// as demais categorias (raid_mega, dynamax...) usam a lista de mesmo nome.
// Sem ref devolve o próprio registro; com ref inexistente, null.
function resolverRefRegistro(registro, categoria, raidsData) {
  if (!registro?.ref) return registro;
  const bases = categoria === "raid_hour" ? BASES_RAID_HOUR : [categoria];
  for (const base of bases) {
    const encontrado = buscarPorRef(raidsData?.[base], registro.ref);
    if (encontrado) return encontrado;
  }
  return null;
}

// Texto (minúsculo) comparado com o termo buscado: títulos, categoria e apelidos.
function textoBuscaEvento(titulos, categoria) {
  return [...titulos, categoria, ...(APELIDOS_CATEGORIA[categoria] || [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

// Regra única de correspondência: filtro do calendário, destaque dos dias e sugestões.
function correspondeBusca(textoBusca, termo) {
  const t = String(termo || "").trim().toLowerCase();
  return !t || String(textoBusca || "").includes(t);
}

// Converte um registro do JSON anual no formato comum ao calendário, à busca e às notificações.
// Devolve null para modelos ("modelo": true), refs inexistentes e datas inválidas.
function montarEvento(registro, categoria, raidsData, metaCategorias, avisarRef = false) {
  if (!registro || typeof registro !== "object" || registro.modelo) return null;

  const original = normalizarLuaCheia(registro, categoria);
  const info = resolverRefRegistro(original, categoria, raidsData);
  if (!info) {
    if (avisarRef) console.warn(`Ref não encontrada: ${original.ref} (${categoria})`);
    return null;
  }

  const ev = original.ref ? { ...info, inicio: original.inicio, fim: original.fim } : original;
  if (!ev.inicio || !ev.fim) return null;
  const inicio = new Date(ev.inicio);
  const fim = new Date(ev.fim);
  if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime()) || fim < inicio) return null;

  const titulo = String(original.titulo_alt || ev.titulo || "").trim();
  return {
    categoria, original, ev, inicio, fim, titulo,
    tituloExibido: categoria === "lua_cheia" ? "Lua Cheia" : titulo,
    img: resolverImagemEvento(original, ev, categoria, metaCategorias),
    link: linkSeguro(ev.link),
    textoBusca: textoBuscaEvento([original.titulo_alt, ev.titulo], categoria),
    // O mesmo evento pode aparecer nos arquivos de dois anos.
    chave: JSON.stringify([categoria, original.ref || titulo, ev.inicio, ev.fim]),
  };
}

// Percorre os blocos anuais e devolve os eventos montados, sem duplicatas.
function coletarEventos(dados, { raidsData = null, metaCategorias = {}, categorias = null, ignorar = [], avisarRef = false } = {}) {
  const lista = [];
  const vistos = new Set();

  for (const bloco of Object.values(dados || {})) {
    if (!bloco || typeof bloco !== "object") continue;

    for (const [categoria, registros] of Object.entries(bloco)) {
      if (!Array.isArray(registros)) continue;
      if (categorias && !categorias.includes(categoria)) continue;
      if (ignorar.includes(categoria)) continue;

      for (const registro of registros) {
        const evento = montarEvento(registro, categoria, raidsData, metaCategorias, avisarRef);
        if (!evento || vistos.has(evento.chave)) continue;
        vistos.add(evento.chave);
        lista.push(evento);
      }
    }
  }

  return lista;
}

// Destaque ativo no mês: maior sobreposição; no empate, o que começa depois.
// fimMes é exclusivo (1º dia do mês seguinte), então um item que começa no dia 31 às 10:00 conta.
function escolherDestaqueDoMes(lista, inicioMes, fimMes) {
  let melhor = null;
  let melhorSobreposicao = -1;

  for (const item of lista) {
    if (item.inicio >= fimMes || item.fim <= inicioMes) continue;
    const sobreposicao = Math.min(item.fim, fimMes) - Math.max(item.inicio, inicioMes);
    if (
      sobreposicao > melhorSobreposicao ||
      (sobreposicao === melhorSobreposicao && item.inicio > melhor.inicio)
    ) {
      melhor = item;
      melhorSobreposicao = sobreposicao;
    }
  }

  return melhor;
}

// Preenche a caixa de destaque (season / Passe GO) sem interpretar os dados como HTML.
function renderizarDestaque(div, item, imagemPadrao = null) {
  div.classList.add("evento-destaque");
  div.innerHTML = "";
  div.style.display = "none";
  if (!item) return;

  let destino = div;
  if (item.link) {
    destino = criarLinkExterno(item.link);
    div.appendChild(destino);
  }

  const src = imagemSegura(item.img) || imagemPadrao;
  if (src) {
    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    if (imagemPadrao) {
      img.onerror = () => { img.onerror = null; img.src = imagemPadrao; };
    }
    destino.appendChild(img);
  }

  const titulo = document.createElement("strong");
  titulo.textContent = item.titulo;
  destino.appendChild(titulo);
  destino.appendChild(document.createElement("br"));

  const horario = document.createElement("span");
  horario.className = "horario";
  horario.textContent = `(${formatarData(item.ev.inicio)} – ${formatarData(item.ev.fim)})`;
  destino.appendChild(horario);

  div.style.display = "inline-block";
}

// Distribui os eventos pelos dias do mês (YYYY-MM-DD) aplicando o termo buscado.
function montarEventosDoMes(lista, inicioMes, fimMes, termo) {
  const porDia = {};
  const ultimoDiaMes = new Date(fimMes.getFullYear(), fimMes.getMonth(), fimMes.getDate() - 1);

  for (const evento of lista) {
    if (!correspondeBusca(evento.textoBusca, termo)) continue;

    const { ev, categoria } = evento;
    const dataInicioEvento = new Date(evento.inicio.getFullYear(), evento.inicio.getMonth(), evento.inicio.getDate());
    const dataFimEvento = new Date(evento.fim.getFullYear(), evento.fim.getMonth(), evento.fim.getDate());
    if (dataFimEvento < inicioMes || dataInicioEvento > ultimoDiaMes) continue;

    const inicioDataStr = ev.inicio.split("T")[0];
    const fimDataStr = ev.fim.split("T")[0];
    const horaInicio = ev.inicio.split("T")[1]?.slice(0, 5);
    const horaFim = ev.fim.split("T")[1]?.slice(0, 5);

    // Percorre apenas os dias do evento dentro do mês exibido.
    const dia = new Date(Math.max(dataInicioEvento, inicioMes));
    const ultimo = new Date(Math.min(dataFimEvento, ultimoDiaMes));

    while (dia <= ultimo) {
      const dataStr = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, "0")}-${String(dia.getDate()).padStart(2, "0")}`;
      let mostrarHorario = "";

      if (inicioDataStr === fimDataStr) {
        if (horaInicio && horaFim) {
          mostrarHorario = `(${horaInicio} – ${horaFim})`;
        }
      } else if (dataStr === inicioDataStr) {
        if (horaInicio) mostrarHorario = `(Início: ${horaInicio})`;
      } else if (dataStr === fimDataStr) {
        if (horaFim) mostrarHorario = `(Termina: ${horaFim})`;
      }
      if (categoria === 'lua_cheia') mostrarHorario = `(${horaInicio})`;

      (porDia[dataStr] ||= []).push({
        texto: {
          titulo: evento.tituloExibido,
          horario: mostrarHorario,
        },
        img: evento.img,
        link: evento.link,
        categoria,
        textoBusca: evento.textoBusca,
      });

      dia.setDate(dia.getDate() + 1);
    }
  }

  return porDia;
}


// =====================
// FUNÇÃO PRINCIPAL
// =====================
async function carregarEvents() {
  // Captura o mês e o termo antes de qualquer await: a navegação pode mudar
  // dataAtual durante o fetch, e só a carga mais recente pode renderizar.
  const versao = ++versaoCarga;
  const ano = dataAtual.getFullYear();
  const mes = dataAtual.getMonth();
  const termo = termoBuscaGlobal;

  try {
    const [meta, raidsData, dados] = await Promise.all([
      carregarMeta(),
      carregarRaids(),
      carregarDadosCalendario(ano),
    ]);
    if (versao !== versaoCarga) return;

    const metaCategorias = meta?.meta?.categorias || {};
    const inicioMes = new Date(ano, mes, 1);
    const fimMes = new Date(ano, mes + 1, 1); // exclusivo

    // =====================
    // DESTAQUES (SEASON E PASSE GO)
    // =====================
    // Selecionados pelas datas, não pela chave do ano (a temporada pode ter começado no ano anterior).
    const destaques = coletarEventos(dados, { categorias: ["season", "go_pass"], metaCategorias });
    renderizarDestaque(
      document.getElementById("eventoSeason"),
      escolherDestaqueDoMes(destaques.filter(ev => ev.categoria === "season"), inicioMes, fimMes)
    );
    renderizarDestaque(
      document.getElementById("go_pass"),
      escolherDestaqueDoMes(destaques.filter(ev => ev.categoria === "go_pass"), inicioMes, fimMes),
      "../Assets/gopass.png"
    );

    // =====================
    // EVENTOS DO CALENDÁRIO
    // =====================
    const lista = coletarEventos(dados, {
      raidsData, metaCategorias, ignorar: ["season", "go_pass"], avisarRef: true,
    });
    events = montarEventosDoMes(lista, inicioMes, fimMes, termo);

    // =====================
    // FINALIZAÇÃO
    // =====================
    console.log("Eventos carregados:", events);
    renderizarCalendario(ano, mes);

    // As notificações têm carregamento próprio, independente da navegação e da busca.

    if (Object.keys(events).length === 0) {
      console.info("Nenhum evento neste mês");
    }
  } catch (erro) {
    console.error("Erro ao carregar eventos:", erro);
  }
}
