import type { Metadata } from "next";
import episodes from "@/public/qtd/data/episodes.json";
import atlas from "@/public/qtd/data/atlas.json";
import "./room.css";
import Room, { type Work } from "@/components/home/Room";
import onion from "@/public/assets/board/onion.json";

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

const works: Work[] = [
  { id: "nepal", href: "/nepal", kind: "Report", year: "2026", title: "The Nepal Problem Solver Report",
    line: "30 minutes in Nepal, after the Gen Z protests.", go: "Watch the report", art: "green", img: "/assets/board/nepal.jpg", pos: "62% 30%" },
  { id: "qtd", href: "/qtd/", kind: "Series", year: "2025–26", title: "Question The Day",
    line: `One question, asked to strangers on the street. ${eps.length} episodes, ${strangers.toLocaleString("en-US")} people, ${countries} countries.`,
    go: "Pick a question", art: "faces" },
  { id: "problems", href: "/problems/", kind: "Archive", year: "27 countries", title: "What Is Your Problem?",
    line: `${onion.people.toLocaleString("en-US")} strangers named their biggest problem. Sorted by hand, ring by ring: category, group, tag.`,
    go: "Open the onion", art: "onion", img: "/assets/board/onion.svg" },
  { id: "america", href: "/america", kind: "Documentary", year: "2025", title: "One Question for America",
    line: "A road trip from Los Angeles to New York. 3 questions, 14 states, over 200 strangers.", go: "Take the trip",
    art: "poster", img: "/assets/america/film/poster-wall.jpg", pos: "50% 40%" },
  { id: "book", href: "/book/", kind: "Book", year: "2025", title: "They Said You Can’t",
    line: "The photography book. 160 full-color pages in 7 sections.", go: "See the book", art: "book", img: "/assets/board/book-front.jpg" },
  { id: "edit", href: "/edit", kind: "Tool", year: "2026", title: "Image Editor",
    line: "A photo editor in your browser. 35 tools so far, on the way to 100. Your photo never leaves your computer.",
    go: "Edit a photo", art: "edit", img: "/assets/board/edit.svg" },
];

export default function Home() {
  return (
    <main>
      <Room works={works} faces={wall.map(tile)} tagline="Michael Linares · street interviews, films and a book" />
    </main>
  );
}
