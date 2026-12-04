"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TOOLS, TOTAL_TOOLS, defaults, buildLut, applyLut, type Tool } from "./tools";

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
      ctx.putImageData(before ? prev : out.current, 0, 0);
      // clip stats: any channel at the floor / ceiling that wasn't already
      const s = prev.data, o = out.current.data;
      let lo = 0, hi = 0;
      for (let i = 0; i < o.length; i += 4) {
        if ((o[i] === 0 && s[i] > 0) || (o[i + 1] === 0 && s[i + 1] > 0) || (o[i + 2] === 0 && s[i + 2] > 0)) lo++;
        if ((o[i] === 255 && s[i] < 255) || (o[i + 1] === 255 && s[i + 1] < 255) || (o[i + 2] === 255 && s[i + 2] < 255)) hi++;
      }
      const n = o.length / 4;
      setClip({ lo: (100 * lo) / n, hi: (100 * hi) / n });
    });
    return () => cancelAnimationFrame(raf);
  }, [img, lut, before]);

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
        <ol className="ed-tools">
          {TOOLS.map((t) => (
            <li key={t.id}>
              <button className={t.id === active ? "on" : ""} onClick={() => setActive(t.id)}>
                <i>{pad(t.n)}</i> {t.name}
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

          {tool.id === "shift" && (
            <ShiftGraph hist={hist} shift={state.shift.shift} onShift={(v) => set(tool, "shift", v)} />
          )}

          {tool.params.map((p) => (
            <div className="ed-param" key={p.key}>
              <div className="ed-param-h">
                <span>{p.label}</span>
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
              <div className="ed-param-ends">
                <span>← clip highs</span>
                <span>clip lows →</span>
              </div>
            </div>
          ))}

          <p className="ed-blurb">{tool.blurb}</p>

          <div className="ed-clip">
            <span>
              to black <b>{clip.lo.toFixed(1)}%</b>
            </span>
            <span>
              to white <b>{clip.hi.toFixed(1)}%</b>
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

/** 256×256 curve view: histogram, the shifted line, and the clipped zones. Drag sideways to slide it. */
function ShiftGraph({ hist, shift, onShift }: { hist: number[] | null; shift: number; onShift: (v: number) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const start = useRef<{ x: number; s: number } | null>(null);
  // y = x − s, in 0..255 coords (SVG y flipped).
  const s = shift;
  const y = (x: number) => 255 - Math.max(0, Math.min(255, x - s));
  const xs = [0, ...(s > 0 ? [s] : []), ...(s < 0 ? [255 + s] : []), 255];
  const line = xs.map((x, i) => `${i ? "L" : "M"}${x} ${y(x)}`).join(" ");
  const histPath = hist
    ? "M0 255 " + hist.map((h, i) => `L${i} ${255 - h * 200}`).join(" ") + " L255 255 Z"
    : "";

  return (
    <svg
      ref={ref}
      className="ed-graph"
      viewBox="-14 -14 283 283"
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture?.(e.pointerId);
        start.current = { x: e.clientX, s };
      }}
      onPointerMove={(e) => {
        if (!start.current || !ref.current) return;
        const k = 283 / ref.current.getBoundingClientRect().width;
        onShift(Math.max(-255, Math.min(255, Math.round(start.current.s + (e.clientX - start.current.x) * k))));
      }}
      onPointerUp={() => (start.current = null)}
      onDoubleClick={() => onShift(0)}
    >
      <rect x="-14" y="-14" width="283" height="283" className="g-frame" />
      <rect x="0" y="0" width="255" height="255" className="g-bg" />
      {[64, 128, 192].map((v) => (
        <g key={v} className="g-grid">
          <line x1={v} y1="0" x2={v} y2="255" />
          <line x1="0" y1={v} x2="255" y2={v} />
        </g>
      ))}
      {histPath && <path d={histPath} className="g-hist" />}
      {s > 0 && <rect x="0" y="0" width={s} height="255" className="g-clip-lo" />}
      {s < 0 && <rect x={255 + s} y="0" width={-s} height="255" className="g-clip-hi" />}
      <line x1="0" y1="255" x2="255" y2="0" className="g-ident" />
      <path d={line} className="g-line" />
      {xs.slice(1, -1).map((x) => (
        <circle key={x} cx={x} cy={y(x)} r="5" className="g-knee" />
      ))}
    </svg>
  );
}
