"use client";

// SPLICE: semantic appearance transfer (Tumanyan et al., CVPR 2022) running on this device's GPU.
// Engine: lib/splice/engine.ts (tf.js, WebGPU with WebGL fallback). Nothing is uploaded.

import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";

const MAX_IN = 1024; // inputs are downscaled to this long side
const MODEL_MB = 43;
// "Run on our GPU": the official PyTorch Splice (DINO ViT-B/8) on our RTX 3060, through a private box endpoint
// that only answers on our tailnet. Set at build time for tailnet builds only; the public build leaves it
// empty, so the mode does not exist there.
const GPU_API = (process.env.NEXT_PUBLIC_SPLICE_GPU || "").replace(/\/$/, "");
type Mode = "local" | "gpu";
type GpuState = { reach: "probe" | "ok" | "down"; worker?: string };
type Slot = "a" | "b";
type Phase = "idle" | "loading" | "prep" | "run" | "done" | "error";

function fileToCanvas(file: File): Promise<HTMLCanvasElement> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => {
      const k = Math.min(1, MAX_IN / Math.max(el.naturalWidth, el.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(el.naturalWidth * k);
      c.height = Math.round(el.naturalHeight * k);
      const x = c.getContext("2d")!;
      x.imageSmoothingQuality = "high";
      x.drawImage(el, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c);
    };
    el.onerror = rej;
    el.src = url;
  });
}

function fmt(s: number) {
  if (!isFinite(s)) return "…";
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  return m ? `${m}m ${String(r).padStart(2, "0")}s` : `${r}s`;
}

type Eng = typeof import("@/lib/splice/engine");
let engP: Promise<{ eng: Eng; dino: InstanceType<Eng["Dino"]>; backend: string }> | null = null;
function loadEngine(onModel: (f: number) => void) {
  if (!engP) {
    engP = (async () => {
      const tf = await import("@tensorflow/tfjs-core");
      await import("@tensorflow/tfjs-backend-webgl");
      let backend = "webgl";
      if (typeof navigator !== "undefined" && "gpu" in navigator) {
        try {
          await import("@tensorflow/tfjs-backend-webgpu");
          if (await tf.setBackend("webgpu")) backend = "webgpu";
        } catch {}
      }
      if (backend !== "webgpu") await tf.setBackend("webgl");
      await tf.ready();
      const eng = await import("@/lib/splice/engine");
      const dino = await eng.Dino.load("/models/splice", onModel);
      return { eng, dino, backend: tf.getBackend() };
    })();
    engP.catch(() => (engP = null));
  }
  return engP;
}

export default function Splice() {
  const [img, setImg] = useState<Record<Slot, HTMLCanvasElement | null>>({ a: null, b: null });
  const [steps, setSteps] = useState(1200);
  const [size, setSize] = useState(224);
  const [detail, setDetail] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [prog, setProg] = useState({ step: 0, steps: 0, ms: 0, model: 0 });
  const [err, setErr] = useState("");
  const [backend, setBackend] = useState("");
  const [drag, setDrag] = useState<Slot | null>(null);
  const [phoneish, setPhoneish] = useState(false);
  const [mode, setMode] = useState<Mode>("local");
  const [gpu, setGpu] = useState<GpuState>({ reach: "probe" });
  const [gpuSteps, setGpuSteps] = useState(3000);
  const [queueAhead, setQueueAhead] = useState(0);
  const gpuJob = useRef<string | null>(null);
  const raw = useRef<ImageData | null>(null);
  const outC = useRef<HTMLCanvasElement>(null);
  const stop = useRef(false);
  const fileIn = { a: useRef<HTMLInputElement>(null), b: useRef<HTMLInputElement>(null) };
  const thumb = { a: useRef<HTMLCanvasElement>(null), b: useRef<HTMLCanvasElement>(null) };

  useEffect(() => {
    setPhoneish(/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || window.innerWidth < 760);
    (window as any).__splice = { setFile: (s: Slot, f: File) => load(s, f) }; // test hook
  }, []);

  const load = useCallback(async (slot: Slot, f: File) => {
    if (!f.type.startsWith("image/")) return;
    const c = await fileToCanvas(f);
    setImg((s) => ({ ...s, [slot]: c }));
  }, []);

  // tailnet-only GPU endpoint: probe it; unreachable (public internet, off-tailnet) = mode stays off
  useEffect(() => {
    if (!GPU_API) return;
    let dead = false;
    const probe = async () => {
      try {
        const r = await fetch(`${GPU_API}/api/splice/ping`, { signal: AbortSignal.timeout(4000) });
        const j = await r.json();
        const w = Object.values(j.workers || {}) as { gpu: string }[];
        if (!dead) setGpu({ reach: "ok", worker: w.length ? decodeURIComponent(w[0].gpu || "GPU") : undefined });
      } catch { if (!dead) setGpu({ reach: "down" }); }
    };
    probe();
    const t = setInterval(probe, 20000);
    return () => { dead = true; clearInterval(t); };
  }, []);

  useEffect(() => {
    for (const s of ["a", "b"] as Slot[]) {
      const c = thumb[s].current, src = img[s];
      if (c && src) { c.width = src.width; c.height = src.height; c.getContext("2d")!.drawImage(src, 0, 0); }
    }
  }, [img]);

  const paint = useCallback(async (im: ImageData | null, final: boolean) => {
    const c = outC.current;
    if (!c || !im) return;
    let show = im;
    if (final && img.a && mode === "local") {
      const { eng } = await loadEngine(() => {});
      show = await eng.upscale(im, img.a, MAX_IN, detail);
    }
    c.width = show.width; c.height = show.height;
    c.getContext("2d")!.putImageData(show, 0, 0);
  }, [img.a, detail, mode]);

  useEffect(() => { if (phase === "done") paint(raw.current, true); }, [detail, phase, paint]);

  const pngImageData = async (url: string) => {
    const b = await (await fetch(url, { cache: "no-store" })).blob();
    const bm = await createImageBitmap(b);
    const c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height;
    const x = c.getContext("2d")!; x.drawImage(bm, 0, 0);
    return x.getImageData(0, 0, c.width, c.height);
  };

  const goGpu = async () => {
    if (!img.a || !img.b) return;
    setErr(""); stop.current = false; raw.current = null; gpuJob.current = null;
    setBackend("RTX 3060 · ViT-B/8");
    try {
      setPhase("prep");
      setProg((p) => ({ ...p, step: 0, steps: gpuSteps, ms: 0 }));
      const r = await fetch(`${GPU_API}/api/splice/jobs`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ a: img.a.toDataURL("image/png"), b: img.b.toDataURL("image/png"), steps: gpuSteps, worker: "pc3060" }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      const id: string = j.id; gpuJob.current = id;
      let lastStep = -1;
      for (;;) {
        await new Promise((res) => setTimeout(res, 3000));
        if (stop.current) { await fetch(`${GPU_API}/api/splice/jobs/${id}/cancel`, { method: "POST" }).catch(() => {}); throw new Error("cancelled"); }
        const s = await (await fetch(`${GPU_API}/api/splice/jobs/${id}`, { cache: "no-store" })).json();
        setQueueAhead(s.state === "queued" ? s.ahead || 0 : 0);
        if (s.state === "failed" || s.state === "cancelled") throw new Error(s.error || s.state);
        if (s.state === "done") {
          raw.current = await pngImageData(`${GPU_API}/api/splice/jobs/${id}/result.png`);
          setProg((q) => ({ ...q, step: s.steps, steps: s.steps, ms: s.ms_per_step || q.ms }));
          setPhase("done");
          return;
        }
        if (s.state === "running") {
          setPhase("run");
          setProg((q) => ({ ...q, step: s.step || 0, steps: s.steps, ms: s.ms_per_step || 0 }));
          if (s.step > 0 && s.step !== lastStep) {
            lastStep = s.step;
            try { const im = await pngImageData(`${GPU_API}/api/splice/jobs/${id}/preview.png`); raw.current = im; paint(im, false); } catch {}
          }
        }
      }
    } catch (e: any) {
      console.error(e);
      setErr(String(e?.message || e));
      setPhase("error");
    }
  };

  const go = async () => {
    if (mode === "gpu") return goGpu();
    if (!img.a || !img.b) return;
    setErr(""); stop.current = false; raw.current = null;
    try {
      setPhase("loading");
      const { eng, dino, backend } = await loadEngine((f) => setProg((p) => ({ ...p, model: f })));
      setBackend(backend);
      setPhase("prep");
      setProg((p) => ({ ...p, step: 0, steps, ms: 0 }));
      const res = await eng.splice(dino, img.a, img.b, {
        steps, size, previewEvery: 20,
        onProgress: (p) => {
          setPhase("run");
          setProg((q) => ({ ...q, step: p.step, steps: p.steps, ms: p.msPerStep }));
          if (p.preview) { raw.current = p.preview; paint(p.preview, false); }
        },
        shouldStop: () => stop.current,
      });
      raw.current = res.image;
      setProg((q) => ({ ...q, step: res.steps }));
      setPhase("done");
    } catch (e: any) {
      console.error(e);
      setErr(String(e?.message || e));
      setPhase("error");
    }
  };

  const download = () => {
    const c = outC.current;
    if (!c) return;
    c.toBlob((b) => {
      if (!b) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = "splice.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, "image/png");
  };

  const running = phase === "loading" || phase === "prep" || phase === "run";
  const eta = prog.ms && prog.steps ? ((prog.steps - prog.step) * prog.ms) / 1000 : NaN;

  const drop = (slot: Slot, label: string, hint: string) => (
    <div
      className={`sp-drop${drag === slot ? " drag" : ""}${img[slot] ? " full" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(slot); }}
      onDragLeave={() => setDrag(null)}
      onDrop={(e) => { e.preventDefault(); setDrag(null); const f = e.dataTransfer.files[0]; if (f) load(slot, f); }}
    >
      <button className="sp-drop-in" disabled={running} onClick={() => fileIn[slot].current?.click()}>
        {img[slot] ? <canvas ref={thumb[slot]} /> : <span className="sp-drop-empty"><b>Drop a photo</b><span>or click</span></span>}
      </button>
      <div className="sp-drop-label"><b>{label}</b> <span>{hint}</span></div>
      <input ref={fileIn[slot]} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) load(slot, f); e.target.value = ""; }} />
    </div>
  );

  return (
    <div className="ed-root sp-root">
      <header className="ed-top">
        <a href="/" className="ed-home">456</a>
        <a href="/edit" className="ed-title sp-back">IMAGE EDITOR</a>
        <span className="sp-title">SPLICE</span>
        <div className="ed-actions">
          <button disabled={phase !== "done" && !(phase === "run" && raw.current)} onClick={download}>Download PNG</button>
        </div>
      </header>

      <main className="ed-stage sp-stage">
        <div className="sp-ins">
          {drop("a", "STRUCTURE", "layout + shapes")}
          <span className="sp-plus">+</span>
          {drop("b", "APPEARANCE", "colors + textures")}
        </div>
        <div className="sp-out">
          <canvas ref={outC} className={`ed-canvas${raw.current || running ? "" : " sp-hide"}`} />
          {!raw.current && !running && (
            <div className="sp-out-empty">
              <b>Result</b>
              <span>keeps the structure photo's layout, takes the appearance photo's look</span>
            </div>
          )}
          {running && !raw.current && (
            <div className="sp-out-empty">
              <b>{phase === "loading" ? `Loading model ${Math.round(prog.model * MODEL_MB)} / ${MODEL_MB} MB`
                : mode === "gpu" ? (phase === "prep" && queueAhead ? `Waiting in line (${queueAhead} ahead)` : gpu.worker ? "Starting on the GPU…" : "Waiting for the GPU PC to come online…")
                : "Reading both photos…"}</b>
            </div>
          )}
        </div>
      </main>

      <aside className="ed-side">
        <section className="ed-panel">
          <div className="ed-panel-h"><span>SPLICE</span></div>
          <p className="ed-blurb">
            Trains a small network from scratch on your two photos. It learns to keep the structure photo&apos;s
            layout while matching the appearance photo&apos;s look, judged by a vision transformer (DINO).
            {" "}{mode === "gpu" ? "In this mode both photos go to our GPU box and are deleted after 3 days." : "Runs on your GPU; nothing is uploaded."}
          </p>
          {GPU_API && gpu.reach === "ok" && (
            <div className="sp-mode" role="tablist">
              <button className={mode === "local" ? "on" : ""} disabled={running} onClick={() => setMode("local")}>This device</button>
              <button className={mode === "gpu" ? "on" : ""} disabled={running} onClick={() => setMode("gpu")}>Run on our GPU</button>
            </div>
          )}
          {mode === "gpu" && (
            <p className="ed-blurb sp-gpu-note">
              Sends both photos to our RTX 3060 over our private network and runs the paper&apos;s own code at full
              quality (DINO ViT-B/8, full-size photo). {gpu.worker ? <>GPU online: <b>{gpu.worker}</b>.</> : <b>The GPU PC is offline right now; your job waits until it is back.</b>}
            </p>
          )}
          {phoneish && mode === "local" && <p className="sp-warn">On a phone this is slow (several minutes or more) and can run out of memory. A laptop or desktop is much faster.</p>}

          {mode === "gpu" ? (
            <div className="ed-param">
              <div className="ed-param-h"><span>Steps</span><b className="sp-num">{gpuSteps}</b></div>
              <input type="range" min={500} max={10000} step={500} value={gpuSteps} disabled={running} onChange={(e) => setGpuSteps(+e.target.value)} />
              <div className="ed-param-ends"><span>quick</span><span>paper (10000)</span></div>
            </div>
          ) : (<>
          <div className="ed-param">
            <div className="ed-param-h"><span>Steps</span><b className="sp-num">{steps}</b></div>
            <input type="range" min={200} max={4000} step={100} value={steps} disabled={running} onChange={(e) => setSteps(+e.target.value)} />
            <div className="ed-param-ends"><span>quick</span><span>thorough</span></div>
          </div>
          <div className="ed-param">
            <div className="ed-param-h"><span>Working size</span><b className="sp-num">{size} px</b></div>
            <input type="range" min={160} max={320} step={32} value={size} disabled={running} onChange={(e) => setSize(+e.target.value)} />
            <div className="ed-param-ends"><span>faster</span><span>sharper</span></div>
          </div>
          </>)}

          {!running ? (
            <button className="sp-go" disabled={!img.a || !img.b} onClick={go}>GO</button>
          ) : (
            <button className="sp-go sp-cancel" onClick={() => (stop.current = true)}>Cancel</button>
          )}

          {(running || phase === "done") && (
            <div className="sp-prog">
              <div className="sp-bar"><i style={{ width: `${phase === "loading" ? prog.model * 100 : (100 * prog.step) / Math.max(1, prog.steps)}%` }} /></div>
              <div className="ed-clip">
                <span>step <b>{prog.step}</b> / {prog.steps}</span>
                <span>{phase === "done" ? "done" : <>ETA <b>{fmt(eta)}</b></>}</span>
              </div>
              {prog.ms > 0 && <div className="ed-clip"><span>{Math.round(prog.ms)} ms / step</span><span>{backend.toUpperCase()}</span></div>}
            </div>
          )}

          {phase === "done" && mode === "local" && (
            <div className="ed-param">
              <div className="ed-param-h"><span>Detail from structure</span><b className="sp-num">{Math.round(detail * 100)}%</b></div>
              <input type="range" min={0} max={1} step={0.05} value={detail} onChange={(e) => setDetail(+e.target.value)} />
              <div className="ed-param-ends"><span>pure result</span><span>sharp edges</span></div>
            </div>
          )}
          {err && <p className="sp-warn">Stopped: {err}</p>}

          <p className="ed-blurb sp-cite">
            Method: <a href="https://arxiv.org/abs/2201.00424" target="_blank" rel="noreferrer">Splicing ViT Features for Semantic Appearance Transfer</a>,
            Tumanyan, Bar-Tal, Bagon, Dekel (CVPR 2022). Features: {mode === "gpu" ? "DINO ViT-B/8, the paper's model" : "DINO ViT-S/16"} (Meta, Apache-2.0).
            Works best when both photos show the same kind of thing (two cows, two landscapes).
          </p>
        </section>
      </aside>
    </div>
  );
}
