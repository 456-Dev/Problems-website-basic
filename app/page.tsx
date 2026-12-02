import type { Metadata } from "next";
import QuestionMachine, { type MachineQ } from "@/components/home/QuestionMachine";
import episodes from "@/public/qtd/data/episodes.json";
import atlas from "@/public/qtd/data/atlas.json";

// The full homepage is parked in app/_previous-home (a private folder, so it
// isn't a route). To bring it back, move that page.tsx back here.
// The components still import these types from "@/app/page".
export type { Video, AskedQuestion } from "./_previous-home/page";

export const metadata: Metadata = {
  title: "456 Solutions — Michael Linares",
  description: "Question The Day, One Question for America, and They Said You Can't. Street interviews, a documentary, and a photography book by Michael Linares.",
  openGraph: {
    title: "456 Solutions",
    description: "Question The Day, One Question for America, and They Said You Can't.",
    url: "https://456solutions.org/",
    images: [{ url: "https://456solutions.org/qtd/media/og-card.png", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image" },
};

// One panel per project. QTD is a static site in public/qtd, so these are plain links.
const panels = [
  { href: "/nepal", img: "/assets/nepal/panel.jpg", years: "2026", title: "The Nepal Problem Solver Report",
    blurb: "A 30-minute report from Nepal, after the Gen Z protests of 2025. Plus the Discord election, from its moderator." },
  { href: "/qtd/", img: "/qtd/media/og-card.png", years: "2025–2026", title: "Question The Day",
    blurb: "One question. About 25 strangers on the street. Watch them answer, then suggest the next one." },
  { href: "/america", img: "/assets/america/flag.jpg", years: "2025", title: "One Question for America",
    blurb: "A road-trip documentary. 3 questions, over 200 strangers, 14 states, Los Angeles to New York." },
  { href: "/book/", img: "/assets/book/cover.jpg", years: "2025", title: "They Said You Can't",
    blurb: "The photography book. 160 full-color pages in 7 sections. Digital, standard, and deluxe." },
];

// Every QTD question, with the atlas tiles of the faces from that episode (built at build time).
type Ep = { n: number; question?: string | null; borough?: string | null; city?: string | null; country?: string | null; answerCount?: number | null };
const tilesBy = new Map<number, number[]>();
(atlas.faces as number[][]).forEach(([n], i) => tilesBy.set(n, [...(tilesBy.get(n) || []), i]));
const machineQs: MachineQ[] = (episodes.episodes as Ep[])
  .filter((e) => e.question)
  .map((e) => ({
    n: e.n, q: e.question as string, answers: e.answerCount || 0, tiles: tilesBy.get(e.n) || [],
    where: (e.borough || e.city || (e.country && e.country !== "USA" ? e.country : "") || "") as string,
  }))
  .sort((a, b) => b.n - a.n);
const machineAtlas = { tile: atlas.tile, cols: atlas.cols, rows: atlas.rows, src: atlas.src };

const css = `
.qtd-home {
  min-height: 100vh; min-height: 100svh;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 44px; padding: 48px 20px; background: #000;   /* the logo file sits on pure black */
}
.qtd-home > img { width: min(170px, 40vw); height: auto; display: block; transition: transform .5s cubic-bezier(.3,1.8,.5,1); }
.qtd-home > img:hover { transform: rotate(-8deg) scale(1.06); }
.qm { position: relative; display: flex; align-items: center; gap: 0; width: 100%; max-width: 760px; }
.qm-box { flex: 1; min-width: 0; border: 2px solid #ffe500; background: #0a0a0a; box-shadow: 6px 6px 0 #ffe500; }
.qm-head {
  display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 9px 14px;
  background: #ffe500; color: #000; font: 700 12px/1 ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .18em;
}
.qm-lights { display: flex; gap: 6px; }
.qm-lights i { width: 7px; height: 7px; border-radius: 50%; background: #000; opacity: .25; }
.qm-rolling .qm-lights i { animation: qmBlink .44s steps(1) infinite; }
@keyframes qmBlink { 50% { opacity: 1; } }
.qm-window { display: flex; gap: 18px; align-items: center; padding: 18px; min-height: 150px; }
.qm-face { --s: 112px; width: var(--s); height: var(--s); background-size: calc(var(--cols) * var(--s)) calc(var(--rows) * var(--s)); background-position: calc(var(--c) * var(--s) * -1) calc(var(--r) * var(--s) * -1); flex: none; border: 1px solid #383838; background-color: #111; filter: grayscale(0); transition: filter .25s linear; }
.qm-rolling .qm-face { filter: grayscale(1) brightness(.7); }
.qm-text { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.qm-ep { font: 11px/1 ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .14em; color: #9a9a9a; text-transform: uppercase; }
.qm-q {
  font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; font-weight: 800;
  font-size: clamp(22px, 3.4vw, 34px); line-height: 1.08; letter-spacing: -.025em; color: #fff;
  animation: qmLand .45s cubic-bezier(.3,1.7,.5,1);
}
.qm-rolling .qm-q { animation: none; color: #777; filter: blur(.6px); }
@keyframes qmLand { from { transform: translateY(-14px) scale(.96); opacity: .3; } }
.qm-foot { display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: center; justify-content: space-between; padding: 0 18px 16px; }
.qm-pull {
  font: 700 12px/1 ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .16em;
  padding: 12px 16px; border: 2px solid #ffe500; background: #000; color: #ffe500; cursor: pointer;
}
.qm-pull:hover:not(:disabled) { background: #ffe500; color: #000; }
.qm-pull:disabled { opacity: .6; cursor: default; }
.qm-watch { font: 700 12px/1.3 ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .12em; color: #fff; text-transform: uppercase; text-decoration: none; border-bottom: 1px solid #ffe500; }
.qm-watch:hover { color: #ffe500; }
.qm-off { opacity: .25; pointer-events: none; }
.qm-lever { position: relative; flex: none; width: 46px; height: 150px; margin-left: 4px; border: 0; background: none; cursor: pointer; padding: 0; }
.qm-lever::after { content: ""; position: absolute; left: 0; bottom: 34px; width: 16px; height: 34px; background: #383838; border: 2px solid #ffe500; border-left: 0; }
.qm-stick { position: absolute; left: 22px; bottom: 50px; width: 6px; height: 90px; background: #bbb; transform-origin: 50% 100%; transition: transform .25s cubic-bezier(.3,1.6,.5,1); }
.qm-ball { position: absolute; left: 11px; bottom: 128px; width: 28px; height: 28px; border-radius: 50%; background: #ff2d2d; box-shadow: inset -4px -4px 0 rgba(0,0,0,.35); transition: transform .25s cubic-bezier(.3,1.6,.5,1); }
.qm-lever:hover:not(:disabled) .qm-ball { transform: translateY(-3px); }
.qm-down .qm-stick { transform: scaleY(-1); transition-duration: .14s; }
.qm-down .qm-ball, .qm-down:hover .qm-ball { transform: translateY(156px); transition-duration: .14s; }
.qm-lever:disabled { cursor: default; }
.panels {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px;
  width: 100%; max-width: 1360px;
}
.panel {
  display: flex; flex-direction: column; background: #0d0d0d; border: 1px solid #383838;
  color: #fff; text-decoration: none; transition: border-color .12s linear, transform .12s linear;
}
.panel { transition: border-color .12s linear, transform .35s cubic-bezier(.3,1.7,.5,1), box-shadow .2s; }
.panel:hover, .panel:focus-visible { border-color: #ffe500; box-shadow: 6px 6px 0 #ffe500; }
.panel:nth-child(odd):hover { transform: translate(-3px,-5px) rotate(-1.2deg); }
.panel:nth-child(even):hover { transform: translate(-3px,-5px) rotate(1.2deg); }
.panel-img img { transition: transform .6s cubic-bezier(.2,.8,.2,1); }
.panel:hover .panel-img img { transform: scale(1.07); }
.panel:hover .panel-go { animation: qmNudge .6s ease-in-out infinite alternate; }
@keyframes qmNudge { to { transform: translateX(6px); } }
@media (prefers-reduced-motion: reduce) { .panel, .panel-img img, .qtd-home > img { transition: none !important; transform: none !important; } .qm-q, .panel-go { animation: none !important; } }
.panel:focus-visible { outline: 2px solid #ffe500; outline-offset: 3px; }
.panel-img { aspect-ratio: 1.9 / 1; overflow: hidden; background: #070707; border-bottom: 1px solid #262626; }
.panel-img img { width: 100%; height: 100%; object-fit: cover; display: block; }
.panel-body { display: flex; flex-direction: column; gap: 10px; padding: 18px 18px 20px; flex: 1; }
.panel-years {
  font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px; letter-spacing: .14em; color: #9a9a9a;
}
.panel h2 {
  margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
  font-size: 23px; font-weight: 700; letter-spacing: -.02em; line-height: 1.1;
}
.panel p { margin: 0; color: #9a9a9a; font: 15px/1.45 -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; }
.panel-go {
  margin-top: auto; padding-top: 6px; align-self: flex-start;
  font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; color: #ffe500;
}
@media (max-width: 1180px) {
  .panels { grid-template-columns: repeat(2, minmax(0, 1fr)); max-width: 800px; }
}
@media (max-width: 640px) {
  .qm-window { padding: 14px; gap: 14px; min-height: 132px; }
  .qm-lever { width: 34px; }
  .qm-lights { display: none; }
  .qm-face { --s: 80px; }
  .panels { grid-template-columns: 1fr; max-width: 520px; }
}
`;

export default function Home() {
  return (
    <main className="qtd-home">
      <style>{css}</style>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="456 Solutions" width={370} height={370} />
      <QuestionMachine qs={machineQs} atlas={machineAtlas} allTiles={atlas.faces.length} />
      <nav className="panels" aria-label="Projects">
        {panels.map((p) => (
          <a key={p.href} className="panel" href={p.href}>
            <div className="panel-img">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.img} alt="" loading="lazy" />
            </div>
            <div className="panel-body">
              <span className="panel-years">[{p.years}]</span>
              <h2>{p.title}</h2>
              <p>{p.blurb}</p>
              <span className="panel-go">Open →</span>
            </div>
          </a>
        ))}
      </nav>
    </main>
  );
}
