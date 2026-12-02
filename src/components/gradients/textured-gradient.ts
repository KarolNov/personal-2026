// Builds the CSS for a textured gradient: the gradient on the element, the texture on a ::before
// that blends into it. Each texture is a tile (a repeating CSS gradient or a small SVG), so it
// repeats cleanly however big the element gets.

export type PatternId =
  | 'hatching'
  | 'flow'
  | 'grain'
  | 'digits'
  | 'ring-halftone'
  | 'engraving'
  | 'triangle-dots'
  | 'led'
  | 'hex-dots'
  | 'fluted'
  | 'waves'
  | 'contour'
  | 'ascii'
  | 'braille'
  | 'mezzotint'
  | 'diamond-dots'
  | 'bayer'
  | 'pixel-dither'
  | 'crt'
  | 'halftone';

export type State = {
  stops: string[];
  /** Where each stop sits, 0–100%. Evenly spread unless you change them. */
  positions: number[];
  kind: 'linear' | 'radial' | 'conic';
  transition: 'oklab' | 'oklch' | 'srgb' | 'stepped';
  angle: number;
  pattern: PatternId;
  /** The effect's one size, in px: period, pitch, cell, grain… */
  size: number;
  /** Line angle, for effects that have one. */
  tilt: number;
  /** Opacity of the texture, 0–100. */
  strength: number;
  /** How far the texture fades out at each end, in % of the gradient. 0 turns it off. */
  fade: number;
  ink: 'light' | 'dark';
  blend: 'overlay' | 'soft-light' | 'normal';
};

type Pattern = {
  id: PatternId;
  /** The effect's name, as the original cards spell it. */
  label: string;
  /** What the original cards call this effect's parameter: period, spacing, pitch, cell… */
  sizeLabel: string;
  /** Name for the strength slider, where the original cards have one. */
  amountLabel?: string;
  defaultSize: number;
  range: [number, number];
  tilts?: boolean;
  /** False for effects that bring their own colours (CRT, fluted glass). */
  inked?: boolean;
  /** The parameter line on the card, when it's more than "<size> px". */
  spec?: (s: State) => [string, string];
};

export const PATTERNS: Pattern[] = [
  { id: 'hatching', label: 'hatching', sizeLabel: 'period', defaultSize: 9, range: [3, 40], tilts: true },
  { id: 'flow', label: 'flow lines', sizeLabel: 'spacing', defaultSize: 10, range: [4, 40] },
  { id: 'grain', label: 'film grain', sizeLabel: 'grain', amountLabel: 'amount', defaultSize: 3, range: [1, 12] },
  { id: 'digits', label: 'digits', sizeLabel: 'cell', defaultSize: 14, range: [6, 40] },
  { id: 'ring-halftone', label: 'ring halftone', sizeLabel: 'cell', defaultSize: 13, range: [5, 40] },
  {
    id: 'engraving',
    label: 'engraving',
    sizeLabel: 'layers',
    defaultSize: 9,
    range: [3, 40],
    tilts: true,
    spec: (s) => ['layers', `3 at ${s.size} px`],
  },
  { id: 'triangle-dots', label: 'triangle dots', sizeLabel: 'cell', defaultSize: 18, range: [6, 48] },
  { id: 'led', label: 'LED matrix', sizeLabel: 'pitch', defaultSize: 13, range: [4, 40] },
  { id: 'hex-dots', label: 'hex dots', sizeLabel: 'pitch', defaultSize: 13, range: [4, 40] },
  { id: 'fluted', label: 'fluted glass', sizeLabel: 'rib', defaultSize: 14, range: [4, 60], tilts: true, inked: false },
  { id: 'waves', label: 'wave lines', sizeLabel: 'pitch', defaultSize: 14, range: [5, 40] },
  { id: 'contour', label: 'contour bands', sizeLabel: 'band', defaultSize: 56, range: [16, 160] },
  {
    id: 'ascii',
    label: 'ascii',
    sizeLabel: 'cell',
    defaultSize: 12,
    range: [6, 32],
    spec: () => ['ramp', ASCII_RAMP],
  },
  { id: 'braille', label: 'braille', sizeLabel: 'dot pitch', defaultSize: 7, range: [3, 20] },
  { id: 'mezzotint', label: 'mezzotint', sizeLabel: 'grain', defaultSize: 4, range: [1, 16] },
  { id: 'diamond-dots', label: 'diamond dots', sizeLabel: 'cell', defaultSize: 13, range: [5, 40] },
  {
    id: 'bayer',
    label: 'Bayer dither',
    sizeLabel: 'matrix',
    defaultSize: 5,
    range: [1, 16],
    spec: (s) => ['matrix', `8×8 at ${s.size} px`],
  },
  { id: 'pixel-dither', label: 'pixel dither', sizeLabel: 'cell', defaultSize: 10, range: [2, 32] },
  { id: 'crt', label: 'CRT scanlines', sizeLabel: 'triad', defaultSize: 12, range: [3, 36], inked: false },
  {
    id: 'halftone',
    label: 'halftone',
    sizeLabel: 'screen',
    defaultSize: 14,
    range: [4, 40],
    spec: (s) => ['screen', `${s.size} px at 45°`],
  },
];

const ASCII_RAMP = '.:-=+*#%@';

const base = { kind: 'linear', transition: 'oklab', tilt: 135, fade: 12, ink: 'light', blend: 'overlay' } as const;

export const PRESETS: { name: string; stops: string[]; state: Omit<State, 'stops' | 'positions'> }[] = [
  {
    name: 'Late shift',
    stops: ['#1f2347', '#463d78', '#93709f', '#e0a79b', '#f6d3aa'],
    state: { ...base, angle: 180, pattern: 'hatching', size: 9, strength: 32 },
  },
  {
    name: 'Tobacco',
    stops: ['#1b1714', '#3b2f28', '#6b5949', '#a8927c', '#dbd0bd'],
    state: { ...base, angle: 180, pattern: 'flow', size: 10, strength: 40, fade: 6 },
  },
  {
    name: 'Fog bank',
    stops: ['#2b2f38', '#8f8d88', '#e7e0d0', '#7b7f8a', '#202329'],
    state: { ...base, angle: 180, pattern: 'grain', size: 3, strength: 45, fade: 0 },
  },
  {
    name: 'Harbour',
    stops: ['#0b1a33', '#1f4270', '#7f98ae', '#f0b483', '#e2672a'],
    state: { ...base, angle: 180, pattern: 'digits', size: 14, strength: 35 },
  },
  {
    name: 'Ridge',
    stops: ['#f3e9dc', '#e7bfa5', '#b7a2b5', '#6f7fa3', '#2f3c63'],
    state: { ...base, angle: 180, pattern: 'contour', size: 56, strength: 55, fade: 4 },
  },
  {
    name: 'Moss',
    stops: ['#12201a', '#2e4a36', '#6f8f5e', '#c9cf8f', '#f1ead0'],
    state: { ...base, kind: 'radial', angle: 200, pattern: 'hex-dots', size: 11, strength: 40 },
  },
  {
    name: 'Ember',
    stops: ['#0d0a0b', '#5a1424', '#c41e3a', '#f08a9b', '#e9e4e6'],
    state: { ...base, angle: 180, pattern: 'halftone', size: 12, strength: 45, ink: 'dark' },
  },
  {
    name: 'Arcade',
    stops: ['#0f1020', '#2d1827', '#7c2d32', '#c57b71', '#e2d3ce'],
    state: { ...base, angle: 180, pattern: 'crt', size: 12, strength: 30 },
  },
  {
    name: 'Tidepool',
    stops: ['#0c1d2b', '#1d4a5c', '#4f8f8a', '#b9d3b0', '#f2efd9'],
    state: { ...base, angle: 180, pattern: 'ring-halftone', size: 12, strength: 40 },
  },
  {
    name: 'Banknote',
    stops: ['#e9ead8', '#b8c2a6', '#6e826b', '#2c3b30', '#0e1511'],
    state: { ...base, angle: 180, pattern: 'engraving', size: 8, strength: 40 },
  },
  {
    name: 'Saffron',
    stops: ['#fbf3d5', '#f3d98a', '#e0b24a', '#a7782d', '#4e3a1c'],
    state: { ...base, angle: 180, pattern: 'triangle-dots', size: 16, strength: 30, ink: 'dark' },
  },
  {
    name: 'Signal',
    stops: ['#0a0f1f', '#13305a', '#1f7a8c', '#8fe3c5', '#f4fff0'],
    state: { ...base, angle: 180, pattern: 'led', size: 11, strength: 55 },
  },
  {
    name: 'Bottle glass',
    stops: ['#071410', '#123a2c', '#3d6b4c', '#a4b86f', '#efe6b4'],
    state: { ...base, angle: 180, pattern: 'fluted', size: 14, tilt: 90, strength: 45 },
  },
  {
    name: 'Lagoon',
    stops: ['#d6ece6', '#8cc7c1', '#3c8b93', '#1a4b5e', '#0a1d29'],
    state: { ...base, angle: 180, pattern: 'waves', size: 12, strength: 45 },
  },
  {
    name: 'Terminal',
    stops: ['#e8ecef', '#b7bec7', '#7d8794', '#3c4450', '#15191f'],
    state: { ...base, angle: 180, pattern: 'ascii', size: 11, strength: 40 },
  },
  {
    name: 'Lilac hour',
    stops: ['#25223f', '#5a4f78', '#a38fb4', '#e3c7cf', '#f7ead9'],
    state: { ...base, angle: 180, pattern: 'braille', size: 6, strength: 45 },
  },
  {
    name: 'Dune',
    stops: ['#1c2541', '#3a506b', '#a2a3a0', '#d9b77e', '#a26b34'],
    state: { ...base, angle: 180, pattern: 'mezzotint', size: 4, strength: 50, fade: 0 },
  },
  {
    name: 'Copper',
    stops: ['#1a0f0a', '#4a2416', '#9a4a28', '#d98a54', '#f6d3a1'],
    state: { ...base, angle: 180, pattern: 'diamond-dots', size: 12, strength: 40 },
  },
  {
    name: 'Peach fuzz',
    stops: ['#c9d2d8', '#dcc5bd', '#e9a98c', '#e3825a', '#c9502c'],
    state: { ...base, angle: 180, pattern: 'bayer', size: 4, strength: 30 },
  },
  {
    name: 'Neon plum',
    stops: ['#1f0b1e', '#6b1f45', '#c45a5a', '#86c2c4', '#dfe0ea'],
    state: { ...base, angle: 180, pattern: 'pixel-dither', size: 9, strength: 35 },
  },
];

const r = (n: number) => Math.round(n * 100) / 100;

/** A small SVG as a CSS url(), escaped just enough to stay readable. */
const svgUrl = (svg: string) =>
  `url("data:image/svg+xml,${svg.replace(/"/g, "'").replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}")`;

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns='http://www.w3.org/2000/svg' width='${r(w)}' height='${r(h)}'>${body}</svg>`;

/** Deterministic random numbers, so SVG tiles don't change on every render. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A tile with a shape at the centre and one on each corner: a staggered (hex-like) grid when tiled. */
function staggered(w: number, h: number, shape: (cx: number, cy: number) => string) {
  const at: [number, number][] = [[w / 2, h / 2], [0, 0], [w, 0], [0, h], [w, h]];
  return svg(w, h, at.map(([x, y]) => shape(x, y)).join(''));
}

/** A wavy line across a tile of width w, as SVG polyline points. */
function wave(w: number, y: (x: number) => number, steps = 48, digits = 2) {
  const f = 10 ** digits;
  const pts: string[] = [];
  for (let k = 0; k <= steps; k++) {
    const x = (w * k) / steps;
    pts.push(`${Math.round(x * f) / f},${Math.round(y(x) * f) / f}`);
  }
  return pts;
}

/** The classic 8×8 ordered-dither matrix, values 0–63. */
function bayer8(): number[][] {
  let m = [[0]];
  while (m.length < 8) {
    const n = m.length;
    const next = Array.from({ length: n * 2 }, () => Array<number>(n * 2).fill(0));
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = m[y][x] * 4;
        next[y][x] = v;
        next[y][x + n] = v + 2;
        next[y + n][x] = v + 3;
        next[y + n][x + n] = v + 1;
      }
    m = next;
  }
  return m;
}

export type Texture = { image: string; size?: string; position?: string };

/** background-image (and size/position) for the texture layer. */
export function texture(s: State): Texture {
  const ink = s.ink === 'light' ? '#fff' : '#000';
  const p = s.size;
  const tile = (body: string, w: number, h = w): Texture => ({ image: svgUrl(body), size: `${r(w)}px ${r(h)}px` });

  switch (s.pattern) {
    case 'hatching': {
      const line = r(Math.max(1, p * 0.3));
      return { image: `repeating-linear-gradient(${s.tilt}deg, ${ink} 0 ${line}px, transparent ${line}px ${p}px)` };
    }
    case 'engraving': {
      // Three line layers at different weights and angles, like a burin cutting cross-strokes.
      const layer = (a: number, period: number, line: number) =>
        `repeating-linear-gradient(${a}deg, ${ink} 0 ${r(line)}px, transparent ${r(line)}px ${r(period)}px)`;
      return {
        image: [
          layer(s.tilt, p, Math.max(0.8, p * 0.22)),
          layer(s.tilt + 60, p * 1.5, Math.max(0.6, p * 0.1)),
          layer(s.tilt - 60, p * 2.2, Math.max(0.5, p * 0.06)),
        ].join(',\n    '),
      };
    }
    case 'flow': {
      // Three wavy lines per tile, each with its own phase, so the repeat is hard to spot.
      const w = p * 9;
      const amp = p * 0.32;
      const lines = [0, 2.1, 4.0].map((phase, i) => {
        const y0 = p * (i + 0.5);
        return `<polyline points='${wave(w, (x) => y0 + amp * Math.sin((2 * Math.PI * x) / w + phase), 36).join(' ')}'/>`;
      });
      return tile(svg(w, p * 3, `<g fill='none' stroke='${ink}' stroke-width='1.1' stroke-linejoin='round'>${lines.join('')}</g>`), w, p * 3);
    }
    case 'waves': {
      // Even, regular waves: one per tile, in step with each other.
      const w = p * 3;
      const line = wave(w, (x) => p / 2 + p * 0.22 * Math.sin((2 * Math.PI * x) / w), 24);
      return tile(svg(w, p, `<polyline points='${line.join(' ')}' fill='none' stroke='${ink}' stroke-width='1.2'/>`), w, p);
    }
    case 'contour': {
      // Contour lines with uneven gaps between them, like a terrain map. All lines share one big
      // swell (so they never cross) plus smaller swells of their own, and every other band is shaded.
      const n = 12;
      const w = 1200;
      const rand = rng(23);
      const raw = Array.from({ length: n }, () => 0.3 + rand() ** 1.5 * 2.4);
      const sum = raw.reduce((a, b) => a + b, 0);
      const gaps = raw.map((g) => (g / sum) * n * p);
      const h = n * p;
      const minGap = Math.min(...gaps);
      const ys: number[] = [];
      gaps.reduce((y, g) => (ys.push(y), y + g), gaps[0] / 2);
      const ph = [rand(), rand(), rand()].map((v) => v * Math.PI * 2);
      const shared = (x: number) =>
        p * 0.9 * Math.sin((2 * Math.PI * x) / w + ph[0]) + p * 0.45 * Math.sin((4 * Math.PI * x) / w + ph[1]);
      const own = ys.map((_, i) => {
        const a = minGap * 0.4 * Math.sin((2 * Math.PI * i) / n + ph[2]);
        const f = 3 + (i % 2);
        const phase = rand() * Math.PI * 2;
        return (x: number) => a * Math.sin((2 * Math.PI * f * x) / w + phase);
      });
      const line = (i: number, dy: number) => {
        const k = ((i % n) + n) % n;
        const shift = Math.floor(i / n) * h + dy;
        return wave(w, (x) => ys[k] + shared(x) + own[k](x) + shift, 60, 1);
      };
      let bands = '';
      let lines = '';
      for (let i = 0; i < n; i++) {
        lines += `<polyline points='${line(i, 0).join(' ')}'/>`;
        if (i % 2 === 0) bands += `<polygon points='${[...line(i, 0), ...line(i + 1, 0).reverse()].join(' ')}'/>`;
      }
      // Draw it once, then again a tile above and below, so swells that cross the edge wrap around.
      const body = `<g id='c'><g fill='${ink}' fill-opacity='0.22'>${bands}</g><g fill='none' stroke='${ink}' stroke-width='1.2'>${lines}</g></g><use href='#c' y='${-h}'/><use href='#c' y='${h}'/>`;
      return tile(svg(w, h, body), w, h);
    }
    case 'grain': {
      // fractalNoise with stitchTiles tiles seamlessly; desaturated and contrast-boosted so it reads as grain.
      const freq = r(Math.min(1.6, 2.4 / p));
      const ct = `<feFuncR type='linear' slope='2.4' intercept='-0.7'/><feFuncG type='linear' slope='2.4' intercept='-0.7'/><feFuncB type='linear' slope='2.4' intercept='-0.7'/>`;
      return tile(
        svg(240, 240, `<filter id='g'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/><feComponentTransfer>${ct}</feComponentTransfer></filter><rect width='100%' height='100%' filter='url(#g)'/>`),
        240,
      );
    }
    case 'mezzotint': {
      // Noise thresholded into scattered specks of ink.
      const c = s.ink === 'light' ? 1 : 0;
      const freq = r(Math.min(0.9, 1.2 / p));
      return tile(
        svg(320, 320, `<filter id='m'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='2' seed='4' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${c} 0 0 0 0 ${c} 0 0 0 0 ${c} 1 0 0 0 0'/><feComponentTransfer><feFuncA type='discrete' tableValues='0 0 0 0 1 1'/></feComponentTransfer></filter><rect width='100%' height='100%' filter='url(#m)'/>`),
        320,
      );
    }
    case 'digits':
    case 'ascii': {
      const digits = s.pattern === 'digits';
      const cols = digits ? 10 : 16;
      const rows = digits ? 10 : 12;
      const cw = digits ? p : p * 0.62;
      const rand = rng(digits ? 7 : 13);
      let text = '';
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const ch = digits ? String(Math.floor(rand() * 10)) : ASCII_RAMP[Math.floor(rand() * ASCII_RAMP.length)];
          text += `<text x='${r((x + 0.5) * cw)}' y='${r((y + 0.5) * p)}'>${ch.replace('%', '%25')}</text>`;
        }
      return tile(
        svg(cols * cw, rows * p, `<g fill='${ink}' font-family='ui-monospace,monospace' font-size='${r(p * 0.7)}' text-anchor='middle' dominant-baseline='central'>${text}</g>`),
        cols * cw,
        rows * p,
      );
    }
    case 'braille': {
      // Cells of 2×3 dots, some raised and some not.
      const d = p;
      const cols = 8;
      const rows = 6;
      const rand = rng(31);
      let dots = '';
      for (let cy = 0; cy < rows; cy++)
        for (let cx = 0; cx < cols; cx++)
          for (let i = 0; i < 6; i++)
            if (rand() < 0.5)
              dots += `<circle cx='${r(cx * d * 3 + (i % 2) * d + d)}' cy='${r(cy * d * 4 + Math.floor(i / 2) * d + d)}' r='${r(Math.max(0.6, d * 0.26))}'/>`;
      return tile(svg(cols * d * 3, rows * d * 4, `<g fill='${ink}'>${dots}</g>`), cols * d * 3, rows * d * 4);
    }
    case 'ring-halftone': {
      const rad = r(p * 0.32);
      const t = r(Math.max(0.8, p * 0.08));
      return {
        image: `radial-gradient(circle, transparent ${r(rad - t - 0.5)}px, ${ink} ${r(rad - t)}px ${rad}px, transparent ${r(rad + 0.6)}px)`,
        size: `${p}px ${p}px`,
      };
    }
    case 'led': {
      // Soft-edged diodes on a square grid.
      const core = r(p * 0.18);
      return { image: `radial-gradient(circle, ${ink} ${core}px, transparent ${r(p * 0.42)}px)`, size: `${p}px ${p}px` };
    }
    case 'halftone': {
      // Two offset dot grids make a screen turned 45°.
      const dot = `radial-gradient(circle, ${ink} ${r(p * 0.27)}px, transparent ${r(p * 0.27 + 0.7)}px)`;
      return { image: `${dot},\n    ${dot}`, size: `${p}px ${p}px`, position: `0 0, ${r(p / 2)}px ${r(p / 2)}px` };
    }
    case 'hex-dots': {
      const w = p;
      const h = p * Math.sqrt(3);
      return tile(staggered(w, h, (x, y) => `<circle cx='${r(x)}' cy='${r(y)}' r='${r(p * 0.3)}' fill='${ink}'/>`), w, h);
    }
    case 'triangle-dots': {
      const w = p;
      const h = p * Math.sqrt(3);
      const t = p * 0.3;
      return tile(
        staggered(w, h, (x, y) => `<polygon points='${r(x)},${r(y - t)} ${r(x + t * 0.87)},${r(y + t / 2)} ${r(x - t * 0.87)},${r(y + t / 2)}' fill='${ink}'/>`),
        w,
        h,
      );
    }
    case 'diamond-dots': {
      const t = p * 0.28;
      return tile(
        staggered(p, p, (x, y) => `<polygon points='${r(x)},${r(y - t)} ${r(x + t)},${r(y)} ${r(x)},${r(y + t)} ${r(x - t)},${r(y)}' fill='${ink}'/>`),
        p,
      );
    }
    case 'bayer': {
      // The 8×8 Bayer matrix, each cell as opaque as its threshold.
      const m = bayer8();
      let px = '';
      m.forEach((row, y) =>
        row.forEach((v, x) => {
          if (v) px += `<rect x='${x * p}' y='${y * p}' width='${p}' height='${p}' fill-opacity='${r(v / 63)}'/>`;
        }),
      );
      return tile(svg(8 * p, 8 * p, `<g fill='${ink}' shape-rendering='crispEdges'>${px}</g>`), 8 * p);
    }
    case 'pixel-dither': {
      const n = 12;
      const rand = rng(5);
      let px = '';
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const o = Math.floor(rand() * 5) / 4;
          if (o) px += `<rect x='${x * p}' y='${y * p}' width='${p}' height='${p}' fill-opacity='${o}'/>`;
        }
      return tile(svg(n * p, n * p, `<g fill='${ink}' shape-rendering='crispEdges'>${px}</g>`), n * p);
    }
    case 'fluted': {
      // Ribs of glass: a shadow on one side of each rib, a highlight on the other.
      const a = s.tilt;
      return {
        image: `repeating-linear-gradient(${a}deg, rgb(0 0 0 / 0.55) 0, transparent ${r(p * 0.4)}px, rgb(255 255 255 / 0.7) ${r(p * 0.85)}px, rgb(0 0 0 / 0.55) ${p}px)`,
      };
    }
    case 'crt': {
      // RGB phosphor stripes, with dark scanlines across them.
      const t = p;
      return {
        image: [
          `repeating-linear-gradient(0deg, rgb(0 0 0 / 0.6) 0 ${r(t / 6)}px, transparent ${r(t / 6)}px ${r(t / 3)}px)`,
          `repeating-linear-gradient(90deg, #f00 0 ${r(t / 3)}px, #0f0 ${r(t / 3)}px ${r((2 * t) / 3)}px, #00f ${r((2 * t) / 3)}px ${t}px)`,
        ].join(',\n    '),
      };
    }
  }
}

/** n stops spread evenly from 0% to 100%. */
export const evenPositions = (n: number) => Array.from({ length: n }, (_, i) => r((i / (n - 1)) * 100));

const isEven = (s: State) => evenPositions(s.stops.length).every((p, i) => Math.abs(p - s.positions[i]) < 0.01);

/** A preset as a full state, with its stops spread evenly. */
export const presetState = (i: number): State => ({
  ...PRESETS[i].state,
  stops: [...PRESETS[i].stops],
  positions: evenPositions(PRESETS[i].stops.length),
});

/** Stops for the gradient. Evenly spread stops need no positions, so they're left out of the CSS. */
export function stopList(s: State): string {
  const even = isEven(s);
  const n = s.stops.length;
  if (s.transition === 'stepped') {
    // Equal bands when evenly spread; otherwise each colour owns the stretch nearest its stop.
    const edge = (i: number) =>
      even ? r((i / n) * 100) : i <= 0 ? 0 : i >= n ? 100 : r((s.positions[i - 1] + s.positions[i]) / 2);
    return s.stops.map((c, i) => `${c} ${edge(i)}% ${edge(i + 1)}%`).join(', ');
  }
  const list = s.stops.map((c, i) => (even ? c : `${c} ${s.positions[i]}%`));
  if (s.kind === 'conic') list.push(even ? s.stops[0] : `${s.stops[0]} 100%`);
  return list.join(', ');
}

/** Where a radial gradient starts, so the angle slider still means "which way it goes". */
function origin(angle: number) {
  const a = (angle * Math.PI) / 180;
  return `${r(50 - 50 * Math.sin(a))}% ${r(50 + 50 * Math.cos(a))}%`;
}

/** The gradient itself, interpolated in `space` (null for the browser default). */
export function gradient(s: State, space: string | null): string {
  const inSpace = space ? ` in ${space}` : '';
  const stops = stopList(s);
  switch (s.kind) {
    case 'linear':
      return `linear-gradient(${s.angle}deg${inSpace}, ${stops})`;
    case 'radial':
      return `radial-gradient(circle farthest-corner at ${origin(s.angle)}${inSpace}, ${stops})`;
    case 'conic':
      return `conic-gradient(from ${s.angle}deg${inSpace}, ${stops})`;
  }
}

function fadeMask(s: State): string | null {
  if (!s.fade) return null;
  const a = s.fade;
  const b = 100 - s.fade;
  switch (s.kind) {
    case 'linear':
      return `linear-gradient(${s.angle}deg, transparent, #000 ${a}%, #000 ${b}%, transparent)`;
    case 'radial':
      return `radial-gradient(circle farthest-corner at ${origin(s.angle)}, transparent, #000 ${a}%, #000 ${b}%, transparent)`;
    case 'conic':
      return `radial-gradient(closest-side, transparent ${a}%, #000 ${Math.min(100, a * 2 + 10)}%)`;
  }
}

export function buildCss(s: State, selector: string): string {
  const smooth = s.transition === 'oklab' || s.transition === 'oklch';
  const tex = texture(s);
  const mask = fadeMask(s);

  const host = [
    'position: relative;',
    'isolation: isolate;',
    `background: ${gradient(s, null)};`,
    // Browsers without gradient colour spaces keep the line above.
    ...(smooth ? [`background: ${gradient(s, s.transition)};`] : []),
  ];

  const layer = [
    'content: "";',
    'position: absolute;',
    'inset: 0;',
    'z-index: -1;',
    'border-radius: inherit;',
    'pointer-events: none;',
    `background-image: ${tex.image};`,
    ...(tex.size ? [`background-size: ${tex.size};`] : []),
    ...(tex.position ? [`background-position: ${tex.position};`] : []),
    `opacity: ${r(s.strength / 100)};`,
    ...(s.blend !== 'normal' ? [`mix-blend-mode: ${s.blend};`] : []),
    ...(mask ? [`-webkit-mask-image: ${mask};`, `mask-image: ${mask};`] : []),
  ];

  const block = (sel: string, lines: string[]) => `${sel} {\n${lines.map((l) => `  ${l}`).join('\n')}\n}`;
  return `${block(selector, host)}\n\n${block(`${selector}::before`, layer)}\n`;
}
