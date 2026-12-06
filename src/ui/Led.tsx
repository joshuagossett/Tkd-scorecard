/**
 * Scoreboard digits: seven-segment numbers like the electronic boards at the ring.
 * Unlit segments stay faintly visible, as they do on the real thing.
 */

const W = 52; // digit width
const H = 90; // digit height
const T = 9; // segment thickness
const HALF = T / 2;
const GAP = 1.6;

const hseg = (x1: number, x2: number, yc: number) =>
  `${x1},${yc} ${x1 + HALF},${yc - HALF} ${x2 - HALF},${yc - HALF} ${x2},${yc} ${x2 - HALF},${yc + HALF} ${x1 + HALF},${yc + HALF}`;
const vseg = (y1: number, y2: number, xc: number) =>
  `${xc},${y1} ${xc + HALF},${y1 + HALF} ${xc + HALF},${y2 - HALF} ${xc},${y2} ${xc - HALF},${y2 - HALF} ${xc - HALF},${y1 + HALF}`;

const SEGMENTS: Record<string, string> = {
  a: hseg(HALF + GAP, W - HALF - GAP, HALF),
  b: vseg(HALF + GAP, H / 2 - GAP, W - HALF),
  c: vseg(H / 2 + GAP, H - HALF - GAP, W - HALF),
  d: hseg(HALF + GAP, W - HALF - GAP, H - HALF),
  e: vseg(H / 2 + GAP, H - HALF - GAP, HALF),
  f: vseg(HALF + GAP, H / 2 - GAP, HALF),
  g: hseg(HALF + GAP, W - HALF - GAP, H / 2),
};

const LIT: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abdeg',
  '3': 'abcdg',
  '4': 'bcfg',
  '5': 'acdfg',
  '6': 'acdefg',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
  ' ': '',
};

const DIGIT_ADVANCE = W + 10;
const COLON_ADVANCE = 24;
const SKEW = Math.tan((6 * Math.PI) / 180); // the slight lean of scoreboard digits

export function Led({ text, label, className }: { text: string; label?: string; className?: string }) {
  let x = 0;
  const parts = [...text].map((ch, i) => {
    if (ch === ':') {
      const cx = x + 8;
      x += COLON_ADVANCE;
      return (
        <g key={i} className="on">
          <rect x={cx - 4} y={H * 0.3 - 4} width={8} height={8} />
          <rect x={cx - 4} y={H * 0.7 - 4} width={8} height={8} />
        </g>
      );
    }
    const lit = LIT[ch] ?? '';
    const dx = x;
    x += DIGIT_ADVANCE;
    return (
      <g key={i} transform={`translate(${dx} 0)`}>
        {Object.entries(SEGMENTS).map(([k, pts]) => (
          <polygon key={k} points={pts} className={lit.includes(k) ? 'on' : 'off'} />
        ))}
      </g>
    );
  });
  const width = Math.max(x - 10, W);
  const lean = H * SKEW;
  return (
    <svg className={`led ${className ?? ''}`} viewBox={`${-lean} 0 ${width + lean} ${H}`} role="img" aria-label={label ?? text.trim()}>
      <g transform={`skewX(${-6})`}>{parts}</g>
    </svg>
  );
}
