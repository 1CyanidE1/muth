"use strict";

const VIEW = { xMin: -10, xMax: 10, yMin: -5, yMax: 5 };
const FUNC_VIEW = { xMin: -10, xMax: 10, yMin: -5, yMax: 5 };

const F_MIN = 130.81;
const F_MAX = 1046.5;
const SMOOTH = 0.02;

const canvas = document.getElementById("plot");
const ctx = canvas.getContext("2d");
const form = document.getElementById("controls");
const input = document.getElementById("formula");
const fxEl = document.getElementById("fx");
const fyEl = document.getElementById("fy");
const tMinEl = document.getElementById("tMin");
const tMaxEl = document.getElementById("tMax");
const functionInputs = document.getElementById("functionInputs");
const parametricInputs = document.getElementById("parametricInputs");
const playBtn = document.getElementById("playBtn");
const stopBtn = document.getElementById("stopBtn");
const clearBtn = document.getElementById("clearBtn");
const message = document.getElementById("message");
const durationEl = document.getElementById("duration");
const durationVal = document.getElementById("durationVal");
const waveformEl = document.getElementById("waveform");
const quantizeEl = document.getElementById("quantize");

const W = canvas.width;
const H = canvas.height;

let rafId = null;
let startTime = null;
let prevPoint = null;
let getPoint = null;

let audioCtx = null;
let osc = null;
let gain = null;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}

const FUNC_NAMES = "sin|cos|tan|cot|sec|csc|asin|acos|atan|sqrt|cbrt|exp|log|log10|abs|sign";

function readBalanced(str, start) {
  let depth = 0;
  for (let i = start; i < str.length; i++) {
    if (str[i] === "(") depth++;
    else if (str[i] === ")") {
      depth--;
      if (depth === 0) return { content: str.slice(start + 1, i), end: i + 1 };
    }
  }
  return { content: str.slice(start + 1), end: str.length };
}

function fixFuncPowers(str) {
  const re = new RegExp("\\b(" + FUNC_NAMES + ")\\s*\\^", "g");
  let out = "";
  let last = 0;
  let m;
  while ((m = re.exec(str)) !== null) {
    const fn = m[1];
    let i = m.index + m[0].length;
    while (str[i] === " ") i++;

    let exp;
    if (str[i] === "(") {
      const r = readBalanced(str, i);
      exp = "(" + r.content + ")";
      i = r.end;
    } else {
      const num = /^[0-9.]+/.exec(str.slice(i));
      if (!num) continue;
      exp = num[0];
      i += exp.length;
    }
    while (str[i] === " ") i++;
    if (str[i] !== "(") continue;

    const arg = readBalanced(str, i);
    out += str.slice(last, m.index) + "(" + fn + "(" + arg.content + "))^" + exp;
    last = arg.end;
    re.lastIndex = arg.end;
  }
  return out + str.slice(last);
}

function normalize(str) {
  str = str
    .replace(/π/g, "pi")
    .replace(/[−‒–—―]/g, "-")
    .replace(/[×⋅·∗]/g, "*")
    .replace(/[÷∕]/g, "/")
    .replace(/[（]/g, "(").replace(/[）]/g, ")");
  str = fixFuncPowers(str);
  return str.replace(
    new RegExp("\\b([a-z])(?=(" + FUNC_NAMES + ")\\s*\\()", "g"),
    "$1*"
  );
}

function compileExpr(str) {
  const node = math.compile(normalize(str));
  node.evaluate({ x: 0, t: 0 });
  return node;
}

function safeEval(node, scope) {
  try {
    const v = node.evaluate(scope);
    return typeof v === "number" ? v : NaN;
  } catch {
    return NaN;
  }
}

function toPixelX(x) {
  return ((x - VIEW.xMin) / (VIEW.xMax - VIEW.xMin)) * W;
}
function toPixelY(y) {
  return H - ((y - VIEW.yMin) / (VIEW.yMax - VIEW.yMin)) * H;
}

function niceStep(range, target) {
  const raw = range / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  let step;
  if (norm < 1.5) step = 1;
  else if (norm < 3) step = 2;
  else if (norm < 7) step = 5;
  else step = 10;
  return step * mag;
}

function fmtTick(v, step) {
  const dec = step < 1 ? Math.max(0, -Math.floor(Math.log10(step))) : 0;
  const s = v.toFixed(dec);
  return s === "-0" ? "0" : s;
}

function drawAxes() {
  ctx.clearRect(0, 0, W, H);

  const stepX = niceStep(VIEW.xMax - VIEW.xMin, 12);
  const stepY = niceStep(VIEW.yMax - VIEW.yMin, 8);

  ctx.strokeStyle = "#1e2733";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.ceil(VIEW.xMin / stepX) * stepX; x <= VIEW.xMax; x += stepX) {
    ctx.moveTo(toPixelX(x), 0);
    ctx.lineTo(toPixelX(x), H);
  }
  for (let y = Math.ceil(VIEW.yMin / stepY) * stepY; y <= VIEW.yMax; y += stepY) {
    ctx.moveTo(0, toPixelY(y));
    ctx.lineTo(W, toPixelY(y));
  }
  ctx.stroke();

  ctx.strokeStyle = "#4b5563";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const y0 = clamp(toPixelY(0), 0, H);
  ctx.moveTo(0, y0);
  ctx.lineTo(W, y0);
  const x0 = clamp(toPixelX(0), 0, W);
  ctx.moveTo(x0, 0);
  ctx.lineTo(x0, H);
  ctx.stroke();

  ctx.fillStyle = "#6b7280";
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let x = Math.ceil(VIEW.xMin / stepX) * stepX; x <= VIEW.xMax; x += stepX) {
    if (Math.abs(x) < stepX / 2) continue;
    ctx.fillText(fmtTick(x, stepX), toPixelX(x), clamp(y0 + 3, 0, H - 12));
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (let y = Math.ceil(VIEW.yMin / stepY) * stepY; y <= VIEW.yMax; y += stepY) {
    if (Math.abs(y) < stepY / 2) continue;
    ctx.fillText(fmtTick(y, stepY), clamp(x0 + 4, 0, W - 24), toPixelY(y));
  }
}

function fitViewport() {
  const N = 800;
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  for (let i = 0; i <= N; i++) {
    const p = getPoint(i / N);
    if (!p || !isFinite(p.x) || !isFinite(p.y)) continue;
    if (p.x < xmin) xmin = p.x;
    if (p.x > xmax) xmax = p.x;
    if (p.y < ymin) ymin = p.y;
    if (p.y > ymax) ymax = p.y;
  }
  if (!isFinite(xmin)) return false;

  let w = (xmax - xmin) || 1;
  let h = (ymax - ymin) || 1;
  xmin -= w * 0.08; xmax += w * 0.08;
  ymin -= h * 0.08; ymax += h * 0.08;
  w = xmax - xmin; h = ymax - ymin;

  const canvasAspect = W / H;
  if (w / h > canvasAspect) {
    const newH = w / canvasAspect;
    const cy = (ymin + ymax) / 2;
    ymin = cy - newH / 2; ymax = cy + newH / 2;
  } else {
    const newW = h * canvasAspect;
    const cx = (xmin + xmax) / 2;
    xmin = cx - newW / 2; xmax = cx + newW / 2;
  }
  VIEW.xMin = xmin; VIEW.xMax = xmax; VIEW.yMin = ymin; VIEW.yMax = ymax;
  return true;
}

function ensureAudio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AC();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function startTone() {
  ensureAudio();
  osc = audioCtx.createOscillator();
  gain = audioCtx.createGain();
  osc.type = waveformEl.value;
  gain.gain.setValueAtTime(0, audioCtx.currentTime);
  gain.gain.linearRampToValueAtTime(0.18, audioCtx.currentTime + 0.05);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start();
}

function stopTone() {
  if (!osc || !gain || !audioCtx) return;
  const t = audioCtx.currentTime;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setValueAtTime(gain.gain.value, t);
  gain.gain.linearRampToValueAtTime(0, t + 0.08);
  osc.stop(t + 0.1);
  osc = null;
  gain = null;
}

function yToFreq(y) {
  const norm = clamp((y - VIEW.yMin) / (VIEW.yMax - VIEW.yMin), 0, 1);
  let freq = F_MIN * Math.pow(F_MAX / F_MIN, norm);
  if (quantizeEl.checked) {
    const semis = Math.round(12 * Math.log2(freq / F_MIN));
    freq = F_MIN * Math.pow(2, semis / 12);
  }
  return freq;
}

function setFreq(y) {
  if (!osc || !audioCtx) return;
  osc.frequency.setTargetAtTime(yToFreq(y), audioCtx.currentTime, SMOOTH);
}
function setGain(target) {
  if (!gain || !audioCtx) return;
  gain.gain.setTargetAtTime(target, audioCtx.currentTime, SMOOTH);
}

const SAMPLES = 5000;
let drawnS = 0;
let lastValidY = null;

function plotSampleAt(s) {
  const p = getPoint(s);
  if (!p || !isFinite(p.x) || !isFinite(p.y)) {
    prevPoint = null;
    lastValidY = null;
    return;
  }
  const yMargin = (VIEW.yMax - VIEW.yMin) * 0.5;
  const px = toPixelX(p.x);
  const py = toPixelY(clamp(p.y, VIEW.yMin - yMargin, VIEW.yMax + yMargin));
  if (prevPoint) {
    ctx.beginPath();
    ctx.moveTo(prevPoint.px, prevPoint.py);
    ctx.lineTo(px, py);
    ctx.stroke();
  }
  prevPoint = { px, py };
  lastValidY = p.y;
}

function animate(now) {
  if (startTime === null) startTime = now;
  const durationMs = parseFloat(durationEl.value) * 1000;
  const progress = clamp((now - startTime) / durationMs, 0, 1);

  ctx.strokeStyle = "#58a6ff";
  ctx.lineWidth = 2.5;
  ctx.lineJoin = "round";

  const step = 1 / SAMPLES;
  if (drawnS === 0) plotSampleAt(0);
  while (drawnS < progress) {
    drawnS = Math.min(drawnS + step, progress);
    plotSampleAt(drawnS);
  }

  if (lastValidY === null) setGain(0);
  else { setGain(0.18); setFreq(lastValidY); }

  if (progress < 1) {
    rafId = requestAnimationFrame(animate);
  } else {
    finish();
  }
}

function finish() {
  stopTone();
  rafId = null;
  startTime = null;
  prevPoint = null;
  playBtn.disabled = false;
  stopBtn.disabled = true;
}

function stopAll() {
  if (rafId !== null) cancelAnimationFrame(rafId);
  finish();
}

function currentMode() {
  return form.querySelector('input[name="mode"]:checked').value;
}

function buildGetPoint() {
  if (currentMode() === "function") {
    const f = compileExpr(input.value.trim());
    Object.assign(VIEW, FUNC_VIEW);
    return (s) => {
      const x = lerp(VIEW.xMin, VIEW.xMax, s);
      return { x, y: safeEval(f, { x }) };
    };
  }

  const fx = compileExpr(fxEl.value.trim());
  const fy = compileExpr(fyEl.value.trim());
  const tMin = math.evaluate(normalize(tMinEl.value.trim()));
  const tMax = math.evaluate(normalize(tMaxEl.value.trim()));
  if (typeof tMin !== "number" || typeof tMax !== "number" || tMin === tMax) {
    throw new Error("invalid t range");
  }
  return (s) => {
    const t = lerp(tMin, tMax, s);
    return { x: safeEval(fx, { t }), y: safeEval(fy, { t }) };
  };
}

function play() {
  message.textContent = "";
  try {
    getPoint = buildGetPoint();
    if (currentMode() === "parametric" && !fitViewport()) {
      throw new Error("curve has no finite points");
    }
  } catch (err) {
    message.textContent = "Error: " + err.message;
    return;
  }

  stopAll();
  drawAxes();
  prevPoint = null;
  startTime = null;
  drawnS = 0;
  lastValidY = null;
  playBtn.disabled = true;
  stopBtn.disabled = false;
  startTone();
  rafId = requestAnimationFrame(animate);
}

function setMode(mode) {
  const radio = form.querySelector(`input[name="mode"][value="${mode}"]`);
  radio.checked = true;
  radio.dispatchEvent(new Event("change"));
}

function applyPreset(d) {
  setMode(d.mode);
  if (d.mode === "function") {
    input.value = d.formula;
  } else {
    fxEl.value = d.fx;
    fyEl.value = d.fy;
    tMinEl.value = d.tmin;
    tMaxEl.value = d.tmax;
  }
  play();
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  play();
});
stopBtn.addEventListener("click", stopAll);

clearBtn.addEventListener("click", () => {
  stopAll();
  Object.assign(VIEW, FUNC_VIEW);
  drawAxes();
  message.textContent = "";
});

form.querySelectorAll('input[name="mode"]').forEach((el) => {
  el.addEventListener("change", () => {
    const parametric = el.value === "parametric" && el.checked;
    functionInputs.hidden = parametric;
    parametricInputs.hidden = !parametric;
  });
});

document.querySelectorAll(".preset").forEach((btn) => {
  btn.addEventListener("click", () => applyPreset(btn.dataset));
});

durationEl.addEventListener("input", () => {
  durationVal.textContent = parseFloat(durationEl.value).toFixed(1) + " s";
});
waveformEl.addEventListener("change", () => {
  if (osc) osc.type = waveformEl.value;
});

drawAxes();
durationVal.textContent = parseFloat(durationEl.value).toFixed(1) + " s";
