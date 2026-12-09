// SPLICE engine: "Splicing ViT Features for Semantic Appearance Transfer"
// (Tumanyan, Bar-Tal, Bagon, Dekel, CVPR 2022, arXiv 2201.00424), ported to tf.js.
// Follows github.com/omerbt/Splice: a Deep-Image-Prior skip U-Net G is trained from scratch on
// one (A, B) pair with Adam (lr 2e-3, betas 0/0.99). Losses on frozen DINO ViT features:
//   structure  ||S(keys11(G(A))) - S(keys11(A))||^2   S = cosine self-similarity of last-layer keys
//   appearance ||cls11(G(A)) - cls11(B)||^2 * 10      cls = [CLS] token of the last block output
//   identity   ||keys11(G(B)) - keys11(B)||^2         G must reproduce B
// plus the "entire A" structure + cls terms every 75 steps. Differences from the paper code are
// listed in DIFFS below (ViT-S/16 instead of ViT-B/8, smaller working size, crop pool).
import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-core/dist/public/chained_ops/register_all_chained_ops';
import '@tensorflow/tfjs-core/dist/register_all_gradients';

export const DIFFS = [
  'DINO ViT-S/16 (21M params) instead of ViT-B/8, so it fits a browser GPU',
  'generator trained at a 192-320 px working size instead of the full image',
  'augmented crops come from a fixed pool (targets computed once) instead of fresh crops each step',
];

type T = tf.Tensor;
const D = 384, HEADS = 6, HD = 64, P = 16;
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

// ---------------- DINO ViT-S/16 ----------------
export class Dino {
  w: Record<string, T> = {};
  posCache = new Map<string, T>();
  static async load(base: string, onProgress?: (f: number) => void): Promise<Dino> {
    const man = await (await fetch(base + '/dino-vits16.json')).json();
    const res = await fetch(base + '/dino-vits16.f16.bin');
    const total = man.bytes as number;
    const buf = new Uint8Array(total);
    const reader = res.body!.getReader();
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf.set(value, got); got += value.length;
      onProgress?.(got / total);
    }
    const d = new Dino();
    const f16 = new Uint16Array(buf.buffer);
    for (const t of man.tensors) {
      const n = t.shape.reduce((a: number, b: number) => a * b, 1);
      const out = new Float32Array(n);
      halfToFloat(f16.subarray(t.offset / 2, t.offset / 2 + n), out);
      d.w[t.name] = tf.tensor(out, t.shape);
    }
    return d;
  }
  pos(gh: number, gw: number): T {
    const k = gh + 'x' + gw;
    let p = this.posCache.get(k);
    if (!p) {
      p = tf.tidy(() => {
        const pw = this.w.pos;
        if (gh === 14 && gw === 14) return pw;
        const cls = pw.slice([0, 0], [1, D]);
        const grid = pw.slice([1, 0], [196, D]).reshape([1, 14, 14, D]);
        const g = tf.image.resizeBilinear(grid as tf.Tensor4D, [gh, gw], false, true).reshape([gh * gw, D]);
        return tf.concat([cls, g], 0);
      });
      this.posCache.set(k, tf.keep(p));
    }
    return p;
  }
  // x: [N,H,W,3] in 0..1, H,W multiples of 16. Returns cls [N,D] (last block output, no final norm,
  // like the paper's extractor) and keys [N,T,D] of the last block (heads concatenated).
  // Images in a batch never interact, so batching = running them one by one, just fewer GPU dispatches.
  forwardN(x: T): { cls: T; keys: T } {
    const [N, H, W] = x.shape as number[];
    const gh = H / P, gw = W / P, Tn = gh * gw + 1;
    const xn = tf.div(tf.sub(x, tf.tensor1d(MEAN)), tf.tensor1d(STD));
    const patches = xn.reshape([N, gh, P, gw, P, 3]).transpose([0, 1, 3, 2, 4, 5]).reshape([N * gh * gw, P * P * 3]);
    const emb = tf.add(tf.matMul(patches, this.w.patch_w), this.w.patch_b).reshape([N, gh * gw, D]);
    const cls = tf.broadcastTo(this.w.cls.reshape([1, 1, D]), [N, 1, D]);
    let h = tf.add(tf.concat([cls, emb], 1), this.pos(gh, gw)).reshape([N * Tn, D]);
    let keys: T | null = null;
    const heads = (t: T) => t.reshape([N, Tn, HEADS, HD]).transpose([0, 2, 1, 3]).reshape([N * HEADS, Tn, HD]);
    for (let i = 0; i < 12; i++) {
      const b = (n: string) => this.w[`b${i}.${n}`];
      const y = ln(h, b('ln1_g'), b('ln1_b'));
      const qkv = tf.add(tf.matMul(y, b('qkv_w')), b('qkv_b'));
      const k2 = qkv.slice([0, D], [N * Tn, D]);
      if (i === 11) keys = k2.reshape([N, Tn, D]);
      const q = heads(qkv.slice([0, 0], [N * Tn, D])), k = heads(k2), v = heads(qkv.slice([0, 2 * D], [N * Tn, D]));
      const att = tf.softmax(tf.matMul(tf.mul(q, 1 / 8), k, false, true));
      const o = tf.matMul(att, v).reshape([N, HEADS, Tn, HD]).transpose([0, 2, 1, 3]).reshape([N * Tn, D]);
      h = tf.add(h, tf.add(tf.matMul(o, b('proj_w')), b('proj_b')));
      const y2 = ln(h, b('ln2_g'), b('ln2_b'));
      const m = gelu(tf.add(tf.matMul(y2, b('fc1_w')), b('fc1_b')));
      h = tf.add(h, tf.add(tf.matMul(m, b('fc2_w')), b('fc2_b')));
    }
    const cl = h.reshape([N, Tn, D]).slice([0, 0, 0], [N, 1, D]).reshape([N, D]);
    return { cls: cl, keys: keys! };
  }
  forward(x: T): { cls: T; keys: T } {
    const f = this.forwardN(x);
    return { cls: f.cls.reshape([D]), keys: f.keys.reshape([-1, D]) };
  }
}

function ln(x: T, g: T, b: T) {
  const { mean, variance } = tf.moments(x, -1, true);
  return tf.add(tf.mul(tf.mul(tf.sub(x, mean), tf.rsqrt(tf.add(variance, 1e-6))), g), b);
}
function gelu(x: T) {
  return tf.mul(tf.mul(x, 0.5), tf.add(1, tf.erf(tf.mul(x, Math.SQRT1_2))));
}
export function selfSim(keys: T) {
  const n = tf.maximum(tf.norm(keys, 'euclidean', 1, true), 1e-4);
  const kn = tf.div(keys, n);
  return tf.matMul(kn, kn, false, true);
}
const mse = (a: T, b: T) => tf.mean(tf.squaredDifference(a, b));

function halfToFloat(src: Uint16Array, dst: Float32Array) {
  for (let i = 0; i < src.length; i++) {
    const h = src[i], s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
    dst[i] = e === 0 ? s * f * 5.960464477539063e-8 : e === 31 ? (f ? NaN : s * Infinity) : s * Math.pow(2, e - 15) * (1 + f / 1024);
  }
}

// ---------------- generator: DIP "skip" U-Net (models/unet/skip.py defaults) ----------------
// ---- fast gradients: tf.js WebGPU reduces a huge axis into a few outputs very slowly
// (Conv2DBackpropFilter, per-channel Sum). These ops compute the same math with split reductions.
function split(m: number) { let s = 1; while (s < 256 && m % (s * 2) === 0 && m / (s * 2) >= 64) s *= 2; return s; }
// sum over H,W -> [N,1,1,C], as two smaller reductions
function sumHW(t: T): T {
  const [N, H, W, C] = t.shape as number[];
  const M = H * W, S = split(M);
  return tf.sum(tf.sum(t.reshape([N, S, M / S, C]), 2), 1).reshape([N, 1, 1, C]);
}
function sumNHW(t: T): T {
  const [N, H, W, C] = t.shape as number[];
  const M = N * H * W, S = split(M);
  return tf.sum(tf.sum(t.reshape([S, M / S, C]), 1), 0);
}
const biasAdd = tf.customGrad((x: any, b: any, save: any) => {
  return { value: tf.add(x, b), gradFunc: (dy: any) => [dy, sumNHW(dy)] };
}) as (x: T, b: T) => T;
// per-image instance norm with affine params; analytic backward
const instNorm = tf.customGrad((x: any, g: any, b: any, save: any) => {
  const [, H, W] = x.shape as number[];
  const n = H * W;
  const mu = tf.div(sumHW(x), n);
  const xc = tf.sub(x, mu);
  const rstd = tf.rsqrt(tf.add(tf.div(sumHW(tf.square(xc)), n), 1e-5));
  const xh = tf.mul(xc, rstd);
  save([xh, rstd, g]);
  return {
    value: tf.add(tf.mul(xh, g), b),
    gradFunc: (dy: any, saved: any) => {
      const [xh, rstd, g] = saved as T[];
      const dg = sumNHW(tf.mul(dy, xh)), db = sumNHW(dy);
      const dxh = tf.mul(dy, g);
      const m1 = tf.div(sumHW(dxh), n), m2 = tf.div(sumHW(tf.mul(dxh, xh)), n);
      const dx = tf.mul(rstd, tf.sub(tf.sub(dxh, m1), tf.mul(xh, m2)));
      return [dx, dg, db];
    },
  };
}) as (x: T, g: T, b: T) => T;
// conv with PyTorch zero padding (k-1)/2; weight grad via im2col + split-K batched matmul
function conv2dFast(x: T, w: T, stride: number): T {
  const k = w.shape[0] as number, p = (k - 1) / 2;
  const pad: any = p ? [[0, 0], [p, p], [p, p], [0, 0]] : 'valid';
  const f = tf.customGrad((x: any, w: any, save: any) => {
    save([x, w]);
    const y = tf.conv2d(x, w, stride as 1, pad);
    return {
      value: y,
      gradFunc: (dy: any, saved: any) => {
        const [x, w] = saved as T[];
        const dx = tf.conv2dTranspose(dy, w as tf.Tensor4D, x.shape as [number, number, number, number], stride as 1, p ? p : 'valid');
        const [N, Ho, Wo, Co] = dy.shape as number[];
        const Ci = x.shape[3] as number;
        const xp = p ? tf.pad(x, [[0, 0], [p, p], [p, p], [0, 0]]) : x;
        const taps: T[] = [];
        for (let ky = 0; ky < k; ky++) for (let kx = 0; kx < k; kx++)
          taps.push(tf.stridedSlice(xp, [0, ky, kx, 0], [N, ky + stride * (Ho - 1) + 1, kx + stride * (Wo - 1) + 1, Ci], [1, stride, stride, 1]));
        const P = taps.length > 1 ? tf.concat(taps, 3) : taps[0];
        const M = N * Ho * Wo, S = split(M);
        const dw = tf.sum(tf.matMul(P.reshape([S, M / S, k * k * Ci]), dy.reshape([S, M / S, Co]), true, false), 0).reshape([k, k, Ci, Co]);
        return [dx, dw];
      },
    };
  });
  return (f as any)(x, w);
}

const DOWN = [16, 32, 64, 128, 128], UP = [16, 32, 64, 128, 128], SKIP = 4;
export class Gen {
  vars: tf.Variable[] = [];
  private c: Record<string, { w: tf.Variable; b: tf.Variable }> = {};
  private n: Record<string, { g: tf.Variable; b: tf.Variable }> = {};
  constructor(rng: () => number) {
    const randn = () => { const u = 1 - rng(), v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const conv = (name: string, cin: number, cout: number, k: number) => {
      const std = 0.02 * Math.sqrt(2 / (cin * k * k + cout * k * k)); // xavier_normal, gain 0.02
      const a = new Float32Array(k * k * cin * cout).map(() => randn() * std);
      const w = tf.variable(tf.tensor4d(a, [k, k, cin, cout])), b = tf.variable(tf.zeros([cout]));
      this.c[name] = { w, b }; this.vars.push(w, b);
    };
    const bn = (name: string, ch: number) => {
      const g = tf.variable(tf.tensor1d(new Float32Array(ch).map(() => 1 + 0.02 * randn()))), b = tf.variable(tf.zeros([ch]));
      this.n[name] = { g, b }; this.vars.push(g, b);
    };
    let inD = 3;
    for (let i = 0; i < 5; i++) {
      conv(i + 'skip', inD, SKIP, 1); bn(i + 'skip', SKIP);
      conv(i + 'd1', inD, DOWN[i], 3); bn(i + 'd1', DOWN[i]);
      conv(i + 'd2', DOWN[i], DOWN[i], 3); bn(i + 'd2', DOWN[i]);
      const k = i === 4 ? DOWN[i] : UP[i + 1];
      bn(i + 'cat', SKIP + k);
      conv(i + 'u1', SKIP + k, UP[i], 3); bn(i + 'u1', UP[i]);
      conv(i + 'u2', UP[i], UP[i], 1); bn(i + 'u2', UP[i]);
      inD = DOWN[i];
    }
    conv('out', UP[0], 3, 1);
  }
  // Conv biases are dropped before every norm layer: per-image norm removes a per-channel
  // constant, so they never change the output (exactly equivalent to the paper's net).
  private conv(name: string, x: T, stride = 1) {
    const { w, b } = this.c[name];
    const y = conv2dFast(x, w, stride);
    return name === 'out' ? biasAdd(y, b) : y;
  }
  // BatchNorm2d in train mode with batch 1 = per-image statistics (the paper's G is never put in eval mode).
  // Stats are per image (axes 1,2), so a batch of N here = N separate batch-1 calls in the paper.
  private bn(name: string, x: T) {
    const { g, b } = this.n[name];
    return instNorm(x, g, b);
  }
  private cba(name: string, x: T, stride = 1) { return tf.leakyRelu(this.bn(name, this.conv(name, x, stride)), 0.2); }
  private level(i: number, x: T): T {
    const skip = this.cba(i + 'skip', x);
    let d = this.cba(i + 'd2', this.cba(i + 'd1', x, 2));
    if (i < 4) d = this.level(i + 1, d);
    const [, h, w] = d.shape;
    d = tf.image.resizeBilinear(d as tf.Tensor4D, [h! * 2, w! * 2], false, true);
    let y = this.bn(i + 'cat', tf.concat([skip, d], 3));
    return this.cba(i + 'u2', this.cba(i + 'u1', y));
  }
  apply(x: T): T { return tf.sigmoid(this.conv('out', this.level(0, x))); }
}

// ---------------- augmentations (data/transforms.py) ----------------
type Rng = () => number;
function squareCrop(img: T, rng: Rng, minCover: number) {
  const [, H, W] = img.shape as number[];
  const s = Math.min(Math.round((minCover + (1 - minCover) * rng()) * H), W);
  const y = Math.floor(rng() * (H - s + 1)), x = Math.floor(rng() * (W - s + 1));
  return img.slice([0, y, x, 0], [1, s, s, 3]);
}
function jitter(x: T, rng: Rng) {
  // ColorJitter(brightness .4, contrast .4, saturation .2, hue .1), random order like torchvision
  const ops = [
    (t: T) => tf.clipByValue(tf.mul(t, 0.6 + 0.8 * rng()), 0, 1),
    (t: T) => { const m = tf.mean(gray(t)); return tf.clipByValue(tf.add(tf.mul(tf.sub(t, m), 0.6 + 0.8 * rng()), m), 0, 1); },
    (t: T) => { const g = gray(t); return tf.clipByValue(tf.add(tf.mul(tf.sub(t, g), 0.8 + 0.4 * rng()), g), 0, 1); },
    (t: T) => hueRotate(t, (rng() * 0.2 - 0.1) * 2 * Math.PI),
  ];
  for (let i = ops.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [ops[i], ops[j]] = [ops[j], ops[i]]; }
  for (const op of ops) x = op(x);
  return x;
}
const gray = (t: T) => tf.sum(tf.mul(t, tf.tensor1d([0.299, 0.587, 0.114])), -1, true);
function hueRotate(t: T, a: number) {
  const c = Math.cos(a), s = Math.sin(a), k = 1 / 3, q = Math.sqrt(k);
  // rotation about the gray axis
  const m = [
    c + (1 - c) * k, k * (1 - c) - q * s, k * (1 - c) + q * s,
    k * (1 - c) + q * s, c + k * (1 - c), k * (1 - c) - q * s,
    k * (1 - c) - q * s, k * (1 - c) + q * s, c + k * (1 - c),
  ];
  const M = tf.tensor2d(m, [3, 3]).transpose();
  const [n, h, w] = t.shape as number[];
  return tf.clipByValue(tf.matMul(t.reshape([n * h * w, 3]), M).reshape([n, h, w, 3]), 0, 1);
}
function blur3(t: T, rng: Rng) {
  const s = 0.1 + 1.9 * rng();
  const g = [-1, 0, 1].map((i) => Math.exp(-(i * i) / (2 * s * s)));
  const z = g.reduce((a, b) => a + b);
  const k1 = g.map((v) => v / z);
  const k = [] as number[];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let c = 0; c < 3; c++) k.push(k1[i] * k1[j]);
  const ker = tf.tensor4d(k, [3, 3, 3, 1]);
  return tf.depthwiseConv2d(tf.mirrorPad(t as tf.Tensor4D, [[0, 0], [1, 1], [1, 1], [0, 0]], 'reflect'), ker as tf.Tensor4D, 1, 'valid');
}
const flip = (t: T, rng: Rng) => (rng() < 0.5 ? tf.reverse(t, 2) : t);
const resize = (t: T, h: number, w: number) => tf.image.resizeBilinear(t as tf.Tensor4D, [h, w], false, true);

// ---------------- training ----------------
export type SpliceOpts = {
  steps: number;   // optimization steps
  size: number;    // generator working size (short side, multiple of 32)
  pool?: number;   // augmented crops per image
  seed?: number;
  previewEvery?: number;
  onProgress?: (p: { step: number; steps: number; loss: number; msPerStep: number; preview?: ImageData }) => void;
  shouldStop?: () => boolean;
};

function mulberry(a: number): Rng {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const r32 = (v: number) => Math.max(32, Math.round(v / 32) * 32);
// resize so short side = s, then both sides rounded to multiples of 32 (U-Net has 5 stride-2 levels)
export function fitSize(h: number, w: number, s: number) {
  const k = s / Math.min(h, w);
  return [r32(h * k), r32(w * k)];
}
// DINO input for a full (non-square) image: short side 224, long side <= 480 (torchvision Resize(224, max_size=480)), multiples of 16
function dinoSize(h: number, w: number) {
  let k = 224 / Math.min(h, w);
  if (Math.max(h, w) * k > 480) k = 480 / Math.max(h, w);
  return [Math.max(16, Math.round((h * k) / 16) * 16), Math.max(16, Math.round((w * k) / 16) * 16)];
}

export async function splice(dino: Dino, A: ImageData | HTMLCanvasElement, B: ImageData | HTMLCanvasElement, o: SpliceOpts) {
  const rng = mulberry(o.seed ?? (Math.random() * 2 ** 31) | 0);
  const S = o.size, NP = o.pool ?? 24, every = o.previewEvery ?? 25;
  const toT = (im: ImageData | HTMLCanvasElement) => tf.tidy(() => tf.div(tf.cast(tf.browser.fromPixels(im as ImageData), "float32"), 255).expandDims(0));
  const A0 = toT(A), B0 = toT(B);
  const [ah, aw] = fitSize(A0.shape[1]!, A0.shape[2]!, S);
  const [bh, bw] = fitSize(B0.shape[1]!, B0.shape[2]!, S);
  const Ai = tf.keep(resize(A0, ah, aw)), Bi = tf.keep(resize(B0, bh, bw));
  A0.dispose(); B0.dispose();
  const [eh, ew] = dinoSize(ah, aw);

  // crop pools: (generator input at S x S, frozen DINO targets at 224 x 224)
  type PA = { x: T; ssim: T }; type PB = { x: T; cls: T; keys: T };
  const poolA: PA[] = [], poolB: PB[] = [];
  for (let i = 0; i < NP; i++) {
    poolA.push(tf.tidy(() => {
      let c = squareCrop(Ai, rng, 0.95);
      c = flip(c, rng);
      if (rng() < 0.5) c = jitter(c, rng);
      if (rng() < 0.2) c = blur3(c, rng);
      const x = resize(c, S, S);
      const ssim = selfSim(dino.forward(resize(c, 224, 224)).keys);
      return tf.keep({ x, ssim } as any) as PA;
    }));
    poolB.push(tf.tidy(() => {
      const c = flip(squareCrop(Bi, rng, 0.95), rng);
      const f = dino.forward(resize(c, 224, 224));
      return { x: resize(c, S, S), cls: f.cls, keys: f.keys } as any as PB;
    }));
    await tf.nextFrame();
  }
  const ssimA = tf.tidy(() => selfSim(dino.forward(resize(Ai, eh, ew)).keys));

  const G = new Gen(rng);
  const opt = tf.train.adam(0.002, 0.0, 0.99, 1e-8);
  const t0 = performance.now();
  let loss = NaN, step = 0, lastPrev = 0;
  for (step = 1; step <= o.steps; step++) {
    if (o.shouldStop?.()) break;
    const a = poolA[Math.floor(rng() * NP)], b = poolB[Math.floor(rng() * NP)];
    const entire = step % 75 === 0;
    const l = opt.minimize(() => {
      // G(A crop) and G(B crop) go through DINO together as a batch of 2
      const f = dino.forwardN(resize(G.apply(tf.concat([a.x, b.x], 0)), 224, 224));
      const ka = f.keys.slice([0, 0, 0], [1, -1, -1]).reshape([-1, D]), kb = f.keys.slice([1, 0, 0], [1, -1, -1]).reshape([-1, D]);
      const ca = f.cls.slice([0, 0], [1, D]).reshape([D]);
      let L = tf.add(mse(selfSim(ka), a.ssim), tf.mul(mse(ca, b.cls), 10));
      L = tf.add(L, mse(kb, b.keys));
      if (entire) {
        const fe = dino.forward(resize(G.apply(Ai), eh, ew));
        L = tf.add(L, tf.add(mse(selfSim(fe.keys), ssimA), tf.mul(mse(fe.cls, b.cls), 10)));
      }
      return L as tf.Scalar;
    }, true, G.vars)!;
    loss = (await l.data())[0];
    l.dispose();
    const ms = (performance.now() - t0) / step;
    let preview: ImageData | undefined;
    if (step - lastPrev >= every || step === o.steps) { preview = await render(G, Ai); lastPrev = step; }
    o.onProgress?.({ step, steps: o.steps, loss, msPerStep: ms, preview });
  }
  const out = await render(G, Ai);
  const result = { image: out, steps: Math.min(step, o.steps), msPerStep: (performance.now() - t0) / Math.max(1, step - 1), totalMs: performance.now() - t0, loss, structure: [ah, aw] };
  // cleanup
  G.vars.forEach((v) => v.dispose()); opt.dispose();
  poolA.forEach((p) => { p.x.dispose(); p.ssim.dispose(); });
  poolB.forEach((p) => { p.x.dispose(); p.cls.dispose(); p.keys.dispose(); });
  Ai.dispose(); Bi.dispose(); ssimA.dispose();
  return result;
}

async function render(G: Gen, x: T): Promise<ImageData> {
  const y = tf.tidy(() => G.apply(x).squeeze([0]));
  const [h, w] = y.shape as number[];
  const px = await tf.browser.toPixels(y as tf.Tensor3D);
  y.dispose();
  return new ImageData(px as unknown as Uint8ClampedArray<ArrayBuffer>, w, h);
}

// Final upsample to display size. detail>0 adds A's high-frequency luminance (guided upsample);
// 0 = the generator's pixels only, as in the paper.
export async function upscale(out: ImageData, A: HTMLCanvasElement | ImageData, maxSide: number, detail: number): Promise<ImageData> {
  const Aw = A.width, Ah = A.height;
  const k = Math.min(1, maxSide / Math.max(Aw, Ah));
  const H = Math.round(Ah * k), W = Math.round(Aw * k);
  const y = tf.tidy(() => {
    const o = resize(tf.div(tf.cast(tf.browser.fromPixels(out), "float32"), 255).expandDims(0), H, W);
    if (detail <= 0) return o.squeeze([0]);
    const a = resize(tf.div(tf.cast(tf.browser.fromPixels(A as ImageData), "float32"), 255).expandDims(0), H, W);
    const la = gray(a);
    const low = resize(resize(la, out.height, out.width), H, W);
    return tf.clipByValue(tf.add(o, tf.mul(tf.sub(la, low), detail)), 0, 1).squeeze([0]);
  });
  const px = await tf.browser.toPixels(y as tf.Tensor3D);
  y.dispose();
  return new ImageData(px as unknown as Uint8ClampedArray<ArrayBuffer>, W, H);
}
export const _test = { instNorm, conv2dFast, biasAdd };
