/*
 * Copyright (c) 2026 MyCompany LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

'use strict';

/* ═══════════════════════════════════════════════════
   FLIPS PENALTY KICK GAME — game.js
   World Cup 2026 Edition (No FIFA trademarks)
═══════════════════════════════════════════════════ */

/* ── Scroll-based nav shadow ──────────────────── */
const nav = document.getElementById('main-nav');
window.addEventListener('scroll', () => {
  nav.classList.toggle('scrolled', window.scrollY > 40);
});

/* ── Intersection Observer Reveal ─────────────── */
const revealEls = document.querySelectorAll(
  '.historia__card, .producto-card, .game-section__header'
);
revealEls.forEach(el => el.classList.add('reveal'));

const revealObserver = new IntersectionObserver(
  (entries) => {
    entries.forEach((e, i) => {
      if (e.isIntersecting) {
        setTimeout(() => e.target.classList.add('visible'), i * 80);
        revealObserver.unobserve(e.target);
      }
    });
  },
  { threshold: 0.15 }
);
revealEls.forEach(el => revealObserver.observe(el));

/* ════════════════════════════════════════════════
   PENALTY KICK GAME ENGINE
════════════════════════════════════════════════ */
const TOTAL_KICKS  = 5;
const KEEPER_SPEED = 0.035; // fraction per frame
const BALL_SPEED   = 0.045;
const ANIM_FPS     = 60;

/* Canvas geometry constants (logical units) */
const CW = 600, CH = 340;
const POST_L = 130, POST_R = 470;
const POST_TOP = 40,  CROSSBAR_Y = 95;
const KEEPER_Y = 110, KEEPER_W = 90, KEEPER_H = 68;
const BALL_START_X = CW / 2, BALL_START_Y = CH - 30;
const BALL_R = 14;

/* Gradient colours matching brand */
const BRAND_PURPLE = '#7c2cfb';
const BRAND_GOLD   = '#fdaf09';
const BRAND_ORANGE = '#d54e21';
const GRASS_LIGHT  = '#3a7a3a';
const GRASS_DARK   = '#2d5a2d';
const WHITE        = '#ffffff';
const NET_COLOR    = 'rgba(255,255,255,0.35)';

/* State */
let gameState   = 'idle';  // idle | aiming | animating | over
let score       = 0;
let misses      = 0;
let currentKick = 0;
let animFrame   = null;

/* Animated entities */
let ball    = { x: BALL_START_X, y: BALL_START_Y, tx: 0, ty: 0, pct: 0, visible: true };
let keeper  = { x: CW / 2, tx: CW / 2, pct: 0 };
let ballSpin = 0;

/* DOM refs */
const canvas   = document.getElementById('game-canvas');
const ctx      = canvas ? canvas.getContext('2d') : null;
const scrStart = document.getElementById('screen-start');
const scrPlay  = document.getElementById('screen-play');
const scrResult= document.getElementById('screen-result');
const goalArea = document.getElementById('goal-area');

const hudScore  = document.getElementById('hud-score');
const hudKick   = document.getElementById('hud-kick');
const hudMisses = document.getElementById('hud-misses');
const gameInstr = document.getElementById('game-instruction');
const gameFB    = document.getElementById('game-feedback');

const btnStart  = document.getElementById('btn-start-game');
const btnAgain  = document.getElementById('btn-play-again');
const btnShare  = document.getElementById('btn-share');

const celebOverlay = document.getElementById('celebration-overlay');
const confettiWrap = document.getElementById('confetti-wrap');
const celebMsg     = document.getElementById('celebration-msg');

/* ── Utility ────────────────────────────────── */
function lerp(a, b, t) { return a + (b - a) * t; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
function easeIn(t)  { return t * t * t; }

/* ── Draw ─────────────────────────────────────
   The whole canvas scene is redrawn each frame.
──────────────────────────────────────────────── */
function draw() {
  if (!ctx) return;
  ctx.clearRect(0, 0, CW, CH);

  /* grass background */
  const grd = ctx.createLinearGradient(0, 0, 0, CH);
  grd.addColorStop(0, GRASS_DARK);
  grd.addColorStop(1, GRASS_LIGHT);
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, CW, CH);

  /* grass stripes */
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = '#000';
  for (let i = 0; i < 8; i++) {
    if (i % 2 === 0) {
      ctx.fillRect(i * (CW / 8), 0, CW / 8, CH);
    }
  }
  ctx.globalAlpha = 1;

  drawNet();
  drawGoalPosts();
  drawKeeper();
  if (ball.visible) drawBall();
}

function drawNet() {
  ctx.strokeStyle = NET_COLOR;
  ctx.lineWidth = 1;
  const netDepth = 36;

  /* Net top edge */
  ctx.beginPath();
  ctx.moveTo(POST_L, CROSSBAR_Y);
  ctx.lineTo(POST_R, CROSSBAR_Y);
  ctx.stroke();

  /* Back net lines (depth illusion) */
  const netW = POST_R - POST_L;
  const cols  = 12;
  const rows  = 6;
  for (let c = 0; c <= cols; c++) {
    const x0 = POST_L + (netW * c) / cols;
    const x1 = POST_L + (netW * c) / cols * 0.85 + (netW * 0.075);
    ctx.beginPath();
    ctx.moveTo(x0, CROSSBAR_Y);
    ctx.lineTo(x1, CROSSBAR_Y + netDepth);
    ctx.stroke();
  }
  for (let r = 1; r <= rows; r++) {
    const y = CROSSBAR_Y + (netDepth * r) / rows;
    const shrink = (r / rows) * 0.1;
    ctx.beginPath();
    ctx.moveTo(POST_L + netW * shrink, y);
    ctx.lineTo(POST_R - netW * shrink, y);
    ctx.stroke();
  }
}

function drawGoalPosts() {
  const POST_W = 8;
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur  = 10;
  ctx.fillStyle   = WHITE;

  /* Left post */
  ctx.fillRect(POST_L - POST_W / 2, CROSSBAR_Y, POST_W, CH - CROSSBAR_Y);
  /* Right post */
  ctx.fillRect(POST_R - POST_W / 2, CROSSBAR_Y, POST_W, CH - CROSSBAR_Y);
  /* Crossbar */
  ctx.fillRect(POST_L - POST_W / 2, CROSSBAR_Y - POST_W / 2, POST_R - POST_L + POST_W, POST_W);

  ctx.shadowBlur = 0;
}

function drawKeeper() {
  const kx = keeper.x;
  const ky = KEEPER_Y;
  const kw = KEEPER_W;
  const kh = KEEPER_H;

  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur  = 14;

  /* Body */
  ctx.fillStyle = BRAND_ORANGE;
  ctx.beginPath();
  ctx.roundRect(kx - kw / 2, ky, kw, kh * 0.7, [8, 8, 0, 0]);
  ctx.fill();

  /* Shorts */
  ctx.fillStyle = '#1a1945';
  ctx.fillRect(kx - kw / 2 + 6, ky + kh * 0.5, kw - 12, kh * 0.28);

  /* Head */
  ctx.fillStyle = '#f5c5a0';
  ctx.beginPath();
  ctx.arc(kx, ky - 18, 22, 0, Math.PI * 2);
  ctx.fill();

  /* Gloves */
  ctx.fillStyle = BRAND_GOLD;
  ctx.beginPath(); ctx.arc(kx - kw / 2 - 2, ky + 20, 10, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(kx + kw / 2 + 2, ky + 20, 10, 0, Math.PI * 2); ctx.fill();

  /* Eyes */
  ctx.fillStyle = '#333';
  ctx.beginPath(); ctx.arc(kx - 7, ky - 20, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(kx + 7, ky - 20, 3, 0, Math.PI * 2); ctx.fill();

  ctx.shadowBlur = 0;
}

function drawBall() {
  const bx = ball.x;
  const by = ball.y;
  /* Scale based on approach (perspective) */
  const scale = 0.5 + (ball.y / BALL_START_Y) * 0.5;
  const r = BALL_R * scale;

  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur  = 16 * scale;

  /* Ball body */
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.fill();

  /* Pentagons / patches */
  ctx.fillStyle = '#111';
  const patches = 5;
  for (let i = 0; i < patches; i++) {
    const angle = ballSpin + (i * Math.PI * 2) / patches;
    const px = bx + Math.cos(angle) * r * 0.45;
    const py = by + Math.sin(angle) * r * 0.45;
    ctx.beginPath();
    ctx.arc(px, py, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.shadowBlur = 0;
}

/* ── Canvas click / tap ─────────────────────── */
function getCanvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  let cx, cy;
  if (e.touches) {
    cx = e.touches[0].clientX - rect.left;
    cy = e.touches[0].clientY - rect.top;
  } else {
    cx = e.clientX - rect.left;
    cy = e.clientY - rect.top;
  }
  /* Scale to logical canvas size */
  return {
    x: (cx / rect.width)  * CW,
    y: (cy / rect.height) * CH
  };
}

function handleKick(e) {
  if (gameState !== 'aiming') return;
  e.preventDefault();

  const pos = getCanvasPos(e);
  /* Clamp target to goal region */
  const tx = clamp(pos.x, POST_L + 10, POST_R - 10);
  const ty = clamp(pos.y, CROSSBAR_Y + 4, CROSSBAR_Y + 60);

  startKickAnimation(tx, ty);
}

/* ── Keyboard accessibility ─────────────────── */
goalArea.addEventListener('keydown', (e) => {
  if (gameState !== 'aiming') return;
  const zones = [
    { x: POST_L + 70,  y: CROSSBAR_Y + 20, label: 'izquierda arriba' },
    { x: CW / 2,       y: CROSSBAR_Y + 20, label: 'centro arriba' },
    { x: POST_R - 70,  y: CROSSBAR_Y + 20, label: 'derecha arriba' },
    { x: POST_L + 70,  y: CROSSBAR_Y + 50, label: 'izquierda abajo' },
    { x: CW / 2,       y: CROSSBAR_Y + 50, label: 'centro abajo' },
    { x: POST_R - 70,  y: CROSSBAR_Y + 50, label: 'derecha abajo' },
  ];
  if (e.key === 'Enter' || e.key === ' ') {
    const zone = zones[Math.floor(Math.random() * zones.length)];
    startKickAnimation(zone.x, zone.y);
  }
});

canvas.addEventListener('click',     handleKick);
canvas.addEventListener('touchstart', handleKick, { passive: false });

/* ── Kick Animation ──────────────────────────── */
function startKickAnimation(tx, ty) {
  gameState = 'animating';
  hideInstruction();

  ball.tx  = tx;
  ball.ty  = ty;
  ball.pct = 0;

  /* Keeper AI: goes to one of 3 zones randomly */
  const zones = [POST_L + 45, CW / 2, POST_R - 45];
  keeper.tx  = zones[Math.floor(Math.random() * zones.length)];
  keeper.pct = 0;

  ballSpin = 0;
  if (animFrame) cancelAnimationFrame(animFrame);
  animateKick();
}

function animateKick() {
  /* Move keeper */
  keeper.pct = Math.min(1, keeper.pct + KEEPER_SPEED);
  keeper.x   = lerp(keeper.x, keeper.tx, easeOut(keeper.pct));

  /* Move ball */
  ball.pct = Math.min(1, ball.pct + BALL_SPEED);
  const t  = easeIn(ball.pct);
  ball.x   = lerp(BALL_START_X, ball.tx, t);
  ball.y   = lerp(BALL_START_Y, ball.ty, t);
  ballSpin += 0.18;

  draw();

  if (ball.pct >= 1) {
    resolveKick();
  } else {
    animFrame = requestAnimationFrame(animateKick);
  }
}

/* ── Resolve kick result ─────────────────────── */
function resolveKick() {
  /* Check if keeper caught it */
  const keeperLeft  = keeper.x - KEEPER_W / 2 - 10;
  const keeperRight = keeper.x + KEEPER_W / 2 + 10;
  const keeperTop   = KEEPER_Y - 30;
  const keeperBot   = KEEPER_Y + KEEPER_H;

  const caught =
    ball.tx >= keeperLeft  &&
    ball.tx <= keeperRight &&
    ball.ty >= keeperTop   &&
    ball.ty <= keeperBot;

  /* Also check if it hit the posts */
  const hitPost =
    (ball.tx < POST_L + 10 || ball.tx > POST_R - 10) ||
    (ball.ty < CROSSBAR_Y + 4);

  const isGoal = !caught && !hitPost;

  currentKick++;

  if (isGoal) {
    score++;
    showFeedback('¡GOOOL! ⚽🔵', 'gol');
    triggerCelebration('⚽ GOOL! ⚽');
  } else {
    misses++;
    const msg = caught ? '¡Atajado! 🧤' : '¡Afuera! ❌';
    showFeedback(msg, 'miss');
  }

  updateHUD();

  setTimeout(() => {
    gameFB.textContent = '';
    if (currentKick >= TOTAL_KICKS) {
      setTimeout(showResultScreen, 600);
    } else {
      resetBallAndKeeper();
      gameState = 'aiming';
      showInstruction('¡Lanza el siguiente penalti!');
    }
  }, 1400);
}

function showFeedback(text, type) {
  gameFB.textContent = text;
  gameFB.className   = `game-feedback feedback--${type}`;
}

function showInstruction(text) {
  gameInstr.textContent = text;
}
function hideInstruction() {
  gameInstr.textContent = 'Lanzando...';
}

function updateHUD() {
  hudScore.textContent  = score;
  hudKick.textContent   = `${Math.min(currentKick + 1, TOTAL_KICKS)} / ${TOTAL_KICKS}`;
  hudMisses.textContent = misses;
}

function resetBallAndKeeper() {
  ball.x       = BALL_START_X;
  ball.y       = BALL_START_Y;
  ball.pct     = 0;
  ball.visible = true;
  keeper.x     = CW / 2;
  keeper.pct   = 0;
  draw();
}

/* ── Celebration Confetti ────────────────────── */
function triggerCelebration(msg) {
  confettiWrap.innerHTML = '';
  const colors = ['#fdaf09', '#7c2cfb', '#d54e21', '#ffffff', '#9c5eff', '#f06030'];
  for (let i = 0; i < 60; i++) {
    const piece = document.createElement('div');
    piece.className = 'confetti-piece';
    piece.style.cssText = `
      left: ${Math.random() * 100}%;
      background: ${colors[Math.floor(Math.random() * colors.length)]};
      width: ${6 + Math.random() * 10}px;
      height: ${6 + Math.random() * 10}px;
      border-radius: ${Math.random() > 0.5 ? '50%' : '2px'};
      animation-duration: ${1.2 + Math.random() * 1.2}s;
      animation-delay: ${Math.random() * 0.3}s;
    `;
    confettiWrap.appendChild(piece);
  }

  celebMsg.textContent = msg;
  celebMsg.classList.add('active');
  setTimeout(() => {
    celebMsg.classList.remove('active');
    confettiWrap.innerHTML = '';
  }, 1800);
}

/* ── Result Screen ───────────────────────────── */
function showResultScreen() {
  scrPlay.style.display   = 'none';
  scrResult.style.display = 'block';

  const resultTitle = document.getElementById('result-title');
  const resultMsg   = document.getElementById('result-message');
  const resultScoreEl = document.getElementById('result-score');
  const resultIcon  = document.getElementById('result-icon');
  const resultStars = document.getElementById('result-stars');

  resultScoreEl.textContent = `${score} / ${TOTAL_KICKS}`;

  let stars = '';
  let icon = '';
  let title = '';
  let message = '';

  if (score === TOTAL_KICKS) {
    icon    = '🏆';
    title   = '¡ERES UN CAMPEÓN!';
    message = '¡Perfecto! Metiste todos los penaltis. ¡El equipo te necesita en la final!';
    stars   = '⭐⭐⭐⭐⭐';
  } else if (score >= 4) {
    icon    = '🥇';
    title   = '¡Casi perfecto!';
    message = '¡Grandioso! Casi limpias la tanda. Un pequeño error no borra tu talento.';
    stars   = '⭐⭐⭐⭐';
  } else if (score >= 3) {
    icon    = '🥈';
    title   = '¡Buen partido!';
    message = 'Sólido rendimiento. Con un poco más de práctica y más Flips, llegas a la cima.';
    stars   = '⭐⭐⭐';
  } else if (score >= 2) {
    icon    = '⚽';
    title   = 'Sigue intentándolo';
    message = 'El portero estuvo muy activo hoy. ¡Come Flips y vuelve más fuerte!';
    stars   = '⭐⭐';
  } else {
    icon    = '😅';
    title   = '¡El portero ganó hoy!';
    message = 'No te rindas. Los campeones siempre vuelven. ¡Recarga con Flips!';
    stars   = '⭐';
  }

  resultIcon.textContent  = icon;
  resultTitle.textContent = title;
  resultMsg.textContent   = message;
  resultStars.textContent = stars;

  if (score === TOTAL_KICKS) {
    setTimeout(() => triggerCelebration('🏆 CAMPEÓN 🏆'), 400);
  }
}

/* ── Share ───────────────────────────────────── */
function shareResult() {
  const text = `¡Hice ${score} de ${TOTAL_KICKS} penaltis en el desafío Flips × Copa 2026! ⚽🔵 ¡Pruébalo tú también! #FlipsCampeón`;
  if (navigator.share) {
    navigator.share({ title: 'Desafío Flips 2026', text }).catch(() => {});
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      btnShare.textContent = '✅ ¡Copiado!';
      setTimeout(() => { btnShare.textContent = '📤 Compartir'; }, 2200);
    });
  }
}

/* ── Game Init ───────────────────────────────── */
function initGame() {
  score       = 0;
  misses      = 0;
  currentKick = 0;

  updateHUD();
  resetBallAndKeeper();

  hudKick.textContent = `1 / ${TOTAL_KICKS}`;
  gameState = 'aiming';
  showInstruction('Haz clic en el arco para lanzar el penalti');
  gameFB.textContent = '';
  gameFB.className   = 'game-feedback';
}

function startGame() {
  scrStart.style.display  = 'none';
  scrPlay.style.display   = 'block';
  scrResult.style.display = 'none';
  initGame();
  draw();
}

function restartGame() {
  scrResult.style.display = 'none';
  scrPlay.style.display   = 'block';
  initGame();
  draw();
}

/* ── Event Listeners ────────────────────────── */
if (btnStart)  btnStart.addEventListener('click',  startGame);
if (btnAgain)  btnAgain.addEventListener('click',  restartGame);
if (btnShare)  btnShare.addEventListener('click',  shareResult);

/* Nav CTA / stadium buttons → scroll to game */
document.querySelectorAll('[id$="-play-btn"]').forEach(btn => {
  if (btn.id === 'btn-start-game' || btn.id === 'btn-play-again') return;
  btn.addEventListener('click', (e) => {
    document.getElementById('game-section').scrollIntoView({ behavior: 'smooth' });
  });
});

/* ── Initial canvas render (idle state) ───── */
if (ctx) {
  /* Render empty pitch on load */
  ball.visible = false;
  keeper.x = CW / 2;
  draw();
  ball.visible = true;
}
