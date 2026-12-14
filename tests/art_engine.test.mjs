import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAU,
  gcd,
  lcm,
  reduceRatio,
  clamp,
  mulberry32,
  chladniValue,
  chladniGradient,
  harmonicRatio,
  harmonicFrequencies,
  generateChladniSegments,
  simulateChladniParticles,
  centroid,
  centerPoints,
  normalizePoints,
  resampleClosedPath,
  dft,
  idft,
  frequencyForIndex,
  fourierEpicycles,
  truncateEpicycles,
  evaluateFourier,
  epicycleChain,
  fourierReconstructionError,
  parsevalEnergy,
  getBuiltinCurve,
  hypotrochoidPoint,
  predictHypotrochoidSymmetry,
  sampleParametric,
  generateHypotrochoidPath,
  rosePoint,
  predictRoseGeometry,
  generateRosePath,
  dampedHarmonographPoint,
  generateDampedHarmonographPath,
  formatNumber,
  escapeXml,
  pointsToPathData,
  segmentsToPathData,
  stableStringify,
  exportSvgArtwork,
} from '../src/art_engine.js';

function nearly(actual, expected, tolerance = 1e-12, message = '') {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message}expected ${actual} to be within ${tolerance} of ${expected}`,
  );
}

function pointNearly(actual, expected, tolerance = 1e-12) {
  nearly(actual.x, expected.x, tolerance, 'x coordinate: ');
  nearly(actual.y, expected.y, tolerance, 'y coordinate: ');
}

function complexAbsquared(point) {
  return point.x * point.x + point.y * point.y;
}

test('gcd returns 1 for coprime positive integers', () => {
  assert.equal(gcd(8, 5), 1);
  assert.equal(gcd(17, 31), 1);
});

test('gcd reduces integers with a common factor', () => {
  assert.equal(gcd(12, 18), 6);
  assert.equal(gcd(240, 336), 48);
});

test('gcd accepts zero in one operand and ignores signs', () => {
  assert.equal(gcd(0, 12), 12);
  assert.equal(gcd(-18, 12), 6);
});

test('gcd rejects non-integers and gcd(0, 0)', () => {
  assert.throws(() => gcd(2.5, 5), TypeError);
  assert.throws(() => gcd(0, 0), RangeError);
});

test('lcm agrees with the gcd identity', () => {
  assert.equal(lcm(12, 18), 36);
  assert.equal(lcm(7, 5) * gcd(7, 5), 35);
});

test('reduceRatio returns lowest terms and the removed divisor', () => {
  assert.deepEqual(reduceRatio(12, 18), { numerator: 2, denominator: 3, divisor: 6 });
});

test('clamp constrains values without changing in-range values', () => {
  assert.equal(clamp(4, 0, 10), 4);
  assert.equal(clamp(-2, 0, 10), 0);
  assert.equal(clamp(12, 0, 10), 10);
});

test('mulberry32 is deterministic for a fixed seed', () => {
  const first = mulberry32(1234);
  const second = mulberry32(1234);
  assert.deepEqual([first(), first(), first()], [second(), second(), second()]);
});

test('chladniValue evaluates the exact plate eigenfunction', () => {
  const x = 0.23;
  const y = 0.41;
  const n = 3;
  const m = 2;
  const expected = Math.cos(3 * Math.PI * x) * Math.cos(2 * Math.PI * y) -
    Math.cos(2 * Math.PI * x) * Math.cos(3 * Math.PI * y);
  nearly(chladniValue(x, y, n, m), expected, 1e-15);
});

test('the diagonal x=y is an exact Chladni nodal line for distinct modes', () => {
  for (const [n, m] of [[3, 2], [5, 4], [7, 1]]) {
    for (const x of [0.13, 0.29, 0.5, 0.77]) {
      nearly(chladniValue(x, x, n, m), 0, 1e-13, `diagonal zero for ${n}:${m}: `);
    }
  }
});

test('Chladni values are antisymmetric under exchange of x and y', () => {
  for (const [x, y] of [[0.17, 0.42], [0.81, 0.24], [0.36, 0.69]]) {
    nearly(chladniValue(y, x, 3, 2), -chladniValue(x, y, 3, 2), 1e-14);
  }
});

test('Chladni central inversion changes sign when n+m is odd', () => {
  const x = 0.27;
  const y = 0.61;
  nearly(chladniValue(1 - x, 1 - y, 3, 2), -chladniValue(x, y, 3, 2), 1e-13);
});

test('Chladni central inversion preserves sign when n+m is even', () => {
  const x = 0.27;
  const y = 0.61;
  nearly(chladniValue(1 - x, 1 - y, 4, 2), chladniValue(x, y, 4, 2), 1e-13);
});

test('chladniGradient matches a central finite difference in x', () => {
  const x = 0.317;
  const y = 0.613;
  const h = 1e-6;
  const estimate = (chladniValue(x + h, y, 4, 3) - chladniValue(x - h, y, 4, 3)) / (2 * h);
  nearly(chladniGradient(x, y, 4, 3).x, estimate, 1e-5);
});

test('chladniGradient matches a central finite difference in y', () => {
  const x = 0.317;
  const y = 0.613;
  const h = 1e-6;
  const estimate = (chladniValue(x, y + h, 4, 3) - chladniValue(x, y - h, 4, 3)) / (2 * h);
  nearly(chladniGradient(x, y, 4, 3).y, estimate, 1e-5);
});

test('equal Chladni mode integers are rejected as degenerate', () => {
  assert.throws(() => chladniValue(0.2, 0.4, 3, 3), RangeError);
  assert.throws(() => generateChladniSegments({ n: 2, m: 2 }), RangeError);
});

test('non-integer Chladni modes are rejected', () => {
  assert.throws(() => chladniValue(0.2, 0.4, 2.5, 3), TypeError);
  assert.throws(() => chladniGradient(0.2, 0.4, 2, 0), TypeError);
});

test('generated Chladni segments are finite and remain inside the normalized plate', () => {
  const segments = generateChladniSegments({ n: 3, m: 2, resolution: 72 });
  assert.ok(segments.length > 100);
  for (const segment of segments) {
    assert.equal(segment.length, 4);
    assert.ok(segment.every(Number.isFinite));
    assert.ok(segment.every((coordinate) => coordinate >= -1.000000001 && coordinate <= 1.000000001));
  }
});

test('Chladni contour extraction is deterministic', () => {
  const first = generateChladniSegments({ n: 4, m: 3, resolution: 56 });
  const second = generateChladniSegments({ n: 4, m: 3, resolution: 56 });
  assert.deepEqual(first, second);
});

test('linearly interpolated Chladni contour endpoints lie close to the exact zero set', () => {
  const segments = generateChladniSegments({ n: 3, m: 2, resolution: 90 });
  let maximum = 0;
  for (const segment of segments) {
    for (const endpoint of [[segment[0], segment[1]], [segment[2], segment[3]]]) {
      const x = (endpoint[0] + 1) / 2;
      const y = (endpoint[1] + 1) / 2;
      maximum = Math.max(maximum, Math.abs(chladniValue(x, y, 3, 2)));
    }
  }
  assert.ok(maximum < 0.001, `maximum endpoint residual ${maximum}`);
});

test('increasing Chladni contour resolution preserves or increases extracted detail', () => {
  const coarse = generateChladniSegments({ n: 4, m: 3, resolution: 48 });
  const fine = generateChladniSegments({ n: 4, m: 3, resolution: 96 });
  assert.ok(fine.length >= coarse.length);
});

test('harmonicRatio reduces n:m and reports just-intonation cents', () => {
  const fifth = harmonicRatio(6, 4);
  assert.equal(fifth.lowestTerms, '3:2');
  assert.equal(fifth.consonantTerms, '3:2');
  nearly(fifth.ratio, 1.5);
  nearly(fifth.cents, 701.9550008653874, 1e-9);
});

test('harmonicFrequencies creates a pure ascending consonant interval', () => {
  const frequencies = harmonicFrequencies(2, 3, 110);
  nearly(frequencies.root, 110);
  nearly(frequencies.consonant, 165);
  nearly(frequencies.consonant / frequencies.root, 1.5);
  assert.deepEqual(frequencies.frequencies, [110, 165]);
  assert.equal(frequencies.lowestTerms, '3:2');
});

test('simulated cymatic particles are deterministic, bounded, and attracted to nodes', () => {
  const options = { n: 3, m: 2, count: 500, iterations: 46, seed: 99 };
  const first = simulateChladniParticles(options);
  const second = simulateChladniParticles(options);
  assert.deepEqual(first, second);
  assert.equal(first.length, 500);
  assert.ok(first.every((particle) => particle.x >= -1 && particle.x <= 1 && particle.y >= -1 && particle.y <= 1));
  assert.ok(Math.max(...first.map((particle) => particle.residual)) < 0.12);
});

test('centroid computes the arithmetic mean of a point cloud', () => {
  assert.deepEqual(centroid([{ x: 0, y: 0 }, { x: 2, y: 4 }, { x: 4, y: 8 }]), { x: 2, y: 4 });
});

test('centerPoints translates a point cloud to zero centroid', () => {
  const centered = centerPoints([{ x: 2, y: 3 }, { x: 4, y: 7 }, { x: 6, y: 11 }]);
  const center = centroid(centered);
  nearly(center.x, 0);
  nearly(center.y, 0);
});

test('normalizePoints centers and scales the maximum radius to one', () => {
  const normalized = normalizePoints([{ x: 2, y: 0 }, { x: 6, y: 0 }, { x: 4, y: 4 }], 1);
  const maximum = Math.max(...normalized.map((point) => Math.hypot(point.x, point.y)));
  nearly(maximum, 1);
  const center = centroid(normalized);
  nearly(center.x, 0);
  nearly(center.y, 0);
});

test('resampleClosedPath returns the requested number of finite samples', () => {
  const source = getBuiltinCurve('heart', 96);
  const sampled = resampleClosedPath(source, 128);
  assert.equal(sampled.length, 128);
  assert.ok(sampled.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
});

test('resampleClosedPath samples a square at uniform arclength', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const sampled = resampleClosedPath(square, 8);
  for (let index = 0; index < sampled.length; index += 1) {
    const next = sampled[(index + 1) % sampled.length];
    const distance = Math.hypot(next.x - sampled[index].x, next.y - sampled[index].y);
    nearly(distance, 0.5, 1e-12, `uniform spacing at ${index}: `);
  }
});

test('the normalized DFT of a constant signal places all energy in coefficient zero', () => {
  const points = Array.from({ length: 16 }, () => ({ x: 1, y: 0.5 }));
  const coefficients = dft(points);
  nearly(coefficients[0].re, 1);
  nearly(coefficients[0].im, 0.5);
  for (let index = 1; index < coefficients.length; index += 1) {
    assert.ok(Math.hypot(coefficients[index].re, coefficients[index].im) < 1e-14);
  }
});

test('the normalized DFT isolates a unit circle in harmonic bin one', () => {
  const length = 32;
  const points = Array.from({ length }, (_, index) => {
    const angle = (index / length) * TAU;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
  const coefficients = dft(points);
  nearly(coefficients[1].re, 1, 1e-14);
  nearly(coefficients[1].im, 0, 1e-14);
  const residual = coefficients.reduce((sum, coefficient, index) => {
    return index === 1 ? sum : sum + coefficient.re * coefficient.re + coefficient.im * coefficient.im;
  }, 0);
  assert.ok(residual < 1e-24, `non-fundamental energy ${residual}`);
});

test('frequencyForIndex preserves low positive harmonic indices', () => {
  assert.equal(frequencyForIndex(0, 32), 0);
  assert.equal(frequencyForIndex(1, 32), 1);
  assert.equal(frequencyForIndex(16, 32), 16);
});

test('frequencyForIndex aliases upper bins to negative frequencies', () => {
  assert.equal(frequencyForIndex(31, 32), -1);
  assert.equal(frequencyForIndex(17, 32), -15);
  assert.equal(frequencyForIndex(10, 11), -1);
});

test('frequencyForIndex rejects indices outside the transform', () => {
  assert.throws(() => frequencyForIndex(-1, 32), RangeError);
  assert.throws(() => frequencyForIndex(32, 32), RangeError);
});

test('idft exactly round-trips a small irregular point set', () => {
  const points = [
    { x: 0.2, y: -0.7 },
    { x: 1.1, y: 0.3 },
    { x: -0.4, y: 0.9 },
    { x: 0.8, y: 1.2 },
    { x: -1.3, y: -0.2 },
  ];
  const reconstructed = idft(dft(points));
  assert.equal(reconstructed.length, points.length);
  reconstructed.forEach((point, index) => pointNearly(point, points[index], 1e-12));
});

test('idft exactly round-trips a built-in heart curve', () => {
  const points = getBuiltinCurve('heart', 96);
  const reconstructed = idft(dft(points));
  reconstructed.forEach((point, index) => pointNearly(point, points[index], 1e-11));
});

test('Parseval time and frequency energies agree for an irregular complex signal', () => {
  const random = mulberry32(77);
  const points = Array.from({ length: 48 }, () => ({ x: random() * 2 - 1, y: random() * 2 - 1 }));
  const energy = parsevalEnergy(points);
  nearly(energy.time, energy.frequency, 1e-13);
  assert.ok(energy.difference < 1e-13);
});

test('Parseval energy exposes consistent time, frequency, and difference fields', () => {
  const points = getBuiltinCurve('lissajous', 64);
  const energy = parsevalEnergy(points, dft(points));
  assert.ok(energy.time > 0);
  assert.ok(energy.frequency > 0);
  nearly(Math.abs(energy.time - energy.frequency), energy.difference, 1e-15);
});

test('parsevalEnergy rejects coefficient arrays of the wrong length', () => {
  const points = getBuiltinCurve('ellipse', 32);
  assert.throws(() => parsevalEnergy(points, dft(points).slice(1)), TypeError);
});

test('fourierEpicycles returns one signed harmonic per sample with coefficient zero first', () => {
  const points = getBuiltinCurve('wave', 64);
  const epicycles = fourierEpicycles(points);
  assert.equal(epicycles.length, 64);
  assert.equal(epicycles[0].frequency, 0);
  assert.ok(epicycles.every((epicycle) => Number.isFinite(epicycle.amplitude) && epicycle.amplitude >= 0));
});

test('non-zero Fourier epicycles are sorted by descending amplitude', () => {
  const epicycles = fourierEpicycles(getBuiltinCurve('heart', 96)).slice(1);
  for (let index = 1; index < epicycles.length; index += 1) {
    assert.ok(epicycles[index - 1].amplitude + 1e-15 >= epicycles[index].amplitude);
  }
});

test('evaluateFourier reconstructs every input sample at exact sample times', () => {
  const points = getBuiltinCurve('star', 80);
  const epicycles = fourierEpicycles(points);
  for (const index of [0, 7, 31, 79]) {
    pointNearly(evaluateFourier(epicycles, index / points.length), points[index], 1e-10);
  }
});

test('epicycleChain endpoint agrees with evaluateFourier at an arbitrary phase', () => {
  const epicycles = fourierEpicycles(getBuiltinCurve('ellipse', 64));
  const direct = evaluateFourier(epicycles, 0.317);
  const endpoint = epicycleChain(epicycles, 0.317).at(-1);
  nearly(endpoint.endX, direct.x, 1e-11);
  nearly(endpoint.endY, direct.y, 1e-11);
});

test('truncateEpicycles keeps the requested number of strongest terms', () => {
  const epicycles = fourierEpicycles(getBuiltinCurve('heart', 96));
  const truncated = truncateEpicycles(epicycles, 21);
  assert.equal(truncated.length, 21);
  assert.deepEqual(truncated, epicycles.slice(0, 21));
});

test('the complete Fourier expansion has lower reconstruction error than a truncated heart expansion', () => {
  const points = getBuiltinCurve('heart', 128);
  const epicycles = fourierEpicycles(points);
  const completeError = fourierReconstructionError(points, epicycles);
  const truncatedError = fourierReconstructionError(points, truncateEpicycles(epicycles, 8));
  assert.ok(completeError < 1e-10, `complete error ${completeError}`);
  assert.ok(truncatedError > 0.01, `truncated error ${truncatedError}`);
});

test('epicycle amplitude and phase are consistent with coefficient components', () => {
  const epicycle = fourierEpicycles(getBuiltinCurve('wave', 64)).find((item) => item.frequency === 2);
  nearly(epicycle.amplitude, Math.hypot(epicycle.re, epicycle.im), 1e-14);
  nearly(epicycle.phase, Math.atan2(epicycle.im, epicycle.re), 1e-14);
});

test('each built-in Fourier curve is deterministic', () => {
  for (const name of ['lissajous', 'heart', 'star', 'ellipse', 'wave']) {
    assert.deepEqual(getBuiltinCurve(name, 64), getBuiltinCurve(name, 64));
  }
});

test('each built-in Fourier curve is centered and normalized', () => {
  for (const name of ['lissajous', 'heart', 'star', 'ellipse', 'wave']) {
    const points = getBuiltinCurve(name, 64);
    const center = centroid(points);
    nearly(center.x, 0, 1e-12, `${name} centroid x: `);
    nearly(center.y, 0, 1e-12, `${name} centroid y: `);
    nearly(Math.max(...points.map((point) => Math.hypot(point.x, point.y))), 1, 1e-12, `${name} radius: `);
  }
});

test('unknown built-in curve names are rejected', () => {
  assert.throws(() => getBuiltinCurve('unknown', 64), RangeError);
});

test('dft and idft reject malformed inputs', () => {
  assert.throws(() => dft([{ x: 0, y: 0 }]), TypeError);
  assert.throws(() => idft([{ re: 0, im: 0 }]), TypeError);
  assert.throws(() => idft([{ re: 0, im: 0 }, { re: Number.NaN, im: 0 }]), TypeError);
});

test('hypotrochoidPoint has the exact initial displacement (R-r)+d', () => {
  const point = hypotrochoidPoint(0, 8, 5, 5.2);
  nearly(point.x, 8 - 5 + 5.2);
  nearly(point.y, 0);
});

test('hypotrochoidPoint evaluates the exact rolling-circle equations', () => {
  const t = 0.37;
  const R = 8;
  const r = 5;
  const d = 5.2;
  const q = (R - r) / r;
  const expected = {
    x: (R - r) * Math.cos(t) + d * Math.cos(q * t),
    y: (R - r) * Math.sin(t) - d * Math.sin(q * t),
  };
  pointNearly(hypotrochoidPoint(t, R, r, d), expected, 1e-14);
});

test('hypotrochoid GCD prediction handles coprime wheels', () => {
  assert.deepEqual(predictHypotrochoidSymmetry(8, 5), {
    gcd: 1,
    reducedR: 8,
    reducedr: 5,
    symmetryOrder: 8,
    closureTurns: 5,
    closureRadians: TAU * 5,
  });
});

test('hypotrochoid GCD prediction reduces non-coprime wheels', () => {
  const prediction = predictHypotrochoidSymmetry(10, 4);
  assert.equal(prediction.gcd, 2);
  assert.equal(prediction.symmetryOrder, 5);
  assert.equal(prediction.closureTurns, 2);
  nearly(prediction.closureRadians, TAU * 2);
});

test('a hypotrochoid is periodic after the GCD-predicted closure angle', () => {
  const R = 8;
  const r = 5;
  const d = 4.7;
  const prediction = predictHypotrochoidSymmetry(R, r);
  for (const t of [0, 0.31, 2.4]) {
    pointNearly(
      hypotrochoidPoint(t + prediction.closureRadians, R, r, d),
      hypotrochoidPoint(t, R, r, d),
      1e-10,
    );
  }
});

test('the reduced hypotrochoid numerator generates the predicted rotational symmetry', () => {
  const R = 5;
  const r = 3;
  const d = 2;
  const prediction = predictHypotrochoidSymmetry(R, r);
  const shift = prediction.closureRadians / prediction.symmetryOrder;
  for (const t of [0.2, 1.1, 3.7]) {
    const original = hypotrochoidPoint(t, R, r, d);
    const shifted = hypotrochoidPoint(t + shift, R, r, d);
    const rotated = {
      x: Math.cos(shift) * original.x - Math.sin(shift) * original.y,
      y: Math.sin(shift) * original.x + Math.cos(shift) * original.y,
    };
    pointNearly(shifted, rotated, 1e-10);
  }
});

test('generateHypotrochoidPath uses closureTurns samples per turn', () => {
  const path = generateHypotrochoidPath({ R: 10, r: 4, d: 4, samplesPerTurn: 60 });
  assert.equal(path.length, 120);
  assert.ok(path.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
});

test('includeEnd makes the generated hypotrochoid end exactly at its start', () => {
  const path = generateHypotrochoidPath({ R: 8, r: 5, d: 4, samplesPerTurn: 40, includeEnd: true });
  assert.equal(path.length, 201);
  pointNearly(path.at(-1), path[0], 1e-10);
});

test('hypotrochoid path generation is deterministic', () => {
  const options = { R: 7, r: 4, d: 3.5, samplesPerTurn: 48 };
  assert.deepEqual(generateHypotrochoidPath(options), generateHypotrochoidPath(options));
});

test('hypotrochoid symmetry prediction rejects fractional wheel teeth', () => {
  assert.throws(() => predictHypotrochoidSymmetry(5.5, 2), TypeError);
});

test('rosePoint begins at the requested amplitude when the phase is zero', () => {
  const point = rosePoint(0, 5, 1, 2.5);
  nearly(point.x, 2.5);
  nearly(point.y, 0);
});

test('integer odd rose curves have k petals and close after pi radians', () => {
  const prediction = predictRoseGeometry(5, 1);
  assert.equal(prediction.petals, 5);
  assert.equal(prediction.rotationalSymmetry, 5);
  nearly(prediction.closureRadians, Math.PI);
});

test('integer even rose curves have 2k petals and close after two pi radians', () => {
  const prediction = predictRoseGeometry(4, 1);
  assert.equal(prediction.petals, 8);
  assert.equal(prediction.rotationalSymmetry, 8);
  nearly(prediction.closureRadians, TAU);
});

test('rational rose geometry is reduced by gcd before parity prediction', () => {
  const prediction = predictRoseGeometry(2, 4);
  assert.equal(prediction.gcd, 2);
  assert.equal(prediction.numerator, 1);
  assert.equal(prediction.denominator, 2);
  assert.equal(prediction.petals, 2);
  nearly(prediction.closureRadians, 4 * Math.PI);
});

test('a rational rose curve closes over the predicted interval', () => {
  const prediction = predictRoseGeometry(5, 2);
  for (const theta of [0, 0.31, 1.7]) {
    pointNearly(
      rosePoint(theta + prediction.closureRadians, 5, 2, 1),
      rosePoint(theta, 5, 2, 1),
      1e-11,
    );
  }
});

test('reduced rose integers generate the exact rotational symmetry relation', () => {
  for (const [p, q] of [[5, 3], [2, 3], [5, 1], [4, 1]]) {
    const shift = Math.PI * q / p;
    const rotation = Math.PI * (p + q) / p;
    for (const theta of [0, 0.2, 1.4, 3.3]) {
      const original = rosePoint(theta, p, q, 1);
      const shifted = rosePoint(theta + shift, p, q, 1);
      pointNearly(shifted, {
        x: Math.cos(rotation) * original.x - Math.sin(rotation) * original.y,
        y: Math.sin(rotation) * original.x + Math.cos(rotation) * original.y,
      }, 1e-11);
    }
  }
});

test('generateRosePath returns deterministic finite samples', () => {
  const options = { p: 7, q: 3, samples: 360 };
  const first = generateRosePath(options);
  const second = generateRosePath(options);
  assert.equal(first.length, 360);
  assert.deepEqual(first, second);
  assert.ok(first.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
});

test('the default damped harmonograph starts at the exact oscillator superposition', () => {
  const point = dampedHarmonographPoint(0);
  nearly(point.x, 0.48);
  nearly(point.y, 0.92);
});

test('damped harmonograph oscillations are exponentially attenuated', () => {
  const early = Math.hypot(dampedHarmonographPoint(0).x, dampedHarmonographPoint(0).y);
  const late = Math.hypot(dampedHarmonographPoint(80).x, dampedHarmonographPoint(80).y);
  assert.ok(late < early * 0.35, `late amplitude ${late}, early amplitude ${early}`);
});

test('generateDampedHarmonographPath is deterministic and uses the requested sample count', () => {
  const options = { samples: 300, duration: 50, parameters: { fx1: 2.2, fy1: 3.1, dx1: 0.03 } };
  const first = generateDampedHarmonographPath(options);
  const second = generateDampedHarmonographPath(options);
  assert.equal(first.length, 300);
  assert.deepEqual(first, second);
});

test('sampleParametric validates its interval and function output', () => {
  assert.throws(() => sampleParametric((t) => ({ x: t, y: 0 }), 10, 1, 1), RangeError);
  assert.throws(() => sampleParametric(() => ({ x: Number.NaN, y: 0 }), 10, 0, 1), TypeError);
});

test('formatNumber trims trailing zeroes and avoids negative zero', () => {
  assert.equal(formatNumber(12.5, 3), '12.5');
  assert.equal(formatNumber(12, 3), '12');
  assert.equal(formatNumber(-0.00001, 3), '0');
});

test('formatNumber supports explicit precision for SVG coordinates', () => {
  assert.equal(formatNumber(1.23456, 2), '1.23');
  assert.equal(formatNumber(1.2, 4), '1.2');
});

test('escapeXml escapes all XML metacharacters', () => {
  assert.equal(escapeXml(`<&"'`), '&lt;&amp;&quot;&apos;');
});

test('pointsToPathData creates compact move and line commands', () => {
  const data = pointsToPathData([{ x: 0, y: 0 }, { x: 1.23456, y: 2 }, { x: 3, y: 4.5 }], { precision: 2 });
  assert.equal(data, 'M 0 0 L 1.23 2 L 3 4.5');
});

test('pointsToPathData closes paths only when requested', () => {
  const points = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }];
  assert.ok(pointsToPathData(points, { close: true }).endsWith(' Z'));
  assert.ok(!pointsToPathData(points).endsWith(' Z'));
});

test('segmentsToPathData preserves independent plotter segments', () => {
  const data = segmentsToPathData([[0, 0, 1, 1], [2.5, 0, 3, 4]]);
  assert.equal(data, 'M 0 0 L 1 1 M 2.5 0 L 3 4');
});

test('stableStringify orders object keys recursively', () => {
  const value = { z: 1, a: { d: 2, c: 3 }, b: [{ z: 1, a: 2 }] };
  assert.equal(stableStringify(value, 0), '{"a":{"c":3,"d":2},"b":[{"a":2,"z":1}],"z":1}');
});

function exampleSvg(options = {}) {
  return exportSvgArtwork({
    width: 100,
    height: 80,
    title: 'Test <Art> & "Science"',
    description: 'Exporter validity check',
    background: '#ffffff',
    metadata: { mode: 'test', nested: { z: 1, a: 2 } },
    layers: [
      {
        name: 'unit path',
        points: [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }],
        close: true,
        stroke: '#123456',
        strokeWidth: 2,
      },
      {
        name: 'segments',
        segments: [[0, 0, 10, 10]],
        stroke: '#000000',
        strokeWidth: 1,
      },
    ],
    ...options,
  });
}

test('SVG export begins with an XML declaration and SVG root element', () => {
  const svg = exampleSvg();
  assert.ok(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg '));
  assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.trimEnd().endsWith('</svg>'));
});

test('SVG export writes the requested width, height, and viewBox', () => {
  const svg = exampleSvg();
  assert.ok(svg.includes('width="100"'));
  assert.ok(svg.includes('height="80"'));
  assert.ok(svg.includes('viewBox="0 0 100 80"'));
});

test('SVG export escapes titles and descriptions', () => {
  const svg = exampleSvg();
  assert.ok(svg.includes('Test &lt;Art&gt; &amp; &quot;Science&quot;'));
  assert.ok(!svg.includes('Test <Art>'));
});

test('SVG export embeds deterministic sorted metadata as escaped text', () => {
  const svg = exampleSvg();
  assert.ok(svg.includes('<metadata>'));
  assert.ok(svg.includes('&quot;mode&quot;:&quot;test&quot;'));
  assert.ok(svg.indexOf('&quot;a&quot;:2') < svg.indexOf('&quot;z&quot;:1'));
});

test('SVG export is byte-for-byte deterministic for the same input', () => {
  assert.equal(exampleSvg(), exampleSvg());
});

test('SVG export emits closed path geometry and independent segment geometry', () => {
  const svg = exampleSvg();
  assert.ok(svg.includes('M 1 2 L 3 4 L 5 6 Z'));
  assert.ok(svg.includes('M 0 0 L 10 10'));
});

test('SVG export can include a background rectangle', () => {
  const svg = exampleSvg();
  assert.ok(svg.includes('<rect width="100%" height="100%" fill="#ffffff"/>'));
});

test('SVG export omits the background rectangle when background is null', () => {
  const svg = exampleSvg({ background: null });
  assert.ok(!svg.includes('<rect width="100%"'));
});

test('SVG export rejects empty layer arrays', () => {
  assert.throws(() => exportSvgArtwork({ layers: [] }), TypeError);
});

test('SVG export rejects layers that contain no geometry', () => {
  assert.throws(() => exportSvgArtwork({ layers: [{ name: 'empty', points: [] }] }), RangeError);
});

test('SVG path helpers reject malformed geometry', () => {
  assert.throws(() => pointsToPathData([{ x: 0, y: 0 }]), TypeError);
  assert.throws(() => segmentsToPathData([]), TypeError);
  assert.throws(() => segmentsToPathData([[0, 1, 2]]), TypeError);
});

test('exported SVG numeric attributes do not use scientific notation at normal precision', () => {
  const svg = exampleSvg();
  assert.ok(!/[we]-?\d+(?:\.\d+)?e[+-]/i.test(svg));
});
