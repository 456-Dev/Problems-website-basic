// Whole-image effects for the 456 editor. Each works in place on ImageData.
// `s` = long edge / 1000, so pixel sizes look the same in preview and full-res export.

type P = Record<string, number>;

const lum = (d: Uint8ClampedArray, i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Blend a per-luminance palette (256×3) into the image. */
function paletteBlend(img: ImageData, pal: Float32Array, t: number) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const L = Math.max(0, Math.min(255, Math.round(lum(d, i)))) * 3;
    d[i] = mix(d[i], pal[L], t);
    d[i + 1] = mix(d[i + 1], pal[L + 1], t);
    d[i + 2] = mix(d[i + 2], pal[L + 2], t);
  }
}

function gradient(stops: [number, number, number, number][]) {
  const pal = new Float32Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    let k = 0;
    while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
    const [x0, r0, g0, b0] = stops[k];
    const [x1, r1, g1, b1] = stops[k + 1];
    const f = Math.max(0, Math.min(1, (x - x0) / (x1 - x0 || 1)));
    pal[i * 3] = mix(r0, r1, f);
    pal[i * 3 + 1] = mix(g0, g1, f);
    pal[i * 3 + 2] = mix(b0, b1, f);
  }
  return pal;
}

function hueRgb(h: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

// Deterministic hash noise in [-1, 1].
function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h & 0xffff) / 0xffff) * 2 - 1;
}

export function swap(img: ImageData, p: P) {
  const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const o = orders[p.mode] || orders[0];
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const c = [r, g, b];
    d[i] = c[o[0]];
    d[i + 1] = c[o[1]];
    d[i + 2] = c[o[2]];
  }
}

export function split(img: ImageData, p: P) {
  const t = p.amount / 100;
  const sh = hueRgb(p.sh).map((v) => (v - 0.5) * 160);
  const hi = hueRgb(p.hi).map((v) => (v - 0.5) * 160);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const L = lum(d, i) / 255;
    const ws = (1 - L) * (1 - L) * t, wh = L * L * t;
    d[i] += sh[0] * ws + hi[0] * wh;
    d[i + 1] += sh[1] * ws + hi[1] * wh;
    d[i + 2] += sh[2] * ws + hi[2] * wh;
  }
}

export function film(img: ImageData, p: P) {
  // Two-beam soap film: reflectance ∝ sin²(2π n d / λ), with the half-wave phase flip at the front face.
  const n = 1.33, lam = [640, 540, 450];
  const pal = new Float32Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const dnm = (i / 255) * p.nm;
    for (let c = 0; c < 3; c++) {
      const s = Math.sin((2 * Math.PI * n * dnm) / lam[c]);
      pal[i * 3 + c] = 255 * Math.min(1, s * s * 1.15);
    }
  }
  paletteBlend(img, pal, p.amount / 100);
}

const IRONBOW = gradient([
  [0, 0, 0, 0],
  [0.2, 40, 0, 110],
  [0.4, 170, 0, 140],
  [0.6, 240, 70, 20],
  [0.8, 255, 190, 0],
  [1, 255, 255, 230],
]);
export function thermal(img: ImageData, p: P) {
  paletteBlend(img, IRONBOW, p.amount / 100);
}

export function night(img: ImageData, p: P, s: number) {
  const t = p.amount / 100;
  const { width: w, height: h, data: d } = img;
  const cx = w / 2, cy = h / 2, R = Math.hypot(cx, cy);
  const gs = Math.max(1, Math.round(s));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let L = Math.min(255, lum(d, i) * 1.6 + 12);
      L += hash((x / gs) | 0, (y / gs) | 0) * 28;
      const r = Math.hypot(x - cx, y - cy) / R;
      L *= 1 - 0.75 * Math.max(0, r - 0.55) / 0.45;
      d[i] = mix(d[i], L * 0.3, t);
      d[i + 1] = mix(d[i + 1], L, t);
      d[i + 2] = mix(d[i + 2], L * 0.4, t);
    }
}

const XRAY = gradient([
  [0, 5, 10, 20],
  [0.5, 90, 140, 175],
  [1, 235, 250, 255],
]);
export function xray(img: ImageData, p: P) {
  const pal = new Float32Array(256 * 3);
  for (let i = 0; i < 256; i++) for (let c = 0; c < 3; c++) pal[i * 3 + c] = XRAY[(255 - i) * 3 + c];
  paletteBlend(img, pal, p.amount / 100);
}

/** Separable box blur on a single float channel, `passes` times (≈ gaussian). */
function blur1(src: Float32Array, w: number, h: number, r: number, passes = 3) {
  let a = src, b = new Float32Array(src.length);
  for (let k = 0; k < passes; k++) {
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += a[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        b[o + x] = acc / (2 * r + 1);
        acc += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += b[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = acc / (2 * r + 1);
        acc += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
      }
    }
  }
  return a;
}

export function halation(img: ImageData, p: P, s: number) {
  const { width: w, height: h, data: d } = img;
  const m = new Float32Array(w * h);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) m[j] = Math.max(0, lum(d, i) - p.thr) / (255 - p.thr || 1);
  const g = blur1(m, w, h, Math.max(1, Math.round((p.radius * s) / 1.7)));
  const t = (p.amount / 100) * 2.2;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const v = g[j] * t * 255;
    d[i] += v;
    d[i + 1] += v * 0.35;
    d[i + 2] += v * 0.12;
  }
}

export function ca(img: ImageData, p: P, s: number) {
  const { width: w, height: h, data: d } = img;
  const src = new Uint8ClampedArray(d);
  const cx = (w - 1) / 2, cy = (h - 1) / 2, R = Math.hypot(cx, cy);
  const k = (p.amount / 100) * 12 * s / R; // max shift at the corner ≈ 12 px per 1000
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = x - cx, dy = y - cy, i = (y * w + x) * 4;
      const rx = Math.round(cx + dx * (1 - k)), ry = Math.round(cy + dy * (1 - k));
      const bx = Math.round(cx + dx * (1 + k)), by = Math.round(cy + dy * (1 + k));
      if (rx >= 0 && rx < w && ry >= 0 && ry < h) d[i] = src[(ry * w + rx) * 4];
      if (bx >= 0 && bx < w && by >= 0 && by < h) d[i + 2] = src[(by * w + bx) * 4 + 2];
    }
}

export function vignette(img: ImageData, p: P) {
  const { width: w, height: h, data: d } = img;
  const cx = w / 2, cy = h / 2, R = Math.hypot(cx, cy);
  const inner = 0.15 + 0.7 * (p.size / 100);
  const t = p.amount / 100;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const r = Math.hypot(x - cx, y - cy) / R;
      const f = Math.max(0, Math.min(1, (r - inner) / (1.05 - inner)));
      const e = f * f * (3 - 2 * f) * t;
      const i = (y * w + x) * 4;
      if (e > 0) {
        d[i] *= 1 - e; d[i + 1] *= 1 - e; d[i + 2] *= 1 - e;
      } else if (e < 0) {
        d[i] += (255 - d[i]) * -e; d[i + 1] += (255 - d[i + 1]) * -e; d[i + 2] += (255 - d[i + 2]) * -e;
      }
    }
}

export function grain(img: ImageData, p: P, s: number) {
  const { width: w, height: h, data: d } = img;
  const t = (p.amount / 100) * 60;
  const g = p.size * Math.max(1, s) * 0.9;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const n = (hash((x / g) | 0, (y / g) | 0) + hash(((x + 7) / g) | 0, ((y + 3) / g) | 0) * 0.5) * t;
      const L = lum(d, i) / 255;
      const v = n * (0.4 + 2.4 * L * (1 - L)); // grain lives in the midtones
      d[i] += v; d[i + 1] += v; d[i + 2] += v;
    }
}

export function halftone(img: ImageData, p: P, s: number) {
  const { width: w, height: h, data: d } = img;
  const cell = Math.max(2, p.cell * s);
  const src = new Uint8ClampedArray(d);
  const a = (p.angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const paper = [242, 236, 220], ink = [28, 26, 30];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x * ca + y * sa, v = -x * sa + y * ca;
      const cu = (Math.floor(u / cell) + 0.5) * cell, cv = (Math.floor(v / cell) + 0.5) * cell;
      const sx = Math.round(cu * ca - cv * sa), sy = Math.round(cu * sa + cv * ca);
      const j = (Math.min(h - 1, Math.max(0, sy)) * w + Math.min(w - 1, Math.max(0, sx))) * 4;
      const dark = 1 - lum(src, j) / 255;
      const rad = Math.sqrt(dark) * cell * 0.72;
      const dist = Math.hypot(u - cu, v - cv);
      const k = Math.max(0, Math.min(1, rad - dist + 0.5)); // 1 px antialias
      const i = (y * w + x) * 4;
      d[i] = mix(paper[0], ink[0], k);
      d[i + 1] = mix(paper[1], ink[1], k);
      d[i + 2] = mix(paper[2], ink[2], k);
    }
}

const BAYER = (() => {
  const m = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
  return m.map((v) => (v + 0.5) / 64 - 0.5);
})();
export function dither(img: ImageData, p: P, s: number) {
  if (p.levels < 2) return;
  const { width: w, height: h, data: d } = img;
  const L = p.levels - 1;
  const px = Math.max(1, Math.round(p.px * Math.max(1, s)));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const t = BAYER[(((y / px) | 0) & 7) * 8 + (((x / px) | 0) & 7)];
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) d[i + c] = (Math.round((d[i + c] / 255) * L + t) / L) * 255;
    }
}

export function pixelate(img: ImageData, p: P, s: number) {
  const b = Math.round(p.size * s * 0.5);
  if (b < 2) return;
  const { width: w, height: h, data: d } = img;
  for (let by = 0; by < h; by += b)
    for (let bx = 0; bx < w; bx += b) {
      let r = 0, g = 0, bl = 0, n = 0;
      const ye = Math.min(h, by + b), xe = Math.min(w, bx + b);
      for (let y = by; y < ye; y++)
        for (let x = bx; x < xe; x++) {
          const i = (y * w + x) * 4;
          r += d[i]; g += d[i + 1]; bl += d[i + 2]; n++;
        }
      r /= n; g /= n; bl /= n;
      for (let y = by; y < ye; y++)
        for (let x = bx; x < xe; x++) {
          const i = (y * w + x) * 4;
          d[i] = r; d[i + 1] = g; d[i + 2] = bl;
        }
    }
}

export function sort(img: ImageData, p: P) {
  const { width: w, height: h, data: d } = img;
  const cut = 255 - p.amount;
  const vert = p.dir === 1;
  const lines = vert ? w : h, len = vert ? h : w;
  const idx = (a: number, k: number) => (vert ? k * w + a : a * w + k) * 4;
  const buf: number[] = [];
  for (let a = 0; a < lines; a++) {
    let k = 0;
    while (k < len) {
      if (lum(d, idx(a, k)) < cut) { k++; continue; }
      const start = k;
      while (k < len && lum(d, idx(a, k)) >= cut) k++;
      if (k - start < 2) continue;
      buf.length = 0;
      for (let q = start; q < k; q++) {
        const i = idx(a, q);
        buf.push((Math.round(lum(d, i)) << 24) | (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
      }
      buf.sort((x, y) => (x >>> 24) - (y >>> 24));
      for (let q = start; q < k; q++) {
        const v = buf[q - start], i = idx(a, q);
        d[i] = (v >>> 16) & 255; d[i + 1] = (v >>> 8) & 255; d[i + 2] = v & 255;
      }
    }
  }
}

export function slit(img: ImageData, p: P) {
  const { width: w, height: h, data: d } = img;
  const t = p.amount / 100;
  const src = new Uint8ClampedArray(d);
  const vert = p.dir === 1;
  const len = vert ? h : w;
  const pos = Math.round((p.pos / 100) * (len - 1));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = vert ? y : x;
      // Pull samples toward the slit: at full smear every pixel copies the slit line.
      const from = Math.round(mix(k, pos, t));
      const sx = vert ? x : from, sy = vert ? from : y;
      const i = (y * w + x) * 4, j = (sy * w + sx) * 4;
      d[i] = src[j]; d[i + 1] = src[j + 1]; d[i + 2] = src[j + 2];
    }
}

// ───────────── 019–035: photo basics, color, and checking tools ─────────────

/** sRGB 8-bit → linear 0..1 (table) and linear → sRGB 0..255. */
export const LIN = (() => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    t[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  return t;
})();
export const enc = (v: number) => {
  v = Math.max(0, Math.min(1, v));
  return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
};
const lin = (v: number) => {
  const c = Math.max(0, Math.min(255, v)) / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Planck blackbody white (linear sRGB, normalized to luminance 1). */
function blackbody(K: number): [number, number, number] {
  // Integrate Planck × CIE 1931 2° (Wyman 2013 multi-lobe fit), then XYZ → linear sRGB.
  const g = (x: number, m: number, a: number, b: number) => { const t = (x - m) * (x < m ? a : b); return Math.exp(-0.5 * t * t); };
  let X = 0, Y = 0, Z = 0;
  for (let l = 380; l <= 780; l += 5) {
    const lm = l * 1e-9;
    const B = 1 / (Math.pow(lm, 5) * (Math.exp(1.4388e-2 / (lm * K)) - 1));
    X += B * (1.056 * g(l, 599.8, 0.0264, 0.0323) + 0.362 * g(l, 442.0, 0.0624, 0.0374) - 0.065 * g(l, 501.1, 0.049, 0.0382));
    Y += B * (0.821 * g(l, 568.8, 0.0213, 0.0247) + 0.286 * g(l, 530.9, 0.0613, 0.0322));
    Z += B * (1.217 * g(l, 437.0, 0.0845, 0.0278) + 0.681 * g(l, 459.0, 0.0385, 0.0725));
  }
  X /= Y; Z /= Y; Y = 1;
  return [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
}

function gains(img: ImageData, gr: number, gg: number, gb: number) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = enc(LIN[d[i]] * gr);
    d[i + 1] = enc(LIN[d[i + 1]] * gg);
    d[i + 2] = enc(LIN[d[i + 2]] * gb);
  }
}

export function wb(img: ImageData, p: P) {
  // "The light was K": neutralize a K-kelvin light, so low K = cooler result, high K = warmer.
  const ref = blackbody(6504), src = blackbody(p.k);
  let r = ref[0] / src[0], g = ref[1] / src[1], b = ref[2] / src[2];
  g *= Math.pow(2, -p.tint / 200);
  const Ly = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  gains(img, r / Ly, g / Ly, b / Ly);
}

export function autogray(img: ImageData, p: P) {
  // Gray world on the midtones only (skip near-black and clipped pixels), done in linear light.
  const d = img.data;
  let R = 0, G = 0, B = 0, n = 0;
  const step = Math.max(4, Math.floor(d.length / 4 / 200000)) * 4;
  for (let i = 0; i < d.length; i += step) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    if (mx > 245 || mn < 12) continue;
    R += LIN[d[i]]; G += LIN[d[i + 1]]; B += LIN[d[i + 2]]; n++;
  }
  if (!n || !R || !G || !B) return;
  const t = p.amount / 100, m = (R + G + B) / 3;
  const gr = mix(1, m / R, t), gg = mix(1, m / G, t), gb = mix(1, m / B, t);
  const Ly = 0.2126 * gr + 0.7152 * gg + 0.0722 * gb;
  gains(img, gr / Ly, gg / Ly, gb / Ly);
}

export function satvib(img: ImageData, p: P) {
  const s = p.sat / 100, v = p.vib / 100;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0;
    // Vibrance pushes dull colors more than strong ones and goes easy on skin (reds/oranges).
    const skin = r > g && g > b ? 0.5 : 1;
    let k = 1 + s + v * (1 - sat) * skin;
    if (k > 1) {
      // don't push a channel past 0/255: cap k so the color stays in gamut
      const lim = Math.min(...[r, g, b].map((c) => (c > L ? (255 - L) / (c - L) : c < L ? L / (L - c) : Infinity)));
      k = Math.min(k, Math.max(1, lim));
    }
    d[i] = L + (r - L) * k;
    d[i + 1] = L + (g - L) * k;
    d[i + 2] = L + (b - L) * k;
  }
}

/** Luminance (linear) plane + its blur. */
function lumPlane(img: ImageData) {
  const d = img.data, m = new Float32Array(img.width * img.height);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) m[j] = 0.2126 * LIN[d[i]] + 0.7152 * LIN[d[i + 1]] + 0.0722 * LIN[d[i + 2]];
  return m;
}

export function tones(img: ImageData, p: P, s: number) {
  // Local exposure from a blurred "base" layer, so recovery follows areas, not single pixels (no flat look).
  const { width: w, height: h, data: d } = img;
  const L = lumPlane(img);
  const base = blur1(Float32Array.from(L, (v) => Math.pow(v, 1 / 2.2)), w, h, Math.max(2, Math.round((p.radius * s) / 1.7)));
  const hi = p.hi / 100, sh = p.sh / 100;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const B = clamp01(base[j]);
    const ws = Math.pow(1 - B, 2.5), wh = Math.pow(B, 2.5);
    const g = Math.pow(2, sh * ws * 2.2 + hi * wh * 1.8);
    if (g === 1) continue;
    d[i] = enc(LIN[d[i]] * g); d[i + 1] = enc(LIN[d[i + 1]] * g); d[i + 2] = enc(LIN[d[i + 2]] * g);
  }
}

function localContrast(img: ImageData, amount: number, r: number, midOnly: boolean) {
  const { width: w, height: h, data: d } = img;
  const L = new Float32Array(w * h);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) L[j] = lum(d, i);
  const bl = blur1(Float32Array.from(L), w, h, Math.max(1, r), midOnly ? 3 : 2);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const x = L[j] / 255;
    const wgt = midOnly ? 4 * x * (1 - x) : 1;
    const add = (L[j] - bl[j]) * amount * wgt;
    d[i] += add; d[i + 1] += add; d[i + 2] += add;
  }
}

export function clarity(img: ImageData, p: P, s: number) {
  localContrast(img, (p.amount / 100) * 1.2, Math.round(18 * s), true);
}

export function sharpen(img: ImageData, p: P, s: number) {
  localContrast(img, (p.amount / 100) * 1.5, Math.max(1, Math.round(p.radius * Math.max(1, s))), false);
}

export function dehaze(img: ImageData, p: P, s: number) {
  // Dark-channel prior (He et al. 2009), soft version: blur instead of a min filter.
  const { width: w, height: h, data: d } = img;
  const dark = new Float32Array(w * h);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) dark[j] = Math.min(d[i], d[i + 1], d[i + 2]) / 255;
  // Airlight = average color of the haziest 0.2% (highest dark channel).
  const sorted = Float32Array.from(dark).sort();
  const cut = sorted[Math.floor(sorted.length * 0.998)];
  let A = [0, 0, 0], n = 0;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) if (dark[j] >= cut) { A[0] += d[i]; A[1] += d[i + 1]; A[2] += d[i + 2]; n++; }
  A = A.map((v) => Math.max(1, v / Math.max(1, n)));
  const t = p.amount / 100;
  if (t < 0) {
    for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = mix(d[i + c], A[c], -t * 0.6);
    return;
  }
  const Am = (A[0] + A[1] + A[2]) / 3 / 255;
  const db = blur1(dark, w, h, Math.max(2, Math.round(12 * s)));
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const tr = Math.max(0.2, 1 - 0.95 * t * (db[j] / Am));
    for (let c = 0; c < 3; c++) d[i + c] = (d[i + c] - A[c]) / tr + A[c];
  }
}

export function grad(img: ImageData, p: P) {
  // Graduated ND filter: darkens (in stops, linear light) from one side, soft edge.
  const { width: w, height: h, data: d } = img;
  const a = (p.angle * Math.PI) / 180, ux = Math.sin(a), uy = -Math.cos(a); // 0° = dark at top
  const half = (Math.abs(ux) * w + Math.abs(uy) * h) / 2;
  const pos = (p.pos / 100) * 2 - 1, soft = Math.max(0.02, p.soft / 100);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = ((x - w / 2) * ux + (y - h / 2) * uy) / half; // -1..1, +1 = filter side
      const f = clamp01((u - pos) / soft + 0.5);
      const m = f * f * (3 - 2 * f);
      if (!m) continue;
      const g = Math.pow(2, -p.stops * m), i = (y * w + x) * 4;
      d[i] = enc(LIN[d[i]] * g); d[i + 1] = enc(LIN[d[i + 1]] * g); d[i + 2] = enc(LIN[d[i + 2]] * g);
    }
}

function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  let hh = 0;
  if (c) hh = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return [(hh * 60 + 360) % 360, mx ? c / mx : 0, mx];
}
const hueDist = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

export function huewrap(img: ImageData, p: P) {
  // Rotates hue around the wheel (wraps at 360°) inside a band, keeping each pixel's brightness.
  const d = img.data, full = p.width >= 180;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const [hh, s] = hsv(r, g, b);
    if (s < 0.02) continue;
    let k = 1;
    if (!full) {
      const x = hueDist(hh, p.center) / Math.max(1, p.width);
      k = x >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * x);
      if (!k) continue;
    }
    const a = ((p.shift * k) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    // rotate chroma in YIQ, keep Y
    const Y = 0.299 * r + 0.587 * g + 0.114 * b, I = 0.596 * r - 0.274 * g - 0.322 * b, Q = 0.211 * r - 0.523 * g + 0.312 * b;
    const I2 = I * ca - Q * sa, Q2 = I * sa + Q * ca;
    d[i] = Y + 0.956 * I2 + 0.621 * Q2;
    d[i + 1] = Y - 0.272 * I2 - 0.647 * Q2;
    d[i + 2] = Y - 1.106 * I2 + 1.703 * Q2;
  }
}

export function keep(img: ImageData, p: P) {
  const d = img.data, t = p.amount / 100;
  for (let i = 0; i < d.length; i += 4) {
    const [hh, s] = hsv(d[i], d[i + 1], d[i + 2]);
    const x = hueDist(hh, p.center) / Math.max(1, p.width);
    const inBand = x >= 1 ? 0 : (0.5 + 0.5 * Math.cos(Math.PI * x)) * Math.min(1, s * 4);
    const k = t * (1 - inBand);
    const L = lum(d, i);
    d[i] = mix(d[i], L, k); d[i + 1] = mix(d[i + 1], L, k); d[i + 2] = mix(d[i + 2], L, k);
  }
}

export function aerochrome(img: ImageData, p: P) {
  // Color-infrared film: leaves (which glow in IR) come out red, reds go yellow-green, skies stay blue.
  const d = img.data, t = p.amount / 100;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const ir = Math.min(255, 0.6 * g + 0.25 * r + 0.15 * b + 2.2 * Math.max(0, g - (r + b) / 2));
    d[i] = mix(r, ir, t);
    d[i + 1] = mix(g, r, t);
    d[i + 2] = mix(b, Math.max(g * 0.8, b * 0.9), t);
  }
}

export function tilt(img: ImageData, p: P, s: number) {
  // Fake miniature: sharp band, blur growing away from it, plus a little color pop.
  const { width: w, height: h, data: d } = img;
  const r = Math.max(1, Math.round((p.amount / 100) * 14 * s));
  const ch = [0, 1, 2].map((c) => {
    const a = new Float32Array(w * h);
    for (let i = c, j = 0; j < a.length; i += 4, j++) a[j] = d[i];
    return blur1(a, w, h, r);
  });
  const c0 = p.pos / 100, half = (p.band / 100) / 2;
  for (let y = 0; y < h; y++) {
    const dist = Math.max(0, Math.abs(y / (h - 1) - c0) - half);
    const f = clamp01(dist / 0.18);
    const m = f * f * (3 - 2 * f);
    for (let x = 0; x < w; x++) {
      const j = y * w + x, i = j * 4;
      for (let c = 0; c < 3; c++) d[i + c] = mix(d[i + c], ch[c][j], m);
    }
  }
}

// Ansel Adams zones 0–X as false color (cinema-style): 0 violet … V gray … X white-hot.
const ZONES: [number, number, number][] = [
  [40, 0, 70], [20, 20, 150], [0, 90, 200], [0, 160, 170], [60, 150, 60], [128, 128, 128],
  [230, 140, 160], [240, 210, 0], [255, 140, 0], [255, 40, 0], [255, 255, 255],
];
export function zones(img: ImageData, p: P) {
  const d = img.data, t = p.amount / 100;
  for (let i = 0; i < d.length; i += 4) {
    // Zone V = 18% gray (linear); each zone = one stop.
    const Y = 0.2126 * LIN[d[i]] + 0.7152 * LIN[d[i + 1]] + 0.0722 * LIN[d[i + 2]];
    const z = Math.max(0, Math.min(10, Math.round(5 + Math.log2(Math.max(1e-6, Y) / 0.18))));
    const c = ZONES[z];
    d[i] = mix(d[i], c[0], t); d[i + 1] = mix(d[i + 1], c[1], t); d[i + 2] = mix(d[i + 2], c[2], t);
  }
}

export function peaking(img: ImageData, p: P) {
  // Focus peaking: paints the sharpest edges (Sobel on luminance) so you can see what's in focus.
  const { width: w, height: h, data: d } = img;
  const L = new Float32Array(w * h);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) L[j] = lum(d, i);
  const col = ([[255, 30, 30], [255, 230, 0], [0, 230, 255]] as const)[p.color] || [255, 30, 30];
  const thr = 260 - p.amount * 2.2;
  const hit = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const j = y * w + x;
      const gx = L[j - w + 1] + 2 * L[j + 1] + L[j + w + 1] - L[j - w - 1] - 2 * L[j - 1] - L[j + w - 1];
      const gy = L[j + w - 1] + 2 * L[j + w] + L[j + w + 1] - L[j - w - 1] - 2 * L[j - w] - L[j - w + 1];
      if (Math.hypot(gx, gy) > thr) hit[j] = 1;
    }
  for (let j = 0; j < hit.length; j++) if (hit[j]) { const i = j * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; }
}

export function zebra(img: ImageData, p: P, s: number) {
  // Diagonal stripes on everything at or above the level (% of white), like a video camera.
  if (p.level < 50) return;
  const { width: w, height: h, data: d } = img;
  const thr = (p.level / 100) * 255, per = Math.max(4, Math.round(8 * Math.max(1, s)));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (Math.max(d[i], d[i + 1], d[i + 2]) < thr) continue;
      const on = ((x + y) % per) < per / 2;
      const v = on ? 0 : 255;
      d[i] = v; d[i + 1] = v; d[i + 2] = v;
    }
}
