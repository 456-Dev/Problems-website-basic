import type { Metadata } from "next";
import episodes from "@/public/qtd/data/episodes.json";
import atlas from "@/public/qtd/data/atlas.json";
import "./reels.css";

// The old homepage is parked in app/_previous-home (a private folder, so it isn't a route).
// The components still import these types from "@/app/page".
export type { Video, AskedQuestion } from "./_previous-home/page";

export const metadata: Metadata = {
  title: "456 Solutions — Michael Linares",
  description: "Question The Day, One Question for America, The Nepal Problem Solver Report and They Said You Can't. Street interviews, a documentary, a report and a photography book by Michael Linares.",
  openGraph: {
    title: "456 Solutions",
    description: "Question The Day, One Question for America, and They Said You Can't.",
    url: "https://456solutions.org/",
    images: [{ url: "https://456solutions.org/qtd/media/og-card.png", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image" },
};

type Ep = { n: number; country?: string | null; answerCount?: number | null };
const eps = episodes.episodes as Ep[];
const strangers = eps.reduce((s, e) => s + (e.answerCount || 0), 0);
const countries = new Set(eps.map((e) => e.country).filter(Boolean)).size;

// one face per episode, for the Question The Day wall (same every build)
const seen = new Set<number>();
const faces: number[] = [];
(atlas.faces as number[][]).forEach(([n], i) => { if (!seen.has(n)) { seen.add(n); faces.push(i); } });
const wall = Array.from({ length: 60 }, (_, k) => faces[(k * 7 + 3) % faces.length]);
const tile = (i: number) => ({
  backgroundImage: `url(/qtd/${atlas.src})`,
  backgroundSize: `${atlas.cols * 100}% ${atlas.rows * 100}%`,
  backgroundPosition: `${((i % atlas.cols) / (atlas.cols - 1)) * 100}% ${(Math.floor(i / atlas.cols) / (atlas.rows - 1)) * 100}%`,
});

const reels = [
  { n: "01", href: "/nepal", kind: "Report", year: "2026", title: "The Nepal Problem Solver Report",
    line: "30 minutes in Nepal, after the Gen Z protests.", go: "Watch the report", bg: "/assets/board/nepal.jpg", pos: "62% 30%" },
  { n: "02", href: "/qtd/", kind: "Series", year: "2025–26", title: "Question The Day",
    line: `One question, asked to strangers on the street. ${eps.length} episodes, ${strangers.toLocaleString("en-US")} people, ${countries} countries.`,
    go: "Pick a question", faces: true },
  { n: "03", href: "/america", kind: "Documentary", year: "2025", title: "One Question for America",
    line: "A road trip from Los Angeles to New York. 3 questions, 14 states, over 200 strangers.", go: "Take the trip",
    bg: "/assets/america/film/poster-wall.jpg", pos: "50% 40%" },
  { n: "04", href: "/book/", kind: "Book", year: "2025", title: "They Said You Can’t",
    line: "The photography book. 160 full-color pages in 7 sections.", go: "See the book", book: true },
];

export default function Home() {
  return (
    <main className="rl">
      <header className="rl-open">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="rl-logo" src="/logo.png" alt="456 Solutions" width={370} height={370} />
        <p className="rl-by">Michael Linares</p>
        <p className="rl-what">Street interviews, films and a book.</p>
        <a className="rl-down" href="#r01" aria-label="Start">4 projects ↓</a>
      </header>

      {reels.map((r) => (
        <a key={r.n} id={`r${r.n}`} className={`rl-reel${r.book ? " rl-bookreel" : ""}`} href={r.href}>
          {r.bg && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="rl-bg" src={r.bg} alt="" style={{ objectPosition: r.pos }} />
          )}
          {r.faces && (
            <span className="rl-faces" aria-hidden>
              {wall.map((f, i) => <i key={i} style={tile(f)} />)}
            </span>
          )}
          {r.book && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="rl-book" src="/assets/board/book-front.jpg" alt="" />
          )}
          <span className="rl-shade" aria-hidden />
          <span className="rl-slate">
            <span className="rl-meta"><b>{r.n}</b>{r.kind} · {r.year}</span>
            <span className="rl-title">{r.title}</span>
            <span className="rl-line">{r.line}</span>
            <span className="rl-go">{r.go} →</span>
          </span>
        </a>
      ))}

      <footer className="rl-end">
        <a href="https://www.instagram.com/bignosemichael/">Instagram</a>
        <a href="https://youtube.com/@bignosemichael">YouTube</a>
      </footer>
    </main>
  );
}
