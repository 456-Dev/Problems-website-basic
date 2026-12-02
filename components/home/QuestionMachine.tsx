"use client";

// THE QUESTION MACHINE: pull the lever, it rolls through every Question The Day
// we've asked on the street, a stranger's face flickers past, and it lands on one.
// Faces come from the QTD face atlas (public/qtd/media/atlas.webp, 72px tiles).

import { useCallback, useEffect, useRef, useState } from "react";

export type MachineQ = { n: number; q: string; where: string; answers: number; tiles: number[] };
type Atlas = { tile: number; cols: number; rows: number; src: string };

const ROLL_MS = 1900;

function ease(t: number) { return 1 - Math.pow(1 - t, 3); }

export default function QuestionMachine({ qs, atlas, allTiles }: { qs: MachineQ[]; atlas: Atlas; allTiles: number; }) {
  const [cur, setCur] = useState(0);              // index into qs currently shown
  const [face, setFace] = useState(qs[0]?.tiles[0] ?? 0);
  const [rolling, setRolling] = useState(false);
  const [pulled, setPulled] = useState(false);
  const [count, setCount] = useState(0);
  const raf = useRef(0);
  const audio = useRef<AudioContext | null>(null);

  const tick = useCallback((f: number, len = 0.025, vol = 0.05) => {
    const a = audio.current; if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = "square"; o.frequency.value = f;
    g.gain.setValueAtTime(vol, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + len);
    o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + len);
  }, []);

  const pull = useCallback(() => {
    if (rolling || !qs.length) return;
    try {
      audio.current = audio.current || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      audio.current.resume();
    } catch { /* no sound, fine */ }
    setPulled(true); setTimeout(() => setPulled(false), 380);
    setRolling(true);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let target = Math.floor(Math.random() * qs.length);
    if (target === cur) target = (target + 1) % qs.length;
    const t0 = performance.now(), dur = reduce ? 0 : ROLL_MS;
    let last = -1;
    const step = (now: number) => {
      const p = dur ? Math.min(1, (now - t0) / dur) : 1;
      // ~40 flips total, slowing down; each flip = a random question + random face
      const k = Math.floor(ease(p) * 40);
      if (k !== last && p < 1) {
        last = k;
        setCur(Math.floor(Math.random() * qs.length));
        setFace(Math.floor(Math.random() * allTiles));
        tick(520 + Math.random() * 260);
      }
      if (p < 1) { raf.current = requestAnimationFrame(step); return; }
      const hit = qs[target];
      setCur(target);
      setFace(hit.tiles.length ? hit.tiles[Math.floor(Math.random() * hit.tiles.length)] : Math.floor(Math.random() * allTiles));
      setRolling(false);
      setCount((c) => c + 1);
      tick(880, 0.12, 0.07); setTimeout(() => tick(1320, 0.22, 0.06), 90);
    };
    raf.current = requestAnimationFrame(step);
  }, [rolling, qs, cur, allTiles, tick]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.code !== "Space" || (e.target as HTMLElement)?.closest("input,textarea,button,a")) return;
      e.preventDefault(); pull();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [pull]);

  const q = qs[cur];

  return (
    <section className={`qm${rolling ? " qm-rolling" : ""}`} aria-label="The question machine">
      <div className="qm-box">
        <div className="qm-head">
          <span>THE QUESTION MACHINE</span>
          <span className="qm-lights" aria-hidden>{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.11}s` }} />)}</span>
        </div>
        <div className="qm-window">
          <div
            className="qm-face"
            aria-hidden
            style={{
              backgroundImage: `url(/qtd/${atlas.src})`,
              ["--cols" as string]: atlas.cols, ["--rows" as string]: atlas.rows,
              ["--c" as string]: face % atlas.cols, ["--r" as string]: Math.floor(face / atlas.cols),
            }}
          />
          <div className="qm-text" aria-live="polite">
            <span className="qm-ep">EP {q.n}{q.where ? ` · ${q.where}` : ""}</span>
            <span className="qm-q" key={rolling ? undefined : `${q.n}-${count}`}>{q.q}</span>
          </div>
        </div>
        <div className="qm-foot">
          <button className="qm-pull" onClick={pull} disabled={rolling}>
            {rolling ? "ROLLING…" : count ? "PULL AGAIN" : "PULL FOR A QUESTION"}
          </button>
          <a className={`qm-watch${rolling ? " qm-off" : ""}`} href={`/qtd/e/${q.n}/`} tabIndex={rolling ? -1 : 0}>
            {q.answers ? `Watch ${q.answers} strangers answer →` : "Watch them answer →"}
          </a>
        </div>
      </div>
      <button className={`qm-lever${pulled ? " qm-down" : ""}`} onClick={pull} disabled={rolling} aria-label="Pull the lever">
        <span className="qm-stick" /><span className="qm-ball" />
      </button>
    </section>
  );
}
