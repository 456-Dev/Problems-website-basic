"use client";
import { useEffect, useRef, useState } from "react";

export type Work = {
  id: string; href: string; kind: string; year: string; title: string; line: string; go: string;
  art: "print" | "faces" | "poster" | "book"; img?: string; pos?: string;
};
type Tile = { backgroundImage: string; backgroundSize: string; backgroundPosition: string };

export default function Room({ works, faces, tagline }: { works: Work[]; faces: Tile[]; tagline: string }) {
  const room = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState(0);          // how many lights are on (power-up sequence)
  const [hot, setHot] = useState<string | null>(null);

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
            onPointerEnter={() => setHot(w.id)} onPointerLeave={() => setHot(null)}>
            <a href={w.href} onFocus={() => setHot(w.id)} onBlur={() => setHot(null)}>
              <span className="sr-lamp" aria-hidden />
              <span className="sr-beam" aria-hidden><i /><i /><i /><i /><i /></span>
              <span className="sr-obj">
                {w.art === "faces" ? (
                  <span className="sr-facewall">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="sr-qtdlogo" src="/logo.png" alt="Question The Day" />
                    <span className="sr-grid">{faces.map((f, k) => <i key={k} style={f} />)}</span>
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
