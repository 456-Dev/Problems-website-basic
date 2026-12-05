"use client";

import { useEffect, useRef, useState } from "react";

// The Grooms, "I Deserve A Little Bit More" (the original recording), playing front to back under the whole page.
// Browsers won't play sound until you touch the page, so it starts on your first tap or key.
// Any .oqa-music button toggles it (they send "oqa-music"; we answer with "oqa-music-state").

export const SONG = "/assets/america/deserve.mp3";

export default function Chip() {
  const a = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  // the corner button only shows between the hero and the trip (the hero has ♫ in the top bar, the trip has its own)
  const [show, setShow] = useState(false);
  useEffect(() => {
    const hero = document.querySelector(".oqa-hero"), trip = document.getElementById("trip");
    if (!hero || !trip) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      const h = hero.getBoundingClientRect(), t = trip.getBoundingClientRect();
      setShow(h.bottom < 60 && !(t.top < innerHeight * 0.6 && t.bottom > innerHeight * 0.4));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    addEventListener("scroll", on, { passive: true }); addEventListener("resize", on);
    return () => { removeEventListener("scroll", on); removeEventListener("resize", on); cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    const el = a.current;
    if (!el) return;
    const say = () => { setOn(!el.paused); dispatchEvent(new CustomEvent("oqa-music-state", { detail: !el.paused })); };
    el.addEventListener("play", say); el.addEventListener("pause", say);
    const toggle = () => { if (el.paused) el.play().catch(() => {}); else el.pause(); };
    let started = false;
    const first = (e: Event) => {
      if (started) return;
      started = true;
      if ((e.target as Element | null)?.closest?.(".oqa-music, .oqa-music-top")) return;   // that button handles itself
      el.play().catch(() => {});
    };
    addEventListener("oqa-music", toggle);
    for (const k of ["pointerdown", "keydown"]) addEventListener(k, first, { capture: true });
    return () => {
      removeEventListener("oqa-music", toggle);
      for (const k of ["pointerdown", "keydown"]) removeEventListener(k, first, { capture: true });
      el.removeEventListener("play", say); el.removeEventListener("pause", say);
    };
  }, []);

  return (
    <>
      <audio ref={a} src={SONG} loop preload="metadata" />
      <button type="button" className={`oqa-music oqa-music-fixed${on ? " on" : ""}${show ? "" : " hide"}`} tabIndex={show ? 0 : -1} onClick={() => dispatchEvent(new Event("oqa-music"))}
        aria-label={on ? "Pause the music" : "Play the music"}>{on ? "♫ ❚❚" : "♫ ▶"}</button>
    </>
  );
}

// the same toggle, small, in the top bar
export function MusicTop() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = (e: Event) => setOn((e as CustomEvent<boolean>).detail);
    addEventListener("oqa-music-state", f);
    return () => removeEventListener("oqa-music-state", f);
  }, []);
  return (
    <button type="button" className={`oqa-music-top${on ? " on" : ""}`} onClick={() => dispatchEvent(new Event("oqa-music"))}
      aria-label={on ? "Pause the music" : "Play the music"}>{on ? "♫ ❚❚" : "♫ ▶"}</button>
  );
}
