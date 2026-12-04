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
