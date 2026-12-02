"use client";

// The 456 Solutions project board: a real cork board on a wall under a desk lamp.
// Every project is a physical object pinned to it. Desktop = objects placed by hand
// (board units, 1u = 1% of board width); phone = the same objects in one pinned column.

import { useCallback, useEffect, useRef, useState } from "react";

export type PadQ = { n: number; q: string; where: string; answers: number };
type Atlas = { cols: number; rows: number; src: string };

const A = "/assets/board/";

function Pin({ c = "red", x = 50, y = 6, k }: { c?: "red" | "yellow" | "blue" | "green" | "white"; x?: number; y?: number; k?: string }) {
  return <i className={`pin pin-${c}`} data-k={k} style={{ left: `${x}%`, top: `${y}%` }} aria-hidden />;
}
function Tape({ x, y, r, w = 28 }: { x: number; y: number; r: number; w?: number }) {
  return <i className="tape" style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, transform: `translate(-50%,-50%) rotate(${r}deg)` }} aria-hidden />;
}

// red string between named pins (desktop only), measured after layout, sagging like real thread
const STRINGS: [string, string][] = [["resume", "sheet"], ["sheet", "nepal"], ["resume", "poster"], ["nepal", "poster"], ["poster", "book"], ["sheet", "pad"]];
function sag(x1: number, y1: number, x2: number, y2: number) {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 + Math.hypot(x2 - x1, y2 - y1) * 0.08;
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} Q${mx.toFixed(2)} ${my.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function TearPad({ qs }: { qs: PadQ[] }) {
  const [i, setI] = useState(0);
  const [torn, setTorn] = useState<{ k: number; q: PadQ; dir: number }[]>([]);
  const k = useRef(0);
  const ac = useRef<AudioContext | null>(null);
  const rip = () => {
    try {
      const a = ac.current || (ac.current = new AudioContext());
      a.resume();
      const len = 0.22, buf = a.createBuffer(1, a.sampleRate * len, a.sampleRate), d = buf.getChannelData(0);
      for (let j = 0; j < d.length; j++) { const t = j / d.length; d[j] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2) * (0.6 + 0.4 * Math.sin(j / 37)); }
      const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
      s.buffer = buf; f.type = "bandpass"; f.frequency.value = 2600; f.Q.value = 0.7; g.gain.value = 0.35;
      s.connect(f).connect(g).connect(a.destination); s.start();
    } catch { /* silent is fine */ }
  };
  const tear = () => {
    if (!qs.length) return;
    rip();
    const id = ++k.current;
    setTorn((t) => [...t.slice(-3), { k: id, q: qs[i], dir: Math.random() < 0.5 ? -1 : 1 }]);
    setTimeout(() => setTorn((t) => t.filter((x) => x.k !== id)), 1300);
    let n = Math.floor(Math.random() * qs.length);
    if (n === i) n = (n + 1) % qs.length;
    setI(n);
  };
  const q = qs[i];
  const page = (p: PadQ) => (
    <>
      <span className="pad-ep">EP {p.n}{p.where ? ` · ${p.where}` : ""}</span>
      <span className="pad-q">{p.q}</span>
    </>
  );
  return (
    <div className="pad">
      <div className="pad-top"><span>QUESTION</span><span>THE DAY</span></div>
      <div className="pad-stack">
        <button className="pad-page" onClick={tear} aria-label={`Today's question: ${q.q}. Tear it off for another`}>
          {page(q)}
          <span className="pad-tear">tear off for another ↺</span>
        </button>
        {torn.map((t) => (
          <div key={t.k} className="pad-page pad-falling" style={{ ["--d" as string]: t.dir }} aria-hidden>{page(t.q)}</div>
        ))}
      </div>
      <a className="pad-watch" href={`/qtd/e/${q.n}/`}>watch {q.answers || ""} strangers answer →</a>
    </div>
  );
}

export default function Board({ pad, faces, atlas, stats }: {
  pad: PadQ[]; faces: number[]; atlas: Atlas;
  stats: { episodes: number; answers: number; countries: number };
}) {
  const board = useRef<HTMLDivElement>(null);
  const target = useRef<[number, number]>([50, 12]);
  const cur = useRef<[number, number]>([50, 12]);
  const raf = useRef(0);
  const [paths, setPaths] = useState<string[]>([]);

  useEffect(() => {
    const measure = () => {
      const el = board.current; if (!el) return;
      const b = el.getBoundingClientRect();
      if (getComputedStyle(el).display === "flex") { setPaths([]); return; }
      const at = (k: string) => {
        const p = el.querySelector(`[data-k="${k}"]`)?.getBoundingClientRect();
        return p ? [((p.left + p.width / 2) - b.left) / b.width * 100, ((p.top + p.height / 2) - b.top) / b.width * 100] : null;
      };
      setPaths(STRINGS.map(([a, z]) => { const p = at(a), q = at(z); return p && q ? sag(p[0], p[1], q[0], q[1]) : ""; }).filter(Boolean));
    };
    measure();
    document.fonts?.ready.then(measure);
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, []);

  const step = useCallback(() => {
    const el = board.current; if (!el) return;
    const [tx, ty] = target.current, c = cur.current;
    c[0] += (tx - c[0]) * 0.06; c[1] += (ty - c[1]) * 0.06;
    el.style.setProperty("--lx", `${c[0].toFixed(2)}%`);
    el.style.setProperty("--ly", `${c[1].toFixed(2)}%`);
    if (Math.abs(tx - c[0]) + Math.abs(ty - c[1]) > 0.05) raf.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || matchMedia("(hover: none)").matches) return;
    const move = (e: PointerEvent) => {
      const r = board.current?.getBoundingClientRect(); if (!r) return;
      // the lamp leans a little toward the pointer, it doesn't follow it
      target.current = [50 + ((e.clientX - r.left) / r.width * 100 - 50) * 0.35, 12 + ((e.clientY - r.top) / r.height * 100 - 30) * 0.25];
      cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(step);
    };
    addEventListener("pointermove", move, { passive: true });
    return () => { removeEventListener("pointermove", move); cancelAnimationFrame(raf.current); };
  }, [step]);

  const tile = (i: number) => ({
    backgroundImage: `url(/qtd/${atlas.src})`,
    backgroundSize: `${atlas.cols * 100}% ${atlas.rows * 100}%`,
    backgroundPosition: `${(i % atlas.cols) / (atlas.cols - 1) * 100}% ${Math.floor(i / atlas.cols) / (atlas.rows - 1) * 100}%`,
  });

  return (
    <main className="wall">
      <div className="frame">
        <div className="cork" ref={board}>
          <svg className="strings" viewBox="0 0 100 68" preserveAspectRatio="none" aria-hidden>
            {paths.map((d, i) => <path key={i} d={d} />)}
          </svg>

          {/* name plate */}
          <div className="it sticker" style={{ ["--x" as string]: 3.2, ["--y" as string]: 3.4, ["--w" as string]: 8.4, ["--r" as string]: -6 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="456 Solutions" />
          </div>
          <div className="it dymo" style={{ ["--x" as string]: 12.6, ["--y" as string]: 6.6, ["--w" as string]: 19, ["--r" as string]: -1.6 }}>
            <span>456 SOLUTIONS</span>
          </div>

          {/* resume */}
          <section className="it card resume" style={{ ["--x" as string]: 3.6, ["--y" as string]: 17.6, ["--w" as string]: 27.6, ["--r" as string]: -1.2 }} aria-label="Resume">
            <Pin c="red" x={50} y={2.4} k="resume" />
            <h1>MICHAEL LINARES</h1>
            <p className="role">Filmmaker &amp; photographer · Brooklyn, NY</p>
            <ul>
              <li><b>Question The Day</b> <em>2025–26</em><br />{stats.episodes} street-interview episodes. {stats.answers.toLocaleString("en-US")} strangers in {stats.countries} countries.</li>
              <li><b>One Question for America</b> <em>2025</em><br />Road-trip documentary. 3 questions, 14 states, Los Angeles to New York.</li>
              <li><b>The Nepal Problem Solver Report</b> <em>2026</em><br />30 minutes from Nepal after the Gen Z protests.</li>
              <li><b>They Said You Can&apos;t</b> <em>2025</em><br />Photography book. 160 full-color pages, 7 sections.</li>
            </ul>
            <p className="contact">
              <a href="https://www.instagram.com/bignosemichael/">IG @bignosemichael</a>
              <a href="https://youtube.com/@bignosemichael">YouTube @bignosemichael</a>
            </p>
          </section>

          {/* Question The Day: contact sheet + tear-off pad + sticky */}
          <a className="it sheet" href="/qtd/" style={{ ["--x" as string]: 34.6, ["--y" as string]: 4.2, ["--w" as string]: 26.4, ["--r" as string]: 1.1 }}>
            <Pin c="yellow" x={50} y={3.4} k="sheet" />
            <span className="edge">456 SAFETY FILM ▸ 14 ▸ 14A ▸ 15 ▸ 15A ▸ 16</span>
            <span className="grid">
              {faces.map((f, i) => <i key={i} style={tile(f)} className={i === 9 ? "circled" : undefined} />)}
            </span>
            <span className="edge">▸ QTD ▸ 202 ROLLS ▸ STREET ▸ NYC + 28 MORE</span>
            <span className="grease">Question The Day</span>
          </a>
          <div className="it padwrap" style={{ ["--x" as string]: 36.4, ["--y" as string]: 35.2, ["--w" as string]: 15.4, ["--r" as string]: -2.2 }}>
            <Pin c="blue" x={50} y={1.6} k="pad" />
            <TearPad qs={pad} />
          </div>
          <a className="it sticky" href="/qtd/" style={{ ["--x" as string]: 53.6, ["--y" as string]: 36.2, ["--w" as string]: 10.6, ["--r" as string]: 3.4 }}>
            <span>{stats.episodes} episodes<br />{stats.answers.toLocaleString("en-US")} strangers<br />{stats.countries} countries</span>
            <span className="small">next one is your question →</span>
          </a>

          {/* Nepal */}
          <a className="it print" href="/nepal" style={{ ["--x" as string]: 66.4, ["--y" as string]: 3.2, ["--w" as string]: 28.6, ["--r" as string]: 1.8 }}>
            <Pin c="green" x={50} y={3} k="nepal" /><Tape x={8} y={4} r={-38} w={22} /><Tape x={92} y={4} r={36} w={22} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${A}nepal.jpg`} alt="" />
            <span className="cap">The Nepal Problem Solver Report <em>2026</em></span>
            <span className="cap2">after the Gen Z protests · 30 min</span>
          </a>

          {/* America */}
          <a className="it poster" href="/america" style={{ ["--x" as string]: 62.8, ["--y" as string]: 32.6, ["--w" as string]: 30, ["--r" as string]: -0.8 }}>
            <Pin c="red" x={50} y={2.6} k="poster" /><Pin c="white" x={4} y={4} /><Pin c="white" x={96} y={4} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/america/film/poster.jpg" alt="One Question for America, a documentary film premiere" />
          </a>
          <a className="it polaroid" href="/america" style={{ ["--x" as string]: 88.4, ["--y" as string]: 22.4, ["--w" as string]: 9.6, ["--r" as string]: 7 }}>
            <Tape x={50} y={2} r={-4} w={46} />
            <span className="ph">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/america/film/s2430.jpg" alt="" />
            </span>
            <span className="hand">Little Rock</span>
          </a>
          <a className="it ticket" href="/america" style={{ ["--x" as string]: 60.8, ["--y" as string]: 56.2, ["--w" as string]: 16.4, ["--r" as string]: -5 }}>
            <Pin c="green" x={8} y={50} />
            <span className="t-l"><b>ADMIT ONE</b><span>Nº 000456</span></span>
            <span className="t-r"><b>ONE QUESTION FOR AMERICA</b><span>First screening · Hoboken Public Library, NJ · June 14th</span></span>
          </a>
          <a className="it map" href="/america" style={{ ["--x" as string]: 80.2, ["--y" as string]: 52.8, ["--w" as string]: 16, ["--r" as string]: 3 }}>
            <Pin c="yellow" x={86} y={12} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${A}map.jpg`} alt="" />
            <span className="hand">LA → NYC, 14 states</span>
          </a>

          {/* the book */}
          <a className="it book" href="/book/" style={{ ["--x" as string]: 6.4, ["--y" as string]: 51.6, ["--w" as string]: 11, ["--r" as string]: -4 }}>
            <Pin c="red" x={50} y={1} k="book" />
            <span className="cover">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${A}book-front.jpg`} alt="They Said You Can't, photography book" />
            </span>
          </a>
          <a className="it sticky sticky-pink" href="/book/" style={{ ["--x" as string]: 19.8, ["--y" as string]: 54.4, ["--w" as string]: 10.4, ["--r" as string]: 4.2 }}>
            <span>They Said You Can&apos;t</span>
            <span className="small">160 pages · digital, standard + deluxe →</span>
          </a>

          <div className="lamp" aria-hidden />
        </div>
      </div>
    </main>
  );
}
