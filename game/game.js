/* Turkey Trot — Great Thanksgiving Escape.
 * A turkey escape game: outrun the farmer, dodge the oven and the
 * carving knife, grab corn on the way to the forest 1500 m away.
 * Static files only: no network requests, no external assets.
 * Keyboard AND mouse: Space / arrows / click / on-screen buttons.
 */
"use strict";

var canvas = document.getElementById("game");
var ctx = canvas.getContext("2d");
var W = 960, H = 540, GROUND = 470;
var GOAL_M = 1500;           // metres to the forest = escaped
var PX_PER_M = 50;

/* ---------- state ---------- */
var state = "title";         // title | playing | paused | caught | escaped
var frame = 0;
var speed = 0;               // px per frame, rises with distance
var distPx = 0;
var score = 0;
var lives = 3;
var danger = 0.15;           // 0..1 — how close the farmer is; 1 = caught
var corn = 0, feathers = 0;
var best = 0;
var shake = 0;               // screen shake timer
var flash = 0;               // red flash on hit
var paused = false;

/* ---------- player (the turkey) ---------- */
var turkey = {
  x: 170, y: GROUND, w: 62, h: 50,
  vy: 0, grounded: true, flaps: 0, // flaps used since leaving ground
  runPhase: 0, squash: 0, invuln: 0 // brief mercy after a hit
};

/* ---------- world ---------- */
var obstacles = [];   // {type, x, w, h, passed, swing}
var pickups = [];     // {kind, x, y, taken, bob}
var parts = [];       // particles {x,y,vx,vy,life,color,size}
var clouds = [];
var hills = [];
var trees = [];
var spawnTimer = 0;
var leafTimer = 0;

function resetWorld() {
  obstacles = []; pickups = []; parts = [];
  clouds = []; hills = []; trees = [];
  for (var i = 0; i < 6; i++) clouds.push({ x: Math.random() * W, y: 30 + Math.random() * 110, s: 0.6 + Math.random() * 0.9, v: 0.2 + Math.random() * 0.3 });
  for (var j = 0; j < 8; j++) hills.push({ x: j * 140 + Math.random() * 60, h: 60 + Math.random() * 70 });
  for (var k = 0; k < 10; k++) trees.push({ x: k * 110 + Math.random() * 50, s: 0.8 + Math.random() * 0.5 });
  spawnTimer = 50; leafTimer = 0;
}

function resetGame() {
  state = "playing"; paused = false;
  frame = 0; distPx = 0; score = 0; lives = 3; danger = 0.15;
  corn = 0; feathers = 0; shake = 0; flash = 0;
  turkey.y = GROUND; turkey.vy = 0; turkey.grounded = true; turkey.flaps = 0; turkey.invuln = 0;
  resetWorld();
  hideButtons();
  document.getElementById("btn-pause").hidden = false;
  document.getElementById("btn-mute").textContent = muted ? "\uD83D\uDD07" : "\uD83D\uDD0A";
}

/* ---------- audio (WebAudio, synthesized, no files) ---------- */
var audioCtx = null, muted = false;
function ac() {
  if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; } }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}
function beep(f0, f1, dur, type, vol, delay) {
  if (muted) return;
  var c = ac(); if (!c) return;
  var t = c.currentTime + (delay || 0);
  var o = c.createOscillator(), g = c.createGain();
  o.type = type || "sine";
  o.frequency.setValueAtTime(f0, t);
  if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(vol || 0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function sfx(name) {
  if (name === "jump") beep(420, 760, 0.14, "sine", 0.10);
  else if (name === "flap") beep(520, 900, 0.10, "triangle", 0.08);
  else if (name === "corn") { beep(880, 880, 0.07, "square", 0.06); beep(1320, 1320, 0.09, "square", 0.05, 0.06); }
  else if (name === "feather") { beep(660, 660, 0.08, "sine", 0.09); beep(990, 990, 0.08, "sine", 0.09, 0.08); beep(1320, 1320, 0.14, "sine", 0.09, 0.16); }
  else if (name === "hit") { beep(220, 60, 0.25, "sawtooth", 0.14); beep(140, 50, 0.3, "square", 0.10, 0.02); }
  else if (name === "pie") { beep(523, 523, 0.1, "sine", 0.09); beep(659, 659, 0.1, "sine", 0.09, 0.1); beep(784, 784, 0.18, "sine", 0.09, 0.2); }
  else if (name === "win") { [523, 659, 784, 1046].forEach(function (f, i) { beep(f, f, 0.22, "triangle", 0.11, i * 0.16); }); }
  else if (name === "lose") { [392, 330, 262, 196].forEach(function (f, i) { beep(f, f * 0.94, 0.3, "sawtooth", 0.09, i * 0.22); }); }
}

/* ---------- input ---------- */
var keys = {};
function doJump() {
  if (state === "title") { resetGame(); sfx("jump"); return; }
  if (state === "caught" || state === "escaped") { resetGame(); return; }
  if (state !== "playing" || paused) return;
  if (turkey.grounded) {
    turkey.vy = -13.5; turkey.grounded = false; turkey.flaps = 1; sfx("jump");
    puff(turkey.x + 10, GROUND + 2, 6, "#c9a06a");
  } else if (turkey.flaps < 2) {
    turkey.vy = -11; turkey.flaps = 2; sfx("flap");
    puff(turkey.x + 20, turkey.y + 30, 5, "#e8dcc8");
  }
}
function doDive() {
  if (state !== "playing" || paused || turkey.grounded) return;
  turkey.vy = Math.max(turkey.vy, 15);
}
window.addEventListener("keydown", function (e) {
  if (e.repeat) { if (e.code === "Space" || e.code === "ArrowUp") e.preventDefault(); return; }
  keys[e.code] = true;
  if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") { e.preventDefault(); doJump(); }
  else if (e.code === "ArrowDown" || e.code === "KeyS") { e.preventDefault(); doDive(); }
  else if (e.code === "Enter") { if (state === "title" || state === "caught" || state === "escaped") resetGame(); }
  else if (e.code === "KeyR") { if (state === "caught" || state === "escaped" || state === "playing") resetGame(); }
  else if (e.code === "KeyP") { togglePause(); }
  else if (e.code === "KeyM") { toggleMute(); }
});
window.addEventListener("keyup", function (e) { keys[e.code] = false; });
canvas.addEventListener("pointerdown", function (e) { e.preventDefault(); ac(); doJump(); });
function togglePause() {
  if (state !== "playing") return;
  paused = !paused;
  document.getElementById("btn-pause").textContent = paused ? "\u25B6" : "II";
}
function toggleMute() {
  muted = !muted;
  document.getElementById("btn-mute").textContent = muted ? "\uD83D\uDD07" : "\uD83D\uDD0A";
}
document.getElementById("btn-start").addEventListener("click", function () { ac(); resetGame(); });
document.getElementById("btn-restart").addEventListener("click", function () { ac(); resetGame(); });
document.getElementById("btn-mute").addEventListener("click", function () { ac(); toggleMute(); });
document.getElementById("btn-pause").addEventListener("click", function () { togglePause(); });
function hideButtons() {
  document.getElementById("btn-start").hidden = true;
  document.getElementById("btn-restart").hidden = true;
  document.getElementById("btn-pause").hidden = true;
}

/* ---------- helpers ---------- */
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function overlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
function puff(x, y, n, color) {
  for (var i = 0; i < n; i++) parts.push({
    x: x + (Math.random() - 0.5) * 20, y: y + (Math.random() - 0.5) * 8,
    vx: (Math.random() - 0.5) * 2.4, vy: -Math.random() * 1.6 - 0.3,
    life: 22 + Math.random() * 14, color: color, size: 2 + Math.random() * 3.5
  });
}
function featherBurst(x, y) {
  var cols = ["#8d5a2b", "#a9703a", "#e8dcc8", "#6b4423"];
  for (var i = 0; i < 16; i++) parts.push({
    x: x, y: y, vx: (Math.random() - 0.5) * 5, vy: -Math.random() * 4 - 1,
    life: 40 + Math.random() * 25, color: cols[i % cols.length], size: 3 + Math.random() * 4
  });
}

/* ---------- drawing: sky & scenery ---------- */
function drawSky() {
  var g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#7e57a8"); g.addColorStop(0.45, "#e86a92"); g.addColorStop(0.75, "#f7b267"); g.addColorStop(1, "#f4845f");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // low sun
  ctx.fillStyle = "#ffd97a";
  ctx.beginPath(); ctx.arc(800, 120, 46, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,217,122,0.25)";
  ctx.beginPath(); ctx.arc(800, 120, 70, 0, Math.PI * 2); ctx.fill();
  // clouds
  ctx.fillStyle = "rgba(255,240,220,0.85)";
  clouds.forEach(function (c) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 42 * c.s, 14 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x + 26 * c.s, c.y + 4, 30 * c.s, 11 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  // far hills
  ctx.fillStyle = "#8a5a7a";
  hills.forEach(function (h) {
    ctx.beginPath(); ctx.ellipse(h.x, GROUND + 6, 130, h.h, 0, Math.PI, 0); ctx.fill();
  });
  // barn silhouette
  ctx.fillStyle = "#5e2b2b";
  ctx.fillRect(52, GROUND - 96, 110, 96);
  ctx.beginPath(); ctx.moveTo(44, GROUND - 96); ctx.lineTo(107, GROUND - 138); ctx.lineTo(170, GROUND - 96); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#f5e6c8"; ctx.fillRect(92, GROUND - 62, 30, 62);
  ctx.strokeStyle = "#f5e6c8"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(92, GROUND - 31); ctx.lineTo(122, GROUND - 31); ctx.moveTo(107, GROUND - 62); ctx.lineTo(107, GROUND); ctx.stroke();
  // trees (near layer)
  trees.forEach(function (t) {
    ctx.fillStyle = "#4a2c12"; ctx.fillRect(t.x - 3, GROUND - 52 * t.s, 6, 52 * t.s);
    ctx.fillStyle = "#2f6b33";
    ctx.beginPath(); ctx.arc(t.x, GROUND - 62 * t.s, 26 * t.s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#3c8a3f";
    ctx.beginPath(); ctx.arc(t.x - 12 * t.s, GROUND - 52 * t.s, 16 * t.s, 0, Math.PI * 2); ctx.fill();
  });
  // ground
  ctx.fillStyle = "#7a4a21"; ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = "#5d8a3c"; ctx.fillRect(0, GROUND, W, 10);
  ctx.fillStyle = "#6da344";
  for (var x = 8; x < W; x += 34) {
    var sway = Math.sin((frame + x) * 0.05) * 2;
    ctx.beginPath(); ctx.moveTo(x, GROUND + 10); ctx.lineTo(x + 3 + sway, GROUND - 2); ctx.lineTo(x + 6, GROUND + 10); ctx.fill();
  }
  // dirt specks
  ctx.fillStyle = "rgba(0,0,0,0.15)";
  for (var d = 0; d < 24; d++) ctx.fillRect((d * 173 + frame * 0) % W, GROUND + 22 + (d * 37 % 44), 5, 3);
}

/* ---------- drawing: turkey ---------- */
function drawTurkey() {
  var t = turkey;
  var run = Math.sin(t.runPhase) * (t.grounded ? 1 : 0);
  var bobY = t.grounded ? Math.abs(Math.sin(t.runPhase)) * -2 : 0;
  var x = t.x, y = t.y + bobY;
  var blink = (frame % 170 < 4) ? 0.2 : 1;
  ctx.save();
  if (t.invuln > 0 && Math.floor(frame / 4) % 2 === 0) ctx.globalAlpha = 0.45;
  // tail fan
  ctx.fillStyle = "#6b4423";
  for (var i = -2; i <= 2; i++) {
    ctx.save();
    ctx.translate(x + 8, y - 18);
    ctx.rotate(i * 0.42 + (t.grounded ? 0 : -0.15));
    ctx.beginPath(); ctx.ellipse(0, -22, 7, 24, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#a9703a";
    ctx.beginPath(); ctx.ellipse(0, -30, 3.5, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#6b4423";
    ctx.restore();
  }
  // legs
  ctx.strokeStyle = "#e8a33d"; ctx.lineWidth = 3; ctx.lineCap = "round";
  var l1 = run * 7, l2 = -run * 7;
  ctx.beginPath(); ctx.moveTo(x + 22, y - 4); ctx.lineTo(x + 22 + l1, GROUND + 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 34, y - 4); ctx.lineTo(x + 34 + l2, GROUND + 2); ctx.stroke();
  // body
  ctx.fillStyle = "#8d5a2b";
  ctx.beginPath(); ctx.ellipse(x + 26, y - 20, 30, 22, -0.08, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#a9703a";
  ctx.beginPath(); ctx.ellipse(x + 26, y - 14, 24, 15, -0.08, 0, Math.PI * 2); ctx.fill();
  // wing (flaps when airborne)
  var flapA = t.grounded ? Math.sin(t.runPhase * 1.4) * 0.25 : Math.sin(frame * 0.6) * 0.7;
  ctx.save();
  ctx.translate(x + 24, y - 22); ctx.rotate(-0.5 + flapA);
  ctx.fillStyle = "#6b4423";
  ctx.beginPath(); ctx.ellipse(-8, 0, 20, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // neck + head
  ctx.strokeStyle = "#8d5a2b"; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(x + 48, y - 30); ctx.quadraticCurveTo(x + 56, y - 44, x + 52, y - 50); ctx.stroke();
  ctx.fillStyle = "#d9a066";
  ctx.beginPath(); ctx.arc(x + 53, y - 52, 11, 0, Math.PI * 2); ctx.fill();
  // wattle
  ctx.fillStyle = "#d62828";
  ctx.beginPath(); ctx.ellipse(x + 60, y - 44, 3.5, 6, 0.2, 0, Math.PI * 2); ctx.fill();
  // beak
  ctx.fillStyle = "#f4a259";
  ctx.beginPath(); ctx.moveTo(x + 62, y - 55); ctx.lineTo(x + 72, y - 51); ctx.lineTo(x + 62, y - 48); ctx.closePath(); ctx.fill();
  // eye
  ctx.fillStyle = "#1d1d1d";
  ctx.beginPath(); ctx.arc(x + 56, y - 55, 2.4 * blink, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/* ---------- drawing: farmer ---------- */
function drawFarmer() {
  var fx = turkey.x - 120 + danger * 105; // closes in as danger rises
  var fy = GROUND;
  var run = Math.sin(frame * 0.45) * 6;
  ctx.save();
  // legs
  ctx.strokeStyle = "#2b3a67"; ctx.lineWidth = 6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(fx + 16, fy - 34); ctx.lineTo(fx + 16 + run, fy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(fx + 28, fy - 34); ctx.lineTo(fx + 28 - run, fy); ctx.stroke();
  // overalls body
  ctx.fillStyle = "#2b3a67"; ctx.fillRect(fx + 8, fy - 62, 32, 32);
  ctx.fillStyle = "#c94f32"; ctx.fillRect(fx + 8, fy - 62, 32, 12);
  // arm + pitchfork
  ctx.strokeStyle = "#e8b88a"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(fx + 34, fy - 56); ctx.lineTo(fx + 48, fy - 44); ctx.stroke();
  ctx.strokeStyle = "#6b4423"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(fx + 46, fy - 78); ctx.lineTo(fx + 52, fy - 30); ctx.stroke();
  ctx.strokeStyle = "#c0c0c0"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(fx + 46, fy - 78); ctx.lineTo(fx + 40, fy - 90); ctx.moveTo(fx + 46, fy - 78); ctx.lineTo(fx + 46, fy - 92); ctx.moveTo(fx + 46, fy - 78); ctx.lineTo(fx + 52, fy - 90); ctx.stroke();
  // head + straw hat
  ctx.fillStyle = "#e8b88a"; ctx.beginPath(); ctx.arc(fx + 24, fy - 70, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#e9c46a";
  ctx.beginPath(); ctx.ellipse(fx + 24, fy - 78, 20, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(fx + 14, fy - 88, 20, 11);
  // angry eye + moustache
  ctx.fillStyle = "#1d1d1d"; ctx.beginPath(); ctx.arc(fx + 29, fy - 72, 2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#4a2c12"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(fx + 26, fy - 63); ctx.lineTo(fx + 32, fy - 63); ctx.stroke();
  ctx.restore();
  // shout bubble when close (playing only — never over the end panel)
  if (state === "playing" && danger > 0.55 && Math.floor(frame / 50) % 2 === 0) {
    ctx.fillStyle = "#fff"; ctx.strokeStyle = "#4a2c12"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(fx + 30, fy - 128, 92, 30, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#4a2c12"; ctx.font = "bold 13px Trebuchet MS, sans-serif"; ctx.textAlign = "left";
    ctx.fillText("Come back here!", fx + 38, fy - 109);
  }
}

/* ---------- drawing: obstacles & pickups ---------- */
function drawObstacle(o) {
  var y = GROUND - o.h;
  if (o.type === "fence") {
    ctx.fillStyle = "#8a5a2b";
    ctx.fillRect(o.x, y + 8, o.w, 6); ctx.fillRect(o.x, y + 26, o.w, 6);
    ctx.fillRect(o.x + 4, y, 7, o.h); ctx.fillRect(o.x + o.w - 11, y, 7, o.h);
    ctx.fillStyle = "#a9703a"; ctx.fillRect(o.x, y + 8, o.w, 2);
  } else if (o.type === "hay") {
    ctx.fillStyle = "#d9a441";
    ctx.beginPath(); ctx.arc(o.x + o.w / 2, y + o.h / 2 + 6, o.w / 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#b07f2a"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(o.x + o.w / 2, y + o.h / 2 + 6, o.w / 2 - 8, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(o.x + 6, y + 10); ctx.lineTo(o.x + o.w - 6, y + o.h - 4); ctx.stroke();
  } else if (o.type === "pumpkin") {
    ctx.fillStyle = "#e8722a";
    ctx.beginPath(); ctx.ellipse(o.x + o.w / 2, y + o.h / 2 + 8, o.w / 2, o.h / 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#c85a17"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(o.x + o.w / 2, y + 4); ctx.quadraticCurveTo(o.x + o.w / 2 - 8, y + o.h / 2, o.x + o.w / 2, y + o.h); ctx.stroke();
    ctx.fillStyle = "#2f6b33"; ctx.fillRect(o.x + o.w / 2 - 3, y - 4, 6, 10);
  } else if (o.type === "oven") {
    ctx.fillStyle = "#2b2b2b"; ctx.fillRect(o.x, y, o.w, o.h);
    ctx.fillStyle = "#444"; ctx.fillRect(o.x + 6, y + 8, o.w - 12, 10);
    // fire mouth
    var fl = 0.7 + Math.sin(frame * 0.35 + o.x) * 0.3;
    ctx.fillStyle = "rgba(255," + Math.floor(120 + 80 * fl) + ",30,0.95)";
    ctx.beginPath(); ctx.ellipse(o.x + o.w / 2, GROUND - 16, 16 * fl, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffd97a";
    ctx.beginPath(); ctx.ellipse(o.x + o.w / 2, GROUND - 12, 8 * fl, 6, 0, 0, Math.PI * 2); ctx.fill();
    // chimney + smoke
    ctx.fillStyle = "#2b2b2b"; ctx.fillRect(o.x + o.w - 18, y - 18, 12, 18);
    ctx.fillStyle = "rgba(220,220,220,0.6)";
    ctx.beginPath(); ctx.arc(o.x + o.w - 12 + Math.sin(frame * 0.1) * 4, y - 30 - ((frame * 0.4 + o.x) % 26), 6, 0, Math.PI * 2); ctx.fill();
    // danger sign
    ctx.fillStyle = "#ffb703"; ctx.beginPath(); ctx.arc(o.x + 14, y + 26, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#2b2b2b"; ctx.font = "bold 12px Trebuchet MS, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("!", o.x + 14, y + 30);
  } else if (o.type === "cleaver") {
    // hangs from a branch at head height: do NOT jump into it
    var sw = Math.sin(frame * 0.06 + o.swing) * 0.5;
    var px = o.x + o.w / 2, topY = 150;
    ctx.strokeStyle = "#6b4423"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px, topY); ctx.lineTo(px + Math.sin(sw) * 34, topY + 96); ctx.stroke();
    ctx.save();
    ctx.translate(px + Math.sin(sw) * 34, topY + 96); ctx.rotate(sw * 0.6);
    ctx.fillStyle = "#c0c0c0";
    ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(16, 0); ctx.lineTo(12, 46); ctx.lineTo(-12, 46); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#4a2c12"; ctx.fillRect(-14, -12, 28, 12);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-10, 8); ctx.lineTo(8, 40); ctx.stroke();
    ctx.restore();
  }
}
function drawPickup(p) {
  var bobY = Math.sin(frame * 0.12 + p.bob) * 4;
  if (p.kind === "corn") {
    ctx.fillStyle = "#ffd60a";
    ctx.save(); ctx.translate(p.x, p.y + bobY); ctx.rotate(0.4);
    ctx.beginPath(); ctx.ellipse(0, 0, 9, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#e8a33d";
    for (var i = -1; i <= 1; i++) { ctx.fillRect(i * 5 - 1.5, -9, 3, 18); }
    ctx.restore();
  } else if (p.kind === "feather") {
    ctx.save(); ctx.translate(p.x, p.y + bobY); ctx.rotate(Math.sin(frame * 0.08 + p.bob) * 0.3);
    ctx.fillStyle = "#ffd97a";
    ctx.beginPath(); ctx.ellipse(0, 0, 7, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#b8860b"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, 14); ctx.stroke();
    ctx.restore();
  } else if (p.kind === "pie") {
    ctx.save(); ctx.translate(p.x, p.y + bobY);
    ctx.fillStyle = "#e8722a";
    ctx.beginPath(); ctx.moveTo(-14, 6); ctx.lineTo(14, 6); ctx.lineTo(0, -12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#f7d08a"; ctx.fillRect(-14, 6, 28, 4);
    ctx.fillStyle = "#d62828"; ctx.beginPath(); ctx.arc(0, -2, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

/* ---------- spawning ---------- */
var OBSTACLES = [
  { type: "fence",  w: 46, h: 34, weight: 3 },
  { type: "hay",    w: 52, h: 44, weight: 3 },
  { type: "pumpkin", w: 44, h: 30, weight: 2 },
  { type: "oven",   w: 58, h: 78, weight: 2 },
  { type: "cleaver", w: 40, h: 150, weight: 2 }
];
function pickObstacleType() {
  var total = 0, i;
  for (i = 0; i < OBSTACLES.length; i++) total += OBSTACLES[i].weight;
  var r = Math.random() * total;
  for (i = 0; i < OBSTACLES.length; i++) { r -= OBSTACLES[i].weight; if (r <= 0) return OBSTACLES[i]; }
  return OBSTACLES[0];
}
function spawnRow() {
  var def = pickObstacleType();
  var o = { type: def.type, x: W + 60, w: def.w, h: def.h, passed: false, swing: Math.random() * 6 };
  obstacles.push(o);
  // sometimes a pickup trail over / around it
  var roll = Math.random();
  if (roll < 0.45) {
    var n = 3;
    for (var i = 0; i < n; i++) {
      pickups.push({ kind: "corn", x: o.x + 10 + i * 34, y: def.type === "oven" ? GROUND - 130 : GROUND - 100, taken: false, bob: Math.random() * 6 });
    }
  } else if (roll < 0.58) {
    pickups.push({ kind: "feather", x: o.x + 120, y: GROUND - 150, taken: false, bob: Math.random() * 6 });
  } else if (roll < 0.66 && lives < 3) {
    pickups.push({ kind: "pie", x: o.x + 140, y: GROUND - 90, taken: false, bob: Math.random() * 6 });
  }
  // a lone corn line on the ground now and then
  if (Math.random() < 0.3) {
    for (var j = 0; j < 3; j++) pickups.push({ kind: "corn", x: W + 200 + j * 32, y: GROUND - 26, taken: false, bob: Math.random() * 6 });
  }
}

/* ---------- hits & scoring ---------- */
function turkeyBox() {
  // forgiving hitbox: shave the feathers
  return { x: turkey.x + 8, y: turkey.y - 42, w: 48, h: 44 };
}
function hitObstacle(o) {
  if (turkey.invuln > 0) return;
  lives -= 1;
  danger = Math.min(1, danger + 0.34);
  turkey.invuln = 70; flash = 14; shake = 12;
  featherBurst(turkey.x + 30, turkey.y - 20);
  sfx("hit");
  if (lives <= 0 || danger >= 1) {
    endCaught();
  }
}
function endCaught() {
  state = "caught";
  best = Math.max(best, score);
  sfx("lose");
  document.getElementById("btn-restart").hidden = false;
  document.getElementById("btn-pause").hidden = true;
  featherBurst(turkey.x + 30, turkey.y - 20);
}
function endEscaped() {
  state = "escaped";
  best = Math.max(best, score);
  sfx("win");
  document.getElementById("btn-restart").hidden = false;
  document.getElementById("btn-pause").hidden = true;
  for (var i = 0; i < 40; i++) parts.push({
    x: 100 + Math.random() * (W - 200), y: -10 - Math.random() * 60,
    vx: (Math.random() - 0.5) * 1.5, vy: 1 + Math.random() * 2.5,
    life: 120, color: ["#ffd97a", "#e86a92", "#7ec850", "#f7b267"][i % 4], size: 3 + Math.random() * 3
  });
}

/* ---------- update ---------- */
function update() {
  frame++;
  if (shake > 0) shake--;
  if (flash > 0) flash--;
  if (turkey.invuln > 0) turkey.invuln--;

  // speed: base rises with distance; arrows adjust
  var target = 5.2 + Math.min(5.5, distPx / 15000);
  if (keys["ArrowRight"] || keys["KeyD"]) target += 1.6;
  if (keys["ArrowLeft"] || keys["KeyA"]) target -= 1.8;
  speed += (Math.max(3, target) - speed) * 0.05;

  distPx += speed;
  var distM = Math.floor(distPx / PX_PER_M);
  score = distM + corn * 10 + feathers * 50;

  // turkey physics
  turkey.vy += 0.65;
  turkey.y += turkey.vy;
  if (turkey.y >= GROUND) { turkey.y = GROUND; turkey.vy = 0; if (!turkey.grounded) puff(turkey.x + 14, GROUND + 2, 4, "#c9a06a"); turkey.grounded = true; turkey.flaps = 0; }
  else turkey.grounded = false;
  if (turkey.grounded) turkey.runPhase += speed * 0.045;

  // scenery parallax
  clouds.forEach(function (c) { c.x -= c.v + speed * 0.06; if (c.x < -60) { c.x = W + 60; c.y = 30 + Math.random() * 110; } });
  hills.forEach(function (h) { h.x -= speed * 0.25; if (h.x < -140) { h.x = W + 120; h.h = 60 + Math.random() * 70; } });
  trees.forEach(function (t) { t.x -= speed * 0.55; if (t.x < -40) { t.x = W + 60; t.s = 0.8 + Math.random() * 0.5; } });

  // leaves drifting
  leafTimer--;
  if (leafTimer <= 0) {
    leafTimer = 50 + Math.random() * 90;
    parts.push({ x: W + 10, y: 60 + Math.random() * 200, vx: -1 - Math.random(), vy: 0.4 + Math.random() * 0.6, life: 200, color: ["#e8722a", "#d9a441", "#c94f32"][Math.floor(Math.random() * 3)], size: 3 });
  }

  // spawn
  spawnTimer -= speed;
  if (spawnTimer <= 0) {
    spawnRow();
    spawnTimer = 620 + Math.random() * 420 - Math.min(220, distM * 0.12);
    if (spawnTimer < 320) spawnTimer = 320;
  }

  // move obstacles & pickups
  var tb = turkeyBox();
  for (var i = obstacles.length - 1; i >= 0; i--) {
    var o = obstacles[i];
    o.x -= speed;
    if (o.type === "cleaver") {
      // blade hangs at jump height: box around the swinging blade
      var bx = o.x + o.w / 2 + Math.sin(frame * 0.06 + o.swing) * 34 - 16;
      var bb = { x: bx, y: 150 + 84, w: 32, h: 58 };
      if (state === "playing" && overlap(tb, bb)) hitObstacle(o);
    } else {
      var ob = { x: o.x + 4, y: GROUND - o.h + 4, w: o.w - 8, h: o.h - 4 };
      if (state === "playing" && overlap(tb, ob)) hitObstacle(o);
      if (!o.passed && o.x + o.w < turkey.x) { o.passed = true; }
    }
    if (o.x < -120) obstacles.splice(i, 1);
  }
  for (var j = pickups.length - 1; j >= 0; j--) {
    var p = pickups[j];
    p.x -= speed;
    if (state === "playing" && !p.taken) {
      var pb = { x: p.x - 12, y: p.y - 14, w: 24, h: 28 };
      if (overlap(tb, pb)) {
        p.taken = true;
        if (p.kind === "corn") { corn++; sfx("corn"); puff(p.x, p.y, 4, "#ffd60a"); }
        else if (p.kind === "feather") { feathers++; sfx("feather"); puff(p.x, p.y, 8, "#ffd97a"); }
        else if (p.kind === "pie") { lives = Math.min(3, lives + 1); danger = Math.max(0.1, danger - 0.12); sfx("pie"); puff(p.x, p.y, 8, "#e8722a"); }
      }
    }
    if (p.x < -40 || p.taken) pickups.splice(j, 1);
  }

  // farmer slowly gains when you dawdle, loses ground when you sprint clean
  if (speed > 7.5) danger = Math.max(0.1, danger - 0.0006);
  else danger = Math.min(0.95, danger + 0.0004);

  // particles
  for (var k = parts.length - 1; k >= 0; k--) {
    var pt = parts[k];
    pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.05; pt.life--;
    if (pt.life <= 0 || pt.y > H + 20) parts.splice(k, 1);
  }

  // win?
  if (distM >= GOAL_M) endEscaped();
}

/* ---------- HUD & screens ---------- */
function drawHeart(x, y, filled) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = filled ? "#e63946" : "rgba(255,255,255,0.25)";
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.bezierCurveTo(-11, -4, -6, -12, 0, -6);
  ctx.bezierCurveTo(6, -12, 11, -4, 0, 6);
  ctx.fill();
  ctx.restore();
}
function drawHUD() {
  var distM = Math.floor(distPx / PX_PER_M);
  ctx.textAlign = "left";
  // score
  ctx.fillStyle = "rgba(20,10,5,0.45)";
  ctx.fillRect(12, 12, 190, 56);
  ctx.fillStyle = "#fff"; ctx.font = "bold 26px Trebuchet MS, sans-serif";
  ctx.fillText("SCORE " + score, 22, 38);
  ctx.font = "15px Trebuchet MS, sans-serif"; ctx.fillStyle = "#ffd97a";
  ctx.fillText("corn x" + corn + "   feather x" + feathers, 22, 58);
  // distance + progress to the forest
  ctx.fillStyle = "rgba(20,10,5,0.45)";
  ctx.fillRect(W / 2 - 150, 12, 300, 56);
  ctx.fillStyle = "#fff"; ctx.font = "bold 22px Trebuchet MS, sans-serif"; ctx.textAlign = "center";
  ctx.fillText(distM + " m / " + GOAL_M + " m", W / 2, 36);
  ctx.fillStyle = "rgba(255,255,255,0.3)";
  ctx.fillRect(W / 2 - 135, 46, 270, 10);
  ctx.fillStyle = "#7ec850";
  ctx.fillRect(W / 2 - 135, 46, 270 * clamp(distM / GOAL_M, 0, 1), 10);
  // lives
  ctx.textAlign = "left";
  for (var i = 0; i < 3; i++) drawHeart(W - 34 - i * 30, 82, i < lives);
  // farmer danger bar
  ctx.fillStyle = "rgba(20,10,5,0.45)";
  ctx.fillRect(12, H - 44, 220, 32);
  ctx.fillStyle = "#fff"; ctx.font = "bold 13px Trebuchet MS, sans-serif";
  ctx.fillText("FARMER", 22, H - 22);
  ctx.fillStyle = "rgba(255,255,255,0.3)";
  ctx.fillRect(92, H - 33, 126, 12);
  ctx.fillStyle = danger > 0.6 ? "#e63946" : (danger > 0.35 ? "#ffb703" : "#7ec850");
  ctx.fillRect(92, H - 33, 126 * danger, 12);
  if (speed > 7.4 && state === "playing") {
    ctx.fillStyle = "#ffd97a"; ctx.font = "bold 15px Trebuchet MS, sans-serif"; ctx.textAlign = "right";
    ctx.fillText("DASH!", W - 16, H - 22);
  }
}
function panel(x, y, w, h) {
  ctx.fillStyle = "rgba(30,16,8,0.82)";
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = "#ffb703"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.stroke();
}
function drawTitle() {
  ctx.fillStyle = "rgba(40,16,40,0.35)"; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 330, 66, 660, 320);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffb703"; ctx.font = "bold 64px Trebuchet MS, sans-serif";
  ctx.fillText("TURKEY TROT", W / 2, 140);
  ctx.fillStyle = "#fff"; ctx.font = "bold 22px Trebuchet MS, sans-serif";
  ctx.fillText("The Great Thanksgiving Escape", W / 2, 176);
  ctx.fillStyle = "#f5e6c8"; ctx.font = "17px Trebuchet MS, sans-serif";
  ctx.fillText("Thanksgiving is coming — and you are the main course.", W / 2, 214);
  ctx.fillText("Outrun the farmer, dodge the oven and the carving knife,", W / 2, 240);
  ctx.fillText("grab corn on the way, and reach the forest 1500 m away.", W / 2, 266);
  ctx.fillStyle = "#ffd97a"; ctx.font = "15px Trebuchet MS, sans-serif";
  ctx.fillText("SPACE / CLICK: jump  (twice = double flap)      DOWN: dive", W / 2, 306);
  ctx.fillText("← / →: slow down / sprint      P: pause      M: mute", W / 2, 330);
  if (best > 0) {
    ctx.fillStyle = "#fff"; ctx.font = "bold 16px Trebuchet MS, sans-serif";
    ctx.fillText("Best score: " + best, W / 2, 362);
  }
  ctx.fillStyle = "#fff"; ctx.font = "bold 18px Trebuchet MS, sans-serif";
  ctx.fillText("Press SPACE or click START", W / 2, 404);
}
function drawEnd(escaped) {
  ctx.fillStyle = escaped ? "rgba(20,60,20,0.4)" : "rgba(80,10,10,0.45)";
  ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 300, 96, 600, 290);
  ctx.textAlign = "center";
  if (escaped) {
    ctx.fillStyle = "#7ec850"; ctx.font = "bold 58px Trebuchet MS, sans-serif";
    ctx.fillText("ESCAPED!", W / 2, 168);
    ctx.fillStyle = "#fff"; ctx.font = "20px Trebuchet MS, sans-serif";
    ctx.fillText("You made it to the forest — no Thanksgiving dinner for you!", W / 2, 206);
  } else {
    ctx.fillStyle = "#e63946"; ctx.font = "bold 58px Trebuchet MS, sans-serif";
    ctx.fillText("CAUGHT!", W / 2, 168);
    ctx.fillStyle = "#fff"; ctx.font = "20px Trebuchet MS, sans-serif";
    ctx.fillText("The farmer got you... dinner is served. Almost.", W / 2, 206);
  }
  var distM = Math.floor(distPx / PX_PER_M);
  ctx.fillStyle = "#ffd97a"; ctx.font = "bold 22px Trebuchet MS, sans-serif";
  ctx.fillText("Score " + score + "    •    Distance " + distM + " m", W / 2, 258);
  ctx.fillStyle = "#f5e6c8"; ctx.font = "17px Trebuchet MS, sans-serif";
  ctx.fillText("Corn " + corn + "   •   Golden feathers " + feathers + "   •   Best " + best, W / 2, 292);
  ctx.fillStyle = "#fff"; ctx.font = "bold 18px Trebuchet MS, sans-serif";
  ctx.fillText("Press R or click PLAY AGAIN", W / 2, 348);
}

/* ---------- render & loop ---------- */
function render() {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  drawSky();
  obstacles.forEach(drawObstacle);
  pickups.forEach(drawPickup);
  if (state === "playing" || state === "paused" || state === "caught") drawFarmer();
  drawTurkey();
  // particles
  parts.forEach(function (p) {
    ctx.globalAlpha = clamp(p.life / 40, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  });
  ctx.globalAlpha = 1;
  ctx.restore();
  if (state === "playing" || state === "paused") drawHUD();
  if (state === "title") drawTitle();
  if (state === "caught") drawEnd(false);
  if (state === "escaped") drawEnd(true);
  if (state === "paused") {
    ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#fff"; ctx.font = "bold 44px Trebuchet MS, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("PAUSED", W / 2, H / 2);
    ctx.font = "18px Trebuchet MS, sans-serif";
    ctx.fillText("Press P to keep running", W / 2, H / 2 + 36);
  }
  if (flash > 0) {
    ctx.fillStyle = "rgba(230,57,70," + (flash / 40) + ")";
    ctx.fillRect(0, 0, W, H);
  }
}
function loop() {
  if (state === "playing" && !paused) update();
  else if (state === "title") { frame++; clouds.forEach(function (c) { c.x -= c.v; if (c.x < -60) c.x = W + 60; }); }
  render();
  requestAnimationFrame(loop);
}

/* ---------- init ---------- */
function applyPreviewParam() {
  // ?screen=title|playing|caught|escaped — preview shortcut for screenshots
  // and testing; it only picks the opening screen, never the score.
  var m = /[?&]screen=(title|playing|caught|escaped)/.exec(location.search);
  if (!m) return;
  if (m[1] === "playing") {
    resetGame();
    distPx = 600 * PX_PER_M; // mid-run, obstacles already around
    for (var i = 0; i < 3; i++) { var o = pickObstacleType(); obstacles.push({ type: o.type, x: 520 + i * 260, w: o.w, h: o.h, passed: false, swing: i }); }
    pickups.push({ kind: "corn", x: 640, y: GROUND - 100, taken: false, bob: 1 });
    pickups.push({ kind: "feather", x: 820, y: GROUND - 150, taken: false, bob: 2 });
  } else if (m[1] === "caught") {
    resetGame(); state = "caught";
    score = 1234; distPx = 876 * PX_PER_M; corn = 12; feathers = 2; lives = 0; danger = 1;
    document.getElementById("btn-restart").hidden = false;
    document.getElementById("btn-pause").hidden = true;
  } else if (m[1] === "escaped") {
    resetGame(); state = "escaped";
    score = 2480; distPx = GOAL_M * PX_PER_M; corn = 31; feathers = 5; lives = 2; danger = 0.12;
    document.getElementById("btn-restart").hidden = false;
    document.getElementById("btn-pause").hidden = true;
  }
}
resetWorld();
applyPreviewParam();
if (state === "title") { document.getElementById("btn-start").hidden = false; }
requestAnimationFrame(loop);
