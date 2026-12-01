// v55 (Hari, 1 Dec 2026): the home hero's glass-wave look as a fixed page background, shared by the Services and
// Package pages. Styles: globals.css section 31 (svc-wave*).

/** The home hero's glass-wave look behind the whole page: two wide glossy ribbons with white edge shine and large thin
 *  light arcs. Fixed, so the cards scroll over it. The page needs the svc-page or signin-page class (it keeps the
 *  waves behind). Decorative. */
export function GlassWaves() {
  return (
    <svg aria-hidden className="svc-waves" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" fill="none">
      <defs>
        <linearGradient id="svc-wave-glass" x1="0" y1="200" x2="1440" y2="600" gradientUnits="userSpaceOnUse">
          <stop className="svc-wave-stop-a" />
          <stop offset=".5" className="svc-wave-stop-b" />
          <stop offset="1" className="svc-wave-stop-c" />
        </linearGradient>
        <linearGradient id="svc-wave-glass-low" x1="1440" y1="600" x2="0" y2="800" gradientUnits="userSpaceOnUse">
          <stop className="svc-wave-stop-a" />
          <stop offset=".55" className="svc-wave-stop-c" />
          <stop offset="1" className="svc-wave-stop-b" />
        </linearGradient>
      </defs>
      <circle cx="1240" cy="-140" r="560" className="svc-wave-arc" strokeWidth="2" />
      <circle cx="1280" cy="-120" r="660" className="svc-wave-arc svc-wave-arc-faint" strokeWidth="1.5" />
      <circle cx="80" cy="1060" r="680" className="svc-wave-arc" strokeWidth="2" />
      {/* upper ribbon */}
      <path d="M-120 420C240 210 620 560 1000 330 1220 200 1360 150 1580 190L1580 330C1380 290 1240 380 1040 470 640 650 260 380 -120 600Z" fill="url(#svc-wave-glass)" className="svc-wave-body" />
      <path d="M-120 420C240 210 620 560 1000 330 1220 200 1360 150 1580 190" className="svc-wave-shine" strokeWidth="2.5" />
      <path d="M-120 452C250 250 620 590 1010 362 1225 236 1365 190 1580 226" className="svc-wave-shine svc-wave-shine-faint" strokeWidth="1.5" />
      {/* lower ribbon */}
      <path d="M-120 800C220 640 600 880 960 730 1200 630 1370 660 1580 580L1580 650C1370 730 1210 720 980 810 600 960 230 720 -120 870Z" fill="url(#svc-wave-glass-low)" className="svc-wave-body" />
      <path d="M-120 800C220 640 600 880 960 730 1200 630 1370 660 1580 580" className="svc-wave-shine" strokeWidth="2" />
    </svg>
  );
}
