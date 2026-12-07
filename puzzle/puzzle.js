(() => {
  document.addEventListener('DOMContentLoaded', () => {
    // Elementos
    const board = document.getElementById('puzzleBoard');
    const btnReset = document.getElementById('btnReset');
    const thumbs = document.querySelectorAll('.thumb');
    const btnHelp = document.getElementById('btnHelp');
    const helpModal = document.getElementById('helpModal');
    const closeModal = document.querySelector('.close-modal');
    const statusEl = document.getElementById('puzzleStatus');

    // Estado
    const size = 4; // 4x4 fixo
    let positions = [];
    let correct = [];
    let firstTapIndex = null;
    let imgSrc = '';
    let title = '';
    let originalImg = { width: 0, height: 0 };
    let loadToken = 0; // Só a última imagem pedida é aplicada (cliques rápidos nas miniaturas)

    // Função para obter o tamanho real do tabuleiro
    function getActualBoardSize() {
      const style = window.getComputedStyle(board);
      return {
        width: parseInt(style.width, 10),
        height: parseInt(style.height, 10)
      };
    }

    // Embaralhar (Fisher-Yates)
    function shuffle(arr) {
      for(let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    }

    // Abrir puzzle com imagem selecionada
    function openPuzzle(src, titleText) {
      const nextTitle = titleText || 'Puzzle';
      const token = ++loadToken;
      statusEl.textContent = `Carregando ${nextTitle}...`;

      // Carrega a imagem para obter dimensões originais (a mesma URL usada nas peças, para aproveitar o cache)
      const img = new Image();
      img.onload = function() {
        if (token !== loadToken) return; // outra miniatura foi escolhida depois
        imgSrc = src;
        title = nextTitle;
        originalImg = {
          width: img.width,
          height: img.height
        };
        statusEl.textContent = '';
        initBoard();
      };
      img.onerror = function() {
        if (token !== loadToken) return;
        statusEl.textContent = `Não foi possível carregar a imagem do puzzle ${nextTitle}. Verifique sua conexão e tente novamente.`;
      };
      img.src = src;
    }

    function initBoard() {
      correct = Array.from({length: size * size}, (_, i) => i);
      positions = correct.slice();
      shuffle(positions);
      firstTapIndex = null;
      renderBoard();
    }

    function renderBoard() {
      const boardSize = getActualBoardSize();
      const tileWidth = boardSize.width / size;
      const tileHeight = boardSize.height / size;
      
      board.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
      board.style.gridTemplateRows = `repeat(${size}, 1fr)`;
      board.innerHTML = '';

      // Calcula a proporção de escala
      const scaleX = boardSize.width / originalImg.width;
      const scaleY = boardSize.height / originalImg.height;

      positions.forEach((posIndex, i) => {
        // Botão: recebe foco pelo Tab e é acionado com Enter ou Espaço
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'tile';
        tile.setAttribute('data-index', i);
        tile.setAttribute('aria-label', `Peça ${i + 1} de ${positions.length}`);
        // Mantém a peça selecionada quando o tabuleiro é redesenhado (ex.: redimensionamento)
        const selected = firstTapIndex === i;
        tile.classList.toggle('selected', selected);
        tile.setAttribute('aria-pressed', String(selected));
        tile.setAttribute('data-correct', posIndex);
        
        // Posição original da peça na imagem
        const originalCol = posIndex % size;
        const originalRow = Math.floor(posIndex / size);
        const originalTileWidth = originalImg.width / size;
        const originalTileHeight = originalImg.height / size;

        // Calcula a posição do background
        const bgPosX = -originalCol * originalTileWidth * scaleX;
        const bgPosY = -originalRow * originalTileHeight * scaleY;

        tile.style.backgroundImage = `url(${imgSrc})`;
        tile.style.backgroundPosition = `${bgPosX}px ${bgPosY}px`;
        tile.style.backgroundSize = `${originalImg.width * scaleX}px ${originalImg.height * scaleY}px`;
        tile.addEventListener('click', onTileClick);
        board.appendChild(tile);
      });
    }

    function swapTiles(i, j) {
      if (i === j) return;
  
      const tile1 = board.querySelector(`.tile[data-index="${i}"]`);
      const tile2 = board.querySelector(`.tile[data-index="${j}"]`);
  
      // Remove classes de seleção antes da troca
      if (tile1) setSelected(tile1, false);
      if (tile2) setSelected(tile2, false);
  
      [positions[i], positions[j]] = [positions[j], positions[i]];
      updateTile(i);
      updateTile(j);
      checkSolved();
    }

    function updateTile(i) {
      const tile = board.querySelector(`.tile[data-index="${i}"]`);
      const posIndex = positions[i];
      
      const boardSize = getActualBoardSize();
      const originalTileWidth = originalImg.width / size;
      const originalTileHeight = originalImg.height / size;
      const scaleX = boardSize.width / originalImg.width;
      const scaleY = boardSize.height / originalImg.height;
      
      const row = Math.floor(posIndex / size);
      const col = posIndex % size;
      
      const bgPosX = -col * originalTileWidth * scaleX;
      const bgPosY = -row * originalTileHeight * scaleY;
      
      tile.setAttribute('data-correct', posIndex);
      tile.style.backgroundPosition = `${bgPosX}px ${bgPosY}px`;
    }

    function checkSolved() {
      for(let i = 0; i < positions.length; i++) {
        if(positions[i] !== correct[i]) return;
      }
      setTimeout(() => {
        alert(`Parabéns! Você montou o ${title}!`);
      }, 250);
    }

    function setSelected(tile, selected) {
      tile.classList.toggle('selected', selected);
      tile.setAttribute('aria-pressed', String(selected));
    }

    function onTileClick(e) {
      const tile = e.currentTarget;
      const idx = parseInt(tile.getAttribute('data-index'), 10);

      if (firstTapIndex === null) {
        // Primeira seleção
        firstTapIndex = idx;
        setSelected(tile, true); // Adiciona classe de seleção
      } else {
        // Segunda seleção
        const firstTile = board.querySelector(`.tile[data-index="${firstTapIndex}"]`);
        if (firstTile) {
          setSelected(firstTile, false); // Remove classe de seleção
        }
    
        // Realiza a troca se não for a mesma peça
        if (firstTapIndex !== idx) {
          swapTiles(firstTapIndex, idx);
        }
    
        firstTapIndex = null;
      }
    }

    // Eventos
    thumbs.forEach(btn => {
      btn.addEventListener('click', () => {
        const src = btn.dataset.img;
        const titleText = btn.dataset.title || btn.alt;
        openPuzzle(src, titleText);
      });
    });

    btnReset.addEventListener('click', () => {
      // Remove seleção de qualquer peça
      const selectedTile = board.querySelector('.tile.selected');
      if (selectedTile) {
        setSelected(selectedTile, false);
      }

      positions = correct.slice();
      shuffle(positions);
      firstTapIndex = null;
      renderBoard();
    });

    function openHelp() {
      helpModal.style.display = 'block';
      closeModal.focus();
    }

    function closeHelp() {
      if (helpModal.style.display !== 'block') return;
      helpModal.style.display = 'none';
      btnHelp.focus(); // devolve o foco a quem abriu o modal
    }

    // Evento para abrir o modal
    btnHelp.addEventListener('click', openHelp);

    // Evento para fechar o modal
    closeModal.addEventListener('click', closeHelp);

    // Fechar o modal clicando fora do conteúdo
    window.addEventListener('click', (event) => {
      if (event.target === helpModal) closeHelp();
    });

    // Esc fecha; Tab fica no único controle do modal enquanto ele está aberto
    helpModal.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeHelp();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        closeModal.focus();
      }
    });

    // Redimensionamento responsivo
    window.addEventListener('resize', () => {
      if (imgSrc) renderBoard();
    });
  });
})();