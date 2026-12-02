import type { Metadata } from "next";
import Board, { type PadQ } from "@/components/home/Board";
import episodes from "@/public/qtd/data/episodes.json";
import atlas from "@/public/qtd/data/atlas.json";
import "./board.css";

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

type Ep = { n: number; question?: string | null; borough?: string | null; city?: string | null; country?: string | null; answerCount?: number | null };
const eps = episodes.episodes as Ep[];

// every QTD question for the tear-off pad, newest first
const pad: PadQ[] = eps.filter((e) => e.question).sort((a, b) => b.n - a.n).map((e) => ({
  n: e.n, q: e.question as string, answers: e.answerCount || 0,
  where: (e.borough || e.city || (e.country && e.country !== "USA" ? e.country : "") || "") as string,
}));

// 24 faces for the contact sheet: one per episode, spread across the whole run (same every build)
const seen = new Set<number>();
const one: number[] = [];
(atlas.faces as number[][]).forEach(([n], i) => { if (!seen.has(n)) { seen.add(n); one.push(i); } });
const faces = Array.from({ length: 24 }, (_, k) => one[Math.floor((k * one.length) / 24 + 3) % one.length]);

const stats = {
  episodes: eps.length,
  answers: eps.reduce((s, e) => s + (e.answerCount || 0), 0),
  countries: new Set(eps.map((e) => e.country).filter(Boolean)).size,
};

export default function Home() {
  return <Board pad={pad} faces={faces} atlas={{ cols: atlas.cols, rows: atlas.rows, src: atlas.src }} stats={stats} />;
}
