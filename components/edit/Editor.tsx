"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { TOOLS, TOTAL_TOOLS, defaults, buildLut, applyLut, applyFx, isDefault, wrap, type Tool } from "./tools";

const PREVIEW_MAX = 2048;

type Img = { name: string; full: HTMLCanvasElement; prev: ImageData };

function pad(n: number) {
  return String(n).padStart(3, "0");
}

export default function Editor() {
  const [img, setImg] = useState<Img | null>(null);
  const [state, setState] = useState<Record<string, Record<string, number>>>(() =>
    Object.fromEntries(TOOLS.map((t) => [t.id, defaults(t)]))
  );
  const [enabled, setEnabled] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(TOOLS.map((t) => [t.id, true]))
  );
  const [active, setActive] = useState(TOOLS[0].id);
  const [before, setBefore] = useState(false);
  const [drag, setDrag] = useState(false);
  const [clip, setClip] = useState({ lo: 0, hi: 0 });
  const [busy, setBusy] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const out = useRef<ImageData | null>(null);

  const lut = useMemo(() => buildLut(state, enabled), [state, enabled]);

  // Source luminance histogram (preview res).
  const hist = useMemo(() => {
    if (!img) return null;
    const h = new Float64Array(256);
    const d = img.prev.data;
    for (let i = 0; i < d.length; i += 4) h[Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])]++;
    const m = Math.max(...Array.from(h).slice(1, 255), 1);
    return Array.from(h, (v) => Math.min(1, Math.sqrt(v / m)));
  }, [img]);

  const load = useCallback((file: File) => {
    if (!file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => {
      const full = document.createElement("canvas");
      full.width = el.naturalWidth;
      full.height = el.naturalHeight;
      full.getContext("2d")!.drawImage(el, 0, 0);
      const k = Math.min(1, PREVIEW_MAX / Math.max(full.width, full.height));
      const pc = document.createElement("canvas");
      pc.width = Math.round(full.width * k);
      pc.height = Math.round(full.height * k);
      const px = pc.getContext("2d", { willReadFrequently: true })!;
      px.imageSmoothingQuality = "high";
      px.drawImage(full, 0, 0, pc.width, pc.height);
      out.current = null;
      setImg({ name: file.name.replace(/\.[^.]+$/, ""), full, prev: px.getImageData(0, 0, pc.width, pc.height) });
      URL.revokeObjectURL(url);
    };
    el.src = url;
  }, []);

  // Render preview.
  useEffect(() => {
    const c = view.current;
    if (!c || !img) return;
    const raf = requestAnimationFrame(() => {
      const { prev } = img;
      if (c.width !== prev.width || c.height !== prev.height) {
        c.width = prev.width;
        c.height = prev.height;
      }
      const ctx = c.getContext("2d")!;
      if (!out.current || out.current.width !== prev.width) out.current = new ImageData(prev.width, prev.height);
      applyLut(prev.data, out.current.data, lut);
      applyFx(out.current, state, enabled);
      ctx.putImageData(before ? prev : out.current, 0, 0);
      // average brightness before / after (all channels)
      const s = prev.data, o = out.current.data;
      let a = 0, b = 0;
      for (let i = 0; i < o.length; i += 4) {
        a += s[i] + s[i + 1] + s[i + 2];
        b += o[i] + o[i + 1] + o[i + 2];
      }
      const n = (o.length / 4) * 3;
      setClip({ lo: a / n, hi: b / n });
    });
    return () => cancelAnimationFrame(raf);
  }, [img, lut, before, state, enabled]);

  // Paste, drop, before/after key.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files || []).find((f) => f.type.startsWith("image/"));
      if (f) load(f);
    };
    const kd = (e: KeyboardEvent) => {
      if (e.key === "\\" || (e.key.toLowerCase() === "b" && !(e.target instanceof HTMLInputElement))) setBefore(true);
    };
    const ku = (e: KeyboardEvent) => {
      if (e.key === "\\" || e.key.toLowerCase() === "b") setBefore(false);
    };
    window.addEventListener("paste", paste);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    return () => {
      window.removeEventListener("paste", paste);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
    };
  }, [load]);

  const set = (t: Tool, key: string, v: number) =>
    setState((s) => ({ ...s, [t.id]: { ...s[t.id], [key]: v } }));

  const exportImg = async (type: "image/png" | "image/jpeg") => {
    if (!img) return;
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30));
    const { full } = img;
    const c = document.createElement("canvas");
    c.width = full.width;
    c.height = full.height;
    const ctx = c.getContext("2d")!;
    const src = full.getContext("2d")!.getImageData(0, 0, full.width, full.height);
    const dst = ctx.createImageData(full.width, full.height);
    applyLut(src.data, dst.data, lut);
    applyFx(dst, state, enabled);
    ctx.putImageData(dst, 0, 0);
    c.toBlob(
      (b) => {
        setBusy(false);
        if (!b) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(b);
        a.download = `${img.name}-456.${type === "image/png" ? "png" : "jpg"}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      },
      type,
      0.95
    );
  };

  const tool = TOOLS.find((t) => t.id === active)!;

  return (
    <div
      className="ed-root"
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files[0];
        if (f) load(f);
      }}
    >
      <header className="ed-top">
        <a href="/" className="ed-home">456</a>
        <span className="ed-title">IMAGE EDITOR</span>
        <span className="ed-count">
          {TOOLS.length} / {TOTAL_TOOLS} tools
        </span>
        <div className="ed-actions">
          <button onClick={() => fileIn.current?.click()}>Open</button>
          <button disabled={!img} onPointerDown={() => setBefore(true)} onPointerUp={() => setBefore(false)} onPointerLeave={() => setBefore(false)}>
            Hold: before
          </button>
          <button disabled={!img || busy} onClick={() => exportImg("image/jpeg")}>{busy ? "…" : "Save JPG"}</button>
          <button disabled={!img || busy} onClick={() => exportImg("image/png")}>PNG</button>
        </div>
        <input
          ref={fileIn}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) load(f);
            e.target.value = "";
          }}
        />
      </header>

      <main className={`ed-stage${drag ? " drag" : ""}`}>
        {img ? (
          <canvas ref={view} className="ed-canvas" />
        ) : (
          <button className="ed-empty" onClick={() => fileIn.current?.click()}>
            <b>Drop a photo</b>
            <span>or click to open · or paste</span>
          </button>
        )}
        {before && img && <span className="ed-badge">BEFORE</span>}
      </main>

      <aside className="ed-side">
        <a href="/splice" className="ed-card">
          <b>SPLICE</b>
          <span>Mix two photos: one gives the structure, the other the look</span>
        </a>
        <ol className="ed-tools">
          {TOOLS.map((t) => (
            <li key={t.id}>
              <button className={t.id === active ? "on" : ""} onClick={() => setActive(t.id)}>
                <i>{pad(t.n)}</i> {t.name}
                {enabled[t.id] && !isDefault(t, state[t.id]) && <b className="ed-dot" />}
              </button>
            </li>
          ))}
          <li className="ed-soon">
            <i>{pad(TOOLS.length + 1)}–{pad(TOTAL_TOOLS)}</i> coming
          </li>
        </ol>

        <section className="ed-panel">
          <div className="ed-panel-h">
            <span>
              <i>{pad(tool.n)}</i> {tool.name}
            </span>
            <label className="ed-toggle">
              <input
                type="checkbox"
                checked={enabled[tool.id]}
                onChange={(e) => setEnabled((s) => ({ ...s, [tool.id]: e.target.checked }))}
              />
              on
            </label>
          </div>

          {tool.kind === "lut" && tool.id !== "shift" && <CurveGraph tool={tool} v={state[tool.id]} />}
          {tool.id === "shift" && (
            <ShiftGraph hist={hist} v={state.shift} onShift={(k, v) => set(tool, k, v)} />
          )}

          {tool.params.map((p) => (
            <div className="ed-param" key={p.key} style={p.color ? ({ "--acc": p.color } as React.CSSProperties) : undefined}>
              <div className="ed-param-h">
                <span style={p.color ? { color: p.color } : undefined}>
                  {p.label}
                  {p.names && <em className="ed-name"> {p.names[state[tool.id][p.key]]}</em>}
                </span>
                <input
                  type="number"
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  value={state[tool.id][p.key]}
                  onChange={(e) => set(tool, p.key, clampNum(+e.target.value, p.min, p.max))}
                />
              </div>
              <input
                type="range"
                min={p.min}
                max={p.max}
                step={p.step}
                value={state[tool.id][p.key]}
                onChange={(e) => set(tool, p.key, +e.target.value)}
                onDoubleClick={() => set(tool, p.key, p.def)}
              />
              {p.ends && (
                <div className="ed-param-ends">
                  <span>{p.ends[0]}</span>
                  <span>{p.ends[1]}</span>
                </div>
              )}
            </div>
          ))}

          <p className="ed-blurb">{tool.blurb}</p>

          <div className="ed-clip">
            <span>
              avg brightness <b>{clip.lo.toFixed(1)}</b> → <b>{clip.hi.toFixed(1)}</b>
            </span>
          </div>

          <button className="ed-reset" onClick={() => setState((s) => ({ ...s, [tool.id]: defaults(tool) }))}>
            Reset
          </button>
        </section>
      </aside>
    </div>
  );
}

function clampNum(v: number, lo: number, hi: number) {
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : 0;
}

/** 256×256 curve view: histogram + the wrapped line(s). Drag sideways OR up/down to slide; pick which band the drag moves. */
const BANDS = [
  { k: "shift", label: "All", color: "#ff0" },
  { k: "r", label: "R", color: "#ff4040" },
  { k: "g", label: "G", color: "#40e040" },
  { k: "b", label: "B", color: "#4080ff" },
] as const;

function sawPath(s: number) {
  s = wrap(s);
  const segs: [number, number, number, number][] = s === 0 ? [[0, 0, 255, 255]] : [[0, s, 255 - s, 255], [256 - s, 0, 255, s - 1]];
  return segs.map(([x1, y1, x2, y2]) => `M${x1} ${255 - y1} L${x2} ${255 - y2}`).join(" ");
}

function ShiftGraph({ hist, v, onShift }: { hist: number[] | null; v: Record<string, number>; onShift: (k: string, v: number) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const [band, setBand] = useState<string>("shift");
  const start = useRef<{ x: number; y: number; s: number } | null>(null);
  const tot = { r: v.shift + v.r, g: v.shift + v.g, b: v.shift + v.b };
  const same = wrap(tot.r) === wrap(tot.g) && wrap(tot.g) === wrap(tot.b);
  const histPath = hist ? "M0 255 " + hist.map((h, i) => `L${i} ${255 - h * 200}`).join(" ") + " L255 255 Z" : "";

  return (
    <div className="ed-graph-wrap">
      <div className="ed-bands">
        {BANDS.map((b) => (
          <button key={b.k} className={band === b.k ? "on" : ""} style={{ "--acc": b.color } as React.CSSProperties} onClick={() => setBand(b.k)}>
            {b.label}
          </button>
        ))}
      </div>
      <svg
        ref={ref}
        className="ed-graph"
        viewBox="-14 -14 283 283"
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          start.current = { x: e.clientX, y: e.clientY, s: v[band] };
        }}
        onPointerMove={(e) => {
          if (!start.current || !ref.current) return;
          const k = 283 / ref.current.getBoundingClientRect().width;
          // right = brighter, up = brighter (same thing for a wrapped slope-1 line)
          const d = (e.clientX - start.current.x - (e.clientY - start.current.y)) * k;
          onShift(band, Math.max(-255, Math.min(255, Math.round(start.current.s + d))));
        }}
        onPointerUp={() => (start.current = null)}
        onDoubleClick={() => onShift(band, 0)}
      >
        <rect x="-14" y="-14" width="283" height="283" className="g-frame" />
        <rect x="0" y="0" width="255" height="255" className="g-bg" />
        {[64, 128, 192].map((g) => (
          <g key={g} className="g-grid">
            <line x1={g} y1="0" x2={g} y2="255" />
            <line x1="0" y1={g} x2="255" y2={g} />
          </g>
        ))}
        {histPath && <path d={histPath} className="g-hist" />}
        <line x1="0" y1="255" x2="255" y2="0" className="g-ident" />
        <defs>
          <clipPath id="gbox"><rect x="0" y="0" width="255" height="255" /></clipPath>
        </defs>
        {same ? (
          <path d={sawPath(tot.r)} className="g-line" clipPath="url(#gbox)" />
        ) : (
          (["r", "g", "b"] as const).map((c) => (
            <path key={c} d={sawPath(tot[c])} className={`g-line g-${c}`} clipPath="url(#gbox)" />
          ))
        )}
      </svg>
    </div>
  );
}

/** Read-only curve view for LUT tools. */
function CurveGraph({ tool, v }: { tool: Tool; v: Record<string, number> }) {
  let d = "";
  for (let i = 0; i < 256; i++) {
    const y = Math.max(0, Math.min(1, tool.curve!(i / 255, v))) * 255;
    d += `${i ? "L" : "M"}${i} ${255 - y} `;
  }
  return (
    <svg className="ed-graph ro" viewBox="-14 -14 283 283">
      <rect x="-14" y="-14" width="283" height="283" className="g-frame" />
      <rect x="0" y="0" width="255" height="255" className="g-bg" />
      {[64, 128, 192].map((g) => (
        <g key={g} className="g-grid">
          <line x1={g} y1="0" x2={g} y2="255" />
          <line x1="0" y1={g} x2="255" y2={g} />
        </g>
      ))}
      <line x1="0" y1="255" x2="255" y2="0" className="g-ident" />
      <path d={d} className="g-line" />
    </svg>
  );
}
