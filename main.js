const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const $score = document.getElementById("score");
const $left = document.getElementById("left");
const $restart = document.getElementById("restart");
const touchButtons = Array.from(document.querySelectorAll("[data-dir]"));

// Tile map:
//  # = wall
//  . = dot
//  P = player start
//  space = empty
const LEVEL = [
  "####################",
  "#........##........#",
  "#.####...##...####.#",
  "#.#  #........#  #.#",
  "#.####.######.####.#",
  "#..................#",
  "###.##.########.##.#",
  "#....#....##....#..#",
  "#.#######.##.#######",
  "#........P.........#",
  "####################",
];

const TILE = 28;
const MAP_W = LEVEL[0].length;
const MAP_H = LEVEL.length;

canvas.width = MAP_W * TILE;
canvas.height = MAP_H * TILE;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function circleRectIntersects(cx, cy, r, rx, ry, rw, rh) {
  const closestX = clamp(cx, rx, rx + rw);
  const closestY = clamp(cy, ry, ry + rh);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

function cellAtPixel(x, y) {
  return {
    c: Math.floor(x / TILE),
    r: Math.floor(y / TILE),
  };
}

function isWallAtCell(c, r, map) {
  if (r < 0 || r >= MAP_H || c < 0 || c >= MAP_W) return true;
  return map[r][c] === "#";
}

function countDots(map) {
  let n = 0;
  for (let r = 0; r < MAP_H; r++) {
    for (let c = 0; c < MAP_W; c++) {
      if (map[r][c] === ".") n++;
    }
  }
  return n;
}

function findPlayerStart(map) {
  for (let r = 0; r < MAP_H; r++) {
    for (let c = 0; c < MAP_W; c++) {
      if (map[r][c] === "P") return { c, r };
    }
  }
  return { c: 1, r: 1 };
}

function makeMap() {
  return LEVEL.map((row) => row.split(""));
}

const DIRS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

function dirEquals(a, b) {
  return a && b && a.x === b.x && a.y === b.y;
}

function oppositeDir(d) {
  return { x: -d.x, y: -d.y };
}

function isWalkableCell(c, r, map) {
  if (r < 0 || r >= MAP_H || c < 0 || c >= MAP_W) return false;
  return map[r][c] !== "#";
}

function cellCenter(c, r) {
  return { x: (c + 0.5) * TILE, y: (r + 0.5) * TILE };
}

function chooseRandom(arr) {
  return arr[(Math.random() * arr.length) | 0];
}

const keys = {
  ArrowUp: false,
  ArrowDown: false,
  ArrowLeft: false,
  ArrowRight: false,
};

function setDirPressed(dir, pressed) {
  if (dir === "up") keys.ArrowUp = pressed;
  if (dir === "down") keys.ArrowDown = pressed;
  if (dir === "left") keys.ArrowLeft = pressed;
  if (dir === "right") keys.ArrowRight = pressed;
}

function resetKeys() {
  keys.ArrowUp = false;
  keys.ArrowDown = false;
  keys.ArrowLeft = false;
  keys.ArrowRight = false;
}

window.addEventListener("keydown", (e) => {
  if (e.key in keys) {
    keys[e.key] = true;
    e.preventDefault();
  }
  if (e.key === "r" || e.key === "R") reset();
});

window.addEventListener("keyup", (e) => {
  if (e.key in keys) {
    keys[e.key] = false;
    e.preventDefault();
  }
});

// Touch buttons (D-pad)
for (const btn of touchButtons) {
  const dir = btn.getAttribute("data-dir");
  const press = (e) => {
    e.preventDefault();
    setDirPressed(dir, true);
  };
  const release = (e) => {
    e.preventDefault();
    setDirPressed(dir, false);
  };
  btn.addEventListener("pointerdown", press, { passive: false });
  btn.addEventListener("pointerup", release, { passive: false });
  btn.addEventListener("pointercancel", release, { passive: false });
  btn.addEventListener("pointerleave", release, { passive: false });
}

if ($restart) {
  $restart.addEventListener(
    "pointerdown",
    (e) => {
      e.preventDefault();
      reset();
    },
    { passive: false },
  );
}

// Swipe controls on the canvas: short, simple, and works on mobile browsers.
let swipeActive = false;
let swipeStartX = 0;
let swipeStartY = 0;
let swipeDir = null; // "up" | "down" | "left" | "right"

function chooseSwipeDir(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "right" : "left";
  return dy > 0 ? "down" : "up";
}

canvas.addEventListener(
  "pointerdown",
  (e) => {
    // Only capture primary pointer to avoid multi-touch conflicts.
    if (!e.isPrimary) return;
    canvas.setPointerCapture?.(e.pointerId);
    swipeActive = true;
    swipeStartX = e.clientX;
    swipeStartY = e.clientY;
    swipeDir = null;
    e.preventDefault();
  },
  { passive: false },
);

canvas.addEventListener(
  "pointermove",
  (e) => {
    if (!swipeActive || !e.isPrimary) return;
    const dx = e.clientX - swipeStartX;
    const dy = e.clientY - swipeStartY;
    const dist = Math.hypot(dx, dy);
    if (dist < 14) return;

    const nextDir = chooseSwipeDir(dx, dy);
    if (nextDir !== swipeDir) {
      resetKeys();
      swipeDir = nextDir;
      setDirPressed(swipeDir, true);
    }
    e.preventDefault();
  },
  { passive: false },
);

function endSwipe(e) {
  if (!e.isPrimary) return;
  swipeActive = false;
  swipeDir = null;
  resetKeys();
  e.preventDefault();
}

canvas.addEventListener("pointerup", endSwipe, { passive: false });
canvas.addEventListener("pointercancel", endSwipe, { passive: false });

let map;
let player;
let enemies;
let score;
let dotsLeft;
let won;
let lost;

function reset() {
  map = makeMap();
  const start = findPlayerStart(map);
  map[start.r][start.c] = " ";

  player = {
    x: (start.c + 0.5) * TILE,
    y: (start.r + 0.5) * TILE,
    r: TILE * 0.34,
    speed: 140, // px/s
  };

  const enemyStarts = [
    { c: 1, r: 1 },
    { c: MAP_W - 2, r: 1 },
  ].filter((p) => isWalkableCell(p.c, p.r, map));

  const fallback = { c: start.c, r: start.r - 2 };
  while (enemyStarts.length < 2) enemyStarts.push(fallback);

  enemies = enemyStarts.slice(0, 2).map((p, i) => {
    const cc = cellCenter(p.c, p.r);
    return {
      x: cc.x,
      y: cc.y,
      r: TILE * 0.32,
      speed: 105 + i * 12, // px/s
      dir: i === 0 ? { x: 1, y: 0 } : { x: -1, y: 0 },
      color: i === 0 ? "#ff4d6d" : "#4dd7ff",
    };
  });

  score = 0;
  dotsLeft = countDots(map);
  won = false;
  lost = false;
  $score.textContent = String(score);
  $left.textContent = String(dotsLeft);
}

function tryMove(dx, dy, dt) {
  const nx = player.x + dx * player.speed * dt;
  const ny = player.y + dy * player.speed * dt;

  // Resolve collisions axis-by-axis for smoother sliding.
  let x = nx;
  let y = player.y;
  if (collidesWithWalls(x, y)) x = player.x;

  y = ny;
  if (collidesWithWalls(x, y)) y = player.y;

  player.x = x;
  player.y = y;
}

function collidesWithWalls(px, py) {
  // Check walls near the player circle by scanning neighbor cells.
  const { c, r } = cellAtPixel(px, py);
  for (let rr = r - 1; rr <= r + 1; rr++) {
    for (let cc = c - 1; cc <= c + 1; cc++) {
      if (!isWallAtCell(cc, rr, map)) continue;
      const rx = cc * TILE;
      const ry = rr * TILE;
      if (circleRectIntersects(px, py, player.r, rx, ry, TILE, TILE)) return true;
    }
  }
  return false;
}

function collectDotIfAny() {
  const c = Math.floor(player.x / TILE);
  const r = Math.floor(player.y / TILE);
  if (r < 0 || r >= MAP_H || c < 0 || c >= MAP_W) return;
  if (map[r][c] !== ".") return;

  map[r][c] = " ";
  score += 1;
  dotsLeft -= 1;
  $score.textContent = String(score);
  $left.textContent = String(dotsLeft);
  if (dotsLeft <= 0) won = true;
}

function canEnemyMoveToCell(enemy, c, r) {
  // enemies can move on dots and empty spaces
  return isWalkableCell(c, r, map);
}

function availableEnemyDirs(enemy) {
  const { c, r } = cellAtPixel(enemy.x, enemy.y);
  const out = [];
  for (const d of DIRS) {
    const nc = c + d.x;
    const nr = r + d.y;
    if (canEnemyMoveToCell(enemy, nc, nr)) out.push(d);
  }
  return out;
}

function enemyAtCellCenter(enemy) {
  const { c, r } = cellAtPixel(enemy.x, enemy.y);
  const ctr = cellCenter(c, r);
  const dx = enemy.x - ctr.x;
  const dy = enemy.y - ctr.y;
  return dx * dx + dy * dy < 1.5 * 1.5;
}

function updateEnemy(enemy, dt) {
  const { c, r } = cellAtPixel(enemy.x, enemy.y);

  if (enemyAtCellCenter(enemy)) {
    const dirs = availableEnemyDirs(enemy);

    // Prefer not to instantly reverse unless forced.
    const opp = oppositeDir(enemy.dir);
    const nonReverse = dirs.filter((d) => !dirEquals(d, opp));

    // If we are blocked ahead, we must pick a new direction.
    const forwardCell = { c: c + enemy.dir.x, r: r + enemy.dir.y };
    const forwardOk = canEnemyMoveToCell(enemy, forwardCell.c, forwardCell.r);

    const candidates = forwardOk ? (nonReverse.length ? nonReverse : dirs) : (nonReverse.length ? nonReverse : dirs);

    // At corridors (2 dirs) keep going; at intersections pick random.
    if (!forwardOk) {
      enemy.dir = chooseRandom(candidates);
    } else if (candidates.length >= 3) {
      enemy.dir = chooseRandom(candidates);
    }

    // Snap to center to avoid drift.
    const ctr = cellCenter(c, r);
    enemy.x = ctr.x;
    enemy.y = ctr.y;
  }

  const nx = enemy.x + enemy.dir.x * enemy.speed * dt;
  const ny = enemy.y + enemy.dir.y * enemy.speed * dt;

  // If next step collides with a wall tile, stop at center and force turn next frame.
  const nextCell = cellAtPixel(nx, ny);
  if (!canEnemyMoveToCell(enemy, nextCell.c, nextCell.r)) {
    const ctr = cellCenter(c, r);
    enemy.x = ctr.x;
    enemy.y = ctr.y;
    enemy.dir = chooseRandom(availableEnemyDirs(enemy));
    return;
  }

  enemy.x = nx;
  enemy.y = ny;
}

function circlesIntersect(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const rr = a.r + b.r;
  return dx * dx + dy * dy < rr * rr;
}

function update(dt) {
  if (won || lost) return;

  let dx = 0;
  let dy = 0;
  if (keys.ArrowLeft) dx -= 1;
  if (keys.ArrowRight) dx += 1;
  if (keys.ArrowUp) dy -= 1;
  if (keys.ArrowDown) dy += 1;

  // No diagonal speed boost.
  if (dx !== 0 && dy !== 0) {
    const inv = 1 / Math.sqrt(2);
    dx *= inv;
    dy *= inv;
  }

  if (dx !== 0 || dy !== 0) tryMove(dx, dy, dt);
  collectDotIfAny();

  for (const e of enemies) updateEnemy(e, dt);
  for (const e of enemies) {
    if (circlesIntersect(player, e)) {
      lost = true;
      break;
    }
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Background
  ctx.fillStyle = "#070b13";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Map: walls + dots
  for (let r = 0; r < MAP_H; r++) {
    for (let c = 0; c < MAP_W; c++) {
      const t = map[r][c];
      const x = c * TILE;
      const y = r * TILE;

      if (t === "#") {
        ctx.fillStyle = "#1d3cff";
        ctx.globalAlpha = 0.18;
        ctx.fillRect(x, y, TILE, TILE);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "rgba(90,140,255,0.55)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, TILE - 2, TILE - 2);
      } else if (t === ".") {
        ctx.fillStyle = "#ffd76a";
        ctx.beginPath();
        ctx.arc(x + TILE / 2, y + TILE / 2, TILE * 0.11, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Player
  ctx.fillStyle = won ? "#52ffa6" : lost ? "#c2c8da" : "#ffed5a";
  ctx.beginPath();
  ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2);
  ctx.fill();

  // Enemies
  for (const e of enemies) {
    ctx.fillStyle = e.color;
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Win overlay
  if (won) {
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = "#e9eefc";
    ctx.font = "bold 28px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Победа!", canvas.width / 2, canvas.height / 2 - 10);

    ctx.font = "16px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.fillStyle = "rgba(233,238,252,0.9)";
    ctx.fillText("Нажми R чтобы начать заново", canvas.width / 2, canvas.height / 2 + 24);
  }

  // Lose overlay
  if (lost) {
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = "#e9eefc";
    ctx.font = "bold 28px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Поражение", canvas.width / 2, canvas.height / 2 - 10);

    ctx.font = "16px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.fillStyle = "rgba(233,238,252,0.9)";
    ctx.fillText("Нажми R чтобы начать заново", canvas.width / 2, canvas.height / 2 + 24);
  }
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

reset();
requestAnimationFrame(loop);

