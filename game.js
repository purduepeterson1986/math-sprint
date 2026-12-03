/* Math Sprint — game logic */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const MATH = window.MS_MATH;
  const PLAYER_COLORS = ['#ff7a7a', '#3fd4cf', '#ffc247', '#b197fc'];
  const CARDS = 16;
  const PENALTY_SEC = { l1: 5, l2: 10, l3: 15, l4: 30, l5: 60 };   // seconds added per wrong tap, by level
  const STORE_KEY = 'math-sprint-settings-v1';

  /* ---------- settings ---------- */
  const settings = { players: 1, names: ['', '', '', ''], level: 'l1', sameCards: false, sound: true, best: {}, top: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      if ([1, 2, 3, 4].includes(saved.players)) settings.players = saved.players;
      if (Array.isArray(saved.names)) saved.names.slice(0, 4).forEach((n, i) => { settings.names[i] = String(n || '').slice(0, 14); });
      if (MATH.LEVELS.some((l) => l.id === saved.level)) settings.level = saved.level;
      if (typeof saved.sound === 'boolean') settings.sound = saved.sound;
      if (typeof saved.sameCards === 'boolean') settings.sameCards = saved.sameCards;
      if (saved.top && typeof saved.top === 'object') {
        MATH.LEVELS.forEach((l) => {
          if (!Array.isArray(saved.top[l.id])) return;
          settings.top[l.id] = saved.top[l.id]
            .filter((e) => e && typeof e.n === 'string' && Number.isFinite(e.t) && e.t > 0)
            .slice(0, 10)
            .map((e) => ({ n: e.n.slice(0, 14), t: e.t, s: Number.isFinite(e.s) ? e.s : 0 }));
        });
      }
      if (saved.best && typeof saved.best === 'object') {
        MATH.LEVELS.forEach((l) => { if (Number.isFinite(saved.best[l.id]) && saved.best[l.id] > 0) settings.best[l.id] = saved.best[l.id]; });
      }
    }
  } catch (e) { /* storage unavailable: defaults are fine */ }
  const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } };

  /* Keeps the ten fastest times for a level. Returns the 0-based place, or -1 if it didn't make the list. */
  function recordTime(levelId, name, time, misses) {
    const list = (settings.top[levelId] || []).slice();
    let pos = list.findIndex((e) => time < e.t);
    if (pos < 0) pos = list.length;
    if (pos >= 10) return -1;
    list.splice(pos, 0, { n: name, t: time, s: misses });
    settings.top[levelId] = list.slice(0, 10);
    save();
    return pos;
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const levelById = (id) => MATH.LEVELS.find((l) => l.id === id);
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const penaltySec = (id) => PENALTY_SEC[id || settings.level] || 5;
  const penaltyWords = (id) => { const s = penaltySec(id); return s >= 60 ? plural(s / 60, 'minute') : plural(s, 'second'); };

  /* 83450 ms -> "1:23.4" (or "1:23.45" with two decimals) */
  function fmt(ms, decimals) {
    const cs = Math.floor(ms / 10);
    const m = Math.floor(cs / 6000);
    const s = Math.floor(cs / 100) % 60;
    const frac = decimals === 2 ? String(cs % 100).padStart(2, '0') : String(Math.floor((cs % 100) / 10));
    return m + ':' + String(s).padStart(2, '0') + '.' + frac;
  }

  /* ---------- sound (synthesised, no audio files) ---------- */
  const Sound = {
    ctx: null,
    ensure() {
      if (!settings.sound) return null;
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* not supported */ } // iPhone/iPad: play sound even with the silent switch on
          this.ctx = new AC();
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
      } catch (e) { return null; }
    },
    tone(freq, start, dur, type, vol, slideTo) {
      const ctx = this.ensure();
      if (!ctx) return;
      const t = ctx.currentTime + start;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    },
    flip() { this.tone(620, 0, 0.09, 'triangle', 0.1, 380); },
    // Each correct card plays one note higher than the last.
    step(n) { this.tone(330 * Math.pow(2, n / 12), 0, 0.16, 'sine', 0.13); },
    done() { [659, 880, 1319].forEach((f, i) => this.tone(f, i * 0.09, 0.28, 'sine', 0.13)); },
    miss() { this.tone(240, 0, 0.16, 'sine', 0.12, 190); this.tone(190, 0.14, 0.22, 'sine', 0.12, 150); },
    tick() { this.tone(520, 0, 0.12, 'sine', 0.08); },
    go() { this.tone(1040, 0, 0.3, 'sine', 0.1); },
    win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, i * 0.13, 0.4, 'triangle', 0.13)); }
  };

  /* ============================================================
     SETUP SCREEN
     ============================================================ */
  const elCount = $('#player-count');
  const elNames = $('#names');
  const elLevels = $('#levels');
  const elSummary = $('#summary');
  const elCardMode = $('#card-mode');
  const elCardPanel = $('#panel-cards');
  const elTop = $('#top-list');

  function buildSetup() {
    elCount.innerHTML = [1, 2, 3, 4].map((n) =>
      '<button type="button" class="seg" role="radio" data-n="' + n + '" aria-label="' + plural(n, 'player') + '">' + n + '</button>').join('');

    elNames.innerHTML = PLAYER_COLORS.map((c, i) =>
      '<label class="name-field" style="--pc:' + c + '" data-i="' + i + '">' +
      '<span class="avatar">' + (i + 1) + '</span>' +
      '<input type="text" maxlength="14" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" ' +
      'placeholder="Player ' + (i + 1) + '" aria-label="Player ' + (i + 1) + ' name" value="' + esc(settings.names[i]) + '">' +
      '</label>').join('');

    elLevels.innerHTML = MATH.LEVELS.map((l) =>
      '<button type="button" class="tile level" role="radio" data-level="' + l.id + '">' +
      '<span class="check">✓</span><span class="math-sym">' + l.symbol + '</span>' +
      '<span><span class="tile-name">' + l.name + '</span><br><span class="tile-sub">' + l.label + '</span></span>' +
      '</button>').join('');

    elCardMode.innerHTML =
      '<button type="button" class="seg wide" role="radio" data-same="0">New cards each turn</button>' +
      '<button type="button" class="seg wide" role="radio" data-same="1">Same cards for everyone</button>';
    elCardMode.addEventListener('click', (e) => {
      const b = e.target.closest('.seg');
      if (!b) return;
      settings.sameCards = b.dataset.same === '1';
      Sound.flip(); refreshSetup(); save();
    });

    elCount.addEventListener('click', (e) => {
      const b = e.target.closest('.seg');
      if (!b) return;
      settings.players = Number(b.dataset.n);
      Sound.flip(); refreshSetup(); save();
    });
    elLevels.addEventListener('click', (e) => {
      const b = e.target.closest('.tile');
      if (!b) return;
      settings.level = b.dataset.level;
      Sound.flip(); refreshSetup(); save();
    });
    elNames.addEventListener('input', (e) => {
      const field = e.target.closest('.name-field');
      if (!field) return;
      const i = Number(field.dataset.i);
      settings.names[i] = e.target.value;
      $('.avatar', field).textContent = initial(e.target.value, i);
      save();
    });
    elNames.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const inputs = [...elNames.querySelectorAll('.name-field:not([hidden]) input')];
      const next = inputs[inputs.indexOf(e.target) + 1];
      if (next) next.focus(); else e.target.blur();
    });
    $('#start-btn').addEventListener('click', () => { startIndex = 0; startGame(); });
    refreshSetup();
  }

  function initial(name, i) {
    const n = String(name || '').trim();
    return n ? Array.from(n)[0].toUpperCase() : String(i + 1);
  }

  function refreshSetup() {
    elCount.querySelectorAll('.seg').forEach((b) => {
      const on = Number(b.dataset.n) === settings.players;
      b.classList.toggle('selected', on); b.setAttribute('aria-checked', on);
    });
    elNames.querySelectorAll('.name-field').forEach((f, i) => {
      f.hidden = i >= settings.players;
      $('.avatar', f).textContent = initial(settings.names[i], i);
    });
    elLevels.querySelectorAll('.tile').forEach((b) => {
      const on = b.dataset.level === settings.level;
      b.classList.toggle('selected', on); b.setAttribute('aria-checked', on);
    });
    // The choice of cards only matters when there is more than one player.
    const multi = settings.players > 1;
    const same = multi && settings.sameCards;
    elCardPanel.hidden = !multi;
    elCardMode.querySelectorAll('.seg').forEach((b) => {
      const on = (b.dataset.same === '1') === settings.sameCards;
      b.classList.toggle('selected', on); b.setAttribute('aria-checked', on);
    });
    $('#card-hint').textContent = settings.sameCards
      ? 'Every player gets exactly the same equations in the same places. Players who are waiting should look away.'
      : 'Each player gets a new set of equations at the same level, so watching an earlier turn gives nothing away.';
    const l = levelById(settings.level);
    const best = settings.best[l.id];
    $('#top-title').textContent = 'Top ten · ' + l.name;
    const top = settings.top[l.id] || [];
    elTop.innerHTML = top.length
      ? top.map((e, i) => '<li><span class="tpos">' + (i + 1) + '</span><span class="tname">' + esc(e.n) + '</span>' +
        '<span class="ttime">' + fmt(e.t, 2) + '</span><span class="tmiss">' + (e.s ? plural(e.s, 'wrong tap') : 'no mistakes') + '</span></li>').join('')
      : '<li class="empty">No times yet on this level. Be the first!</li>';
    $('#level-example').textContent = 'Example cards: ' + l.example + '.';
    $('#level-penalty').textContent = 'Penalty for each miss: ' + penaltyWords(l.id);
    $('#level-best').textContent = best ? 'Best time on this level: ' + fmt(best, 2) + '.' : '';
    elSummary.innerHTML = '<b>' + plural(settings.players, 'player') + '</b> · <b>' + l.name + '</b> (' + l.label + ') · ' + (same ? 'same cards for everyone' : multi ? 'new cards each turn' : '16 cards');
  }

  /* ============================================================
     GAME
     ============================================================ */
  const elBoard = $('#board');
  const elWrap = $('#board-wrap');
  const elPlayers = $('#players');
  const elToast = $('#toast');
  const elFill = $('#progress-fill');
  const elProgress = $('#progress-label');

  let players = [];
  let order = [];       // the order players take their turns in
  let turnPos = 0;      // position in `order`
  let current = 0;      // index of the player whose turn it is
  let deck = [];
  let sharedDeck = null; // the one set of cards every player gets when the Cards setting is Same cards for everyone
  let cardEls = [];
  let next = 1;         // the answer the player must tap next
  let misses = 0;
  let phase = 'idle';   // idle | ready | countdown | running | between | over
  let paused = false;
  let token = 0;        // invalidates pending timers when a game is restarted
  let startIndex = 0;   // rotates who goes first on "Play again"

  const later = (fn, ms) => { const t = token; setTimeout(() => { if (t === token) fn(); }, ms); };

  /* ---------- stopwatch ---------- */
  const clock = {
    startedAt: 0, banked: 0, running: false,
    reset() { this.banked = 0; this.running = false; },
    start() { this.startedAt = performance.now(); this.running = true; },
    stop() { if (this.running) { this.banked += performance.now() - this.startedAt; this.running = false; } },
    elapsed() { return this.banked + (this.running ? performance.now() - this.startedAt : 0) + misses * penaltySec() * 1000; }
  };
  let timeEl = null;
  function drawTime() { if (timeEl) timeEl.textContent = fmt(clock.elapsed()); }
  function tickLoop() {
    if (phase !== 'running' || paused) return;
    drawTime();
    requestAnimationFrame(tickLoop);
  }

  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  }

  function startGame() {
    token++;
    closeModal();
    stopConfetti();
    elToast.classList.remove('show');
    players = Array.from({ length: settings.players }, (_, i) => ({
      name: settings.names[i].trim() || 'Player ' + (i + 1),
      initial: initial(settings.names[i], i),
      color: PLAYER_COLORS[i], time: null, misses: 0, rank: -1
    }));
    order = players.map((_, i) => (i + startIndex) % players.length);
    turnPos = 0;
    sharedDeck = settings.sameCards && players.length > 1 ? MATH.generate(settings.level, CARDS) : null;
    const l = levelById(settings.level);
    $('#level-label').textContent = l.name + ' · ' + l.label;
    renderPlayers();
    show('game');
    beginTurn();
  }

  function beginTurn() {
    current = order[turnPos];
    deck = sharedDeck ? sharedDeck.map((c) => Object.assign({}, c)) : MATH.generate(settings.level, CARDS);
    deck.forEach((c) => { c.done = false; });
    next = 1; misses = 0; paused = false;
    clock.reset();
    phase = 'ready';
    renderBoard();
    layoutBoard();
    updatePlayers();
    updateProgress();
    showReady();
  }

  function showReady() {
    const p = players[current];
    const solo = players.length === 1;
    const done = players.filter((q) => q.time !== null).sort((a, b) => a.time - b.time);
    const best = settings.best[settings.level];
    let extra = '';
    if (done.length) extra = '<p class="beat">Time to beat: <b>' + fmt(done[0].time, 2) + '</b> (' + esc(done[0].name) + ')</p>';
    else if (solo && best) extra = '<p class="beat">Your best on this level: <b>' + fmt(best, 2) + '</b></p>';
    openModal(
      '<span class="avatar big" style="--pc:' + p.color + '">' + esc(p.initial) + '</span>' +
      '<h2 id="modal-title">' + (solo ? 'Ready, ' + esc(p.name) + '?' : esc(p.name) + ', you’re up') + '</h2>' +
      '<p class="sub">When you press Go, all 16 cards turn over and the clock starts.</p>' +
      '<p class="sub">Tap the card whose answer is 1, then 2, and so on up to 16.</p>' +
      '<p class="sub">A wrong tap adds ' + penaltyWords() + '.</p>' + extra,
      [{ label: 'Go!', primary: true, run: countdown }]
    );
  }

  function countdown() {
    closeModal();
    phase = 'countdown';
    updatePlayers();
    ['3', '2', '1'].forEach((n, i) => later(() => { toast(n, '#fff', 600); Sound.tick(); }, i * 700));
    later(go, 2100);
  }

  function go() {
    elToast.classList.remove('show');
    phase = 'running';
    cardEls.forEach((el, i) => {
      el.classList.remove('dealing');
      el.classList.add('flipped');
      el.setAttribute('aria-label', 'Card ' + (i + 1) + ': ' + deck[i].text);
    });
    Sound.go();
    updatePlayers();
    updateProgress();
    clock.start();
    tickLoop();
  }

  function renderPlayers() {
    elPlayers.style.setProperty('--n', players.length);
    elPlayers.innerHTML = players.map((p, i) =>
      '<div class="player" data-i="' + i + '" style="--pc:' + p.color + '">' +
      '<span class="avatar">' + esc(p.initial) + '</span>' +
      '<div class="pinfo"><div class="pname"><span class="pn">' + esc(p.name) + '</span><span class="crown" hidden>👑</span></div><div class="pturn"></div></div>' +
      '<div class="pscore"><span class="num">–</span><span class="unit">time</span></div>' +
      '</div>').join('');
  }

  function updatePlayers(bumped) {
    const times = players.filter((p) => p.time !== null).map((p) => p.time);
    const top = times.length ? Math.min(...times) : null;
    const leaders = times.filter((t) => t === top).length;
    timeEl = null;
    elPlayers.querySelectorAll('.player').forEach((el, i) => {
      const p = players[i];
      const active = phase !== 'over' && phase !== 'between' && i === current;
      el.classList.toggle('active', active);
      const num = $('.num', el);
      let status;
      if (p.time !== null) {
        num.textContent = fmt(p.time);
        status = p.misses ? plural(p.misses, 'wrong tap') : 'No mistakes';
      } else if (active) {
        num.textContent = fmt(clock.elapsed());
        timeEl = num;
        status = phase === 'running' ? 'Go!' : 'Your turn';
      } else {
        num.textContent = '–';
        status = 'Waiting';
      }
      $('.pturn', el).textContent = status;
      $('.crown', el).hidden = !(players.length > 1 && p.time !== null && p.time === top && leaders === 1);
      el.setAttribute('aria-label', p.name + ': ' + (p.time !== null ? fmt(p.time, 2) : active ? 'playing now' : 'waiting'));
      if (bumped === i) { num.classList.remove('bump'); void num.offsetWidth; num.classList.add('bump'); }
    });
  }

  function updateProgress() {
    const solved = next - 1;
    if (phase === 'running') elProgress.innerHTML = 'Find the answer <b>' + next + '</b> · ' + solved + ' of ' + CARDS + ' done';
    else if (solved === CARDS) elProgress.textContent = 'All ' + CARDS + ' done';
    else elProgress.textContent = 'Get ready';
    elFill.style.width = (solved / CARDS) * 100 + '%';
  }

  function faceHTML(c) {
    // One text size for every card on the level (set in math.js).
    const size = levelById(settings.level).size.toFixed(3);
    return '<span class="expr" style="font-size:calc(var(--cs) * ' + size + ')">' +
      c.lines.map((s) => '<span>' + esc(s) + '</span>').join('') + '</span>';
  }

  function renderBoard() {
    elBoard.className = 'board';
    elBoard.innerHTML = deck.map((c, i) =>
      '<button type="button" class="card dealing" data-i="' + i + '" style="animation-delay:' + i * 16 + 'ms" aria-label="Card ' + (i + 1) + ', face down">' +
      '<span class="card-inner"><span class="card-face card-back"></span><span class="card-face card-front">' + faceHTML(c) + '</span></span>' +
      '</button>').join('');
    cardEls = [...elBoard.children];
  }

  /* Pick the arrangement that gives the largest cards for the space available. */
  function layoutBoard() {
    const n = deck.length;
    const W = elWrap.clientWidth, H = elWrap.clientHeight;
    if (!n || !W || !H) return;
    const gap = Math.max(5, Math.min(14, Math.round(Math.min(W, H) / 64)));
    let best = null;
    for (const cols of [4, 8, 2]) {
      const rows = n / cols;
      let cw = (W - gap * (cols - 1)) / cols;
      let ch = (H - gap * (rows - 1)) / rows;
      if (cw / ch > 1.7) cw = ch * 1.7;           // never too wide
      else if (cw / ch < 0.8) ch = cw / 0.8;      // never too skinny
      const area = cw * ch;
      // Equation size follows card width, so favour the widest cards; break ties on area.
      if (!best || cw > best.cw + 0.5 || (Math.abs(cw - best.cw) <= 0.5 && area > best.area)) best = { cols, cw, ch, area };
    }
    const cw = Math.floor(best.cw), ch = Math.floor(best.ch);
    elBoard.style.gridTemplateColumns = 'repeat(' + best.cols + ', ' + cw + 'px)';
    elBoard.style.gridAutoRows = ch + 'px';
    elBoard.style.gap = gap + 'px';
    elBoard.style.setProperty('--cs', cw + 'px');
    elBoard.style.setProperty('--r', Math.max(6, Math.round(Math.min(cw, ch) * 0.1)) + 'px');
  }

  function onCard(i) {
    const c = deck[i], el = cardEls[i];
    if (phase !== 'running' || paused || !c || c.done) return;

    if (c.value === next) {
      c.done = true;
      el.classList.remove('flipped', 'miss');
      el.classList.add('done');
      $('.card-back', el).dataset.ans = c.value;
      el.setAttribute('aria-label', 'Card ' + (i + 1) + ', done');
      Sound.step(next);
      next++;
      updateProgress();
      if (next > CARDS) finishTurn();
      return;
    }

    misses++;
    Sound.miss();
    el.classList.remove('miss'); void el.offsetWidth; el.classList.add('miss');
    const tag = document.createElement('span');
    tag.className = 'penalty';
    tag.textContent = penaltySec() >= 60 ? '+' + penaltySec() / 60 + ' min' : '+' + penaltySec() + ' sec';
    el.appendChild(tag);
    setTimeout(() => tag.remove(), 1000);
    drawTime();
    if (timeEl) { timeEl.classList.remove('hit'); void timeEl.offsetWidth; timeEl.classList.add('hit'); }
  }

  function finishTurn() {
    clock.stop();
    const p = players[current];
    p.time = Math.round(clock.elapsed() / 10) * 10;
    p.misses = misses;
    p.rank = recordTime(settings.level, p.name, p.time, misses);
    phase = 'between';
    updatePlayers(current);
    updateProgress();
    Sound.done();
    toast(p.name + ' · ' + fmt(p.time, 2), p.color, 1500);
    turnPos++;
    later(() => { if (turnPos < players.length) beginTurn(); else endGame(); }, 1800);
  }

  // Taps register on press (not release) so the clock is fair on touch screens.
  let lastDown = 0;
  elBoard.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.card');
    if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
    lastDown = performance.now();
    onCard(Number(el.dataset.i));
  });
  elBoard.addEventListener('click', (e) => {
    const el = e.target.closest('.card');
    if (!el || performance.now() - lastDown < 700) return;   // already handled by pointerdown
    onCard(Number(el.dataset.i));
  });
  elBoard.addEventListener('contextmenu', (e) => e.preventDefault());
  elBoard.addEventListener('animationend', (e) => {
    if (e.animationName === 'deal') { e.target.classList.remove('dealing'); e.target.style.animationDelay = ''; }
    if (e.animationName === 'shake') { const card = e.target.closest('.card'); if (card) card.classList.remove('miss'); }
  });

  // Arrow keys move between cards for keyboard players.
  elBoard.addEventListener('keydown', (e) => {
    const el = e.target.closest('.card');
    if (!el || !e.key.startsWith('Arrow')) return;
    const cols = getComputedStyle(elBoard).gridTemplateColumns.split(' ').length;
    const i = Number(el.dataset.i);
    const j = i + ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key] || 0);
    if (j >= 0 && j < cardEls.length) { cardEls[j].focus(); e.preventDefault(); }
  });

  /* ---------- toast ---------- */
  let toastTimer = 0;
  function toast(text, color, ms) {
    clearTimeout(toastTimer);
    elToast.textContent = text;
    elToast.style.setProperty('--tc', color || '#fff');
    elToast.classList.add('show');
    toastTimer = setTimeout(() => elToast.classList.remove('show'), ms || 1300);
  }

  /* ---------- end of game ---------- */
  function endGame() {
    phase = 'over';
    updatePlayers();
    const solo = players.length === 1;
    const ranked = players.slice().sort((a, b) => a.time - b.time);
    const top = ranked[0].time;
    const winners = ranked.filter((p) => p.time === top);
    const level = levelById(settings.level);
    const oldBest = settings.best[level.id];
    const newBest = !oldBest || top < oldBest;
    if (newBest) { settings.best[level.id] = top; save(); }

    let title, sub;
    if (solo) {
      title = 'Finished in ' + fmt(top, 2);
      sub = newBest
        ? (oldBest ? 'A new best time for ' + level.name + '! Your old best was ' + fmt(oldBest, 2) + '.' : 'That sets your first best time for ' + level.name + '.')
        : 'Your best time for ' + level.name + ' is ' + fmt(oldBest, 2) + '.';
    } else if (winners.length === 1) {
      title = esc(winners[0].name) + ' wins!';
      sub = 'The fastest time was ' + fmt(top, 2) + (newBest ? ', a new best for ' + level.name + '.' : '. Well played, everyone.');
    } else {
      title = 'It’s a tie!';
      sub = winners.map((w) => esc(w.name)).join(winners.length === 2 ? ' and ' : ', ') + ' share the win with ' + fmt(top, 2) + ' each.';
    }

    let place = 0, prev = null;
    const rows = ranked.map((p, i) => {
      if (p.time !== prev) { place = i + 1; prev = p.time; }
      const note = (p.misses ? plural(p.misses, 'wrong tap') + ' · +' + p.misses * penaltySec() + ' seconds' : 'No mistakes') +
        (p.rank >= 0 ? ' · Top ten #' + (p.rank + 1) : '');
      return '<div class="rank' + (p.time === top ? ' win' : '') + '" style="--pc:' + p.color + '">' +
        '<span class="place">' + (solo ? '⏱' : ['🥇', '🥈', '🥉'][place - 1] || place) + '</span>' +
        '<span class="avatar">' + esc(p.initial) + '</span>' +
        '<span class="rname">' + esc(p.name) + '<small>' + note + '</small></span>' +
        '<span class="rscore">' + fmt(p.time, 2) + '</span>' +
        '</div>';
    }).join('');

    Sound.win();
    startConfetti(winners.map((w) => w.color));
    openModal(
      '<div class="trophy">' + (solo && !newBest ? '⏱' : '🏆') + '</div><h2 id="modal-title">' + title + '</h2><p class="sub">' + sub + '</p><div class="ranks">' + rows + '</div>',
      [
        { label: 'Play again', primary: true, run: () => { startIndex++; startGame(); } },
        { label: 'Change settings', run: toSetup }
      ]
    );
  }

  function toSetup() {
    token++;
    phase = 'idle';
    paused = false;
    clock.reset();
    closeModal();
    stopConfetti();
    elToast.classList.remove('show');
    refreshSetup();
    show('setup');
  }

  /* ---------- modal ---------- */
  const elLayer = $('#modal-layer');
  const elModal = $('#modal');
  let onEscape = null;
  function openModal(html, actions) {
    onEscape = null;
    elModal.innerHTML = html + '<div class="modal-actions"></div>';
    const bar = $('.modal-actions', elModal);
    actions.forEach((a) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + (a.primary ? 'primary' : 'ghost');
      b.textContent = a.label;
      b.addEventListener('click', a.run);
      bar.appendChild(b);
    });
    elLayer.hidden = false;
    const first = $('.btn', bar);
    if (first) first.focus({ preventScroll: true });
  }
  function closeModal() { elLayer.hidden = true; elModal.innerHTML = ''; onEscape = null; }

  /* Asking "are you sure?" stops the clock and hides the equations until the player answers. */
  function confirmModal(title, text, yesLabel, onYes) {
    if (phase === 'countdown') { token++; phase = 'ready'; elToast.classList.remove('show'); }
    if (phase === 'running') { paused = true; clock.stop(); elBoard.classList.add('paused'); }
    const resume = () => {
      closeModal();
      if (phase === 'ready') showReady();
      else if (phase === 'running' && paused) {
        paused = false;
        elBoard.classList.remove('paused');
        clock.start();
        tickLoop();
      }
    };
    openModal('<h2 id="modal-title">' + title + '</h2><p class="sub">' + text + '</p>', [
      { label: yesLabel, primary: true, run: onYes },
      { label: 'Keep playing', run: resume }
    ]);
    onEscape = resume;
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !elLayer.hidden && onEscape) onEscape();
  });

  const inProgress = () => phase === 'countdown' || phase === 'running' || phase === 'between' ||
    (phase === 'ready' && turnPos > 0);

  $('#restart-btn').addEventListener('click', () => {
    if (inProgress()) confirmModal('Restart this game?', 'Everyone’s times will be cleared and the first player starts again.', 'Restart', startGame);
    else startGame();
  });
  $('#menu-btn').addEventListener('click', () => {
    if (inProgress()) confirmModal('Leave this game?', 'Your current game will end so you can change the players or the math level.', 'Go to settings', toSetup);
    else toSetup();
  });

  /* ---------- sound + fullscreen buttons ---------- */
  const soundBtn = $('#sound-btn');
  function refreshSound() {
    soundBtn.classList.toggle('off', !settings.sound);
    soundBtn.setAttribute('aria-label', settings.sound ? 'Sound on' : 'Sound off');
  }
  soundBtn.addEventListener('click', () => {
    settings.sound = !settings.sound;
    refreshSound(); save();
    if (settings.sound) Sound.done();
  });
  refreshSound();

  const fsBtn = $('#fs-btn');
  const root = document.documentElement;
  const fsRequest = root.requestFullscreen || root.webkitRequestFullscreen;
  if (!fsRequest) fsBtn.hidden = true;
  fsBtn.addEventListener('click', () => {
    const active = document.fullscreenElement || document.webkitFullscreenElement;
    try {
      if (active) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else { const r = fsRequest.call(root); if (r && r.catch) r.catch(() => {}); }
    } catch (e) { /* not allowed here */ }
  });

  /* ---------- confetti ---------- */
  const canvas = $('#confetti');
  const cx = canvas.getContext('2d');
  let confetti = [], confettiRaf = 0;
  function startConfetti(colors) {
    stopConfetti();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.width = innerWidth * dpr, H = canvas.height = innerHeight * dpr;
    const palette = colors.concat(['#f6c453', '#ffffff', '#8fd3ff']);
    confetti = Array.from({ length: 180 }, (_, i) => ({
      x: Math.random() * W, y: -Math.random() * H * 0.9 - 20,
      w: (6 + Math.random() * 8) * dpr, h: (8 + Math.random() * 10) * dpr,
      vx: (Math.random() - 0.5) * 3 * dpr, vy: (2 + Math.random() * 4) * dpr,
      rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3,
      color: palette[i % palette.length], round: i % 5 === 0
    }));
    const began = performance.now();
    const frame = (now) => {
      cx.clearRect(0, 0, W, H);
      let alive = false;
      const fading = now - began > 5000;
      for (const p of confetti) {
        p.x += p.vx + Math.sin((now / 400) + p.rot) * dpr; p.y += p.vy; p.rot += p.vr;
        if (p.y > H + 30) { if (fading) continue; p.y = -30; p.x = Math.random() * W; }
        alive = true;
        cx.save();
        cx.translate(p.x, p.y); cx.rotate(p.rot);
        cx.scale(1, Math.cos(p.rot * 2));
        cx.fillStyle = p.color;
        if (p.round) { cx.beginPath(); cx.arc(0, 0, p.w / 2, 0, 6.28); cx.fill(); }
        else cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        cx.restore();
      }
      confettiRaf = alive ? requestAnimationFrame(frame) : 0;
      if (!alive) cx.clearRect(0, 0, W, H);
    };
    confettiRaf = requestAnimationFrame(frame);
  }
  function stopConfetti() {
    if (confettiRaf) cancelAnimationFrame(confettiRaf);
    confettiRaf = 0; confetti = [];
    cx.clearRect(0, 0, canvas.width, canvas.height);
  }

  /* ---------- window plumbing ---------- */
  if (window.ResizeObserver) new ResizeObserver(layoutBoard).observe(elWrap);
  window.addEventListener('resize', layoutBoard);
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  buildSetup();
})();
