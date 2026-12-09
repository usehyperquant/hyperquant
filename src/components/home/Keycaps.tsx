"use client";

import { useEffect, useRef, useState } from "react";

const CAPS = [
  { glyph: "S", title: "Sign", text: "Your SLH-DSA key signs the file's sha256, the version and the package name, on your machine." },
  { glyph: "P", title: "Publish", text: "Your wallet records the sha256 and the 7,856-byte signature in HyptReleaseRegistry." },
  { glyph: "V", title: "Verify", text: "Anyone checks a download in the browser or with hypt verify. No wallet, no account." },
  { glyph: "Y", title: "Yank", text: "A bad release is withdrawn for good, with a public reason every verifier sees." },
];

/** M4: the four caps press in order once the row enters the view, then idle; hover presses any cap. */
export function Keycaps() {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(-1);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timers: number[] = [];
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        CAPS.forEach((_, i) => timers.push(window.setTimeout(() => setOn(i), 250 + i * 420)));
        timers.push(window.setTimeout(() => setOn(-1), 250 + CAPS.length * 420));
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, []);
  return (
    <div className="keys" ref={ref}>
      {CAPS.map((c, i) => (
        <div key={c.title} className={`keycap ${on === i ? "pressed" : ""}`}>
          <span className="glyph">{c.glyph}</span>
          <span className="cap">
            <b>{c.title}.</b> {c.text}
          </span>
        </div>
      ))}
    </div>
  );
}
