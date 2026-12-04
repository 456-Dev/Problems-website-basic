// Tool registry for the 456 image editor.
// Every tool is numbered (001–100). Tools of kind "lut" build a 256-entry
// lookup table per channel; the pipeline chains them in list order.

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
};

export type Tool = {
  n: number;
  id: string;
  name: string;
  blurb: string;
  kind: "lut";
  params: Param[];
  /** Curve as a function on 0..1 → 0..1 (unclamped; pipeline clamps). */
  curve: (x: number, p: Record<string, number>) => number;
  /** Optional per-channel curve; overrides `curve` when present. */
  curveCh?: (x: number, p: Record<string, number>, ch: Ch) => number;
};

export const TOTAL_TOOLS = 100;

export const wrap = (v: number) => ((Math.round(v) % 256) + 256) % 256;

export const TOOLS: Tool[] = [
  {
    n: 1,
    id: "shift",
    name: "Curve Shift",
    blurb:
      "Slides the straight curve left or right and wraps it around. Right brightens: tones pushed past white start over at black and climb again. Left darkens: tones pushed past black start over at white. Every brightness stays on the line, so a full gradient keeps the same average. Drag the graph sideways or up and down. Red, Green and Blue each wrap on their own on top of All.",
    kind: "lut",
    params: [
      { key: "shift", label: "All", min: -255, max: 255, step: 1, def: 0 },
      { key: "r", label: "Red", min: -255, max: 255, step: 1, def: 0, color: "#ff4040" },
      { key: "g", label: "Green", min: -255, max: 255, step: 1, def: 0, color: "#40e040" },
      { key: "b", label: "Blue", min: -255, max: 255, step: 1, def: 0, color: "#4080ff" },
    ],
    // y = (x + s) mod 256 : the identity line slid sideways (= slid up), wrapped (sawtooth). No clipping.
    curve: (x, p) => wrap(Math.round(x * 255) + p.shift) / 255,
    curveCh: (x, p, ch) => wrap(Math.round(x * 255) + p.shift + p[ch]) / 255,
  },
];

export const defaults = (t: Tool) =>
  Object.fromEntries(t.params.map((p) => [p.key, p.def])) as Record<string, number>;

export const isDefault = (t: Tool, v: Record<string, number>) =>
  t.params.every((p) => v[p.key] === p.def);

export function identityLut(): Lut {
  const a = new Uint8Array(256);
  for (let i = 0; i < 256; i++) a[i] = i;
  return { r: a, g: a.slice(), b: a.slice() };
}

/** Compose all active tools into one LUT per channel. */
export function buildLut(state: Record<string, Record<string, number>>, enabled: Record<string, boolean>): Lut {
  const out = identityLut();
  for (const t of TOOLS) {
    const v = state[t.id];
    if (!v || !enabled[t.id] || isDefault(t, v)) continue;
    for (const c of ["r", "g", "b"] as const) {
      const m = new Uint8Array(256);
      for (let i = 0; i < 256; i++) {
        const y = t.curveCh ? t.curveCh(i / 255, v, c) : t.curve(i / 255, v);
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
