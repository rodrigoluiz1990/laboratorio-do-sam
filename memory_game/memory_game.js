// IDs reais disponíveis
const AVAILABLE_IDS = [
    1, 3, 4, 6, 7, 8, 9,
    12, 15, 17, 19,
    20, 21, 24, 25, 26, 29,
    31, 34, 35, 36,
    40, 42, 43, 44, 45, 49,
    51, 52, 53, 59,
    63, 65, 68,
    70, 71, 76, 78,
    82, 83, 85, 87, 89,
    91, 94, 95, 96,
    102, 103, 105, 106, 107, 108,
    110, 111, 113, 114, 119,
    121, 129,
    130, 131, 132, 133, 134, 135, 136, 137, 139,
    141, 142, 143, 144, 145, 146, 149, 150
  ];

  // Caminho das imagens
  const IMAGE_PATH = "img/";
  const MISMATCH_DELAY = 800;

  function getImageFile(id) {
    return `${IMAGE_PATH}pk-${String(id).padStart(3, '0')}.png`;
  }

  // Embaralhar (Fisher-Yates), o mesmo usado em puzzle/puzzle.js
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  let boardEl = document.getElementById("board");
  let movesEl = document.getElementById("moves");
  let foundEl = document.getElementById("found");
  let timerEl = document.getElementById("timer");
  const pairSelect = document.getElementById("pairCount");

  let first = null, second = null, lock = false;
  let moves = 0, matches = 0, pairCount = 0;
  let timer, seconds = 0;
  // Timeouts pendentes da partida atual (desvirar cartas e mensagem de vitória)
  let mismatchTimeout = null, winTimeout = null;

  // A opção "completo" sempre reflete a quantidade real de imagens disponíveis
  const fullOption = pairSelect.querySelector('option[data-completo]');
  if (fullOption) {
    fullOption.value = String(AVAILABLE_IDS.length);
    fullOption.textContent = `${AVAILABLE_IDS.length} (completo)`;
  }

  document.getElementById("startBtn").addEventListener("click", startGame);

  function startGame() {
    const requested = parseInt(pairSelect.value, 10);
    pairCount = Math.min(requested > 0 ? requested : 10, AVAILABLE_IDS.length);
    resetGame();
    const cards = generateCards(pairCount);
    renderBoard(cards);
    startTimer();
  }

  function resetGame() {
    boardEl.innerHTML = "";
    moves = 0; matches = 0; seconds = 0;
    movesEl.textContent = "0";
    foundEl.textContent = `0`;
    timerEl.textContent = "00:00";
    clearInterval(timer);
    clearTimeout(mismatchTimeout);
    clearTimeout(winTimeout);
    mismatchTimeout = null; winTimeout = null;
    first = null; second = null; lock = false;
  }

  function generateCards(pairCount) {
    // embaralhar a lista de IDs disponíveis
    const chosen = shuffle([...AVAILABLE_IDS]).slice(0, pairCount);
    const pool = shuffle([...chosen, ...chosen]);

    return pool.map(id => ({
      id,
      img: getImageFile(id)
    }));
  }

  function renderBoard(cards) {
    // limitar a grade a no máximo 15 colunas; em telas estreitas as cartas quebram linha
    let cols = Math.min(15, Math.ceil(Math.sqrt(cards.length)));
    boardEl.style.setProperty("--cols", cols);

    cards.forEach(card => {
      const cardEl = document.createElement("button");
      cardEl.type = "button";
      cardEl.classList.add("card");
      cardEl.setAttribute("aria-label", "Carta virada para baixo");

      const inner = document.createElement("div");
      inner.className = "card-inner";
      const front = document.createElement("div");
      front.className = "card-front";
      const img = document.createElement("img");
      img.src = card.img;
      img.alt = `Pokémon nº ${card.id}`;
      img.width = 80;
      img.height = 110;
      front.appendChild(img);
      const back = document.createElement("div");
      back.className = "card-back";
      inner.appendChild(front);
      inner.appendChild(back);
      cardEl.appendChild(inner);

      cardEl.addEventListener("click", () => onCardClick(cardEl, card));
      boardEl.appendChild(cardEl);
    });
  }

  function showCard(cardEl, cardObj) {
    cardEl.classList.add("flipped");
    cardEl.setAttribute("aria-label", `Pokémon nº ${cardObj.id}`);
  }

  function hideCard(cardEl) {
    cardEl.classList.remove("flipped");
    cardEl.setAttribute("aria-label", "Carta virada para baixo");
  }

  function onCardClick(cardEl, cardObj) {
    if (lock) return;
    if (cardEl.classList.contains("flipped") || cardEl.classList.contains("matched")) return;

    showCard(cardEl, cardObj);

    if (!first) {
      first = { el: cardEl, obj: cardObj };
      return;
    }

    second = { el: cardEl, obj: cardObj };
    lock = true;
    moves++;
    movesEl.textContent = moves;

    if (first.obj.id === second.obj.id) {
      first.el.classList.add("matched");
      second.el.classList.add("matched");
      matches++;
      foundEl.textContent = matches;

      first = null; second = null; lock = false;

      if (matches === pairCount) {
        clearInterval(timer);
        winTimeout = setTimeout(() => alert(`Parabéns! Você venceu em ${formatTime(seconds)} com ${moves} movimentos.`), 200);
      }
    } else {
      const f = first, s = second;
      mismatchTimeout = setTimeout(() => {
        mismatchTimeout = null;
        if (!f.el.classList.contains("matched")) hideCard(f.el);
        if (!s.el.classList.contains("matched")) hideCard(s.el);
        first = null; second = null; lock = false;
      }, MISMATCH_DELAY);
    }
  }

  function startTimer() {
    timer = setInterval(() => {
      seconds++;
      timerEl.textContent = formatTime(seconds);
    }, 1000);
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, "0");
    const s = (sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }
