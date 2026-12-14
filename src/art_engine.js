export const TAU = Math.PI * 2;

const DEFAULT_PRECISION = 3;

function assertFiniteNumber(value, name) {
  if (!Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
}

function assertPositiveInteger(value, name) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new TypeError(`${name} must be a positive integer`);
  }
}

function assertPositiveNumber(value, name) {
  assertFiniteNumber(value, name);
  if (value <= 0) {
    throw new TypeError(`${name} must be greater than zero`);
  }
}

function assertPoint(point, name = 'point') {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    throw new TypeError(`${name} must contain finite x and y coordinates`);
  }
}

function assertPoints(points, minimum = 2) {
  if (!Array.isArray(points) || points.length < minimum) {
    throw new TypeError(`points must be an array with at least ${minimum} entries`);
  }
  points.forEach((point, index) => assertPoint(point, `points[${index}]`));
}

function validateChladniModes(n, m) {
  assertPositiveInteger(n, 'n');
  assertPositiveInteger(m, 'm');
  if (n === m) {
    throw new RangeError('n and m must differ; equal modes produce the trivial zero field');
  }
}

export function gcd(a, b) {
  if (!Number.isInteger(a) || !Number.isInteger(b)) {
    throw new TypeError('gcd inputs must be integers');
  }
  if (a === 0 && b === 0) {
    throw new RangeError('gcd(0, 0) is undefined');
  }
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const remainder = x % y;
    x = y;
    y = remainder;
  }
  return x;
}

export function lcm(a, b) {
  assertPositiveInteger(a, 'a');
  assertPositiveInteger(b, 'b');
  return (a / gcd(a, b)) * b;
}

export function reduceRatio(numerator, denominator) {
  assertPositiveInteger(numerator, 'numerator');
  assertPositiveInteger(denominator, 'denominator');
  const divisor = gcd(numerator, denominator);
  return {
    numerator: numerator / divisor,
    denominator: denominator / divisor,
    divisor,
  };
}

export function clamp(value, minimum, maximum) {
  assertFiniteNumber(value, 'value');
  assertFiniteNumber(minimum, 'minimum');
  assertFiniteNumber(maximum, 'maximum');
  if (minimum > maximum) {
    throw new RangeError('minimum must not exceed maximum');
  }
  return Math.min(maximum, Math.max(minimum, value));
}

export function mulberry32(seed) {
  assertPositiveInteger(seed, 'seed');
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function chladniValue(x, y, n, m) {
  assertFiniteNumber(x, 'x');
  assertFiniteNumber(y, 'y');
  validateChladniModes(n, m);
  return (
    Math.cos(n * Math.PI * x) * Math.cos(m * Math.PI * y) -
    Math.cos(m * Math.PI * x) * Math.cos(n * Math.PI * y)
  );
}

export function chladniGradient(x, y, n, m) {
  assertFiniteNumber(x, 'x');
  assertFiniteNumber(y, 'y');
  validateChladniModes(n, m);
  return {
    x:
      -n * Math.PI * Math.sin(n * Math.PI * x) * Math.cos(m * Math.PI * y) +
      m * Math.PI * Math.sin(m * Math.PI * x) * Math.cos(n * Math.PI * y),
    y:
      -m * Math.PI * Math.cos(n * Math.PI * x) * Math.sin(m * Math.PI * y) +
      n * Math.PI * Math.cos(m * Math.PI * x) * Math.sin(n * Math.PI * y),
  };
}

export function harmonicRatio(n, m) {
  const reduced = reduceRatio(n, m);
  const low = Math.min(reduced.numerator, reduced.denominator);
  const high = Math.max(reduced.numerator, reduced.denominator);
  return {
    numerator: reduced.numerator,
    denominator: reduced.denominator,
    lowestTerms: `${reduced.numerator}:${reduced.denominator}`,
    consonantTerms: `${high}:${low}`,
    ratio: high / low,
    cents: 1200 * Math.log2(high / low),
    divisor: reduced.divisor,
  };
}

export function harmonicFrequencies(n, m, baseFrequency = 110) {
  assertPositiveNumber(baseFrequency, 'baseFrequency');
  const ratio = harmonicRatio(n, m);
  const low = Math.min(ratio.numerator, ratio.denominator);
  const high = Math.max(ratio.numerator, ratio.denominator);
  const root = baseFrequency;
  const consonant = baseFrequency * (high / low);
  return {
    root,
    consonant,
    frequencies: [root, consonant],
    ratio: high / low,
    cents: ratio.cents,
    lowestTerms: `${high}:${low}`,
  };
}

function contourCrossing(x1, y1, value1, x2, y2, value2) {
  if (value1 === 0 && value2 === 0) {
    return null;
  }
  const opposite = (value1 < 0 && value2 > 0) || (value1 > 0 && value2 < 0);
  const touches = value1 === 0 || value2 === 0;
  if (!opposite && !touches) {
    return null;
  }
  const denominator = value1 - value2;
  if (denominator === 0) {
    return null;
  }
  const t = clamp(value1 / denominator, 0, 1);
  return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
}

function centeredUnit(point) {
  return [point[0] * 2 - 1, point[1] * 2 - 1];
}

export function generateChladniSegments({ n = 3, m = 2, resolution = 144 } = {}) {
  validateChladniModes(n, m);
  assertPositiveInteger(resolution, 'resolution');
  if (resolution < 8 || resolution > 512) {
    throw new RangeError('resolution must be between 8 and 512');
  }

  const width = resolution + 1;
  const values = new Float64Array(width * width);
  for (let row = 0; row <= resolution; row += 1) {
    const y = row / resolution;
    for (let column = 0; column <= resolution; column += 1) {
      const x = column / resolution;
      values[row * width + column] = chladniValue(x, y, n, m);
    }
  }

  const at = (column, row) => values[row * width + column];
  const segments = [];

  for (let row = 0; row < resolution; row += 1) {
    const y0 = row / resolution;
    const y1 = (row + 1) / resolution;
    for (let column = 0; column < resolution; column += 1) {
      const x0 = column / resolution;
      const x1 = (column + 1) / resolution;
      const v00 = at(column, row);
      const v10 = at(column + 1, row);
      const v11 = at(column + 1, row + 1);
      const v01 = at(column, row + 1);
      const crossings = [
        contourCrossing(x0, y0, v00, x1, y0, v10),
        contourCrossing(x1, y0, v10, x1, y1, v11),
        contourCrossing(x1, y1, v11, x0, y1, v01),
        contourCrossing(x0, y1, v01, x0, y0, v00),
      ].filter(Boolean);

      const pushSegment = (first, second) => {
        const a = centeredUnit(first);
        const b = centeredUnit(second);
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length > 1e-12) {
          segments.push([a[0], a[1], b[0], b[1]]);
        }
      };

      if (crossings.length === 2) {
        pushSegment(crossings[0], crossings[1]);
      } else if (crossings.length === 4) {
        const centerValue = chladniValue((x0 + x1) / 2, (y0 + y1) / 2, n, m);
        if (centerValue >= 0) {
          pushSegment(crossings[0], crossings[3]);
          pushSegment(crossings[1], crossings[2]);
        } else {
          pushSegment(crossings[0], crossings[1]);
          pushSegment(crossings[2], crossings[3]);
        }
      }
    }
  }

  return segments;
}

function chladniValueAndGradient(x, y, n, m) {
  validateChladniModes(n, m);
  const npx = n * Math.PI * x;
  const mpx = m * Math.PI * x;
  const npy = n * Math.PI * y;
  const mpy = m * Math.PI * y;
  const cosNX = Math.cos(npx);
  const sinNX = Math.sin(npx);
  const cosMX = Math.cos(mpx);
  const sinMX = Math.sin(mpx);
  const cosNY = Math.cos(npy);
  const sinNY = Math.sin(npy);
  const cosMY = Math.cos(mpy);
  const sinMY = Math.sin(mpy);
  return {
    value: cosNX * cosMY - cosMX * cosNY,
    x: -n * Math.PI * sinNX * cosMY + m * Math.PI * sinMX * cosNY,
    y: -m * Math.PI * cosNX * sinMY + n * Math.PI * cosMX * sinNY,
  };
}

export function simulateChladniParticles({
  n = 3,
  m = 2,
  count = 1800,
  iterations = 42,
  seed = 20270102,
} = {}) {
  validateChladniModes(n, m);
  assertPositiveInteger(count, 'count');
  assertPositiveInteger(iterations, 'iterations');
  if (count > 10000) {
    throw new RangeError('count must not exceed 10000');
  }
  const random = mulberry32(seed);
  const particles = [];
  for (let index = 0; index < count; index += 1) {
    let x = 0.001 + random() * 0.998;
    let y = 0.001 + random() * 0.998;
    for (let iteration = 0; iteration < iterations; iteration += 1) {
      const field = chladniValueAndGradient(x, y, n, m);
      const gx = 2 * field.value * field.x;
      const gy = 2 * field.value * field.y;
      const magnitude = Math.hypot(gx, gy);
      if (magnitude < 1e-11) {
        break;
      }
      const step = 0.006 + 0.032 * (1 - iteration / iterations);
      x = clamp(x - (gx / magnitude) * step, 0.001, 0.999);
      y = clamp(y - (gy / magnitude) * step, 0.001, 0.999);
    }
    particles.push({ x: x * 2 - 1, y: y * 2 - 1, residual: Math.abs(chladniValue(x, y, n, m)) });
  }
  return particles;
}

export function centroid(points) {
  assertPoints(points, 1);
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point.x;
    y += point.y;
  }
  return { x: x / points.length, y: y / points.length };
}

export function translatePoints(points, dx = 0, dy = 0) {
  assertPoints(points, 1);
  assertFiniteNumber(dx, 'dx');
  assertFiniteNumber(dy, 'dy');
  return points.map((point) => ({ x: point.x + dx, y: point.y + dy }));
}

export function centerPoints(points) {
  const center = centroid(points);
  return translatePoints(points, -center.x, -center.y);
}

export function scalePoints(points, scale = 1) {
  assertPoints(points, 1);
  assertPositiveNumber(scale, 'scale');
  return points.map((point) => ({ x: point.x * scale, y: point.y * scale }));
}

export function normalizePoints(points, radius = 1) {
  assertPositiveNumber(radius, 'radius');
  const centered = centerPoints(points);
  const maximum = centered.reduce((largest, point) => Math.max(largest, Math.hypot(point.x, point.y)), 0);
  if (maximum === 0) {
    throw new RangeError('cannot normalize a zero-radius point set');
  }
  return scalePoints(centered, radius / maximum);
}

export function resampleClosedPath(points, count = 256) {
  assertPoints(points, 2);
  assertPositiveInteger(count, 'count');
  if (count < 8 || count > 2048) {
    throw new RangeError('count must be between 8 and 2048');
  }

  const lengths = [];
  const cumulative = [0];
  let totalLength = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const length = Math.hypot(next.x - current.x, next.y - current.y);
    lengths.push(length);
    totalLength += length;
    cumulative.push(totalLength);
  }
  if (totalLength === 0) {
    throw new RangeError('closed path has zero length');
  }

  const result = [];
  let edgeIndex = 0;
  for (let sample = 0; sample < count; sample += 1) {
    const target = (sample / count) * totalLength;
    while (edgeIndex < lengths.length - 1 && target > cumulative[edgeIndex + 1]) {
      edgeIndex += 1;
    }
    const start = points[edgeIndex];
    const end = points[(edgeIndex + 1) % points.length];
    const edgeLength = lengths[edgeIndex];
    const local = edgeLength === 0 ? 0 : (target - cumulative[edgeIndex]) / edgeLength;
    result.push({
      x: start.x + (end.x - start.x) * clamp(local, 0, 1),
      y: start.y + (end.y - start.y) * clamp(local, 0, 1),
    });
  }
  return result;
}

export function dft(points) {
  assertPoints(points, 2);
  const length = points.length;
  const coefficients = [];
  for (let k = 0; k < length; k += 1) {
    let re = 0;
    let im = 0;
    for (let index = 0; index < length; index += 1) {
      const angle = (-TAU * k * index) / length;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const x = points[index].x;
      const y = points[index].y;
      re += x * cosine - y * sine;
      im += x * sine + y * cosine;
    }
    coefficients.push({ re: re / length, im: im / length });
  }
  return coefficients;
}

export function idft(coefficients) {
  if (!Array.isArray(coefficients) || coefficients.length < 2) {
    throw new TypeError('coefficients must be an array with at least two entries');
  }
  coefficients.forEach((coefficient, index) => {
    if (!coefficient || !Number.isFinite(coefficient.re) || !Number.isFinite(coefficient.im)) {
      throw new TypeError(`coefficients[${index}] must contain finite re and im values`);
    }
  });
  const length = coefficients.length;
  const points = [];
  for (let index = 0; index < length; index += 1) {
    let x = 0;
    let y = 0;
    for (let k = 0; k < length; k += 1) {
      const angle = (TAU * k * index) / length;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const coefficient = coefficients[k];
      x += coefficient.re * cosine - coefficient.im * sine;
      y += coefficient.re * sine + coefficient.im * cosine;
    }
    points.push({ x, y });
  }
  return points;
}

export function frequencyForIndex(index, length) {
  if (!Number.isInteger(index) || index < 0 || index >= length) {
    throw new RangeError('index must be an integer in the coefficient array');
  }
  return index <= Math.floor(length / 2) ? index : index - length;
}

function compareEpicycles(a, b) {
  if (a.frequency === 0 && b.frequency !== 0) return -1;
  if (b.frequency === 0 && a.frequency !== 0) return 1;
  return (
    b.amplitude - a.amplitude ||
    Math.abs(a.frequency) - Math.abs(b.frequency) ||
    a.frequency - b.frequency
  );
}

export function fourierEpicycles(points, coefficients = dft(points)) {
  assertPoints(points, 2);
  if (!Array.isArray(coefficients) || coefficients.length !== points.length) {
    throw new TypeError('coefficients must have the same length as points');
  }
  const length = coefficients.length;
  return coefficients
    .map((coefficient, index) => {
      const frequency = frequencyForIndex(index, length);
      return {
        re: coefficient.re,
        im: coefficient.im,
        coefficientIndex: index,
        frequency,
        amplitude: Math.hypot(coefficient.re, coefficient.im),
        phase: Math.atan2(coefficient.im, coefficient.re),
      };
    })
    .sort(compareEpicycles);
}

export function truncateEpicycles(epicycles, count) {
  if (!Array.isArray(epicycles) || epicycles.length === 0) {
    throw new TypeError('epicycles must be a non-empty array');
  }
  assertPositiveInteger(count, 'count');
  return epicycles.slice(0, Math.min(count, epicycles.length));
}

export function evaluateFourier(epicycles, t) {
  if (!Array.isArray(epicycles) || epicycles.length === 0) {
    throw new TypeError('epicycles must be a non-empty array');
  }
  assertFiniteNumber(t, 't');
  let x = 0;
  let y = 0;
  for (const epicycle of epicycles) {
    const angle = TAU * epicycle.frequency * t;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    x += epicycle.re * cosine - epicycle.im * sine;
    y += epicycle.re * sine + epicycle.im * cosine;
  }
  return { x, y };
}

export function epicycleChain(epicycles, t) {
  if (!Array.isArray(epicycles) || epicycles.length === 0) {
    throw new TypeError('epicycles must be a non-empty array');
  }
  assertFiniteNumber(t, 't');
  const chain = [];
  let x = 0;
  let y = 0;
  for (const epicycle of epicycles) {
    const angle = TAU * epicycle.frequency * t;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const endX = x + epicycle.re * cosine - epicycle.im * sine;
    const endY = y + epicycle.re * sine + epicycle.im * cosine;
    chain.push({
      x,
      y,
      endX,
      endY,
      radius: epicycle.amplitude,
      angle: TAU * epicycle.frequency * t + epicycle.phase,
      frequency: epicycle.frequency,
    });
    x = endX;
    y = endY;
  }
  return chain;
}

export function fourierReconstructionError(points, epicycles) {
  assertPoints(points, 2);
  let maximum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const reconstructed = evaluateFourier(epicycles, index / points.length);
    maximum = Math.max(maximum, Math.hypot(reconstructed.x - points[index].x, reconstructed.y - points[index].y));
  }
  return maximum;
}

export function parsevalEnergy(points, coefficients = dft(points)) {
  assertPoints(points, 2);
  if (!Array.isArray(coefficients) || coefficients.length !== points.length) {
    throw new TypeError('coefficients must have the same length as points');
  }
  let timeEnergy = 0;
  for (const point of points) {
    timeEnergy += point.x * point.x + point.y * point.y;
  }
  timeEnergy /= points.length;

  let frequencyEnergy = 0;
  for (const coefficient of coefficients) {
    frequencyEnergy += coefficient.re * coefficient.re + coefficient.im * coefficient.im;
  }
  return {
    time: timeEnergy,
    frequency: frequencyEnergy,
    difference: Math.abs(timeEnergy - frequencyEnergy),
  };
}

export function getBuiltinCurve(name = 'lissajous', samples = 256) {
  assertPositiveInteger(samples, 'samples');
  if (samples < 16 || samples > 1024) {
    throw new RangeError('samples must be between 16 and 1024');
  }
  const points = [];
  for (let index = 0; index < samples; index += 1) {
    const t = (index / samples) * TAU;
    let x;
    let y;
    if (name === 'heart') {
      x = 16 * Math.sin(t) ** 3;
      y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      x /= 18;
      y /= 18;
    } else if (name === 'star') {
      const radius = 1 + 0.42 * Math.cos(5 * t);
      x = radius * Math.cos(t);
      y = radius * Math.sin(t);
    } else if (name === 'ellipse') {
      x = 1.25 * Math.cos(t);
      y = 0.72 * Math.sin(t);
    } else if (name === 'wave') {
      x = 1.35 * Math.cos(t) + 0.34 * Math.cos(3 * t);
      y = 0.92 * Math.sin(t) + 0.28 * Math.sin(2 * t);
    } else if (name === 'lissajous') {
      x = Math.sin(3 * t + Math.PI / 2);
      y = Math.sin(4 * t);
    } else {
      throw new RangeError(`unknown built-in curve: ${name}`);
    }
    points.push({ x, y });
  }
  return normalizePoints(points, 1);
}

export function hypotrochoidPoint(t, R, r, d) {
  assertFiniteNumber(t, 't');
  assertPositiveNumber(R, 'R');
  assertPositiveNumber(r, 'r');
  assertPositiveNumber(d, 'd');
  const ratio = (R - r) / r;
  return {
    x: (R - r) * Math.cos(t) + d * Math.cos(ratio * t),
    y: (R - r) * Math.sin(t) - d * Math.sin(ratio * t),
  };
}

export function predictHypotrochoidSymmetry(R, r) {
  assertPositiveInteger(R, 'R');
  assertPositiveInteger(r, 'r');
  const divisor = gcd(R, r);
  return {
    gcd: divisor,
    reducedR: R / divisor,
    reducedr: r / divisor,
    symmetryOrder: R / divisor,
    closureTurns: r / divisor,
    closureRadians: TAU * (r / divisor),
  };
}

export function sampleParametric(fn, count, start, end, { includeEnd = false } = {}) {
  if (typeof fn !== 'function') {
    throw new TypeError('fn must be a function');
  }
  assertPositiveInteger(count, 'count');
  assertFiniteNumber(start, 'start');
  assertFiniteNumber(end, 'end');
  if (end <= start) {
    throw new RangeError('end must be greater than start');
  }
  const divisor = includeEnd ? count - 1 : count;
  if (divisor <= 0) {
    throw new RangeError('count is too small for includeEnd');
  }
  const points = [];
  for (let index = 0; index < count; index += 1) {
    const t = start + ((end - start) * index) / divisor;
    const point = fn(t);
    assertPoint(point, `fn(${t})`);
    points.push(point);
  }
  return points;
}

export function generateHypotrochoidPath({
  R = 8,
  r = 5,
  d = 5,
  samplesPerTurn = 180,
  includeEnd = false,
} = {}) {
  const prediction = predictHypotrochoidSymmetry(R, r);
  assertPositiveInteger(samplesPerTurn, 'samplesPerTurn');
  if (samplesPerTurn < 16 || samplesPerTurn > 2048) {
    throw new RangeError('samplesPerTurn must be between 16 and 2048');
  }
  const count = prediction.closureTurns * samplesPerTurn + (includeEnd ? 1 : 0);
  return sampleParametric(
    (t) => hypotrochoidPoint(t, R, r, d),
    count,
    0,
    prediction.closureRadians,
    { includeEnd },
  );
}

export function rosePoint(theta, p, q = 1, amplitude = 1, phase = 0) {
  assertFiniteNumber(theta, 'theta');
  assertPositiveInteger(p, 'p');
  assertPositiveInteger(q, 'q');
  assertPositiveNumber(amplitude, 'amplitude');
  assertFiniteNumber(phase, 'phase');
  const radius = amplitude * Math.cos((p / q) * theta + phase);
  return {
    x: radius * Math.cos(theta),
    y: radius * Math.sin(theta),
  };
}

export function predictRoseGeometry(p, q = 1) {
  assertPositiveInteger(p, 'p');
  assertPositiveInteger(q, 'q');
  const reduced = reduceRatio(p, q);
  const bothOdd = reduced.numerator % 2 === 1 && reduced.denominator % 2 === 1;
  return {
    gcd: reduced.divisor,
    numerator: reduced.numerator,
    denominator: reduced.denominator,
    petals: bothOdd ? reduced.numerator : reduced.numerator * 2,
    closureRadians: bothOdd ? Math.PI * reduced.denominator : TAU * reduced.denominator,
    rotationalSymmetry: bothOdd ? reduced.numerator : reduced.numerator * 2,
    retraces: bothOdd,
  };
}

export function generateRosePath({ p = 5, q = 1, amplitude = 1, samples = 900, includeEnd = false } = {}) {
  const prediction = predictRoseGeometry(p, q);
  assertPositiveInteger(samples, 'samples');
  if (samples < 32 || samples > 4096) {
    throw new RangeError('samples must be between 32 and 4096');
  }
  return sampleParametric(
    (theta) => rosePoint(theta, p, q, amplitude),
    samples,
    0,
    prediction.closureRadians,
    { includeEnd },
  );
}

export function dampedHarmonographPoint(t, {
  ax1 = 1,
  ax2 = 0.48,
  ay1 = 0.92,
  ay2 = 0.42,
  fx1 = 2,
  fx2 = 3.01,
  fy1 = 3,
  fy2 = 2.02,
  px1 = 0,
  px2 = Math.PI / 2,
  py1 = Math.PI / 2,
  py2 = 0,
  dx1 = 0.018,
  dx2 = 0.026,
  dy1 = 0.021,
  dy2 = 0.029,
} = {}) {
  assertFiniteNumber(t, 't');
  const values = { ax1, ax2, ay1, ay2, fx1, fx2, fy1, fy2, px1, px2, py1, py2, dx1, dx2, dy1, dy2 };
  for (const [name, value] of Object.entries(values)) {
    assertFiniteNumber(value, name);
  }
  return {
    x:
      ax1 * Math.sin(fx1 * t + px1) * Math.exp(-dx1 * t) +
      ax2 * Math.sin(fx2 * t + px2) * Math.exp(-dx2 * t),
    y:
      ay1 * Math.sin(fy1 * t + py1) * Math.exp(-dy1 * t) +
      ay2 * Math.sin(fy2 * t + py2) * Math.exp(-dy2 * t),
  };
}

export function generateDampedHarmonographPath({ samples = 1800, duration = 96, parameters = {} } = {}) {
  assertPositiveInteger(samples, 'samples');
  assertPositiveNumber(duration, 'duration');
  if (samples < 32 || samples > 10000) {
    throw new RangeError('samples must be between 32 and 10000');
  }
  return sampleParametric((t) => dampedHarmonographPoint(t, parameters), samples, 0, duration);
}

export function formatNumber(value, precision = DEFAULT_PRECISION) {
  assertFiniteNumber(value, 'value');
  assertPositiveInteger(precision, 'precision');
  const fixed = value.toFixed(precision);
  const trimmed = fixed.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return trimmed === '-0' ? '0' : trimmed;
}

export function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function pointsToPathData(points, { close = false, precision = DEFAULT_PRECISION } = {}) {
  assertPoints(points, 2);
  const first = points[0];
  const commands = [`M ${formatNumber(first.x, precision)} ${formatNumber(first.y, precision)}`];
  for (let index = 1; index < points.length; index += 1) {
    commands.push(`L ${formatNumber(points[index].x, precision)} ${formatNumber(points[index].y, precision)}`);
  }
  if (close) {
    commands.push('Z');
  }
  return commands.join(' ');
}

export function segmentsToPathData(segments, { precision = DEFAULT_PRECISION } = {}) {
  if (!Array.isArray(segments) || segments.length === 0) {
    throw new TypeError('segments must be a non-empty array');
  }
  const commands = [];
  segments.forEach((segment, index) => {
    if (!Array.isArray(segment) || segment.length !== 4 || !segment.every(Number.isFinite)) {
      throw new TypeError(`segments[${index}] must be [x1, y1, x2, y2]`);
    }
    commands.push(
      `M ${formatNumber(segment[0], precision)} ${formatNumber(segment[1], precision)}`,
      `L ${formatNumber(segment[2], precision)} ${formatNumber(segment[3], precision)}`,
    );
  });
  return commands.join(' ');
}

function sortKeys(value) {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys(value[key])]),
    );
  }
  return value;
}

export function stableStringify(value, space = 2) {
  return JSON.stringify(sortKeys(value), null, space);
}

function slugify(value) {
  const slug = String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return slug || 'layer';
}

export function exportSvgArtwork({
  width = 1024,
  height = 1024,
  title = 'ChromaSynth artwork',
  description = 'Algorithmic sound-to-geometry artwork',
  background = null,
  metadata = {},
  layers = [],
  precision = DEFAULT_PRECISION,
} = {}) {
  assertPositiveNumber(width, 'width');
  assertPositiveNumber(height, 'height');
  assertPositiveInteger(precision, 'precision');
  if (!Array.isArray(layers) || layers.length === 0) {
    throw new TypeError('layers must be a non-empty array');
  }

  const renderedLayers = [];
  let geometryCount = 0;
  layers.forEach((layer, layerIndex) => {
    if (!layer || typeof layer !== 'object') {
      throw new TypeError(`layers[${layerIndex}] must be an object`);
    }
    const pathData = [];
    if (Array.isArray(layer.points) && layer.points.length >= 2) {
      pathData.push(pointsToPathData(layer.points, { close: Boolean(layer.close), precision }));
      geometryCount += 1;
    }
    if (Array.isArray(layer.paths)) {
      layer.paths.forEach((path) => {
        if (Array.isArray(path) && path.length >= 2) {
          pathData.push(pointsToPathData(path, { close: Boolean(layer.close), precision }));
          geometryCount += 1;
        }
      });
    }
    if (Array.isArray(layer.segments) && layer.segments.length > 0) {
      pathData.push(segmentsToPathData(layer.segments, { precision }));
      geometryCount += layer.segments.length;
    }
    if (pathData.length === 0) {
      return;
    }
    const stroke = layer.stroke ?? '#111111';
    const strokeWidth = layer.strokeWidth ?? 1;
    assertPositiveNumber(strokeWidth, 'strokeWidth');
    const opacity = layer.opacity ?? 1;
    assertFiniteNumber(opacity, 'opacity');
    renderedLayers.push(
      `  <g id="${escapeXml(slugify(layer.name ?? `layer-${layerIndex + 1}`))}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${formatNumber(strokeWidth, precision)}" stroke-linecap="round" stroke-linejoin="round" opacity="${formatNumber(clamp(opacity, 0, 1), precision)}">\n` +
        `    <path d="${escapeXml(pathData.join(' '))}"/>\n` +
        '  </g>',
    );
  });

  if (geometryCount === 0 || renderedLayers.length === 0) {
    throw new RangeError('SVG export requires at least one path or segment');
  }

  const documentMetadata = stableStringify({
    generator: 'ChromaSynth algorithmic art engine',
    geometryCount,
    ...metadata,
  }, 0);
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${formatNumber(width, precision)}" height="${formatNumber(height, precision)}" viewBox="0 0 ${formatNumber(width, precision)} ${formatNumber(height, precision)}" role="img" aria-labelledby="title desc">`,
    `  <title id="title">${escapeXml(title)}</title>`,
    `  <desc id="desc">${escapeXml(description)}</desc>`,
    `  <metadata>${escapeXml(documentMetadata)}</metadata>`,
  ];
  if (background) {
    lines.push(`  <rect width="100%" height="100%" fill="${escapeXml(background)}"/>`);
  }
  lines.push(...renderedLayers);
  lines.push('</svg>');
  return `${lines.join('\n')}\n`;
}
