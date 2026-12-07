(() => {
  // Espécies 1 a 1025 (até a 9ª geração).
  const TOTAL_POKEMON = 1025;
  const TEMPO_LIMITE = 15000;
  const cachePokemon = new Map();
  let current = null;
  let carregando = false;
  let encerrada = false;

  const pokeImg = document.getElementById('pokeImg');
  const nextBtn = document.getElementById('nextBtn');
  const submitBtn = document.getElementById('submitBtn');
  const revealBtn = document.getElementById('revealBtn');
  const answerInput = document.getElementById('answerInput');
  const feedback = document.getElementById('feedback');

  // Compara nomes ignorando acentos, maiúsculas, espaços e pontuação.
  // ♀/♂ viram f/m para que "Nidoran♀", "nidoran f" e "nidoran-f" sejam iguais.
  function normalizarNome(texto) {
    return String(texto ?? '')
      .replace(/♀/g, 'f')
      .replace(/♂/g, 'm')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  // Busca somente a espécie sorteada e reutiliza os dados durante esta sessão.
  async function loadPokemon(id) {
    if (cachePokemon.has(id)) return cachePokemon.get(id);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TEMPO_LIMITE);
    try {
      const resposta = await fetch(`https://pokeapi.co/api/v2/pokemon-species/${id}/`, {
        signal: controller.signal,
      });
      if (!resposta.ok) throw new Error(`Erro HTTP ${resposta.status}`);
      const dados = await resposta.json();
      if (dados.id !== id || typeof dados.name !== 'string' || !dados.name.trim()) {
        throw new Error('Dados de Pokémon inválidos');
      }
      // A PokeAPI não tem nomes em português; os nomes oficiais no Brasil são os em inglês.
      const nomeIngles = Array.isArray(dados.names)
        ? dados.names.find(n => n?.language?.name === 'en')?.name
        : null;
      const pokemon = {
        id,
        name: typeof nomeIngles === 'string' && nomeIngles.trim() ? nomeIngles : dados.name,
        aceitos: [normalizarNome(nomeIngles), normalizarNome(dados.name)].filter(Boolean),
        file: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`,
      };
      cachePokemon.set(id, pokemon);
      return pokemon;
    } finally {
      clearTimeout(timeout);
    }
  }

  function carregarImagem(url) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => finalizar(new Error('Tempo de carregamento da imagem excedido')), TEMPO_LIMITE);
      function finalizar(erro) {
        clearTimeout(timeout);
        pokeImg.onload = null;
        pokeImg.onerror = null;
        if (erro) {
          pokeImg.removeAttribute('src');
          reject(erro);
        } else {
          resolve();
        }
      }
      pokeImg.onload = () => finalizar();
      pokeImg.onerror = () => finalizar(new Error('Falha ao carregar imagem'));
      pokeImg.src = url;
    });
  }

  async function newRound() {
    if (carregando) return;
    carregando = true;
    current = null;
    encerrada = false;
    nextBtn.disabled = true;
    submitBtn.disabled = true;
    revealBtn.disabled = true;
    answerInput.disabled = true;
    answerInput.value = '';
    nextBtn.textContent = 'Próximo';
    feedback.className = 'feedback';
    feedback.textContent = 'Carregando Pokémon...';
    pokeImg.style.visibility = 'hidden';
    pokeImg.classList.remove('revealed');
    pokeImg.classList.add('hidden');
    pokeImg.alt = 'Pokémon misterioso';

    try {
      const id = Math.floor(Math.random() * TOTAL_POKEMON) + 1;
      const pokemon = await loadPokemon(id);
      await carregarImagem(pokemon.file);
      current = pokemon;
      pokeImg.style.visibility = 'visible';
      submitBtn.disabled = false;
      revealBtn.disabled = false;
      answerInput.disabled = false;
      feedback.textContent = '';
    } catch (erro) {
      console.error('Erro ao carregar rodada:', erro);
      feedback.textContent = 'Não foi possível carregar o Pokémon. Verifique sua conexão e tente novamente.';
      feedback.className = 'feedback wrong';
      nextBtn.textContent = 'Tentar novamente';
    } finally {
      carregando = false;
      nextBtn.disabled = false;
    }
  }

  // Mostra o Pokémon e encerra a rodada (acerto ou desistência).
  function revelar(texto, classe) {
    encerrada = true;
    feedback.textContent = texto;
    feedback.className = classe ? `feedback ${classe}` : 'feedback';
    pokeImg.classList.remove('hidden');
    pokeImg.classList.add('revealed');
    pokeImg.alt = current.name;
    submitBtn.disabled = true;
    revealBtn.disabled = true;
    answerInput.disabled = true;
    nextBtn.focus?.();
  }

  function checkAnswer() {
    if (carregando || !current || encerrada) return;
    const guess = normalizarNome(answerInput.value);
    if (!guess) return;
    if (current.aceitos.includes(guess)) {
      revelar('✅ É o ' + current.name, 'correct');
    } else {
      feedback.textContent = '❌ Tente novamente';
      feedback.className = 'feedback wrong';
    }
  }

  function giveUp() {
    if (carregando || !current || encerrada) return;
    revelar('A resposta era: ' + current.name);
  }

  submitBtn.addEventListener('click', checkAnswer);
  revealBtn.addEventListener('click', giveUp);
  answerInput.addEventListener('keydown', e => { if (e.key === 'Enter') checkAnswer(); });
  nextBtn.addEventListener('click', newRound);
  return newRound();
})();
