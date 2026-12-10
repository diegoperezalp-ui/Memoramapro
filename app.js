const PEOPLE = [
  { id: 'mama', name: 'Mamá', color: '#fff0f6', ink: '#a8537b', skin: '#f4c6a7', hair: '#6b3f4a', shirt: '#e88bad', kind: 'mama' },
  { id: 'papa', name: 'Papá', color: '#eef7ff', ink: '#4c7ba3', skin: '#e9b992', hair: '#594843', shirt: '#7db9ec', kind: 'papa' },
  { id: 'hermana', name: 'Hermana', color: '#f3efff', ink: '#7862ad', skin: '#f3c5a9', hair: '#513747', shirt: '#a994e5', kind: 'hermana' },
  { id: 'abuelo', name: 'Abuelo', color: '#eef9f2', ink: '#54896b', skin: '#e6b895', hair: '#adb3bb', shirt: '#83c3a1', kind: 'abuelo' },
  { id: 'abuela', name: 'Abuela', color: '#fff5e9', ink: '#a16e48', skin: '#f0c4a5', hair: '#c7a6a0', shirt: '#f0b783', kind: 'abuela' },
];

const state = {
  level: 'family', cards: [], openCards: [], matched: new Set(), moves: 0,
  hints: 3, hintCardId: null, locked: false, sound: false, started: false,
  audioContext: null, round: 0,
};
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const board = $('#board');
const liveMessage = $('#liveMessage');
let toastTimer;

function portrait(person, compact = false) {
  const hair = person.kind === 'papa'
    ? '<path d="M29 37c1-21 14-28 27-28 16 0 26 10 28 28l-8-5-4-11c-7 8-22 10-36 9l-2 11z" fill="var(--hair)"/>'
    : person.kind === 'hermana'
      ? '<circle cx="27" cy="39" r="11" fill="var(--hair)"/><circle cx="86" cy="39" r="11" fill="var(--hair)"/><path d="M31 48c-2-27 9-39 25-39 18 0 30 14 26 42l-8-3-3-22c-12 11-25 14-39 12l-1 13z" fill="var(--hair)"/>'
      : person.kind === 'abuelo'
        ? '<path d="M28 41c0-21 10-32 28-32 17 0 27 11 28 32l-8-8-3-10c-9 6-21 8-38 7l-2 13z" fill="var(--hair)"/>'
        : person.kind === 'abuela'
          ? '<circle cx="55" cy="12" r="12" fill="var(--hair)"/><path d="M27 44c-2-28 9-36 28-36 20 0 30 14 26 43l-8-4-4-23c-9 7-22 10-39 8l-2 16z" fill="var(--hair)"/>'
          : '<path d="M26 45c-4-26 8-37 29-37 23 0 34 14 28 41l-6-2-4-24c-11 8-24 11-39 9l-2 32-7 2z" fill="var(--hair)"/><path d="M31 57c-1 16 3 23 7 28l-9 6-4-25zM79 55c3 15-2 25-6 31l10 5 5-25z" fill="var(--hair)"/>';
  const glasses = ['abuelo', 'abuela'].includes(person.kind)
    ? '<g fill="none" stroke="#756b78" stroke-width="2.5"><circle cx="43" cy="48" r="8"/><circle cx="68" cy="48" r="8"/><path d="M51 48h9M35 47l-5-2M76 47l5-2"/></g>' : '';
  const accessory = person.kind === 'mama'
    ? '<path d="M41 18c8-11 23-11 31 0" fill="none" stroke="#f6d079" stroke-width="4" stroke-linecap="round"/><circle cx="55" cy="14" r="4" fill="#f6d079"/>'
    : person.kind === 'hermana'
      ? '<path d="M27 35l9 4-9 5-5-4zM84 35l-9 4 9 5 5-4z" fill="#f2a2c0"/>' : '';
  const face = compact ? 'M39 47c2-2 4-2 6 0M65 47c2-2 4-2 6 0' : 'M38 47c2-2 5-2 7 0M64 47c2-2 5-2 7 0';
  return `<svg viewBox="0 0 112 120" role="img" aria-label="${person.name}" style="--hair:${person.hair};--skin:${person.skin};--shirt:${person.shirt}">
    <ellipse cx="56" cy="111" rx="42" ry="5" fill="#aa91ad" opacity=".14"/>
    <path d="M16 112c2-27 16-39 40-39s38 12 40 39" fill="var(--shirt)"/>
    <path d="M47 70h18v19H47z" fill="var(--skin)"/>
    ${hair}<ellipse cx="56" cy="46" rx="25" ry="30" fill="var(--skin)"/>
    <path d="${face}" fill="none" stroke="#503c45" stroke-width="2.5" stroke-linecap="round"/>
    <ellipse cx="38" cy="56" rx="5" ry="3" fill="#eb8fa2" opacity=".5"/><ellipse cx="74" cy="56" rx="5" ry="3" fill="#eb8fa2" opacity=".5"/>
    <path d="M49 63c4 5 10 5 14 0" fill="none" stroke="#b86470" stroke-width="2.4" stroke-linecap="round"/>
    ${glasses}${accessory}<path d="M56 84l-6 8 6 7 6-7z" fill="#fff" opacity=".8"/>
  </svg>`;
}

function renderFamilyPeek() {
  $('#familyPeek').innerHTML = PEOPLE.map((person) => `<div class="peek-person">${portrait(person, true)}</div>`).join('');
}

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function currentPeople() { return state.level === 'mini' ? PEOPLE.slice(0, 3) : PEOPLE; }

function renderBoard() {
  const matched = state.matched;
  board.innerHTML = state.cards.map((card, index) => {
    const person = PEOPLE.find((entry) => entry.id === card.personId);
    const isOpen = state.openCards.includes(card.cardId) || state.hintCardId === card.cardId;
    const isMatched = matched.has(card.personId);
    const classes = ['memory-card', isOpen && 'is-open', isMatched && 'is-matched', state.hintCardId === card.cardId && 'is-hint'].filter(Boolean).join(' ');
    return `<button class="${classes}" type="button" data-card-id="${card.cardId}" aria-label="${isOpen || isMatched ? person.name : `Tarjeta tapada ${index + 1}`}" aria-pressed="${isOpen || isMatched}">
      <span class="card-inner"><span class="card-face card-back" aria-hidden="true"><span class="back-star">✦</span><span class="back-dots">● ● ●</span></span>
      <span class="card-face card-front" style="--card-bg:${person.color};--card-ink:${person.ink}" aria-hidden="true">${portrait(person)}<span class="card-name">${person.name}</span></span></span>
    </button>`;
  }).join('');
  board.classList.toggle('mini-board', state.level === 'mini');
  $('#movesValue').textContent = state.moves;
  $('#pairsValue').textContent = state.matched.size;
  $('#pairsTotal').textContent = currentPeople().length;
  $('#hintsValue').textContent = state.hints;
  $$('.level-button').forEach((button) => {
    const active = button.dataset.level === state.level;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function startGame(level = state.level) {
  state.round++;
  state.level = level;
  const cards = currentPeople().flatMap((person) => [
    { cardId: `${person.id}-sun`, personId: person.id },
    { cardId: `${person.id}-moon`, personId: person.id },
  ]);
  state.cards = shuffle(cards);
  state.openCards = [];
  state.matched = new Set();
  state.moves = 0;
  state.hints = 3;
  state.hintCardId = null;
  state.locked = false;
  state.started = false;
  renderBoard();
  liveMessage.textContent = state.level === 'mini' ? '¡Busca las 3 parejas! Puedes usar una ayudita.' : '¡Encuentra a las 5 personas de tu familia!';
  $('#winDialog').close();
  clearInterval(state.timer);
}

function playTone(kind = 'flip') {
  if (!state.sound) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    state.audioContext ||= new AudioContextClass();
    if (state.audioContext.state === 'suspended') state.audioContext.resume();
    const oscillator = state.audioContext.createOscillator();
    const gain = state.audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(kind === 'match' ? 760 : 480, state.audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(kind === 'match' ? 990 : 620, state.audioContext.currentTime + .09);
    gain.gain.setValueAtTime(.0001, state.audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.065, state.audioContext.currentTime + .015);
    gain.gain.exponentialRampToValueAtTime(.0001, state.audioContext.currentTime + .15);
    oscillator.connect(gain).connect(state.audioContext.destination);
    oscillator.start(); oscillator.stop(state.audioContext.currentTime + .16);
  } catch { /* El juego funciona también si el navegador no permite audio. */ }
}

function sayToast(message) {
  let node = $('.toast');
  if (!node) { node = document.createElement('div'); node.className = 'toast'; node.setAttribute('role', 'status'); document.body.append(node); }
  node.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.remove(), 2400);
}

function beginClock() {
  if (state.started) return;
  state.started = true;
  state.startedAt = Date.now();
}

function flipCard(cardId) {
  if (state.locked || state.openCards.includes(cardId)) return;
  const card = state.cards.find((entry) => entry.cardId === cardId);
  if (!card || state.matched.has(card.personId)) return;
  beginClock();
  state.openCards.push(cardId);
  playTone('flip');
  renderBoard();
  if (state.openCards.length < 2) {
    liveMessage.textContent = `Encontraste a ${PEOPLE.find((person) => person.id === card.personId).name}. ¡Busca su pareja!`;
    return;
  }
  state.moves++;
  const [firstId, secondId] = state.openCards;
  const first = state.cards.find((entry) => entry.cardId === firstId);
  const second = state.cards.find((entry) => entry.cardId === secondId);
  state.locked = true;
  renderBoard();
  if (first.personId === second.personId) {
    const person = PEOPLE.find((entry) => entry.id === first.personId);
    const round = state.round;
    liveMessage.textContent = `¡Sí! Encontraste a ${person.name}. ¡Muy bien!`;
    playTone('match');
    setTimeout(() => {
      if (state.round !== round) return;
      state.matched.add(first.personId);
      state.openCards = [];
      state.locked = false;
      renderBoard();
      if (state.matched.size === currentPeople().length) finishGame();
    }, 480);
  } else {
    const round = state.round;
    liveMessage.textContent = '¡Casi! Mira bien y prueba otra vez.';
    setTimeout(() => {
      if (state.round !== round) return;
      state.openCards = [];
      state.locked = false;
      renderBoard();
      liveMessage.textContent = '¿Recuerdas dónde viste la tarjeta igual?';
    }, 1050);
  }
}

function showHint() {
  if (state.locked) return;
  if (state.hints <= 0) { sayToast('Ya usaste tus 3 ayuditas. ¡Tú puedes!'); return; }
  const unseen = state.cards.filter((card) => !state.matched.has(card.personId) && !state.openCards.includes(card.cardId));
  if (!unseen.length) return;
  state.hints--;
  state.hintCardId = unseen[Math.floor(Math.random() * unseen.length)].cardId;
  const round = state.round;
  playTone('flip');
  renderBoard();
  liveMessage.textContent = '¡Mira bien! Esta tarjeta te da una pista.';
  setTimeout(() => {
    if (state.round !== round) return;
    state.hintCardId = null;
    renderBoard();
    liveMessage.textContent = 'Ahora busca a la misma persona.';
  }, 1600);
}

function throwConfetti() {
  const colors = ['#ef91b4','#a999e4','#80c1e8','#f4c36e','#89c9a4','#ef9f88'];
  for (let i = 0; i < 38; i++) {
    const bit = document.createElement('i');
    bit.className = 'confetti-piece';
    bit.style.left = `${Math.random() * 100}vw`;
    bit.style.background = colors[i % colors.length];
    bit.style.setProperty('--drift', `${Math.random() * 160 - 80}px`);
    bit.style.animationDelay = `${Math.random() * .45}s`;
    document.body.append(bit);
    setTimeout(() => bit.remove(), 2500);
  }
}

function finishGame() {
  $('#finalMoves').textContent = state.moves;
  $('#finalPairs').textContent = currentPeople().length;
  liveMessage.textContent = '¡Lo lograste! ¡Encontraste a toda tu familia!';
  $('#winDialog').showModal();
  throwConfetti();
  playTone('match');
}

board.addEventListener('click', (event) => {
  const card = event.target.closest('[data-card-id]');
  if (card) flipCard(card.dataset.cardId);
});

$('.level-picker').addEventListener('click', (event) => {
  const button = event.target.closest('[data-level]');
  if (!button || button.dataset.level === state.level) return;
  startGame(button.dataset.level);
  sayToast(button.dataset.level === 'mini' ? '¡Modo Poquitas! Hay 3 parejas.' : '¡Modo Toda mi familia! Hay 5 parejas.');
});

$('#restartButton').addEventListener('click', () => { startGame(); sayToast('¡Tablero nuevo! ¡A buscar parejas!'); });
$('#playAgainButton').addEventListener('click', () => { startGame(); sayToast('¡Otra ronda! ¡Tú puedes!'); });
$('#closeWinButton').addEventListener('click', () => $('#winDialog').close());
$('#hintButton').addEventListener('click', showHint);
$('#soundToggle').addEventListener('click', (event) => {
  state.sound = !state.sound;
  event.currentTarget.setAttribute('aria-pressed', String(state.sound));
  event.currentTarget.title = state.sound ? 'Apagar sonidos' : 'Activar sonidos';
  $('#soundLabel').textContent = state.sound ? 'Sonido prendido' : 'Sonido apagado';
  if (state.sound) playTone('match');
});

renderFamilyPeek();
startGame();

