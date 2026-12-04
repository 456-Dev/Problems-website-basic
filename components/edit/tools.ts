// Tool registry for the 456 image editor.
// Every tool is numbered (001–100).
// kind "lut": builds a 256-entry lookup table per channel; all LUT tools compose into one pass.
// kind "fx":  works on the whole image (cross-channel or spatial); runs after the LUT pass, in list order.

import * as fx from "./fx";

export type Lut = { r: Uint8Array; g: Uint8Array; b: Uint8Array };

export type Ch = "r" | "g" | "b";

export type Param = {
  color?: string;
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  def: number;
  /** Labels under the slider ends. */
  ends?: [string, string];
  /** Names for integer values (shown next to the label). */
  names?: string[];
};

type P = Record<string, number>;

export type Tool = {
  n: number;
  id: string;
  name: string;
  blurb: string;
  kind: "lut" | "fx";
  params: Param[];
  /** LUT curve on 0..1 → 0..1 (unclamped; pipeline clamps). */
  curve?: (x: number, p: P) => number;
  /** Optional per-channel curve; overrides `curve`. */
  curveCh?: (x: number, p: P, ch: Ch) => number;
  /** In-place image effect. `scale` = long edge / 1000, so sizes match between preview and export. */
  fx?: (img: ImageData, p: P, scale: number) => void;
};

export const TOTAL_TOOLS = 100;

export const wrap = (v: number) => ((Math.round(v) % 256) + 256) % 256;

const amt = (def = 0): Param => ({ key: "amount", label: "Amount", min: 0, max: 100, step: 1, def });

export const TOOLS: Tool[] = [
  {
    n: 1,
    id: "shift",
    name: "Curve Shift",
    blurb:
      "Slides the straight curve left or right and wraps it around. Right brightens: tones pushed past white start over at black and climb again. Left darkens: tones pushed past black start over at white. Every brightness stays on the line, so a full gradient keeps the same average. Drag the graph sideways or up and down. Red, Green and Blue each wrap on their own on top of All.",
    kind: "lut",
    params: [
      { key: "shift", label: "All", min: -255, max: 255, step: 1, def: 0, ends: ["← darken (wraps to white)", "brighten (wraps to black) →"] },
      { key: "r", label: "Red", min: -255, max: 255, step: 1, def: 0, color: "#ff4040" },
      { key: "g", label: "Green", min: -255, max: 255, step: 1, def: 0, color: "#40e040" },
      { key: "b", label: "Blue", min: -255, max: 255, step: 1, def: 0, color: "#4080ff" },
    ],
    // y = (x + s) mod 256 : the identity line slid sideways (= slid up), wrapped (sawtooth). No clipping.
    curve: (x, p) => wrap(Math.round(x * 255) + p.shift) / 255,
    curveCh: (x, p, ch) => wrap(Math.round(x * 255) + p.shift + p[ch]) / 255,
  },
  {
    n: 2,
    id: "solarize",
    name: "Solarize",
    blurb: "The darkroom Sabattier effect: tones brighter than the turn point fold back down, so highlights go dark and edges get a silver outline.",
    kind: "lut",
    params: [amt(), { key: "t", label: "Turn point", min: 1, max: 254, step: 1, def: 128 }],
    curve: (x, p) => {
      const t = p.t / 255;
      const f = x <= t ? x : (t * (1 - x)) / (1 - t);
      return x + (f - x) * (p.amount / 100);
    },
  },
  {
    n: 3,
    id: "posterize",
    name: "Posterize",
    blurb: "Cuts every channel into a few flat steps. 0 = off.",
    kind: "lut",
    params: [{ key: "levels", label: "Steps", min: 0, max: 16, step: 1, def: 0 }],
    curve: (x, p) => (p.levels < 2 ? x : Math.round(x * (p.levels - 1)) / (p.levels - 1)),
  },
  {
    n: 4,
    id: "swap",
    name: "Channel Swap",
    blurb: "Reorders the red, green and blue channels.",
    kind: "fx",
    params: [{ key: "mode", label: "Order", min: 0, max: 5, step: 1, def: 0, names: ["RGB", "RBG", "GRB", "GBR", "BRG", "BGR"] }],
    fx: fx.swap,
  },
  {
    n: 5,
    id: "split",
    name: "Split Tone",
    blurb: "Tints the shadows one color and the highlights another, like a film grade.",
    kind: "fx",
    params: [
      amt(),
      { key: "sh", label: "Shadow hue", min: 0, max: 360, step: 1, def: 200 },
      { key: "hi", label: "Highlight hue", min: 0, max: 360, step: 1, def: 35 },
    ],
    fx: fx.split,
  },
  {
    n: 6,
    id: "film",
    name: "Thin Film",
    blurb: "Turns brightness into soap-bubble color. Each tone becomes a film thickness and the color comes from real two-beam interference (soap, n = 1.33).",
    kind: "fx",
    params: [amt(), { key: "nm", label: "Max thickness (nm)", min: 100, max: 1500, step: 10, def: 700 }],
    fx: fx.film,
  },
  {
    n: 7,
    id: "thermal",
    name: "Thermal",
    blurb: "Maps brightness onto an ironbow heat palette: black, purple, red, orange, yellow, white.",
    kind: "fx",
    params: [amt()],
    fx: fx.thermal,
  },
  {
    n: 8,
    id: "night",
    name: "Night Vision",
    blurb: "Green phosphor tube: boosted gain, noise and a dark rim.",
    kind: "fx",
    params: [amt()],
    fx: fx.night,
  },
  {
    n: 9,
    id: "xray",
    name: "X-Ray",
    blurb: "Inverts brightness and tints it cold blue, like a film negative on a light box.",
    kind: "fx",
    params: [amt()],
    fx: fx.xray,
  },
  {
    n: 10,
    id: "halation",
    name: "Halation",
    blurb: "Red-orange glow bleeding out of the brightest parts, like light bouncing off the back of film.",
    kind: "fx",
    params: [
      amt(),
      { key: "radius", label: "Radius", min: 1, max: 80, step: 1, def: 20 },
      { key: "thr", label: "Threshold", min: 0, max: 254, step: 1, def: 190 },
    ],
    fx: fx.halation,
  },
  {
    n: 11,
    id: "ca",
    name: "Chromatic Aberration",
    blurb: "Lens color fringing: red is pushed outward from the center and blue inward, so edges split toward the corners.",
    kind: "fx",
    params: [amt()],
    fx: fx.ca,
  },
  {
    n: 12,
    id: "vignette",
    name: "Vignette",
    blurb: "Darkens the edges and corners. Negative brightens them instead.",
    kind: "fx",
    params: [
      { key: "amount", label: "Amount", min: -100, max: 100, step: 1, def: 0 },
      { key: "size", label: "Size", min: 0, max: 100, step: 1, def: 50 },
    ],
    fx: fx.vignette,
  },
  {
    n: 13,
    id: "grain",
    name: "Grain",
    blurb: "Fixed film grain (it doesn't flicker while you edit). Bigger size = coarser grain.",
    kind: "fx",
    params: [amt(), { key: "size", label: "Size", min: 1, max: 6, step: 1, def: 1 }],
    fx: fx.grain,
  },
  {
    n: 14,
    id: "halftone",
    name: "Newsprint",
    blurb: "Black halftone dots on newsprint paper, on a 45° screen. 0 = off.",
    kind: "fx",
    params: [
      { key: "cell", label: "Dot size", min: 0, max: 40, step: 1, def: 0 },
      { key: "angle", label: "Angle", min: 0, max: 90, step: 1, def: 45 },
    ],
    fx: fx.halftone,
  },
  {
    n: 15,
    id: "dither",
    name: "Dither",
    blurb: "Ordered (Bayer) dither down to a few levels per channel, like an old screen. 0 = off.",
    kind: "fx",
    params: [
      { key: "levels", label: "Levels", min: 0, max: 8, step: 1, def: 0 },
      { key: "px", label: "Pixel size", min: 1, max: 8, step: 1, def: 1 },
    ],
    fx: fx.dither,
  },
  {
    n: 16,
    id: "pixelate",
    name: "Pixelate",
    blurb: "Big square blocks. 0 = off.",
    kind: "fx",
    params: [{ key: "size", label: "Block size", min: 0, max: 100, step: 1, def: 0 }],
    fx: fx.pixelate,
  },
  {
    n: 17,
    id: "sort",
    name: "Pixel Sort",
    blurb: "Glitch: runs of pixels brighter than the cutoff get sorted by brightness, so they smear into streaks. 0 = off.",
    kind: "fx",
    params: [
      { key: "amount", label: "Reach", min: 0, max: 255, step: 1, def: 0 },
      { key: "dir", label: "Direction", min: 0, max: 1, step: 1, def: 0, names: ["Horizontal", "Vertical"] },
    ],
    fx: fx.sort,
  },
  {
    n: 18,
    id: "slit",
    name: "Slit Smear",
    blurb: "Still-photo slit scan: one column (or row) is stretched across the rest of the frame from the slit outward. 0 = off.",
    kind: "fx",
    params: [
      { key: "amount", label: "Smear", min: 0, max: 100, step: 1, def: 0 },
      { key: "pos", label: "Slit position", min: 0, max: 100, step: 1, def: 50 },
      { key: "dir", label: "Direction", min: 0, max: 1, step: 1, def: 0, names: ["Horizontal", "Vertical"] },
    ],
    fx: fx.slit,
  },
];

export const defaults = (t: Tool) => Object.fromEntries(t.params.map((p) => [p.key, p.def])) as P;

/** A tool does nothing when its first (strength) param is at its default. */
export const isDefault = (t: Tool, v: P) =>
  t.id === "shift" ? t.params.every((p) => v[p.key] === p.def) : v[t.params[0].key] === t.params[0].def;

export function identityLut(): Lut {
  const a = new Uint8Array(256);
  for (let i = 0; i < 256; i++) a[i] = i;
  return { r: a, g: a.slice(), b: a.slice() };
}

/** Compose all active LUT tools into one LUT per channel. */
export function buildLut(state: Record<string, P>, enabled: Record<string, boolean>): Lut {
  const out = identityLut();
  for (const t of TOOLS) {
    if (t.kind !== "lut") continue;
    const v = state[t.id];
    if (!v || !enabled[t.id] || isDefault(t, v)) continue;
    for (const c of ["r", "g", "b"] as const) {
      const m = new Uint8Array(256);
      for (let i = 0; i < 256; i++) {
        const y = t.curveCh ? t.curveCh(i / 255, v, c) : t.curve!(i / 255, v);
        m[i] = Math.max(0, Math.min(255, Math.round(y * 255)));
      }
      const ch = out[c];
      for (let i = 0; i < 256; i++) ch[i] = m[ch[i]];
    }
  }
  return out;
}

export function applyLut(src: Uint8ClampedArray, dst: Uint8ClampedArray, lut: Lut) {
  const { r, g, b } = lut;
  for (let i = 0; i < src.length; i += 4) {
    dst[i] = r[src[i]];
    dst[i + 1] = g[src[i + 1]];
    dst[i + 2] = b[src[i + 2]];
    dst[i + 3] = src[i + 3];
  }
}

/** Run the active fx tools in list order, in place. */
export function applyFx(img: ImageData, state: Record<string, P>, enabled: Record<string, boolean>) {
  const scale = Math.max(img.width, img.height) / 1000;
  for (const t of TOOLS) {
    if (t.kind !== "fx" || !t.fx) continue;
    const v = state[t.id];
    if (!v || !enabled[t.id] || isDefault(t, v)) continue;
    t.fx(img, v, scale);
  }
}

export const activeCount = (state: Record<string, P>, enabled: Record<string, boolean>) =>
  TOOLS.filter((t) => enabled[t.id] && !isDefault(t, state[t.id])).length;
