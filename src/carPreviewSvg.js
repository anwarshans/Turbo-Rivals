/**
 * Zero-dependency lightweight vector side-profile preview generator
 * for the 5 exact iconic cars on the PS5 Phone Controller Showcase.
 * Renders live paint, headlights beam, taillight glow, silencer exhaust flames & underbody neon!
 */

const CAR_SHAPES = {
  f40: {
    // Low 1989 wedge, pop-up headlight crease, flank NACA duct, iconic high integrated wing
    body: 'M 42 98 L 36 80 L 44 64 L 58 64 L 62 72 L 96 68 L 138 56 L 194 56 L 236 68 L 284 72 L 298 84 L 292 98 Z',
    glass: 'M 102 69 L 138 59 L 182 59 L 194 69 Z',
    accent: '<path d="M 148 79 L 192 72 L 196 84 L 154 88 Z" fill="#12161d" opacity="0.88"/>' +
            '<path d="M 48 64 L 46 39 L 60 39 L 66 64 Z" fill="var(--p)" stroke="rgba(255,255,255,0.22)" stroke-width="0.9"/>' +
            '<rect x="44" y="37" width="22" height="5" rx="2" fill="var(--p)" stroke="rgba(255,255,255,0.3)" stroke-width="0.8"/>',
    seam: 'M 138 59 L 132 95 M 192 69 L 192 95',
    wheelX: [82, 240],
    wheelR: 21,
    ex: [40, 91],
    hl: [294, 78],
    tl: [39, 72],
    spokes: 5,
    rimDef: '#d6dbe3',
  },
  huracan: {
    // Compact cab-forward V10 wedge, sharp side intake, stepped louvered rear deck
    body: 'M 46 98 L 40 80 L 48 62 L 106 52 L 166 51 L 218 65 L 282 74 L 302 86 L 294 98 Z',
    glass: 'M 118 57 L 162 55 L 210 66 L 146 69 Z',
    accent: '<path d="M 122 72 L 158 70 L 164 89 L 118 89 Z" fill="#101319" opacity="0.9"/>' +
            '<path d="M 70 59 L 110 54" stroke="#22262f" stroke-width="3" stroke-dasharray="6 3"/>' +
            '<path d="M 46 62 L 56 54 L 66 60" fill="none" stroke="var(--p)" stroke-width="3"/>',
    seam: 'M 156 58 L 150 96 M 212 66 L 210 95',
    wheelX: [86, 244],
    wheelR: 21.5,
    ex: [42, 79],
    hl: [294, 79],
    tl: [43, 69],
    spokes: 10,
    rimDef: '#2b303a',
  },
  porsche911: {
    // Iconic teardrop 992 fastback roofline, raised front fender crest, ducktail lip
    body: 'M 46 98 L 38 82 L 46 68 L 76 62 L 116 49 L 170 48 L 218 62 L 266 66 L 294 78 L 298 90 L 290 98 Z',
    glass: 'M 102 64 L 122 52 L 166 51 L 208 64 Z',
    accent: '<path d="M 42 69 L 60 64 L 62 68 L 44 72 Z" fill="#1a1e26" opacity="0.8"/>' +
            '<path d="M 248 66 Q 272 58 292 76" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.2"/>',
    seam: 'M 136 53 L 136 95 M 196 63 L 194 95',
    wheelX: [88, 238],
    wheelR: 21.5,
    ex: [40, 91],
    hl: [288, 74],
    tl: [40, 74],
    spokes: 10,
    rimDef: '#c8d0dc',
  },
  gtr35: {
    // Muscular R35 NISMO coupe, tall GT wing, red lower pinstripe, quad-round inspired rear
    body: 'M 42 98 L 36 78 L 44 62 L 96 58 L 132 48 L 184 48 L 222 62 L 288 67 L 302 80 L 298 98 Z',
    glass: 'M 114 60 L 136 51 L 179 51 L 214 62 Z',
    accent: '<path d="M 46 62 L 48 45 L 58 45 L 62 62 Z" fill="#161920"/>' +
            '<rect x="38" y="42" width="28" height="4.5" rx="2" fill="var(--p)" stroke="rgba(255,255,255,0.25)" stroke-width="0.8"/>' +
            '<path d="M 44 96 L 296 96" stroke="#dc2626" stroke-width="2.2" opacity="0.92"/>' +
            '<rect x="218" y="68" width="4" height="16" rx="1" fill="#161920"/>',
    seam: 'M 142 52 L 140 94 M 204 61 L 202 94',
    wheelX: [84, 246],
    wheelR: 22,
    ex: [38, 92],
    hl: [294, 72],
    tl: [39, 71],
    spokes: 10,
    rimDef: '#323844',
  },
  bmw_m5: {
    // Longer 4.97m 4-door executive super-sedan, Hofmeister kink, 2 door seams, carbon roof, trunk lip
    body: 'M 30 98 L 24 80 L 30 62 L 88 58 L 116 44 L 188 44 L 224 61 L 296 65 L 310 78 L 308 98 Z',
    glass: 'M 98 59 L 118 47 L 184 47 L 216 60 Z',
    accent: '<path d="M 118 46 L 186 46" stroke="#181c24" stroke-width="4.5" stroke-linecap="round"/>' +
            '<path d="M 28 62 L 42 58 L 44 62 Z" fill="#141820"/>' +
            '<rect x="219" y="67" width="12" height="4" rx="1" fill="#b89146"/>' +
            '<path d="M 102 68 L 114 68 M 162 68 L 174 68" stroke="#141820" stroke-width="2.5" stroke-linecap="round"/>',
    seam: 'M 149 47 L 149 95 M 98 59 L 94 94 M 204 60 L 204 94',
    wheelX: [76, 256],
    wheelR: 21.5,
    ex: [26, 91],
    hl: [302, 72],
    tl: [27, 70],
    spokes: 7,
    rimDef: '#b89146',
  },
  chiron: {
    // Low sweeping Bugatti W16 hypercar silhouette with iconic chrome C-line arc
    body: 'M 38 98 L 32 78 L 42 62 L 92 56 L 146 46 L 196 47 L 236 62 L 288 70 L 304 82 L 298 98 Z',
    glass: 'M 108 58 L 146 49 L 190 50 L 222 62 L 154 66 Z',
    accent: '<path d="M 118 49 Q 158 58 148 92 Q 112 94 102 88" fill="none" stroke="#d4dbe6" stroke-width="3.2" stroke-linecap="round"/>' +
            '<path d="M 146 54 L 188 56 L 184 89 L 148 90 Z" fill="#101319" opacity="0.65"/>' +
            '<rect x="34" y="64" width="16" height="5" rx="2" fill="#ef4444" opacity="0.9"/>',
    seam: 'M 148 56 L 148 94 M 212 63 L 210 94',
    wheelX: [82, 246],
    wheelR: 22,
    ex: [34, 88],
    hl: [294, 75],
    tl: [36, 67],
    spokes: 10,
    rimDef: '#cbd5e1',
  },
  amg_gt: {
    // Long-hood front-mid AMG GT Black Series coupe with tall dual-plane GT3 wing
    body: 'M 40 98 L 34 80 L 42 64 L 84 56 L 118 48 L 166 49 L 204 61 L 286 67 L 304 80 L 296 98 Z',
    glass: 'M 98 60 L 122 51 L 164 52 L 196 62 Z',
    accent: '<path d="M 42 64 L 44 41 L 56 41 L 60 64 Z" fill="#15181f"/>' +
            '<rect x="35" y="37" width="28" height="4.8" rx="2" fill="#181c24" stroke="#f97316" stroke-width="0.9"/>' +
            '<path d="M 218 68 L 238 68 L 232 82 L 214 82 Z" fill="#141820" opacity="0.88"/>' +
            '<path d="M 42 96 L 296 96" stroke="#181c24" stroke-width="2.4"/>',
    seam: 'M 136 52 L 136 94 M 196 62 L 194 94',
    wheelX: [82, 248],
    wheelR: 22,
    ex: [36, 91],
    hl: [296, 73],
    tl: [38, 70],
    spokes: 8,
    rimDef: '#2b303a',
  },
  audi_r8: {
    // Sharp mid-engine Audi R8 V10 Performance wedge with contrasting carbon sideblade
    body: 'M 44 98 L 36 80 L 44 63 L 94 56 L 134 48 L 182 49 L 220 62 L 288 70 L 302 82 L 296 98 Z',
    glass: 'M 106 59 L 138 51 L 178 52 L 210 63 Z',
    accent: '<path d="M 118 59 L 146 58 L 154 90 L 116 90 Z" fill="#14171d" opacity="0.94"/>' +
            '<path d="M 122 61 L 142 60 L 148 88 L 122 88 Z" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1"/>' +
            '<rect x="44" y="61" width="16" height="4" rx="1.5" fill="#161a22"/>',
    seam: 'M 148 56 L 148 94 M 208 63 L 206 94',
    wheelX: [84, 246],
    wheelR: 21.5,
    ex: [38, 90],
    hl: [294, 76],
    tl: [40, 70],
    spokes: 10,
    rimDef: '#8b95a5',
  },
  mclaren_p1: {
    // Ultra-low teardrop canopy P1 GTR hybrid hypercar with roof snorkel & swan-neck wing
    body: 'M 40 98 L 34 80 L 42 64 L 96 58 L 136 45 L 184 46 L 222 62 L 284 72 L 302 84 L 296 98 Z',
    glass: 'M 108 58 L 138 48 L 182 49 L 214 63 Z',
    accent: '<path d="M 134 45 L 156 41 L 160 46 Z" fill="#14171e"/>' +
            '<path d="M 44 64 L 46 38 L 58 38 L 64 64 Z" fill="#151820"/>' +
            '<rect x="37" y="34" width="28" height="4.8" rx="2" fill="var(--p)" stroke="#151820" stroke-width="0.9"/>' +
            '<path d="M 122 72 Q 162 66 196 76 L 190 88 L 128 88 Z" fill="#101319" opacity="0.9"/>',
    seam: 'M 142 50 L 140 94 M 206 63 L 204 94',
    wheelX: [82, 244],
    wheelR: 21.5,
    ex: [36, 78],
    hl: [292, 78],
    tl: [38, 69],
    spokes: 5,
    rimDef: '#2b303a',
  },
};

function wheelSvg(cx, cy, r, spokes, rimColor) {
  let spokeLines = '';
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const x2 = cx + Math.cos(a) * (r * 0.65);
    const y2 = cy + Math.sin(a) * (r * 0.65);
    spokeLines += `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${rimColor}" stroke-width="2.1" stroke-linecap="round"/>`;
  }
  return `
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="#14171d" stroke="#2c3340" stroke-width="1.6"/>
    <circle cx="${cx}" cy="${cy}" r="${(r * 0.68).toFixed(1)}" fill="#1d222b" stroke="${rimColor}" stroke-width="2"/>
    <circle cx="${cx}" cy="${cy}" r="${(r * 0.42).toFixed(1)}" fill="#384152"/>
    ${spokeLines}
    <circle cx="${cx}" cy="${cy}" r="3.4" fill="#d4d9e2"/>
  `;
}

export function renderCarPreviewSvg({
  carId = 'f40',
  paintHex = '#c2161b',
  underglowHex = null,
  lightsOn = false,
  flaming = false,
} = {}) {
  const c = CAR_SHAPES[carId] || CAR_SHAPES.f40;
  const uid = `pv_${carId}_${String(paintHex || '').replace(/[^a-z0-9]/gi, '').slice(0, 6)}${underglowHex ? 'g' : ''}`;
  const glowColor = underglowHex || '';

  const underglowSvg = glowColor
    ? `<ellipse cx="168" cy="112" rx="116" ry="11" fill="${glowColor}" opacity="0.58" filter="url(#${uid}_blur)"/>
       <ellipse cx="168" cy="110" rx="88" ry="4.5" fill="${glowColor}" opacity="0.9"/>`
    : `<ellipse cx="168" cy="112" rx="112" ry="8" fill="#000" opacity="0.55"/>`;

  const lightsSvg = lightsOn
    ? `<polygon points="${c.hl[0]},${c.hl[1] - 3} 340,${c.hl[1] - 28} 340,${c.hl[1] + 28} ${c.hl[0]},${c.hl[1] + 4}" fill="url(#${uid}_beam)"/>
       <circle cx="${c.hl[0]}" cy="${c.hl[1]}" r="7" fill="#fff8d6" opacity="0.96"/>
       <circle cx="${c.tl[0]}" cy="${c.tl[1]}" r="8" fill="#ff2424" opacity="0.72" filter="url(#${uid}_blur)"/>
       <circle cx="${c.tl[0]}" cy="${c.tl[1]}" r="3.5" fill="#ff9e9e"/>`
    : `<circle cx="${c.hl[0]}" cy="${c.hl[1]}" r="3.2" fill="#d8e6ff" opacity="0.65"/>
       <circle cx="${c.tl[0]}" cy="${c.tl[1]}" r="2.8" fill="#a81d1d" opacity="0.78"/>`;

  const flameSvg = flaming
    ? `<g class="so-flame-anim">
         <ellipse cx="${c.ex[0] - 18}" cy="${c.ex[1]}" rx="22" ry="8.5" fill="#ff5a00" opacity="0.88" filter="url(#${uid}_blur)"/>
         <polygon points="${c.ex[0]},${c.ex[1] - 5} ${c.ex[0] - 38},${c.ex[1]} ${c.ex[0]},${c.ex[1] + 5}" fill="#ffae1a"/>
         <polygon points="${c.ex[0]},${c.ex[1] - 2.6} ${c.ex[0] - 22},${c.ex[1]} ${c.ex[0]},${c.ex[1] + 2.6}" fill="#e6faff"/>
       </g>`
    : '';

  return `<svg viewBox="0 0 340 132" class="ps5-car-svg${flaming ? ' revving' : ''}" style="--p:${paintHex}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${carId} preview">
    <defs>
      <linearGradient id="${uid}_paint" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.34"/>
        <stop offset="28%" stop-color="${paintHex}" stop-opacity="1"/>
        <stop offset="78%" stop-color="${paintHex}" stop-opacity="0.96"/>
        <stop offset="100%" stop-color="#05070a" stop-opacity="0.88"/>
      </linearGradient>
      <linearGradient id="${uid}_glass" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#60a5fa" stop-opacity="0.58"/>
        <stop offset="45%" stop-color="#0f172a" stop-opacity="0.94"/>
        <stop offset="100%" stop-color="#1e293b" stop-opacity="0.92"/>
      </linearGradient>
      <linearGradient id="${uid}_beam" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#fff4c4" stop-opacity="0.85"/>
        <stop offset="100%" stop-color="#fff4c4" stop-opacity="0"/>
      </linearGradient>
      <filter id="${uid}_blur" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="4.5"/>
      </filter>
    </defs>

    <!-- Studio floor reflection line -->
    <line x1="16" y1="112" x2="324" y2="112" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>
    ${underglowSvg}
    ${flameSvg}
    ${lightsSvg}

    <!-- Car Body Shell -->
    <g class="car-svg-body">
      <path d="${c.body}" fill="${paintHex}" stroke="rgba(255,255,255,0.22)" stroke-width="1.1"/>
      <path d="${c.body}" fill="url(#${uid}_paint)"/>
      <path d="${c.glass}" fill="url(#${uid}_glass)" stroke="rgba(255,255,255,0.34)" stroke-width="1"/>
      <path d="${c.seam}" stroke="rgba(0,0,0,0.45)" stroke-width="1.1" fill="none"/>
      ${c.accent}
      ${wheelSvg(c.wheelX[0], 98, c.wheelR, c.spokes, c.rimDef)}
      ${wheelSvg(c.wheelX[1], 98, c.wheelR, c.spokes, c.rimDef)}
    </g>
  </svg>`;
}
