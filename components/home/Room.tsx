"use client";
import { useEffect, useRef, useState } from "react";

export type Work = {
  id: string; href: string; kind: string; year: string; title: string; line: string; go: string;
  art: "print" | "green" | "faces" | "poster" | "book" | "onion"; img?: string; pos?: string;
};
type Tile = { backgroundImage: string; backgroundSize: string; backgroundPosition: string };

// book leaves: [front page, back page]; leaf 0 = the cover (its back is the endpaper)
const LEAVES: [number, number][] = [[0, 0], [1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [11, 1]];

export default function Room({ works, faces, tagline }: { works: Work[]; faces: Tile[]; tagline: string }) {
  const room = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState(0);          // how many lights are on (power-up sequence)
  const [hot, setHot] = useState<string | null>(null);
  const [open, setOpen] = useState(false);   // book fanned open by a click
  const [shown, setShown] = useState<number[]>(() => Array.from({ length: 25 }, (_, k) => k % faces.length));
  const [flip, setFlip] = useState(-1);

  // every ~1.3 s one face on the wall swaps for another stranger
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || faces.length <= 25) return;
    let next = 25;
    const t = setInterval(() => {
      const slot = Math.floor(Math.random() * 25);
      setFlip(slot);
      setTimeout(() => {
        setShown((s) => { const c = s.slice(); c[slot] = next % faces.length; next++; return c; });
        setFlip(-1);
      }, 260);
    }, 1300);
    return () => clearInterval(t);
  }, [faces.length]);

  // lights clunk on one by one
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setLit(works.length); return; }
    const ts = works.map((_, i) => setTimeout(() => setLit(i + 1), 450 + i * 380));
    return () => ts.forEach(clearTimeout);
  }, [works.length]);

  // flashlight follows the pointer; objects lean toward it
  useEffect(() => {
    const el = room.current; if (!el) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
        el.style.setProperty("--tx", `${((e.clientX / window.innerWidth) - 0.5).toFixed(3)}`);
        el.style.setProperty("--ty", `${((e.clientY / window.innerHeight) - 0.5).toFixed(3)}`);
      });
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);

  // on phones, the piece in the middle of the screen gets the light
  useEffect(() => {
    if (!window.matchMedia("(max-width: 820px)").matches) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) setHot((e.target as HTMLElement).dataset.id || null);
    }), { rootMargin: "-45% 0px -45% 0px" });
    document.querySelectorAll(".sr-work").forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, []);

  return (
    <div ref={room} className={`sr${hot ? " sr-focus" : ""}`}>
      <span className="sr-torch" aria-hidden />
      <header className="sr-wall">
        <h1 className="sr-name">456 Solutions</h1>
        <p className="sr-sub">{tagline}</p>
      </header>

      <div className="sr-floor" aria-hidden />

      <ol className="sr-works">
        {works.map((w, i) => (
          <li key={w.id} data-id={w.id}
            className={`sr-work sr-${w.art}${i < lit ? " on" : ""}${hot === w.id ? " hot" : ""}`}
            onPointerEnter={() => setHot(w.id)}
            onPointerLeave={() => { setHot(null); if (w.art === "book") setOpen(false); }}>
            <a href={w.href} onFocus={() => setHot(w.id)} onBlur={() => setHot(null)}
              className={w.art === "book" && open ? "open" : undefined}
              onClick={(e) => {
                // the book: first click fans the pages out, second click opens it
                if (w.art === "book" && !open) { e.preventDefault(); setOpen(true); setHot(w.id); }
              }}>
              <span className="sr-lamp" aria-hidden />
              <span className="sr-beam" aria-hidden><i /><i /><i /><i /><i /></span>
              <span className="sr-obj">
                {w.art === "faces" ? (
                  <span className="sr-facewall">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="sr-qtdlogo" src="/logo.png" alt="Question The Day" />
                    <span className="sr-grid">{shown.map((f, k) => <i key={k} style={faces[f]} className={k === flip ? "fl" : undefined} />)}</span>
                  </span>
                ) : w.art === "green" ? (
                  <span className="sr-green">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={w.img} alt="" />
                    <span className="sr-gtitle">The Nepal Problem Solver Report</span>
                  </span>
                ) : w.art === "onion" ? (
                  // the onion of /problems: his rings only (category · group · tag), no faces
                  <span className="sr-onionplate">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={w.img} alt="" />
                  </span>
                ) : w.art === "book" ? (
                  <span className="sr-bk" aria-hidden>
                    <span className="sr-bk-base" style={{ backgroundImage: "url(/assets/board/pages/p12.webp)" }} />
                    {LEAVES.map(([f, b], k) => (
                      <span key={k} className={k === 0 ? "sr-leaf sr-c" : "sr-leaf"} style={{ ["--k" as string]: k, ["--n" as string]: LEAVES.length, zIndex: LEAVES.length - k }}>
                        {k === 0
                          ? <span className="sr-face sr-front sr-cover" style={{ backgroundImage: `url(${w.img})` }} />
                          : <span className="sr-face sr-front" style={{ backgroundImage: `url(/assets/board/pages/p${f}.webp)` }} />}
                        <span className="sr-face sr-back" style={{ backgroundImage: b ? `url(/assets/board/pages/p${b}.webp)` : undefined }} />
                      </span>
                    ))}
                  </span>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={w.img} alt="" style={{ objectPosition: w.pos }} />
                )}
              </span>
              <span className="sr-plaque">
                <span className="sr-meta"><b>{String(i + 1).padStart(2, "0")}</b>{w.kind} · {w.year}</span>
                <span className="sr-title">{w.title}</span>
                <span className="sr-line">{w.line}</span>
                <span className="sr-go">{w.go} <em>→</em></span>
              </span>
            </a>
          </li>
        ))}
      </ol>

      <footer className="sr-end">
        <a href="https://www.instagram.com/bignosemichael/">Instagram</a>
        <a href="https://youtube.com/@bignosemichael">YouTube</a>
      </footer>
    </div>
  );
}
