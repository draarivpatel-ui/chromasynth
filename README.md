# ChromaSynth — InnovArt 2027

ChromaSynth is a zero-dependency, offline-first algorithmic art studio built for **InnovArt 2027: Art and Technology Hack Day** (Devpost, all ages, Music/Art + Tech, deadline January 2, 2027). It turns exact musical and geometric mathematics into cymatic plate figures, Fourier epicycle drawings, harmonographs, and plotter-ready vector artwork.

## Run the studio

Serve the folder with any static file server, then open the printed local URL:

```sh
python3 -m http.server 8000
```

No package installation, build step, CDN, font service, or network asset is required. After the first successful load, `sw.js` caches the application shell for offline use. The app can also be opened directly from `index.html` in browsers that allow local ES modules.

## Create artwork

- **Cymatic mode** extracts nodal lines from the vibrating-square-plate eigenfunction
  `cos(nπx)cos(mπy) − cos(mπx)cos(nπy) = 0`, overlays deterministic particle accumulation, and maps `(n, m)` to a pure just-intonation chord when the user explicitly presses play.
- **Fourier mode** decomposes a built-in curve or a freehand gesture with a normalized discrete Fourier transform, animates the signed harmonic circles, and reports round-trip reconstruction error plus Parseval energy.
- **Harmonograph mode** draws hypotrochoids over their GCD-predicted closure interval, rational rose curves with parity-aware petal prediction, and exponentially damped pendulum interference.
- Export deterministic SVG vectors, the current PNG canvas, or reproducible JSON parameters in one click.
- Six curated palettes are included: Solarized Gold, Cyanotype Blueprint, Midnight Neon, Sumi Ink, Rose Quartz, and Botanical.

## Validate the mathematics

```sh
node --test
```

The suite in `tests/art_engine.test.mjs` contains 90 tests covering Chladni nodal zeros and symmetry, analytic gradients, contour determinism, DFT round-trips, Parseval's theorem, epicycle reconstruction, GCD closure and rotational symmetry, rose-curve parity, damped harmonographs, deterministic formatting, and SVG validity.

## Project structure

```text
index.html               semantic studio shell
styles.css               responsive WCAG-conscious interface
src/art_engine.js        dependency-free exact mathematics and SVG exporter
src/app.js               canvas renderer, controls, audio, drawing pad, exports
tests/art_engine.test.mjs
sw.js                    offline-first cache
manifest.webmanifest     installable web app metadata
.nojekyll                static-hosting passthrough
```

AI coding tools assisted with development and testing.
