/* =========================================================
   殭屍防線 Zombie Defense — 2D 塔防 (純前端, 無相依套件)
   結構：設定 → 狀態 → 實體類別 → 系統(波次/經濟/輸入) → 主迴圈
   ========================================================= */
(() => {
'use strict';

/* ---------------- 基本設定 ---------------- */
const COLS = 24, ROWS = 15, CELL = 40;          // 邏輯格子 (內部解析度 960x600)
const W = COLS * CELL, H = ROWS * CELL;
const BASE_C = { x: COLS / 2, y: ROWS / 2 };    // 基地中心(格座標)
const BASE_CELLS = [];                          // 基地佔用的格子(2x2)
for (let dx = -1; dx <= 0; dx++) for (let dy = -1; dy <= 0; dy++)
  BASE_CELLS.push({ cx: BASE_C.x + dx, cy: BASE_C.y + dy });
const BASE_PX = { x: BASE_C.x * CELL, y: BASE_C.y * CELL };
const BASE_RADIUS = CELL * 1.1;                 // 殭屍進入此半徑即攻擊基地

/* ---------------- 砲塔定義 ----------------
   每塔三級，level 索引從 0 起。range 以「格」為單位。      */
const TOWER_TYPES = {
  mg: {
    name: '機槍塔', icon: '🔫', color: '#4ea1ff', cost: 50,
    levels: [
      { dmg: 8,  range: 2.6, rate: 0.18 },
      { dmg: 13, range: 2.9, rate: 0.15, up: 60 },
      { dmg: 20, range: 3.2, rate: 0.12, up: 110 },
    ],
    proj: { speed: 900, color: '#bfe0ff', r: 3 },
  },
  cannon: {
    name: '加農砲', icon: '💥', color: '#ffb24e', cost: 120, splash: CELL * 1.2,
    levels: [
      { dmg: 45,  range: 3.0, rate: 1.15 },
      { dmg: 75,  range: 3.3, rate: 1.0,  up: 130 },
      { dmg: 120, range: 3.6, rate: 0.85, up: 240 },
    ],
    proj: { speed: 520, color: '#ffd9a0', r: 6 },
  },
  frost: {
    name: '冰霜塔', icon: '❄️', color: '#6ee7ff', cost: 80, slow: 0.5, slowDur: 1.6,
    levels: [
      { dmg: 5,  range: 2.6, rate: 0.6 },
      { dmg: 9,  range: 2.9, rate: 0.5, up: 90 },
      { dmg: 14, range: 3.2, rate: 0.4, up: 170 },
    ],
    proj: { speed: 640, color: '#cdf6ff', r: 4 },
  },
};
const SHOP_ORDER = ['mg', 'cannon', 'frost'];

/* ---------------- 殭屍定義 ---------------- */
const ZOMBIE_TYPES = {
  walker: { name: '步行者', hp: 30,  speed: 36, dmg: 8,  reward: 8,  r: 11, color: '#7bb661' },
  runner: { name: '奔跑者', hp: 22,  speed: 78, dmg: 6,  reward: 12, r: 9,  color: '#c0d24a' },
  brute:  { name: '巨屍',   hp: 220, speed: 22, dmg: 25, reward: 45, r: 17, color: '#9e6b4a' },
};

/* ---------------- 全域狀態 ---------------- */
const state = {
  money: 150,
  baseHP: 100, baseMax: 100,
  wave: 0, kills: 0,
  running: false, over: false,
  waveActive: false,
  towers: [], zombies: [], projectiles: [], particles: [],
  occupied: new Set(),          // "cx,cy" 已被佔用的格子
  selectedType: null,           // 商店選到的砲塔類型
  selectedTower: null,          // 點選的既有砲塔
  spawnQueue: [], spawnTimer: 0,
  incomeBonus: 1,               // 全域金錢加成(預留升級)
};
BASE_CELLS.forEach(c => state.occupied.add(`${c.cx},${c.cy}`));

/* ---------------- 工具 ---------------- */
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const cellKey = (cx, cy) => `${cx},${cy}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------------- 音效(WebAudio, 極簡) ---------------- */
const Audio = (() => {
  let ctx = null, muted = false;
  const ensure = () => { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); };
  const blip = (freq, dur, type = 'square', vol = 0.05) => {
    if (muted) return;
    try {
      ensure();
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.value = vol;
      o.connect(g); g.connect(ctx.destination);
      const t = ctx.currentTime;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur);
    } catch (e) {}
  };
  return {
    shoot: () => blip(620, 0.05, 'square', 0.03),
    boom:  () => blip(150, 0.18, 'sawtooth', 0.06),
    place: () => blip(440, 0.08, 'triangle', 0.06),
    kill:  () => blip(320, 0.06, 'square', 0.04),
    hurt:  () => blip(110, 0.2, 'sawtooth', 0.08),
    toggle: () => { muted = !muted; if (!muted) ensure(); return muted; },
  };
})();

/* ============================================================
   實體類別
   ============================================================ */
class Zombie {
  constructor(type, x, y, hpScale) {
    const def = ZOMBIE_TYPES[type];
    this.type = type; this.def = def;
    this.x = x; this.y = y;
    this.maxHP = def.hp * hpScale;
    this.hp = this.maxHP;
    this.r = def.r;
    this.dead = false; this.reachedBase = false;
    this.slowT = 0; this.slowAmt = 0;
    this.hitFlash = 0;
  }
  update(dt) {
    // 朝基地中心移動
    const tx = BASE_PX.x, ty = BASE_PX.y;
    const d = dist(this.x, this.y, tx, ty);
    if (d <= BASE_RADIUS) { this.reachedBase = true; return; }
    let spd = this.def.speed;
    if (this.slowT > 0) { spd *= (1 - this.slowAmt); this.slowT -= dt; }
    const step = spd * dt;
    this.x += (tx - this.x) / d * step;
    this.y += (ty - this.y) / d * step;
    if (this.hitFlash > 0) this.hitFlash -= dt;
  }
  damage(amount) {
    this.hp -= amount;
    this.hitFlash = 0.08;
    if (this.hp <= 0 && !this.dead) this.dead = true;
  }
  applySlow(amt, dur) {
    if (amt > this.slowAmt || this.slowT <= 0) { this.slowAmt = amt; }
    this.slowT = Math.max(this.slowT, dur);
  }
  draw(g) {
    // 減速時偏藍
    const slowed = this.slowT > 0;
    g.save();
    g.translate(this.x, this.y);
    // 身體
    g.fillStyle = this.hitFlash > 0 ? '#fff' : (slowed ? '#7fd4e6' : this.def.color);
    g.beginPath(); g.arc(0, 0, this.r, 0, Math.PI * 2); g.fill();
    // 邊框
    g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,.35)'; g.stroke();
    // 眼睛
    g.fillStyle = '#b91c1c';
    g.beginPath(); g.arc(-this.r * 0.35, -this.r * 0.2, this.r * 0.18, 0, 7); g.fill();
    g.beginPath(); g.arc(this.r * 0.35, -this.r * 0.2, this.r * 0.18, 0, 7); g.fill();
    g.restore();
    // 血條
    if (this.hp < this.maxHP) {
      const w = this.r * 2, p = clamp(this.hp / this.maxHP, 0, 1);
      g.fillStyle = 'rgba(0,0,0,.5)';
      g.fillRect(this.x - w / 2, this.y - this.r - 8, w, 4);
      g.fillStyle = p > 0.5 ? '#4ade80' : p > 0.25 ? '#fbbf24' : '#f87171';
      g.fillRect(this.x - w / 2, this.y - this.r - 8, w * p, 4);
    }
  }
}

class Tower {
  constructor(typeKey, cx, cy) {
    this.typeKey = typeKey; this.def = TOWER_TYPES[typeKey];
    this.cx = cx; this.cy = cy;
    this.x = cx * CELL + CELL / 2;
    this.y = cy * CELL + CELL / 2;
    this.level = 0;
    this.cooldown = 0;
    this.angle = 0;
    this.invested = this.def.cost;   // 累計投入(用於拆除回收)
    this.recoil = 0;
  }
  get stats() { return this.def.levels[this.level]; }
  get rangePx() { return this.stats.range * CELL; }
  canUpgrade() { return this.level < this.def.levels.length - 1; }
  upgradeCost() { return this.canUpgrade() ? this.def.levels[this.level + 1].up : 0; }
  sellValue() { return Math.floor(this.invested * 0.6); }

  update(dt, zombies) {
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.recoil > 0) this.recoil -= dt;
    // 找射程內最近的目標(最靠近基地者優先 → 用距基地距離)
    let target = null, best = Infinity;
    for (const z of zombies) {
      if (z.dead || z.reachedBase) continue;
      const d = dist(this.x, this.y, z.x, z.y);
      if (d <= this.rangePx) {
        const db = dist(z.x, z.y, BASE_PX.x, BASE_PX.y);
        if (db < best) { best = db; target = z; }
      }
    }
    if (target) {
      this.angle = Math.atan2(target.y - this.y, target.x - this.x);
      if (this.cooldown <= 0) { this.fire(target); this.cooldown = this.stats.rate; }
    }
  }
  fire(target) {
    const p = this.def.proj;
    state.projectiles.push(new Projectile(this, target, p));
    this.recoil = 0.06;
    if (this.typeKey === 'cannon') Audio.boom(); else Audio.shoot();
  }
  draw(g) {
    const recoilOff = this.recoil > 0 ? -3 : 0;
    g.save();
    g.translate(this.x, this.y);
    // 底座
    g.fillStyle = '#222a33';
    g.beginPath(); g.arc(0, 0, CELL * 0.42, 0, 7); g.fill();
    g.lineWidth = 2; g.strokeStyle = this.def.color; g.stroke();
    // 砲管
    g.rotate(this.angle);
    g.fillStyle = this.def.color;
    g.fillRect(recoilOff, -4, CELL * 0.42, 8);
    g.restore();
    // 圖示 + 等級點
    g.font = '16px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(this.def.icon, this.x, this.y);
    for (let i = 0; i <= this.level; i++) {
      g.fillStyle = '#fbbf24';
      g.beginPath(); g.arc(this.x - 8 + i * 8, this.y + CELL * 0.34, 2.2, 0, 7); g.fill();
    }
  }
}

class Projectile {
  constructor(from, target, def) {
    this.x = from.x; this.y = from.y;
    this.target = target;
    this.owner = from;
    this.def = def;
    this.speed = def.speed;
    this.dead = false;
    // 鎖定發射瞬間的方向(目標死亡也會飛到落點)
    this.tx = target.x; this.ty = target.y;
  }
  update(dt) {
    const t = this.target;
    if (t && !t.dead && !t.reachedBase) { this.tx = t.x; this.ty = t.y; }
    const d = dist(this.x, this.y, this.tx, this.ty);
    const step = this.speed * dt;
    if (d <= step) { this.hit(); this.dead = true; return; }
    this.x += (this.tx - this.x) / d * step;
    this.y += (this.ty - this.y) / d * step;
  }
  hit() {
    const tdef = this.owner.def;
    const dmg = this.owner.stats.dmg;
    if (tdef.splash) {
      // 範圍傷害
      for (const z of state.zombies) {
        if (z.dead || z.reachedBase) continue;
        if (dist(this.x, this.y, z.x, z.y) <= tdef.splash) z.damage(dmg);
      }
      spawnExplosion(this.x, this.y, tdef.color, tdef.splash);
    } else {
      const t = this.target;
      if (t && !t.dead && !t.reachedBase) {
        t.damage(dmg);
        if (tdef.slow) t.applySlow(tdef.slow, tdef.slowDur);
      }
      spawnHit(this.x, this.y, this.def.color);
    }
  }
  draw(g) {
    g.fillStyle = this.def.color;
    g.beginPath(); g.arc(this.x, this.y, this.def.r, 0, 7); g.fill();
  }
}

/* ---------------- 粒子效果 ---------------- */
function spawnHit(x, y, color) {
  for (let i = 0; i < 4; i++) {
    const a = Math.random() * 7, s = 40 + Math.random() * 60;
    state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.3, max: 0.3, color, r: 2 });
  }
}
function spawnExplosion(x, y, color, radius) {
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * 7, s = 60 + Math.random() * 140;
    state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.4, max: 0.4, color, r: 3 });
  }
  state.particles.push({ x, y, vx: 0, vy: 0, life: 0.25, max: 0.25, color, r: radius, ring: true });
}
function spawnDeath(x, y, color) {
  for (let i = 0; i < 8; i++) {
    const a = Math.random() * 7, s = 30 + Math.random() * 70;
    state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.45, max: 0.45, color, r: 3 });
  }
}

/* ============================================================
   波次 / 經濟系統
   ============================================================ */
function buildWave(n) {
  // 隨波次增加數量與血量；第3波起出現奔跑者，第5波起出現巨屍
  const queue = [];
  const walkers = 6 + Math.floor(n * 2.2);
  const runners = n >= 3 ? Math.floor((n - 2) * 1.6) : 0;
  const brutes  = n >= 5 ? Math.floor((n - 4) * 0.8) : 0;
  for (let i = 0; i < walkers; i++) queue.push('walker');
  for (let i = 0; i < runners; i++) queue.push('runner');
  for (let i = 0; i < brutes; i++)  queue.push('brute');
  // 洗牌
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  return queue;
}

function startWave() {
  if (state.waveActive || state.over) return;
  state.wave++;
  state.waveActive = true;
  state.spawnQueue = buildWave(state.wave);
  state.spawnTimer = 0;
  showBanner(`第 ${state.wave} 波`);
  ui.refresh();
}

function spawnZombie(type) {
  // 從邊緣隨機一點生成
  const edge = Math.floor(Math.random() * 4);
  let x, y;
  if (edge === 0) { x = Math.random() * W; y = -20; }
  else if (edge === 1) { x = W + 20; y = Math.random() * H; }
  else if (edge === 2) { x = Math.random() * W; y = H + 20; }
  else { x = -20; y = Math.random() * H; }
  const hpScale = 1 + (state.wave - 1) * 0.18;
  state.zombies.push(new Zombie(type, x, y, hpScale));
}

function onZombieKilled(z) {
  state.kills++;
  state.money += Math.round(z.def.reward * state.incomeBonus);
  spawnDeath(z.x, z.y, z.def.color);
  Audio.kill();
}

function onWaveCleared() {
  state.waveActive = false;
  const bonus = 40 + state.wave * 12;
  state.money += bonus;
  showBanner(`守住了！+💰${bonus}`);
  ui.refresh();
}

/* ============================================================
   畫布 / 渲染
   ============================================================ */
const canvas = document.getElementById('game');
const g = canvas.getContext('2d');
canvas.width = W; canvas.height = H;

function drawGrid() {
  g.fillStyle = '#10161d';
  g.fillRect(0, 0, W, H);
  g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,.035)';
  g.beginPath();
  for (let c = 0; c <= COLS; c++) { g.moveTo(c * CELL, 0); g.lineTo(c * CELL, H); }
  for (let r = 0; r <= ROWS; r++) { g.moveTo(0, r * CELL); g.lineTo(W, r * CELL); }
  g.stroke();
}

function drawBase() {
  const bx = (BASE_C.x - 1) * CELL, by = (BASE_C.y - 1) * CELL, bs = CELL * 2;
  // 受傷顏色
  const p = state.baseHP / state.baseMax;
  g.fillStyle = '#1d2733';
  g.fillRect(bx, by, bs, bs);
  g.lineWidth = 3;
  g.strokeStyle = p > 0.5 ? '#4ade80' : p > 0.25 ? '#fbbf24' : '#f87171';
  g.strokeRect(bx + 1.5, by + 1.5, bs - 3, bs - 3);
  g.font = '34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('🏠', BASE_PX.x, BASE_PX.y);
  // 基地血條
  g.fillStyle = 'rgba(0,0,0,.5)';
  g.fillRect(bx, by - 9, bs, 5);
  g.fillStyle = p > 0.5 ? '#4ade80' : p > 0.25 ? '#fbbf24' : '#f87171';
  g.fillRect(bx, by - 9, bs * clamp(p, 0, 1), 5);
}

function drawPlacementHint() {
  if (!state.selectedType) return;
  const m = input.mouse;
  if (!m.on) return;
  const cx = Math.floor(m.x / CELL), cy = Math.floor(m.y / CELL);
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return;
  const def = TOWER_TYPES[state.selectedType];
  const ok = canPlace(cx, cy) && state.money >= def.cost;
  const px = cx * CELL + CELL / 2, py = cy * CELL + CELL / 2;
  // 射程預覽
  g.fillStyle = ok ? 'rgba(78,161,255,.10)' : 'rgba(248,113,113,.10)';
  g.beginPath(); g.arc(px, py, def.levels[0].range * CELL, 0, 7); g.fill();
  // 格子框
  g.lineWidth = 2;
  g.strokeStyle = ok ? '#4ade80' : '#f87171';
  g.strokeRect(cx * CELL + 2, cy * CELL + 2, CELL - 4, CELL - 4);
  g.globalAlpha = 0.6;
  g.font = '20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(def.icon, px, py);
  g.globalAlpha = 1;
}

function drawSelectedRange() {
  const t = state.selectedTower;
  if (!t) return;
  g.fillStyle = 'rgba(78,161,255,.08)';
  g.beginPath(); g.arc(t.x, t.y, t.rangePx, 0, 7); g.fill();
  g.lineWidth = 1.5; g.strokeStyle = 'rgba(120,180,255,.5)';
  g.stroke();
}

function render() {
  drawGrid();
  drawSelectedRange();
  drawBase();
  for (const t of state.towers) t.draw(g);
  for (const z of state.zombies) z.draw(g);
  for (const p of state.projectiles) p.draw(g);
  // 粒子
  for (const pt of state.particles) {
    const a = clamp(pt.life / pt.max, 0, 1);
    g.globalAlpha = a;
    if (pt.ring) {
      g.lineWidth = 3; g.strokeStyle = pt.color;
      g.beginPath(); g.arc(pt.x, pt.y, pt.r * (1.2 - a), 0, 7); g.stroke();
    } else {
      g.fillStyle = pt.color;
      g.beginPath(); g.arc(pt.x, pt.y, pt.r, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
  drawPlacementHint();
}

/* ============================================================
   更新邏輯
   ============================================================ */
function update(dt) {
  if (!state.running || state.over) return;

  // 生成殭屍
  if (state.waveActive && state.spawnQueue.length > 0) {
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      spawnZombie(state.spawnQueue.shift());
      const gap = clamp(0.9 - state.wave * 0.03, 0.28, 0.9);
      state.spawnTimer = gap;
    }
  }

  // 砲塔
  for (const t of state.towers) t.update(dt, state.zombies);

  // 殭屍
  for (const z of state.zombies) {
    z.update(dt);
    if (z.reachedBase) {
      damageBase(z.def.dmg);
      z.dead = true;
    }
  }

  // 投射物
  for (const p of state.projectiles) p.update(dt);

  // 結算死亡殭屍(因攻擊死，非到達基地)
  for (const z of state.zombies) {
    if (z.dead && !z._counted) {
      z._counted = true;
      if (!z.reachedBase) onZombieKilled(z);
    }
  }
  state.zombies = state.zombies.filter(z => !z.dead);
  state.projectiles = state.projectiles.filter(p => !p.dead);

  // 粒子
  for (const pt of state.particles) {
    pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vx *= 0.92; pt.vy *= 0.92;
  }
  state.particles = state.particles.filter(pt => pt.life > 0);

  // 波次結束判定
  if (state.waveActive && state.spawnQueue.length === 0 && state.zombies.length === 0) {
    onWaveCleared();
  }

  ui.refreshHUD();
}

function damageBase(dmg) {
  state.baseHP -= dmg;
  Audio.hurt();
  // 螢幕震動效果(粒子)
  spawnExplosion(BASE_PX.x, BASE_PX.y, '#f87171', BASE_RADIUS);
  if (state.baseHP <= 0) {
    state.baseHP = 0;
    gameOver();
  }
}

/* ============================================================
   放置 / 選取
   ============================================================ */
function canPlace(cx, cy) {
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return false;
  return !state.occupied.has(cellKey(cx, cy));
}

function placeTower(cx, cy) {
  const type = state.selectedType;
  const def = TOWER_TYPES[type];
  if (!canPlace(cx, cy) || state.money < def.cost) return false;
  state.money -= def.cost;
  const t = new Tower(type, cx, cy);
  state.towers.push(t);
  state.occupied.add(cellKey(cx, cy));
  Audio.place();
  ui.refresh();
  return true;
}

function towerAt(cx, cy) {
  return state.towers.find(t => t.cx === cx && t.cy === cy) || null;
}

function upgradeTower(t) {
  if (!t.canUpgrade()) return;
  const cost = t.upgradeCost();
  if (state.money < cost) return;
  state.money -= cost;
  t.invested += cost;
  t.level++;
  Audio.place();
  ui.refresh();
  ui.showTowerPanel(t);
}

function sellTower(t) {
  state.money += t.sellValue();
  state.occupied.delete(cellKey(t.cx, t.cy));
  state.towers = state.towers.filter(x => x !== t);
  state.selectedTower = null;
  Audio.kill();
  ui.hideTowerPanel();
  ui.refresh();
}

/* ============================================================
   輸入 (滑鼠 + 觸控統一用 pointer)
   ============================================================ */
const input = {
  mouse: { x: 0, y: 0, on: false },
};
function toCanvasCoord(e) {
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) / rect.width * W;
  const y = (e.clientY - rect.top) / rect.height * H;
  return { x, y };
}
canvas.addEventListener('pointermove', (e) => {
  const p = toCanvasCoord(e);
  input.mouse.x = p.x; input.mouse.y = p.y; input.mouse.on = true;
});
canvas.addEventListener('pointerleave', () => { input.mouse.on = false; });
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!state.running || state.over) return;
  const p = toCanvasCoord(e);
  input.mouse.x = p.x; input.mouse.y = p.y; input.mouse.on = true;
  const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL);

  // 模式一：放置砲塔
  if (state.selectedType) {
    if (towerAt(cx, cy)) {            // 點到已有塔 → 改為選取
      selectTower(towerAt(cx, cy));
      ui.clearShopSelection();
    } else {
      placeTower(cx, cy);
    }
    return;
  }
  // 模式二：選取既有砲塔 / 取消
  const t = towerAt(cx, cy);
  if (t) selectTower(t);
  else { state.selectedTower = null; ui.hideTowerPanel(); }
});

function selectTower(t) {
  state.selectedTower = t;
  state.selectedType = null;
  ui.clearShopSelection();
  ui.showTowerPanel(t);
}

/* ============================================================
   UI (DOM)
   ============================================================ */
const ui = (() => {
  const $ = (id) => document.getElementById(id);
  const elMoney = $('hud-money'), elBase = $('hud-base'), elWave = $('hud-wave'), elKills = $('hud-kills');
  const shop = $('shop'), waveBtn = $('btn-wave'), banner = $('wave-banner');
  const panel = $('tower-panel');
  let bannerTimer = null;

  function buildShop() {
    shop.innerHTML = '';
    for (const key of SHOP_ORDER) {
      const def = TOWER_TYPES[key];
      const el = document.createElement('div');
      el.className = 'shop-item';
      el.dataset.key = key;
      el.innerHTML = `<div class="si-icon">${def.icon}</div>
        <div class="si-name">${def.name}</div>
        <div class="si-cost">💰${def.cost}</div>`;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (state.money < def.cost) return;
        state.selectedType = (state.selectedType === key) ? null : key;
        state.selectedTower = null;
        hideTowerPanel();
        refreshShop();
      });
      shop.appendChild(el);
    }
  }
  function refreshShop() {
    [...shop.children].forEach(el => {
      const def = TOWER_TYPES[el.dataset.key];
      el.classList.toggle('selected', state.selectedType === el.dataset.key);
      el.classList.toggle('cant', state.money < def.cost);
    });
  }
  function clearShopSelection() { state.selectedType = null; refreshShop(); }

  function refreshHUD() {
    elMoney.textContent = state.money;
    elBase.textContent = Math.max(0, Math.ceil(state.baseHP));
    elWave.textContent = state.wave;
    elKills.textContent = state.kills;
    waveBtn.disabled = state.waveActive || state.over;
    waveBtn.textContent = state.waveActive ? '進攻中…' : (state.wave === 0 ? '開始第一波 ▶' : '下一波 ▶');
  }
  function refresh() { refreshHUD(); refreshShop(); }

  function showBanner(text) {
    banner.textContent = text;
    banner.classList.remove('hidden');
    banner.style.opacity = '1';
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      banner.style.opacity = '0';
      setTimeout(() => banner.classList.add('hidden'), 400);
    }, 1100);
  }

  function showTowerPanel(t) {
    panel.classList.remove('hidden');
    $('tp-icon').textContent = t.def.icon;
    $('tp-name').textContent = t.def.name;
    $('tp-level').textContent = `Lv.${t.level + 1}`;
    $('tp-dmg').textContent = t.stats.dmg;
    $('tp-range').textContent = t.stats.range.toFixed(1);
    $('tp-rate').textContent = (1 / t.stats.rate).toFixed(1) + '/s';
    const upBtn = $('tp-upgrade'), sellBtn = $('tp-sell');
    if (t.canUpgrade()) {
      const cost = t.upgradeCost();
      upBtn.innerHTML = `升級 💰${cost}`;
      upBtn.disabled = state.money < cost;
    } else {
      upBtn.innerHTML = '已滿級';
      upBtn.disabled = true;
    }
    sellBtn.innerHTML = `拆除 💰${t.sellValue()}`;
  }
  function hideTowerPanel() { panel.classList.add('hidden'); }

  return { buildShop, refresh, refreshHUD, refreshShop, clearShopSelection,
           showBanner, showTowerPanel, hideTowerPanel };
})();
function showBanner(t) { ui.showBanner(t); }

/* ---------------- 按鈕綁定 ---------------- */
document.getElementById('btn-wave').addEventListener('click', startWave);
document.getElementById('tp-upgrade').addEventListener('click', () => {
  if (state.selectedTower) upgradeTower(state.selectedTower);
});
document.getElementById('tp-sell').addEventListener('click', () => {
  if (state.selectedTower) sellTower(state.selectedTower);
});
document.getElementById('tp-close').addEventListener('click', () => {
  state.selectedTower = null; ui.hideTowerPanel();
});
document.getElementById('btn-mute').addEventListener('click', (e) => {
  const muted = Audio.toggle();
  e.target.textContent = muted ? '🔇' : '🔊';
});
document.getElementById('btn-start').addEventListener('click', startGame);
document.getElementById('btn-restart').addEventListener('click', () => location.reload());

/* ============================================================
   遊戲流程
   ============================================================ */
function startGame() {
  document.getElementById('overlay-start').classList.add('hidden');
  state.running = true;
  ui.buildShop();
  ui.refresh();
}

function gameOver() {
  state.over = true;
  document.getElementById('final-wave').textContent = state.wave;
  document.getElementById('final-kills').textContent = state.kills;
  document.getElementById('overlay-over').classList.remove('hidden');
}

/* ---------------- 主迴圈 ---------------- */
let last = performance.now();
function loop(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.05) dt = 0.05;     // 防止分頁切回時大跳
  update(dt);
  render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

})();
