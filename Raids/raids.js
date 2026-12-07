// URL do arquivo JSON
const basePath = window.location.hostname.includes("github.io")
  ? "https://rodrigoluiz1990.github.io/laboratorio-do-sam/"
  : "../"; // caminho local

const anosUrl = `${basePath}Calendario/anos.json`;
const raidsUrl = `${basePath}Calendario/raids.json`;
const dataReferencia = new Date();

// Função para formatar data DD/MM/AAAA
function formatarData(data) {
  if (!data) return '';
  const [ano, mes, dia] = data.split('T')[0].split('-');
  return `${dia}/${mes}/${ano}`;
}

function dataValida(data) {
  if (!data || typeof data !== 'string') return false;
  if (data.includes('-00-')) return false;
  const dataObj = new Date(data);
  return !Number.isNaN(dataObj.getTime());
}

// Função para determinar status baseado no intervalo de datas
function determinarStatus(dataInicio, dataFim) {
  const hoje = dataReferencia;
  const inicio = new Date(dataInicio);
  const fim = new Date(dataFim);

  if (hoje < inicio) {
    return {
      status: 'FUTURA',
      classe: 'status-futura',
      diasRestantes: Math.ceil((inicio - hoje) / (1000 * 60 * 60 * 24))
    };
  } else if (hoje >= inicio && hoje <= fim) {
    return {
      status: 'ATIVA',
      classe: 'status-ativa',
      diasRestantes: Math.ceil((fim - hoje) / (1000 * 60 * 60 * 24))
    };
  } else {
    return {
      status: 'TERMINADA',
      classe: 'status-terminada',
      diasPassados: Math.ceil((hoje - fim) / (1000 * 60 * 60 * 24))
    };
  }
}

// Função para extrair nome do Pokémon do título - MANTÉM OS PARÊNTESES
function extrairNomePokemon(titulo) {
  if (!titulo) return '';
  // Remove apenas os prefixos, mas mantém o conteúdo entre parênteses
  return titulo.replace(/^(Raid: |Mega Raid: |Dynamax: |Gigantamax: |Raid Sombrosa: |Hora Lendária: |Segundas Max: |Dia de Mega Raid: |Dia de Raid: )/, '')
    .trim();
}

// Função para filtrar raids únicas (apenas a mais recente de cada espécie)
function filtrarRaidsUnicas(raids) {
  const mapaRaids = new Map();

  raids.forEach(raid => {
    // Usa o nome COMPLETO (incluindo parênteses) como chave única
    const nomeCompleto = raid.nome;
    const raidExistente = mapaRaids.get(nomeCompleto);

    // Se não existe ou se esta raid tem data final mais recente
    if (!raidExistente || new Date(raid.dataFim) > new Date(raidExistente.dataFim)) {
      mapaRaids.set(nomeCompleto, raid);
    }
  });

  return Array.from(mapaRaids.values());
}

// Processar dados do JSON
function criarMapaRefsRaids(raidsData) {
  const mapa = {
    raid: new Map(),
    raid_mega: new Map(),
    raid_mega_super: new Map(),
    raid_shadow: new Map(),
    gigantamax: new Map(),
    dynamax: new Map()
  };

  if (!raidsData || typeof raidsData !== 'object') return mapa;

  Object.keys(mapa).forEach(categoria => {
    const lista = raidsData[categoria];
    if (!Array.isArray(lista)) return;

    lista.forEach(item => {
      const chave = Object.keys(item || {})[0];
      if (chave) mapa[categoria].set(chave, item[chave]);
    });
  });

  return mapa;
}

function processarDados(dados, raidsData) {
  const raids5 = [];
  const raidsMega = [];
  const raidsMegaSuper = [];
  const raidsGigantamax = [];
  const raidsDynamax = [];
  const raidsShadow = [];
  const refsRaids = criarMapaRefsRaids(raidsData);

  const adicionarRaid = (raid, destino, categoriaRef) => {
    if (!raid || typeof raid !== 'object') return;

    const inicio = raid.data_inicio || raid.inicio;
    const fim = raid.data_fim || raid.fim;

    if (!dataValida(inicio) || !dataValida(fim)) return;

    let titulo = raid.titulo;
    let link = raid.link || '';

    if ((!titulo || titulo.trim() === '') && raid.ref) {
      const raidRef = refsRaids[categoriaRef]?.get(raid.ref);
      if (raidRef) {
        titulo = raidRef.titulo;
        link = raidRef.link || link;
      }
    }

    if (!titulo || titulo.endsWith(': ')) return;

    const statusInfo = determinarStatus(inicio, fim);
    destino.push({
      nome: extrairNomePokemon(titulo),
      dataInicio: inicio,
      dataFim: fim,
      status: statusInfo.status,
      statusClass: statusInfo.classe,
      diasRestantes: statusInfo.diasRestantes,
      diasPassados: statusInfo.diasPassados,
      link
    });
  };

  const processarLista = (lista, destino, categoriaRef) => {
    if (!Array.isArray(lista)) return;
    lista.forEach(item => adicionarRaid(item, destino, categoriaRef));
  };

  Object.values(dados).forEach(ano => {
    processarLista(ano.raid, raids5, 'raid');
    processarLista(ano.raid_mega, raidsMega, 'raid_mega');
    processarLista(ano.raid_mega_super, raidsMegaSuper, 'raid_mega_super');
    processarLista(ano.raid_shadow, raidsShadow, 'raid_shadow');
    processarLista(ano.gigantamax, raidsGigantamax, 'gigantamax');
    processarLista(ano.dynamax, raidsDynamax, 'dynamax');
  });

  // Filtrar apenas raids únicas (mais recentes de cada espécie) e
  // ordenar por data final (mais recentes primeiro)
  const ordenarPorDataFim = (a, b) => new Date(b.dataFim) - new Date(a.dataFim);
  const preparar = lista => filtrarRaidsUnicas(lista).sort(ordenarPorDataFim);

  return {
    raids5: preparar(raids5),
    raidsMega: preparar(raidsMega),
    raidsMegaSuper: preparar(raidsMegaSuper),
    raidsShadow: preparar(raidsShadow),
    raidsGigantamax: preparar(raidsGigantamax),
    raidsDynamax: preparar(raidsDynamax)
  };
}

// Cria um elemento com classe e texto opcionais (texto nunca é interpretado como HTML)
function criarElemento(tag, classe, texto) {
  const elemento = document.createElement(tag);
  if (classe) elemento.className = classe;
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

// Aceita somente links http/https para evitar esquemas como javascript:
function linkSeguro(link) {
  if (typeof link !== 'string' || !link.trim()) return null;
  let url;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return url.href;
}

function formatarDias(quantidade) {
  return `${quantidade} ${quantidade === 1 ? 'dia' : 'dias'}`;
}

function textoDias(pkm) {
  if (pkm.status === 'ATIVA') return formatarDias(pkm.diasRestantes);
  if (pkm.status === 'FUTURA') return `em ${formatarDias(pkm.diasRestantes)}`;
  if (pkm.status === 'TERMINADA') return formatarDias(pkm.diasPassados);
  return '';
}

function criarLinhaInfo(rotulo, data, conteudoStatus) {
  const linha = criarElemento('div', 'pkm-info-linha');
  const dataInfo = criarElemento('div', 'data-info');
  dataInfo.appendChild(criarElemento('span', 'data-label', rotulo));
  dataInfo.appendChild(criarElemento('span', 'data-value', formatarData(data)));
  const statusInfo = criarElemento('div', 'status-info');
  statusInfo.appendChild(conteudoStatus);
  linha.appendChild(dataInfo);
  linha.appendChild(statusInfo);
  return linha;
}

// Criar item individual
function criarItem(pkm) {
  const item = criarElemento('div', 'pkm-item fade-in');
  item.dataset.status = pkm.status.toLowerCase();

  const nome = criarElemento('div', 'pkm-nome');
  const href = linkSeguro(pkm.link);
  if (href) {
    const link = criarElemento('a');
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const icone = criarElemento('i', 'fas fa-external-link-alt');
    icone.setAttribute('aria-hidden', 'true');
    link.appendChild(icone);
    link.appendChild(document.createTextNode(pkm.nome));
    nome.appendChild(link);
  } else {
    nome.textContent = pkm.nome;
  }
  item.appendChild(nome);

  item.appendChild(criarLinhaInfo('Início:', pkm.dataInicio,
    criarElemento('div', `status-badge ${pkm.statusClass}`, pkm.status)));
  item.appendChild(criarLinhaInfo('Término:', pkm.dataFim,
    criarElemento('div', 'dias-info', textoDias(pkm))));
  return item;
}

// Gerar um grupo de raids
function criarGrupo(raids, titulo, icone) {
  if (raids.length === 0) return null;

  // Verifica se o ícone é uma imagem (contém extensão de arquivo)
  const isImage = /\.(png|jpg|jpeg|gif|svg|webp)$/i.test(icone);
  let iconeEl;
  if (isImage) {
    iconeEl = criarElemento('img', 'grupo-icon');
    iconeEl.src = icone;
    iconeEl.alt = ''; // decorativo: o título já aparece ao lado
  } else {
    iconeEl = criarElemento('span', 'grupo-icon-text', icone);
  }

  const grupo = criarElemento('div', 'grupo fade-in');
  grupo.dataset.tipo = titulo.toLowerCase();

  const header = criarElemento('div', 'grupo-header');
  const h3 = criarElemento('h3');
  h3.appendChild(iconeEl);
  h3.appendChild(document.createTextNode(` ${titulo}`));
  header.appendChild(h3);
  header.appendChild(criarElemento('div', 'contador', String(raids.length)));

  const lista = criarElemento('div', 'pkm-list');
  raids.forEach(pkm => lista.appendChild(criarItem(pkm)));

  grupo.appendChild(header);
  grupo.appendChild(lista);
  return grupo;
}

// Gerar todos os grupos
function criarGrupos(raids) {
  const grupos = [
    { dados: raids.raids5, titulo: 'Raids Nível 5', icone: '../Assets/icon-raid.png' },
    { dados: raids.raidsMega, titulo: 'Raids Mega', icone: '../Assets/icon-raid-mega.png' },
    { dados: raids.raidsMegaSuper, titulo: 'Raids Super Mega', icone: '../Assets/icon-raid-mega-super.png' },
    { dados: raids.raidsShadow, titulo: 'Raids Sombrosas', icone: '../Assets/icon-raid-shadow.png' },
    { dados: raids.raidsGigantamax, titulo: 'Gigantamax', icone: '../Assets/icon-gigantamax.png' },
    { dados: raids.raidsDynamax, titulo: 'Dynamax (Lendário)', icone: '../Assets/icon-dynamax.png' }
  ];

  const elementos = grupos
    .map(grupo => criarGrupo(grupo.dados, grupo.titulo, grupo.icone))
    .filter(Boolean);
  if (elementos.length) return elementos;

  const semDados = criarElemento('div', 'sem-dados');
  const icone = criarElemento('i', 'fas fa-search');
  icone.setAttribute('aria-hidden', 'true');
  semDados.appendChild(icone);
  semDados.appendChild(criarElemento('h3', '', 'Nenhuma raid encontrada'));
  semDados.appendChild(criarElemento('p', '', 'Verifique se o arquivo JSON contém dados válidos.'));
  return [semDados];
}

function criarErro(mensagem) {
  const erro = criarElemento('div', 'erro-carregamento');
  erro.appendChild(criarElemento('h3', '', '❌ Erro ao carregar dados'));
  erro.appendChild(criarElemento('p', '', mensagem));
  erro.appendChild(criarElemento('p', '',
    `Verifique os arquivos: ${anosUrl}, ${raidsUrl} e os arquivos anuais (ex.: 2026.json).`));
  return erro;
}

// Sistema de filtros
function configurarFiltros() {
  const botoesFiltro = document.querySelectorAll('.filtro-btn');

  botoesFiltro.forEach(botao => {
    botao.addEventListener('click', () => {
      // Marcar somente o botão clicado como ativo
      botoesFiltro.forEach(b => {
        b.classList.toggle('ativo', b === botao);
        b.setAttribute('aria-pressed', String(b === botao));
      });

      const filtro = botao.dataset.filtro;
      aplicarFiltro(filtro);
    });
  });
}

function aplicarFiltro(filtro) {
  const grupos = document.querySelectorAll('.grupo');

  grupos.forEach(grupo => {
    const itens = grupo.querySelectorAll('.pkm-item');
    let itensVisiveis = 0;

    itens.forEach(item => {
      const status = item.dataset.status;
      let mostrar = true;

      switch (filtro) {
        case 'ativas':
          mostrar = status === 'ativa';
          break;
        case 'futuras':
          mostrar = status === 'futura';
          break;
        case 'terminadas':
          mostrar = status === 'terminada';
          break;
        case 'todas':
        default:
          mostrar = true;
      }

      item.style.display = mostrar ? 'flex' : 'none';
      if (mostrar) itensVisiveis++;
    });

    // Mostrar/ocultar grupo baseado nos itens visíveis
    grupo.style.display = itensVisiveis > 0 ? 'block' : 'none';
  });
}

// Carregar e processar dados do JSON
function carregarDados() {
  return Promise.all([
    fetch(anosUrl),
    fetch(raidsUrl)
  ])
    .then(async ([anosResp, raidsResp]) => {
      let dados = {};

      if (anosResp.ok) {
        const anosData = await anosResp.json();
        const anos = Array.isArray(anosData.anos) ? anosData.anos : [];

        const dadosPorAno = await Promise.all(
          anos.map(ano =>
            fetch(`${basePath}Calendario/${ano}.json`)
              .then(resp => (resp.ok ? resp.json() : null))
              .catch(() => null)
          )
        );

        dadosPorAno.filter(Boolean).forEach(jsonAno => {
          dados = { ...dados, ...jsonAno };
        });
      }

      if (Object.keys(dados).length === 0) {
        throw new Error('Nenhum arquivo anual pôde ser carregado.');
      }

      const raidsData = raidsResp.ok ? await raidsResp.json() : null;
      const raidsProcessadas = processarDados(dados, raidsData);
      document.getElementById("grupos").replaceChildren(...criarGrupos(raidsProcessadas));
      document.getElementById("preloader").style.display = "none";

      // Configurar filtros após carregar os dados
      configurarFiltros();
    })
    .catch(error => {
      console.error('Erro ao carregar dados:', error);
      document.getElementById("grupos").replaceChildren(criarErro(error.message));
      document.getElementById("preloader").style.display = "none";
    });
}

// Executar quando a página carregar
document.addEventListener('DOMContentLoaded', carregarDados);
