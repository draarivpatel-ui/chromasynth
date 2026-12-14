import {
  TAU,
  chladniValue,
  generateChladniSegments,
  simulateChladniParticles,
  harmonicRatio,
  harmonicFrequencies,
  getBuiltinCurve,
  resampleClosedPath,
  normalizePoints,
  dft,
  fourierEpicycles,
  truncateEpicycles,
  evaluateFourier,
  epicycleChain,
  fourierReconstructionError,
  parsevalEnergy,
  predictHypotrochoidSymmetry,
  generateHypotrochoidPath,
  predictRoseGeometry,
  generateRosePath,
  generateDampedHarmonographPath,
  exportSvgArtwork,
  stableStringify,
} from './art_engine.js';

const canvas = document.querySelector('#artCanvas');
const context = canvas.getContext('2d', { alpha: false });
const drawPad = document.querySelector('#drawPad');
const drawContext = drawPad.getContext('2d');
const controlsHost = document.querySelector('#controlsHost');
const paletteGrid = document.querySelector('#paletteGrid');
const metricsGrid = document.querySelector('#metricsGrid');
const canvasBadge = document.querySelector('#canvasBadge');
const fourierStudio = document.querySelector('#fourierStudio');
const drawingStatus = document.querySelector('#drawingStatus');
const playToggle = document.querySelector('#playToggle');
const soundToggle = document.querySelector('#soundToggle');
const exportSvgButton = document.querySelector('#exportSvg');
const exportPngButton = document.querySelector('#exportPng');
const exportJsonButton = document.querySelector('#exportJson');
const resetButton = document.querySelector('#resetButton');
const clearDrawingButton = document.querySelector('#clearDrawing');
const useBuiltinButton = document.querySelector('#useBuiltin');

const PALETTES = [
  {
    id: 'solarized-gold',
    label: 'Solarized Gold',
    background: '#fdf6e3',
    surface: '#eee8d5',
    ink: '#073642',
    primary: '#b58900',
    secondary: '#2aa198',
    accent: '#dc322f',
    particle: '#6c71c4',
    dark: false,
    onAccent: '#211600',
  },
  {
    id: 'cyanotype-blueprint',
    label: 'Cyanotype Blueprint',
    background: '#0b3d66',
    surface: '#155a8a',
    ink: '#eaf7ff',
    primary: '#7dd3fc',
    secondary: '#bae6fd',
    accent: '#facc15',
    particle: '#ffffff',
    dark: true,
    onAccent: '#082f49',
  },
  {
    id: 'midnight-neon',
    label: 'Midnight Neon',
    background: '#070816',
    surface: '#101832',
    ink: '#eef2ff',
    primary: '#5eead4',
    secondary: '#93c5fd',
    accent: '#f0abfc',
    particle: '#fde68a',
    dark: true,
    onAccent: '#04211d',
  },
  {
    id: 'sumi-ink',
    label: 'Sumi Ink',
    background: '#f4efe5',
    surface: '#e8e0d1',
    ink: '#181713',
    primary: '#2f2d29',
    secondary: '#767065',
    accent: '#b91c1c',
    particle: '#45423c',
    dark: false,
    onAccent: '#f8f5ed',
  },
  {
    id: 'rose-quartz',
    label: 'Rose Quartz',
    background: '#fff1f5',
    surface: '#ffe1ea',
    ink: '#571b32',
    primary: '#d946ef',
    secondary: '#8b5cf6',
    accent: '#e11d48',
    particle: '#f9a8d4',
    dark: false,
    onAccent: '#3b0716',
  },
  {
    id: 'botanical',
    label: 'Botanical',
    background: '#f3f0dc',
    surface: '#dde6c7',
    ink: '#1f3323',
    primary: '#3f7d45',
    secondary: '#7a9e4f',
    accent: '#c26d2d',
    particle: '#587d3a',
    dark: false,
    onAccent: '#102113',
  },
];

function defaultParameters() {
  return {
    chladni: {
      n: 3,
      m: 2,
      resolution: 152,
      particles: 1800,
    },
    fourier: {
      curve: 'lissajous',
      source: 'builtin',
      samples: 192,
      harmonics: 36,
      speed: 0.075,
      showCircles: true,
    },
    harmonograph: {
      variant: 'hypotrochoid',
      R: 8,
      r: 5,
      d: 5.2,
      detail: 168,
      p: 7,
      q: 3,
      roseSamples: 1050,
      frequencyX: 2.35,
      frequencyY: 3.15,
      damping: 0.021,
      duration: 96,
      pendulumSamples: 1700,
      speed: 0.105,
    },
  };
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const state = {
  mode: 'chladni',
  paletteId: 'midnight-neon',
  playing: !reducedMotion,
  userDrawing: null,
  drawingVersion: 0,
  ...defaultParameters(),
};

let phase = 0.12;
let lastFrameTime = performance.now();
let viewSize = 0;
let viewDpr = 1;
let audioContext = null;
let audioChain = null;
let activeGesture = null;

const cache = {
  paper: new Map(),
  chladni: { key: '', value: null },
  fourier: { key: '', value: null },
  harmonograph: { key: '', value: null },
};

function palette() {
  return PALETTES.find((item) => item.id === state.paletteId) ?? PALETTES[2];
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const value = Number.parseInt(clean, 16);
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

function rgbToHex({ r, g, b }) {
  const channel = (value) => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

function mixHex(first, second, amount) {
  const a = hexToRgb(first);
  const b = hexToRgb(second);
  return rgbToHex({
    r: a.r + (b.r - a.r) * amount,
    g: a.g + (b.g - a.g) * amount,
    b: a.b + (b.b - a.b) * amount,
  });
}

function alpha(hex, opacity) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const channel = (value) => {
    const normalized = value / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(first, second) {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function accessibleAccent(color) {
  let candidate = color;
  for (let step = 0; step < 12 && contrastRatio(candidate, '#080b16') < 4.5; step += 1) {
    candidate = mixHex(candidate, '#ffffff', 0.18);
  }
  return candidate;
}

function resizeCanvas() {
  const rectangle = canvas.getBoundingClientRect();
  const cssSize = Math.max(280, Math.floor(rectangle.width));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (cssSize !== viewSize || dpr !== viewDpr) {
    viewSize = cssSize;
    viewDpr = dpr;
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}

function roundedRectangle(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createPaper(currentPalette) {
  const key = currentPalette.id;
  if (cache.paper.has(key)) {
    return cache.paper.get(key);
  }
  const size = 768;
  const paper = document.createElement('canvas');
  paper.width = size;
  paper.height = size;
  const ctx = paper.getContext('2d');
  ctx.fillStyle = currentPalette.background;
  ctx.fillRect(0, 0, size, size);

  const centerGlow = ctx.createRadialGradient(size * 0.48, size * 0.42, size * 0.05, size * 0.5, size * 0.5, size * 0.72);
  centerGlow.addColorStop(0, alpha(currentPalette.surface, currentPalette.dark ? 0.48 : 0.72));
  centerGlow.addColorStop(0.62, alpha(currentPalette.background, 0.2));
  centerGlow.addColorStop(1, alpha(currentPalette.dark ? '#000000' : currentPalette.ink, currentPalette.dark ? 0.34 : 0.08));
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, size, size);

  if (currentPalette.id === 'cyanotype-blueprint') {
    ctx.strokeStyle = 'rgba(235, 248, 255, 0.105)';
    ctx.lineWidth = 1;
    for (let position = 0; position <= size; position += 32) {
      ctx.beginPath();
      ctx.moveTo(position + 0.5, 0);
      ctx.lineTo(position + 0.5, size);
      ctx.moveTo(0, position + 0.5);
      ctx.lineTo(size, position + 0.5);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(235, 248, 255, 0.17)';
    for (let position = 0; position <= size; position += 128) {
      ctx.beginPath();
      ctx.moveTo(position + 0.5, 0);
      ctx.lineTo(position + 0.5, size);
      ctx.moveTo(0, position + 0.5);
      ctx.lineTo(size, position + 0.5);
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = alpha(currentPalette.ink, currentPalette.dark ? 0.045 : 0.032);
    ctx.lineWidth = 1;
    for (let position = 32; position < size; position += 64) {
      ctx.beginPath();
      ctx.moveTo(position + 0.5, 0);
      ctx.lineTo(position + 0.5, size);
      ctx.moveTo(0, position + 0.5);
      ctx.lineTo(size, position + 0.5);
      ctx.stroke();
    }
  }

  const vignette = ctx.createRadialGradient(size / 2, size / 2, size * 0.28, size / 2, size / 2, size * 0.78);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, currentPalette.dark ? 'rgba(0, 0, 0, 0.28)' : 'rgba(60, 45, 20, 0.11)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, size, size);
  cache.paper.set(key, paper);
  return paper;
}

function paintPaper(ctx, size, currentPalette) {
  ctx.drawImage(createPaper(currentPalette), 0, 0, size, size);
}

function makeChladniPlate(params, currentPalette) {
  const key = JSON.stringify({ ...params, palette: currentPalette.id });
  if (cache.chladni.key === key && cache.chladni.value) {
    return cache.chladni.value;
  }

  const segments = generateChladniSegments({ n: params.n, m: params.m, resolution: params.resolution });
  const particles = simulateChladniParticles({
    n: params.n,
    m: params.m,
    count: params.particles,
    iterations: 46,
    seed: 20270102 + params.n * 101 + params.m * 17,
  });

  const plateSize = 512;
  const plate = document.createElement('canvas');
  plate.width = plateSize;
  plate.height = plateSize;
  const ctx = plate.getContext('2d');
  const image = ctx.createImageData(plateSize, plateSize);
  const positive = hexToRgb(currentPalette.primary);
  const negative = hexToRgb(currentPalette.secondary);
  const node = hexToRgb(currentPalette.accent);
  const base = hexToRgb(currentPalette.background);

  for (let row = 0; row < plateSize; row += 1) {
    const y = (row + 0.5) / plateSize;
    for (let column = 0; column < plateSize; column += 1) {
      const x = (column + 0.5) / plateSize;
      const value = chladniValue(x, y, params.n, params.m);
      const signColor = value >= 0 ? positive : negative;
      const domain = 0.055 + Math.min(1, Math.abs(value) / 1.65) * (currentPalette.dark ? 0.14 : 0.1);
      const nodal = Math.exp(-Math.abs(value) * 5.2);
      let r = base.r + (signColor.r - base.r) * domain;
      let g = base.g + (signColor.g - base.g) * domain;
      let b = base.b + (signColor.b - base.b) * domain;
      const nodeAmount = nodal * (currentPalette.dark ? 0.38 : 0.28);
      r += (node.r - r) * nodeAmount;
      g += (node.g - g) * nodeAmount;
      b += (node.b - b) * nodeAmount;
      const offset = (row * plateSize + column) * 4;
      image.data[offset] = r;
      image.data[offset + 1] = g;
      image.data[offset + 2] = b;
      image.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  for (const [index, particle] of particles.entries()) {
    const x = ((particle.x + 1) / 2) * plateSize;
    const y = ((particle.y + 1) / 2) * plateSize;
    const radius = index % 11 === 0 ? 1.25 : 0.72;
    ctx.fillStyle = alpha(index % 11 === 0 ? currentPalette.accent : currentPalette.particle, index % 11 === 0 ? 0.8 : 0.56);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }

  const segmentPath = new Path2D();
  for (const segment of segments) {
    segmentPath.moveTo(segment[0], segment[1]);
    segmentPath.lineTo(segment[2], segment[3]);
  }

  cache.chladni = {
    key,
    value: {
      segments,
      particles,
      plate,
      segmentPath,
      segmentCount: segments.length,
      particleCount: particles.length,
    },
  };
  return cache.chladni.value;
}

function makeFourierData() {
  const params = state.fourier;
  const key = JSON.stringify({
    curve: params.curve,
    source: params.source,
    samples: params.samples,
    harmonics: params.harmonics,
    drawingVersion: state.drawingVersion,
  });
  if (cache.fourier.key === key && cache.fourier.value) {
    return cache.fourier.value;
  }
  const points = params.source === 'drawing' && state.userDrawing && state.userDrawing.length >= 8
    ? normalizePoints(resampleClosedPath(normalizePoints(state.userDrawing, 1), params.samples), 1)
    : getBuiltinCurve(params.curve, params.samples);
  const coefficients = dft(points);
  const allEpicycles = fourierEpicycles(points, coefficients);
  const epicycles = truncateEpicycles(allEpicycles, params.harmonics);
  const energy = parsevalEnergy(points, coefficients);
  const reconstructionError = fourierReconstructionError(points, epicycles);
  const curve = [];
  const renderSamples = 720;
  for (let index = 0; index < renderSamples; index += 1) {
    curve.push(evaluateFourier(epicycles, index / renderSamples));
  }
  cache.fourier = {
    key,
    value: {
      points,
      allEpicycles,
      epicycles,
      energy,
      reconstructionError,
      curve,
      sourceName: params.source === 'drawing' && state.userDrawing ? 'custom gesture' : params.curve,
    },
  };
  return cache.fourier.value;
}

function ensureHypotrochoidWheels(changed = '') {
  const params = state.harmonograph;
  if (params.R !== params.r) return;
  if (changed === 'R') {
    params.r = params.R === 1 ? 2 : params.R - 1;
  } else {
    params.R = params.r === 12 ? 11 : params.r + 1;
  }
  buildControls();
}

function makeHarmonographData() {
  const params = state.harmonograph;
  if (params.variant !== 'rose' && params.variant !== 'pendulum') {
    ensureHypotrochoidWheels();
  }
  const keyParameters = params.variant === 'rose'
    ? { variant: params.variant, p: params.p, q: params.q, roseSamples: params.roseSamples }
    : params.variant === 'pendulum'
      ? {
          variant: params.variant,
          frequencyX: params.frequencyX,
          frequencyY: params.frequencyY,
          damping: params.damping,
          duration: params.duration,
          pendulumSamples: params.pendulumSamples,
        }
      : { variant: params.variant, R: params.R, r: params.r, d: params.d, detail: params.detail };
  const key = JSON.stringify(keyParameters);
  if (cache.harmonograph.key === key && cache.harmonograph.value) {
    return cache.harmonograph.value;
  }
  let rawPoints;
  let closed = false;
  let symmetry = '';
  let subtitle = '';

  if (params.variant === 'rose') {
    rawPoints = generateRosePath({ p: params.p, q: params.q, samples: params.roseSamples });
    const rose = predictRoseGeometry(params.p, params.q);
    closed = true;
    symmetry = `${rose.petals} petals · gcd ${rose.gcd}`;
    subtitle = `rose ${rose.numerator}/${rose.denominator}`;
  } else if (params.variant === 'pendulum') {
    const frequencySpread = 1.007;
    rawPoints = generateDampedHarmonographPath({
      samples: params.pendulumSamples,
      duration: params.duration,
      parameters: {
        fx1: params.frequencyX,
        fx2: params.frequencyX + frequencySpread,
        fy1: params.frequencyY,
        fy2: params.frequencyY + frequencySpread * 0.83,
        dx1: params.damping,
        dx2: params.damping * 1.21,
        dy1: params.damping * 0.92,
        dy2: params.damping * 1.13,
      },
    });
    closed = false;
    symmetry = `damping ${params.damping.toFixed(3)}`;
    subtitle = 'damped pendulum interference';
  } else {
    rawPoints = generateHypotrochoidPath({
      R: params.R,
      r: params.r,
      d: params.d,
      samplesPerTurn: params.detail,
    });
    const prediction = predictHypotrochoidSymmetry(params.R, params.r);
    closed = true;
    symmetry = `${prediction.symmetryOrder}-fold · closes in ${prediction.closureTurns} turns`;
    subtitle = `hypotrochoid ${params.R}/${params.r}`;
  }

  cache.harmonograph = {
    key,
    value: {
      points: normalizePoints(rawPoints, 1),
      rawPoints,
      closed,
      symmetry,
      subtitle,
    },
  };
  return cache.harmonograph.value;
}

function normalizedMapper(size, radiusRatio = 0.36) {
  const center = size / 2;
  const radius = size * radiusRatio;
  return (point) => ({ x: center + point.x * radius, y: center + point.y * radius });
}

function beginPolyline(ctx, points, mapper) {
  const first = mapper(points[0]);
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let index = 1; index < points.length; index += 1) {
    const point = mapper(points[index]);
    ctx.lineTo(point.x, point.y);
  }
}

function strokePolyline(ctx, points, mapper, { close = false, strokeStyle, lineWidth = 1, alphaValue = 1 }) {
  if (points.length < 2) return;
  ctx.save();
  ctx.globalAlpha = alphaValue;
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  beginPolyline(ctx, points, mapper);
  if (close) ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawCircle(ctx, x, y, radius, strokeStyle, lineWidth, alphaValue = 1) {
  if (radius <= 0.05) return;
  ctx.save();
  ctx.globalAlpha = alphaValue;
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function setBadgeText(text) {
  if (canvasBadge.textContent !== text) {
    canvasBadge.textContent = text;
  }
}

function renderChladni(ctx, size, currentPalette, time) {

  const data = makeChladniPlate(state.chladni, currentPalette);
  const plateMargin = size * 0.072;
  const plateSide = size - plateMargin * 2;
  const center = plateMargin + plateSide / 2;
  const radius = 18;

  ctx.save();
  ctx.shadowColor = currentPalette.dark ? 'rgba(0, 0, 0, 0.48)' : alpha(currentPalette.ink, 0.22);
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 14;
  roundedRectangle(ctx, plateMargin, plateMargin, plateSide, plateSide, radius);
  ctx.fillStyle = currentPalette.background;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRectangle(ctx, plateMargin, plateMargin, plateSide, plateSide, radius);
  ctx.clip();
  ctx.globalAlpha = state.playing ? 0.965 + Math.sin(time * 1.35) * 0.025 : 0.98;
  ctx.drawImage(data.plate, plateMargin, plateMargin, plateSide, plateSide);

  ctx.translate(center, center);
  const scale = plateSide / 2;
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = alpha(currentPalette.accent, currentPalette.dark ? 0.38 : 0.28);
  ctx.lineWidth = 2.25 / scale;
  ctx.stroke(data.segmentPath);
  ctx.strokeStyle = alpha(currentPalette.ink, currentPalette.dark ? 0.88 : 0.82);
  ctx.lineWidth = 1.02 / scale;
  ctx.stroke(data.segmentPath);
  ctx.restore();

  ctx.save();
  roundedRectangle(ctx, plateMargin, plateMargin, plateSide, plateSide, radius);
  ctx.strokeStyle = alpha(currentPalette.ink, currentPalette.dark ? 0.52 : 0.35);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  const ratio = harmonicRatio(state.chladni.n, state.chladni.m);
  setBadgeText(`Chladni plate · ${state.chladni.n}:${state.chladni.m} modes · consonance ${ratio.consonantTerms}`);
  return {
    ratio,
    segmentCount: data.segmentCount,
    particleCount: data.particles.length,
  };
}

function renderFourier(ctx, size, currentPalette) {
  const data = makeFourierData();
  const mapper = normalizedMapper(size, 0.325);
  const center = size / 2;
  const scale = size * 0.325;

  drawCircle(ctx, center, center, scale, alpha(currentPalette.ink, currentPalette.dark ? 0.16 : 0.12), 1, 1);
  drawCircle(ctx, center, center, scale * 0.666, alpha(currentPalette.ink, currentPalette.dark ? 0.08 : 0.07), 1, 1);

  strokePolyline(ctx, data.curve, mapper, {
    close: true,
    strokeStyle: alpha(currentPalette.secondary, currentPalette.dark ? 0.38 : 0.32),
    lineWidth: 4.5,
    alphaValue: 0.58,
  });
  strokePolyline(ctx, data.curve, mapper, {
    close: true,
    strokeStyle: currentPalette.secondary,
    lineWidth: 1.05,
    alphaValue: 0.78,
  });

  const localPhase = phase % 1;
  const chain = epicycleChain(data.epicycles, localPhase);
  if (state.fourier.showCircles) {
    for (const [index, circle] of chain.entries()) {
      const x = center + circle.x * scale;
      const y = center + circle.y * scale;
      const endX = center + circle.endX * scale;
      const endY = center + circle.endY * scale;
      const radius = circle.radius * scale;
      const visibility = Math.max(0.14, 0.68 - index * 0.012);
      drawCircle(ctx, x, y, radius, index === 0 ? currentPalette.accent : currentPalette.primary, 0.75, visibility * 0.62);
      ctx.save();
      ctx.strokeStyle = alpha(index === 0 ? currentPalette.accent : currentPalette.primary, visibility);
      ctx.lineWidth = index < 4 ? 1.35 : 0.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.restore();
    }
  }

  const traceCount = Math.max(2, Math.ceil(data.curve.length * localPhase));
  const trace = data.curve.slice(0, traceCount);
  trace.push(evaluateFourier(data.epicycles, localPhase));
  strokePolyline(ctx, trace, mapper, {
    strokeStyle: alpha(currentPalette.accent, 0.34),
    lineWidth: 7,
    alphaValue: currentPalette.dark ? 0.42 : 0.24,
  });
  strokePolyline(ctx, trace, mapper, {
    strokeStyle: currentPalette.primary,
    lineWidth: 2.15,
    alphaValue: 0.98,
  });

  const tip = chain.at(-1) ?? { endX: 0, endY: 0 };
  const tipX = center + tip.endX * scale;
  const tipY = center + tip.endY * scale;
  const glow = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 18);
  glow.addColorStop(0, alpha(currentPalette.accent, 0.86));
  glow.addColorStop(1, alpha(currentPalette.accent, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(tipX, tipY, 18, 0, TAU);
  ctx.fill();
  ctx.fillStyle = currentPalette.dark ? '#ffffff' : currentPalette.ink;
  ctx.beginPath();
  ctx.arc(tipX, tipY, 3.2, 0, TAU);
  ctx.fill();

  setBadgeText(`Fourier epicycles · ${data.sourceName} · ${data.epicycles.length}/${data.allEpicycles.length} harmonics`);
  return data;
}

function renderHarmonograph(ctx, size, currentPalette) {
  const data = makeHarmonographData();
  const mapper = normalizedMapper(size, 0.37);
  const points = data.points;
  const progress = points.length < 3 ? 1 : Math.max(0.018, phase % 1);
  const visibleCount = Math.max(2, Math.floor(points.length * progress));
  const visible = points.slice(0, visibleCount);

  drawCircle(ctx, size / 2, size / 2, size * 0.37, alpha(currentPalette.ink, 0.12), 1, 1);
  strokePolyline(ctx, points, mapper, {
    close: data.closed,
    strokeStyle: currentPalette.secondary,
    lineWidth: 1.05,
    alphaValue: currentPalette.dark ? 0.25 : 0.2,
  });
  strokePolyline(ctx, visible, mapper, {
    close: false,
    strokeStyle: alpha(currentPalette.primary, 0.36),
    lineWidth: 6.2,
    alphaValue: currentPalette.dark ? 0.34 : 0.19,
  });
  strokePolyline(ctx, visible, mapper, {
    close: false,
    strokeStyle: currentPalette.primary,
    lineWidth: 2.2,
    alphaValue: 0.98,
  });
  strokePolyline(ctx, visible, mapper, {
    close: false,
    strokeStyle: currentPalette.accent,
    lineWidth: 0.72,
    alphaValue: 0.68,
  });

  const pen = mapper(visible.at(-1));
  const glow = ctx.createRadialGradient(pen.x, pen.y, 0, pen.x, pen.y, 20);
  glow.addColorStop(0, alpha(currentPalette.accent, 0.76));
  glow.addColorStop(1, alpha(currentPalette.accent, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(pen.x, pen.y, 20, 0, TAU);
  ctx.fill();
  ctx.fillStyle = currentPalette.dark ? '#ffffff' : currentPalette.ink;
  ctx.beginPath();
  ctx.arc(pen.x, pen.y, 3.5, 0, TAU);
  ctx.fill();

  setBadgeText(`Harmonograph · ${data.subtitle} · ${data.symmetry}`);
  return data;
}

function render(now) {
  resizeCanvas();
  const size = viewSize;
  const currentPalette = palette();
  context.save();
  context.setTransform(viewDpr, 0, 0, viewDpr, 0, 0);
  context.clearRect(0, 0, size, size);
  paintPaper(context, size, currentPalette);

  try {
    if (state.mode === 'fourier') {
      renderFourier(context, size, currentPalette);
    } else if (state.mode === 'harmonograph') {
      renderHarmonograph(context, size, currentPalette);
    } else {
      renderChladni(context, size, currentPalette, now);
    }
  } catch (error) {
    console.error(error);
    context.fillStyle = alpha(currentPalette.accent, 0.9);
    context.font = '600 15px ui-sans-serif, system-ui';
    context.textAlign = 'center';
    context.fillText('Adjust the parameters to restore a non-degenerate curve.', size / 2, size / 2);
  }
  context.restore();
}

function animationFrame(now) {
  const delta = Math.min(0.06, Math.max(0, (now - lastFrameTime) / 1000));
  lastFrameTime = now;
  if (state.playing) {
    const speed = state.mode === 'fourier'
      ? state.fourier.speed
      : state.mode === 'harmonograph'
        ? state.harmonograph.speed
        : 0.09;
    phase = (phase + delta * speed) % 1;
  }
  render(now / 1000);
  window.requestAnimationFrame(animationFrame);
}

function formatMetric(value) {
  if (!Number.isFinite(value)) return String(value);
  if (value !== 0 && (Math.abs(value) < 0.0001 || Math.abs(value) >= 100000)) {
    return value.toExponential(3);
  }
  return Number(value.toPrecision(7)).toString();
}

function replaceMetrics(metrics) {
  metricsGrid.replaceChildren();
  for (const [label, value] of metrics) {
    const wrapper = document.createElement('div');
    wrapper.className = 'metric-card';
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    wrapper.append(term, detail);
    metricsGrid.append(wrapper);
  }
}

function currentMetrics() {
  if (state.mode === 'fourier') {
    const data = makeFourierData();
    return [
      ['Parseval time energy', formatMetric(data.energy.time)],
      ['Parseval frequency energy', formatMetric(data.energy.frequency)],
      ['Parseval Δ', data.energy.difference.toExponential(3)],
      ['Harmonic terms', `${data.epicycles.length} of ${data.allEpicycles.length}`],
      ['Max reconstruction error', data.reconstructionError.toExponential(3)],
      ['Source', data.sourceName],
      ['Samples', String(state.fourier.samples)],
    ];
  }
  if (state.mode === 'harmonograph') {
    const data = makeHarmonographData();
    const metrics = [
      ['Curve family', data.subtitle],
      ['Symmetry prediction', data.symmetry],
      ['Vector vertices', String(data.points.length)],
      ['Closure', data.closed ? 'mathematically closed' : 'exponentially damped'],
    ];
    if (state.harmonograph.variant === 'hypotrochoid') {
      const prediction = predictHypotrochoidSymmetry(state.harmonograph.R, state.harmonograph.r);
      metrics.push(['GCD reduction', `${state.harmonograph.R}:${state.harmonograph.r} → ${prediction.reducedR}:${prediction.reducedr}`]);
    } else if (state.harmonograph.variant === 'rose') {
      const prediction = predictRoseGeometry(state.harmonograph.p, state.harmonograph.q);
      metrics.push(['Closure angle', `${formatMetric(prediction.closureRadians)} rad`]);
    } else {
      metrics.push(['Interference ratio', `${state.harmonograph.frequencyX.toFixed(2)}:${state.harmonograph.frequencyY.toFixed(2)}`]);
    }
    return metrics;
  }
  const ratio = harmonicRatio(state.chladni.n, state.chladni.m);
  const frequencies = harmonicFrequencies(state.chladni.n, state.chladni.m, 110);
  const data = makeChladniPlate(state.chladni, palette());
  return [
    ['Mode integers', `n ${state.chladni.n} · m ${state.chladni.m}`],
    ['Reduced ratio', ratio.lowestTerms],
    ['Consonance', `${ratio.consonantTerms} · ${formatMetric(ratio.cents)}¢`],
    ['Chord tones', `${formatMetric(frequencies.root)} Hz · ${formatMetric(frequencies.consonant)} Hz`],
    ['Nodal segments', String(data.segmentCount)],
    ['Simulated particles', String(data.particleCount)],
  ];
}

function updateInterface() {
  const uiAccent = accessibleAccent(palette().primary);
  const uiAccentInk = contrastRatio('#06101f', uiAccent) >= 4.5 ? '#06101f' : '#f8fbff';
  document.documentElement.style.setProperty('--accent', uiAccent);
  document.documentElement.style.setProperty('--accent-strong', mixHex(uiAccent, '#ffffff', 0.24));
  document.documentElement.style.setProperty('--accent-ink', uiAccentInk);

  document.querySelectorAll('.mode-tab').forEach((button) => {
    const active = button.dataset.mode === state.mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('.palette-choice').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.palette === state.paletteId));
  });

  fourierStudio.hidden = state.mode !== 'fourier';
  playToggle.setAttribute('aria-pressed', String(state.playing));
  playToggle.innerHTML = state.playing
    ? '<span aria-hidden="true">❚❚</span> Pause motion'
    : '<span aria-hidden="true">▶</span> Resume motion';
  soundToggle.setAttribute('aria-pressed', String(Boolean(audioChain)));
  soundToggle.innerHTML = audioChain
    ? '<span aria-hidden="true">♪</span> Mute harmonic chord'
    : '<span aria-hidden="true">♪</span> Play harmonic chord';
  replaceMetrics(currentMetrics());
}

function sliderControl({ label, min, max, step, value, format = (item) => String(item), onInput }) {
  const wrapper = document.createElement('div');
  wrapper.className = 'slider-control';
  const header = document.createElement('header');
  const id = `control-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const labelElement = document.createElement('label');
  labelElement.htmlFor = id;
  labelElement.textContent = label;
  const output = document.createElement('output');
  output.className = 'slider-output';
  output.value = format(value);
  output.textContent = format(value);
  header.append(labelElement, output);
  const input = document.createElement('input');
  input.type = 'range';
  input.id = id;
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  input.addEventListener('input', () => {
    const nextValue = Number(input.value);
    output.value = format(nextValue);
    output.textContent = format(nextValue);
    onInput(nextValue);
    updateAudioFrequencies();
    updateInterface();
  });
  wrapper.append(header, input);
  return wrapper;
}

function selectControl({ label, value, options, onChange }) {
  const wrapper = document.createElement('div');
  wrapper.className = 'select-control';
  const header = document.createElement('header');
  const id = `control-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const labelElement = document.createElement('label');
  labelElement.htmlFor = id;
  labelElement.textContent = label;
  header.append(labelElement);
  const select = document.createElement('select');
  select.id = id;
  for (const option of options) {
    const element = document.createElement('option');
    element.value = option.value;
    element.textContent = option.label;
    select.append(element);
  }
  select.value = value;
  select.addEventListener('change', () => {
    onChange(select.value);
    buildControls();
    updateInterface();
  });
  wrapper.append(header, select);
  return wrapper;
}

function checkboxControl({ label, checked, onChange }) {
  const labelElement = document.createElement('label');
  labelElement.className = 'checkbox-control';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => {
    onChange(input.checked);
    updateInterface();
  });
  const text = document.createElement('span');
  text.textContent = label;
  labelElement.append(input, text);
  return labelElement;
}

function ensureDistinctChladniModes(changed) {
  const params = state.chladni;
  if (params.n !== params.m) return;
  if (changed === 'n') {
    params.m = params.n === 9 ? params.n - 1 : params.n + 1;
  } else {
    params.n = params.m === 9 ? params.m - 1 : params.m + 1;
  }
  buildControls();
}

function buildControls() {
  controlsHost.replaceChildren();
  if (state.mode === 'fourier') {
    controlsHost.append(
      selectControl({
        label: 'Built-in curve',
        value: state.fourier.curve,
        options: [
          { value: 'lissajous', label: 'Lissajous knot' },
          { value: 'heart', label: 'Heart curve' },
          { value: 'star', label: 'Fivefold star' },
          { value: 'ellipse', label: 'Ellipse' },
          { value: 'wave', label: 'Wave orbit' },
        ],
        onChange: (value) => {
          state.fourier.curve = value;
          state.fourier.source = 'builtin';
        },
      }),
      sliderControl({
        label: 'DFT samples',
        min: 64,
        max: 256,
        step: 8,
        value: state.fourier.samples,
        onInput: (value) => { state.fourier.samples = Math.round(value); },
      }),
      sliderControl({
        label: 'Harmonic terms',
        min: 2,
        max: 96,
        step: 1,
        value: state.fourier.harmonics,
        onInput: (value) => { state.fourier.harmonics = Math.round(value); },
      }),
      sliderControl({
        label: 'Orbit speed',
        min: 0.01,
        max: 0.22,
        step: 0.005,
        value: state.fourier.speed,
        format: (value) => `${Number(value).toFixed(3)}×`,
        onInput: (value) => { state.fourier.speed = value; },
      }),
      checkboxControl({
        label: 'Show rotating epicycle construction',
        checked: state.fourier.showCircles,
        onChange: (value) => { state.fourier.showCircles = value; },
      }),
    );
    return;
  }

  if (state.mode === 'harmonograph') {
    controlsHost.append(
      selectControl({
        label: 'Curve family',
        value: state.harmonograph.variant,
        options: [
          { value: 'hypotrochoid', label: 'Hypotrochoid spirograph' },
          { value: 'rose', label: 'Rational rose curve' },
          { value: 'pendulum', label: 'Damped pendulum interference' },
        ],
        onChange: (value) => { state.harmonograph.variant = value; },
      }),
      sliderControl({
        label: 'Drawing speed',
        min: 0.02,
        max: 0.28,
        step: 0.005,
        value: state.harmonograph.speed,
        format: (value) => `${Number(value).toFixed(3)}×`,
        onInput: (value) => { state.harmonograph.speed = value; },
      }),
    );

    if (state.harmonograph.variant === 'rose') {
      controlsHost.append(
        sliderControl({
          label: 'Rose numerator p',
          min: 1,
          max: 9,
          step: 1,
          value: state.harmonograph.p,
          onInput: (value) => { state.harmonograph.p = Math.round(value); },
        }),
        sliderControl({
          label: 'Rose denominator q',
          min: 1,
          max: 9,
          step: 1,
          value: state.harmonograph.q,
          onInput: (value) => { state.harmonograph.q = Math.round(value); },
        }),
        sliderControl({
          label: 'Vector detail',
          min: 420,
          max: 1600,
          step: 10,
          value: state.harmonograph.roseSamples,
          onInput: (value) => { state.harmonograph.roseSamples = Math.round(value); },
        }),
      );
    } else if (state.harmonograph.variant === 'pendulum') {
      controlsHost.append(
        sliderControl({
          label: 'X pendulum frequency',
          min: 1.2,
          max: 4.2,
          step: 0.01,
          value: state.harmonograph.frequencyX,
          format: (value) => Number(value).toFixed(2),
          onInput: (value) => { state.harmonograph.frequencyX = value; },
        }),
        sliderControl({
          label: 'Y pendulum frequency',
          min: 1.2,
          max: 4.2,
          step: 0.01,
          value: state.harmonograph.frequencyY,
          format: (value) => Number(value).toFixed(2),
          onInput: (value) => { state.harmonograph.frequencyY = value; },
        }),
        sliderControl({
          label: 'Exponential damping',
          min: 0.004,
          max: 0.06,
          step: 0.001,
          value: state.harmonograph.damping,
          format: (value) => Number(value).toFixed(3),
          onInput: (value) => { state.harmonograph.damping = value; },
        }),
        sliderControl({
          label: 'Time interval',
          min: 48,
          max: 140,
          step: 2,
          value: state.harmonograph.duration,
          format: (value) => `${Math.round(value)} s`,
          onInput: (value) => { state.harmonograph.duration = Math.round(value); },
        }),
        sliderControl({
          label: 'Vector detail',
          min: 700,
          max: 2600,
          step: 50,
          value: state.harmonograph.pendulumSamples,
          onInput: (value) => { state.harmonograph.pendulumSamples = Math.round(value); },
        }),
      );
    } else {
      controlsHost.append(
        sliderControl({
          label: 'Outer wheel R',
          min: 2,
          max: 12,
          step: 1,
          value: state.harmonograph.R,
          onInput: (value) => {
            state.harmonograph.R = Math.round(value);
            ensureHypotrochoidWheels('R');
          },
        }),
        sliderControl({
          label: 'Inner wheel r',
          min: 1,
          max: 11,
          step: 1,
          value: state.harmonograph.r,
          onInput: (value) => {
            state.harmonograph.r = Math.round(value);
            ensureHypotrochoidWheels('r');
          },
        }),
        sliderControl({
          label: 'Pen offset d',
          min: 0.8,
          max: 10,
          step: 0.1,
          value: state.harmonograph.d,
          format: (value) => Number(value).toFixed(1),
          onInput: (value) => { state.harmonograph.d = value; },
        }),
        sliderControl({
          label: 'Samples per turn',
          min: 80,
          max: 240,
          step: 4,
          value: state.harmonograph.detail,
          onInput: (value) => { state.harmonograph.detail = Math.round(value); },
        }),
      );
    }
    return;
  }

  controlsHost.append(
    sliderControl({
      label: 'Plate harmonic n',
      min: 1,
      max: 9,
      step: 1,
      value: state.chladni.n,
      onInput: (value) => {
        state.chladni.n = Math.round(value);
        ensureDistinctChladniModes('n');
      },
    }),
    sliderControl({
      label: 'Plate harmonic m',
      min: 1,
      max: 9,
      step: 1,
      value: state.chladni.m,
      onInput: (value) => {
        state.chladni.m = Math.round(value);
        ensureDistinctChladniModes('m');
      },
    }),
    sliderControl({
      label: 'Contour resolution',
      min: 72,
      max: 220,
      step: 4,
      value: state.chladni.resolution,
      onInput: (value) => { state.chladni.resolution = Math.round(value); },
    }),
    sliderControl({
      label: 'Cymatic particles',
      min: 200,
      max: 3000,
      step: 100,
      value: state.chladni.particles,
      onInput: (value) => { state.chladni.particles = Math.round(value); },
    }),
  );
}

function createPaletteButtons() {
  paletteGrid.replaceChildren();
  for (const item of PALETTES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'palette-choice';
    button.dataset.palette = item.id;
    button.setAttribute('aria-pressed', 'false');
    const swatch = document.createElement('span');
    swatch.className = 'palette-swatch';
    swatch.setAttribute('aria-hidden', 'true');
    for (const color of [item.background, item.primary, item.secondary, item.accent]) {
      const chip = document.createElement('span');
      chip.style.background = color;
      swatch.append(chip);
    }
    const label = document.createElement('span');
    label.className = 'palette-name';
    label.textContent = item.label;
    button.append(swatch, label);
    button.addEventListener('click', () => {
      state.paletteId = item.id;
      updateInterface();
    });
    paletteGrid.append(button);
  }
}

function updateAudioFrequencies() {
  if (!audioContext || !audioChain) return;
  const frequencies = harmonicFrequencies(state.chladni.n, state.chladni.m, 110);
  const tones = [frequencies.root, frequencies.consonant, frequencies.root * 2];
  const now = audioContext.currentTime;
  audioChain.oscillators.forEach((oscillator, index) => {
    oscillator.frequency.setTargetAtTime(tones[index], now, 0.045);
  });
}

async function startAudio() {
  if (!audioContext) {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      throw new Error('Web Audio is not available in this browser');
    }
    audioContext = new AudioContextConstructor();
  }
  await audioContext.resume();
  const frequencies = harmonicFrequencies(state.chladni.n, state.chladni.m, 110);
  const tones = [frequencies.root, frequencies.consonant, frequencies.root * 2];
  const gains = [0.045, 0.035, 0.018];
  const master = audioContext.createGain();
  master.gain.setValueAtTime(0.0001, audioContext.currentTime);
  master.gain.exponentialRampToValueAtTime(0.82, audioContext.currentTime + 0.32);
  master.connect(audioContext.destination);
  const oscillators = tones.map((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
    gain.gain.setValueAtTime(gains[index], audioContext.currentTime);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start();
    return oscillator;
  });
  audioChain = { master, oscillators };
}

function stopAudio() {
  if (!audioContext || !audioChain) return;
  const chain = audioChain;
  audioChain = null;
  const now = audioContext.currentTime;
  chain.master.gain.cancelScheduledValues(now);
  chain.master.gain.setValueAtTime(Math.max(0.0001, chain.master.gain.value), now);
  chain.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
  window.setTimeout(() => {
    chain.oscillators.forEach((oscillator) => oscillator.stop());
    chain.master.disconnect();
  }, 320);
}

function svgMapper(size = 1024, margin = 78) {
  const center = size / 2;
  const radius = size / 2 - margin;
  return (point) => ({ x: center + point.x * radius, y: center + point.y * radius });
}

function mapNormalized(points, size = 1024, margin = 78) {
  const mapper = svgMapper(size, margin);
  return points.map(mapper);
}

function mapSegments(segments, size = 1024, margin = 78) {
  const center = size / 2;
  const radius = size / 2 - margin;
  return segments.map((segment) => [
    center + segment[0] * radius,
    center + segment[1] * radius,
    center + segment[2] * radius,
    center + segment[3] * radius,
  ]);
}

function circlePoints(cx, cy, radius, samples = 72) {
  const points = [];
  for (let index = 0; index < samples; index += 1) {
    const angle = (index / samples) * TAU;
    points.push({ x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) });
  }
  return points;
}

function buildSvgLayers(size = 1024) {
  const currentPalette = palette();
  if (state.mode === 'fourier') {
    const data = makeFourierData();
    const construction = epicycleChain(data.epicycles.slice(0, Math.min(14, data.epicycles.length)), 0)
      .filter((circle) => circle.radius > 0.002)
      .map((circle) => mapNormalized(circlePoints(circle.x, circle.y, circle.radius, 72), size, 112));
    return [
      {
        name: 'epicycle construction',
        paths: construction,
        close: true,
        stroke: currentPalette.secondary,
        strokeWidth: 0.8,
        opacity: 0.48,
      },
      {
        name: 'fourier reconstruction',
        points: mapNormalized(data.curve, size, 112),
        close: true,
        stroke: currentPalette.primary,
        strokeWidth: 2.2,
        opacity: 1,
      },
    ];
  }
  if (state.mode === 'harmonograph') {
    const data = makeHarmonographData();
    return [
      {
        name: data.subtitle,
        points: mapNormalized(data.points, size, 82),
        close: data.closed,
        stroke: currentPalette.primary,
        strokeWidth: 1.65,
        opacity: 1,
      },
    ];
  }
  const data = makeChladniPlate(state.chladni, currentPalette);
  const boundary = [
    { x: -1, y: -1 },
    { x: 1, y: -1 },
    { x: 1, y: 1 },
    { x: -1, y: 1 },
  ];
  return [
    {
      name: 'plate boundary',
      points: mapNormalized(boundary, size, 74),
      close: true,
      stroke: currentPalette.ink,
      strokeWidth: 1.1,
      opacity: 0.58,
    },
    {
      name: 'exact chladni nodal lines',
      segments: mapSegments(data.segments, size, 74),
      stroke: currentPalette.primary,
      strokeWidth: 1.35,
      opacity: 1,
    },
  ];
}

function exportMetadata() {
  return {
    project: 'ChromaSynth',
    event: 'InnovArt 2027 Art and Technology Hack Day',
    mode: state.mode,
    deterministic: true,
    palette: palette().label,
    parameters: JSON.parse(JSON.stringify({
      chladni: state.chladni,
      fourier: { ...state.fourier, source: state.fourier.source },
      harmonograph: state.harmonograph,
    })),
  };
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadText(filename, text, type) {
  downloadBlob(filename, new Blob([text], { type }));
}

function exportSvg() {
  const size = 1024;
  const svg = exportSvgArtwork({
    width: size,
    height: size,
    title: `ChromaSynth ${state.mode} artwork`,
    description: 'Deterministic plotter-ready vector artwork generated by exact cymatic, Fourier, or harmonograph mathematics.',
    background: palette().background,
    metadata: exportMetadata(),
    layers: buildSvgLayers(size),
  });
  downloadText(`chromasynth-${state.mode}.svg`, svg, 'image/svg+xml;charset=utf-8');
}

function exportPng() {
  canvas.toBlob((blob) => {
    if (blob) {
      downloadBlob(`chromasynth-${state.mode}.png`, blob);
    }
  }, 'image/png');
}

function exportJson() {
  const payload = {
    application: 'ChromaSynth',
    event: 'InnovArt 2027',
    mode: state.mode,
    palette: palette().id,
    parameters: exportMetadata().parameters,
    readouts: Object.fromEntries(currentMetrics()),
    customDrawing: state.userDrawing,
  };
  downloadText(`chromasynth-${state.mode}.json`, `${stableStringify(payload, 2)}\n`, 'application/json;charset=utf-8');
}

function drawPadPoint(event) {
  const rectangle = drawPad.getBoundingClientRect();
  const x = ((event.clientX - rectangle.left) / rectangle.width) * drawPad.width;
  const y = ((event.clientY - rectangle.top) / rectangle.height) * drawPad.height;
  return {
    canvasX: x,
    canvasY: y,
    x: (x / drawPad.width) * 2 - 1,
    y: (y / drawPad.height) * 2 - 1,
  };
}

function redrawGesture(points, close = false) {
  drawContext.clearRect(0, 0, drawPad.width, drawPad.height);
  if (!points || points.length === 0) return;
  drawContext.lineCap = 'round';
  drawContext.lineJoin = 'round';
  drawContext.strokeStyle = '#5eead4';
  drawContext.lineWidth = 5;
  drawContext.shadowColor = 'rgba(94, 234, 212, 0.5)';
  drawContext.shadowBlur = 12;
  drawContext.beginPath();
  drawContext.moveTo(((points[0].x + 1) / 2) * drawPad.width, ((points[0].y + 1) / 2) * drawPad.height);
  for (let index = 1; index < points.length; index += 1) {
    drawContext.lineTo(((points[index].x + 1) / 2) * drawPad.width, ((points[index].y + 1) / 2) * drawPad.height);
  }
  if (close) drawContext.closePath();
  drawContext.stroke();
}

function finishGesture() {
  if (!activeGesture) return;
  const points = activeGesture.map(({ x, y }) => ({ x, y }));
  activeGesture = null;
  if (points.length < 8) {
    drawingStatus.textContent = 'Gesture too short — draw a longer loop';
    redrawGesture(state.userDrawing, true);
    return;
  }
  state.userDrawing = points;
  state.fourier.source = 'drawing';
  state.drawingVersion += 1;
  drawingStatus.textContent = `Custom gesture active · ${points.length} captured points`;
  redrawGesture(points, true);
  buildControls();
  updateInterface();
}

drawPad.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  drawPad.setPointerCapture(event.pointerId);
  const point = drawPadPoint(event);
  activeGesture = [point];
  redrawGesture(activeGesture, false);
});

drawPad.addEventListener('pointermove', (event) => {
  if (!activeGesture) return;
  event.preventDefault();
  const point = drawPadPoint(event);
  const previous = activeGesture.at(-1);
  if (Math.hypot(point.canvasX - previous.canvasX, point.canvasY - previous.canvasY) >= 2.4) {
    activeGesture.push(point);
    redrawGesture(activeGesture, false);
  }
});

drawPad.addEventListener('pointerup', finishGesture);
drawPad.addEventListener('pointercancel', finishGesture);

clearDrawingButton.addEventListener('click', () => {
  state.userDrawing = null;
  state.fourier.source = 'builtin';
  state.drawingVersion += 1;
  drawingStatus.textContent = 'No custom drawing yet';
  redrawGesture(null);
  buildControls();
  updateInterface();
});

useBuiltinButton.addEventListener('click', () => {
  state.fourier.source = 'builtin';
  drawingStatus.textContent = state.userDrawing ? 'Custom gesture saved but inactive' : 'Using a built-in curve';
  updateInterface();
});

document.querySelectorAll('.mode-tab').forEach((button) => {
  button.addEventListener('click', () => {
    state.mode = button.dataset.mode;
    buildControls();
    updateInterface();
  });
});

playToggle.addEventListener('click', () => {
  state.playing = !state.playing;
  updateInterface();
});

soundToggle.addEventListener('click', async () => {
  try {
    if (audioChain) {
      stopAudio();
    } else {
      await startAudio();
    }
  } catch (error) {
    console.error(error);
  }
  updateInterface();
});

exportSvgButton.addEventListener('click', exportSvg);
exportPngButton.addEventListener('click', exportPng);
exportJsonButton.addEventListener('click', exportJson);

resetButton.addEventListener('click', () => {
  const defaults = defaultParameters();
  state.chladni = { ...defaults.chladni };
  state.fourier = { ...defaults.fourier };
  state.harmonograph = { ...defaults.harmonograph };
  state.drawingVersion += 1;
  drawingStatus.textContent = state.userDrawing ? 'Custom drawing saved but inactive' : 'No custom drawing yet';
  buildControls();
  updateInterface();
});

const resizeObserver = new ResizeObserver(resizeCanvas);
resizeObserver.observe(canvas);
window.addEventListener('resize', resizeCanvas);

if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      console.info('Offline cache registration skipped:', error.message);
    });
  });
}

createPaletteButtons();
buildControls();
updateInterface();
resizeCanvas();
redrawGesture(null);
window.requestAnimationFrame((now) => {
  lastFrameTime = now;
  animationFrame(now);
});
