import type { Rng } from './rng';

export type Category = 'percent' | 'division' | 'multiply' | 'addsub';
export type Level = 0 | 1 | 2;

export type Problem = {
  /** stable key, used to avoid repeats within a session */
  id: string;
  category: Category;
  level: Level;
  /** small label above the prompt, e.g. "Find the whole" */
  caption: string;
  /** the question itself, e.g. "35% of 240" */
  prompt: string;
  answer: number;
  /** concise "how to do it in your head" breakdown */
  trick: string;
  /** seconds under which a correct answer counts as "fast" (green) */
  par: number;
};

export const CATEGORY_LABELS: Record<Category, string> = {
  percent: 'Percentages',
  division: 'Division & Fractions',
  multiply: 'Multiplication & Squares',
  addsub: 'Addition & Subtraction',
};

export const LEVEL_LABELS: Record<Level, string> = {
  0: 'Warmup',
  1: 'Standard',
  2: 'Mental Athlete',
};

const PAR: Record<Level, number> = { 0: 6, 1: 10, 2: 15 };

// ───────────────────────── number helpers ─────────────────────────

/** Kill floating point noise (0.1 + 0.2 etc.). */
export const clean = (x: number) => Math.round(x * 1e6) / 1e6;

/** Display formatting: thousands separators, up to 6 decimals, real minus sign. */
export function fmt(x: number): string {
  return clean(x).toLocaleString('en-US', { maximumFractionDigits: 6 }).replace('-', '−');
}

export function decimals(x: number): number {
  const s = String(clean(x));
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
}

const isInt = (x: number) => decimals(x) === 0;

function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

/** Parse what the user typed on the keypad ("", "-", ".5", "12.") */
export function parseAnswer(input: string): number | null {
  if (!input || input === '-' || input === '.' || input === '-.') return null;
  const n = Number(input);
  return Number.isFinite(n) ? n : null;
}

export function isCorrect(input: string, answer: number): boolean {
  const n = parseAnswer(input);
  return n !== null && Math.abs(n - answer) < 1e-9;
}

// ───────────────────────── builders ─────────────────────────

type Gen = (rng: Rng, level: Level) => Omit<Problem, 'id' | 'category' | 'level' | 'par'> | null;

/** Retry a generator until it yields something valid. */
function attempt(fn: () => ReturnType<Gen>): NonNullable<ReturnType<Gen>> {
  for (let i = 0; i < 500; i++) {
    const r = fn();
    if (r) return r;
  }
  throw new Error('Problem generator failed to find a valid problem');
}

// ───────────────────────── percentages ─────────────────────────

/** Compact step-by-step for "p% of n". */
export function percentSteps(p: number, n: number): string {
  const ans = clean((p * n) / 100);
  const ten = clean(n / 10);
  const one = clean(n / 100);
  const A = fmt(ans);
  const N = fmt(n);

  if (p > 100) {
    const extra = clean((n * (p - 100)) / 100);
    return `100% = ${N}, plus ${p - 100}% (${percentSteps(p - 100, n)}) → ${N} + ${fmt(extra)} = ${A}`;
  }
  if (p === 50) return `Half of ${N} = ${A}`;
  if (p === 25) return `Halve twice: ${N} → ${fmt(n / 2)} → ${A}`;
  if (p === 75) return `¼ of ${N} = ${fmt(n / 4)}, × 3 = ${A} (or ${N} − ${fmt(n / 4)})`;
  if (p % 12.5 === 0 && !Number.isInteger(p / 25)) {
    const k = p / 12.5;
    return `12.5% = ⅛. Halve 3×: ${N} → ${fmt(n / 2)} → ${fmt(n / 4)} → ${fmt(n / 8)}${k > 1 ? `, × ${k} = ${A}` : ''}`;
  }
  if (p === 5) return `10% = ${fmt(ten)}, halve it → ${A}`;
  if (p === 10) return `Move the decimal one place: ${A}`;
  if (p === 20) return `10% = ${fmt(ten)}, double it → ${A}`;
  if (p % 10 === 0 && p >= 60) {
    const rest = 100 - p;
    const restVal = clean((n * rest) / 100);
    return `10% = ${fmt(ten)}, so ${rest}% = ${fmt(restVal)}. ${N} − ${fmt(restVal)} = ${A}`;
  }
  if (p % 10 === 0) return `10% = ${fmt(ten)}, × ${p / 10} = ${A}`;
  if (p < 10) {
    const swapNice = [20, 25, 50, 200, 250, 300, 400, 500].includes(n);
    if (swapNice) return `Flip it: ${p}% of ${N} = ${N}% of ${p} = ${A}`;
    return `1% = ${fmt(one)} (decimal two places left), × ${p} = ${A}`;
  }
  const t = Math.floor(p / 10) * 10;
  const o = p - t;
  const tVal = clean((n * t) / 100);
  const oVal = clean((n * o) / 100);
  const tPart = t === 10 ? `10% = ${fmt(ten)}` : `10% = ${fmt(ten)} → ${t}% = ${fmt(tVal)}`;
  if (o === 5) return `${tPart}; 5% = half of 10% = ${fmt(oVal)}. ${fmt(tVal)} + ${fmt(oVal)} = ${A}`;
  if (o === 9) {
    const up = clean((n * (t + 10)) / 100);
    return `${t + 10}% = ${fmt(up)}; minus 1% (${fmt(one)}) → ${A}`;
  }
  const oPart = o === 1 ? `1% = ${fmt(one)}` : `1% = ${fmt(one)} → ${o}% = ${fmt(oVal)}`;
  return `${tPart}; ${oPart}. ${fmt(tVal)} + ${fmt(oVal)} = ${A}`;
}

const genPercentOf: Gen = (rng, level) => {
  const pools: Record<Level, number[]> = {
    0: [5, 15, 20, 25, 30, 40, 50, 60, 75, 80],
    1: [2, 3, 4, 6, 8, 12, 15, 35, 45, 55, 65, 70, 85, 90, 12.5, 37.5],
    2: [7, 9, 13, 17, 19, 23, 27, 35, 45, 62.5, 87.5, 18, 33, 120, 150, 175],
  };
  return attempt(() => {
    const p = rng.pick(pools[level]);
    let n: number;
    if (level === 0) n = 20 * rng.int(2, 20);
    else if (level === 1) n = rng.chance(0.25) ? rng.pick([25, 50, 250, 400, 500]) : 10 * rng.int(12, 98);
    else n = 2 * rng.int(30, 480);
    if (n === 100 || n === 10) return null;
    const ans = clean((p * n) / 100);
    const maxDec = level === 0 ? 0 : level === 1 ? 1 : 2;
    if (decimals(ans) > maxDec || ans === 0) return null;
    return { caption: 'What is…', prompt: `${fmt(p)}% of ${fmt(n)}`, answer: ans, trick: percentSteps(p, n) };
  });
};

const genPercentReverse: Gen = (rng, level) => {
  const pools: Record<Level, number[]> = {
    0: [10, 20, 25, 50],
    1: [5, 15, 30, 40, 75, 12.5, 20, 25],
    2: [15, 35, 45, 60, 75, 12.5, 37.5, 120, 150],
  };
  return attempt(() => {
    const p = rng.pick(pools[level]);
    const n = level === 0 ? 20 * rng.int(2, 20) : 20 * rng.int(6, level === 1 ? 50 : 90);
    if (n === 100) return null;
    const x = clean((p * n) / 100);
    if (!isInt(x)) return null;
    const unit = Number.isInteger(p) ? gcd(p, 100) : 12.5;
    const count = p / unit;
    const per = clean(x / count);
    const mult = 100 / unit;
    if (decimals(per) > 1) return null;
    const trick =
      count === 1
        ? `${fmt(p)}% is 1/${mult} of the whole, so × ${mult}: ${fmt(x)} × ${mult} = ${fmt(n)}`
        : `${fmt(p)}% = ${fmt(x)}, so ${fmt(unit)}% = ${fmt(x)} ÷ ${count} = ${fmt(per)}. 100% = ${fmt(per)} × ${mult} = ${fmt(n)}`;
    return { caption: 'Find the whole', prompt: `${fmt(x)} is ${fmt(p)}% of ?`, answer: n, trick };
  });
};

const genPercentChange: Gen = (rng, level) => {
  const pools: Record<Level, number[]> = {
    0: [10, 20, 50, 25],
    1: [15, 20, 30, 25, 40, 5],
    2: [15, 35, 45, 12.5, 8, 18, 65],
  };
  return attempt(() => {
    const p = rng.pick(pools[level]);
    const n = level === 0 ? 20 * rng.int(2, 25) : level === 1 ? 20 * rng.int(6, 50) : 4 * rng.int(30, 250);
    if (n === 100) return null;
    const delta = clean((p * n) / 100);
    if (decimals(delta) > (level === 2 ? 1 : 0)) return null;
    const up = rng.chance(0.5);
    const ans = clean(up ? n + delta : n - delta);
    const trick = up
      ? `${fmt(p)}% of ${fmt(n)}: ${percentSteps(p, n)}. Then ${fmt(n)} + ${fmt(delta)} = ${fmt(ans)} (same as × ${fmt(1 + p / 100)})`
      : `${fmt(p)}% of ${fmt(n)}: ${percentSteps(p, n)}. Then ${fmt(n)} − ${fmt(delta)} = ${fmt(ans)} (same as taking ${fmt(100 - p)}%)`;
    return {
      caption: up ? 'Increase by' : 'Decrease by',
      prompt: `${fmt(n)} ${up ? '+' : '−'} ${fmt(p)}%`,
      answer: ans,
      trick,
    };
  });
};

// ───────────────────────── division & fractions ─────────────────────────

function divTrick(n: number, d: number): string | null {
  const ans = clean(n / d);
  const A = fmt(ans);
  const N = fmt(n);
  switch (d) {
    case 2.5:
      return `÷ 2.5 is × 4 then ÷ 10: ${N} × 4 = ${fmt(n * 4)} → ${A}`;
    case 4:
      return `Halve twice: ${N} → ${fmt(n / 2)} → ${A}`;
    case 5:
      return `÷ 5 is double then ÷ 10: ${N} × 2 = ${fmt(n * 2)} → ${A}`;
    case 8:
      return `Halve three times: ${N} → ${fmt(n / 2)} → ${fmt(n / 4)} → ${A}`;
    case 16:
      return `Halve four times: ${N} → ${fmt(n / 2)} → ${fmt(n / 4)} → ${fmt(n / 8)} → ${A}`;
    case 25:
      return `÷ 25 is × 4 then ÷ 100: ${N} × 4 = ${fmt(n * 4)} → ${A}`;
    case 50:
      return `÷ 50 is double then ÷ 100: ${N} × 2 = ${fmt(n * 2)} → ${A}`;
    case 125:
      return `÷ 125 is × 8 then ÷ 1000: ${N} × 8 = ${fmt(n * 8)} → ${A}`;
  }
  return null;
}

/** Split the dividend into an easy multiple of the divisor plus the rest. */
function splitDivTrick(n: number, d: number): string {
  const q = n / d;
  const big = q >= 20 ? Math.floor(q / 10) * 10 : Math.floor(q / 5) * 5;
  const first = big * d;
  const rest = n - first;
  if (big === 0 || rest === 0) return `${fmt(d)} × ${fmt(q)} = ${fmt(n)}`;
  return `Split: ${fmt(n)} = ${fmt(first)} + ${fmt(rest)}. ${fmt(first)} ÷ ${d} = ${big}, ${fmt(rest)} ÷ ${d} = ${fmt(rest / d)} → ${fmt(q)}`;
}

const genQuickDivide: Gen = (rng, level) =>
  attempt(() => {
    if (level === 0) {
      const d = rng.pick([4, 5, 8, 25]);
      const ans = d === 25 ? rng.int(3, 39) : rng.int(7, 60);
      const n = ans * d;
      if (n % 100 === 0) return null;
      return { caption: 'Divide', prompt: `${fmt(n)} ÷ ${d}`, answer: ans, trick: divTrick(n, d)! };
    }
    if (level === 1) {
      if (rng.chance(0.35)) {
        const d = rng.pick([12, 15, 16, 18, 24]);
        const ans = rng.int(12, 45);
        const n = ans * d;
        return { caption: 'Divide', prompt: `${fmt(n)} ÷ ${d}`, answer: ans, trick: splitDivTrick(n, d) };
      }
      const d = rng.pick([4, 5, 8, 25, 50]);
      const n = rng.int(60, 999);
      const ans = clean(n / d);
      if (n % 10 === 0 || isInt(ans) === false && decimals(ans) > (d === 8 ? 3 : 2)) return null;
      return { caption: 'Divide', prompt: `${fmt(n)} ÷ ${d}`, answer: ans, trick: divTrick(n, d)! };
    }
    if (rng.chance(0.35)) {
      const d = rng.pick([13, 14, 17, 19, 23, 32, 45]);
      const ans = rng.int(12, 60);
      const n = ans * d;
      return { caption: 'Divide', prompt: `${fmt(n)} ÷ ${d}`, answer: ans, trick: splitDivTrick(n, d) };
    }
    const d = rng.pick([125, 2.5, 16, 25, 8]);
    const n = d === 16 ? 2 * rng.int(40, 499) : rng.int(100, 2999);
    const ans = clean(n / d);
    if (n % 10 === 0 || decimals(ans) > 3) return null;
    return { caption: 'Divide', prompt: `${fmt(n)} ÷ ${fmt(d)}`, answer: ans, trick: divTrick(n, d)! };
  });

function fractionTrick(num: number, den: number): string {
  const ans = clean(num / den);
  const A = fmt(ans);
  if (num > den) {
    const whole = Math.floor(num / den);
    const r = num - whole * den;
    return `${num}/${den} = ${whole} + ${r}/${den}. ${fractionTrick(r, den).replace(/\.$/, '')} → ${A}`;
  }
  if (den === 8) return `⅛ = 0.125, × ${num} = ${A}`;
  if (den === 16) return `1/16 = 0.0625 (half of ⅛), × ${num} = ${A}`;
  if (100 % den === 0) {
    const m = 100 / den;
    return m === 1 ? A : `Scale to hundredths (× ${m}): ${num}/${den} = ${num * m}/100 = ${A}`;
  }
  if (1000 % den === 0) {
    const m = 1000 / den;
    return `Scale to thousandths (× ${m}): ${num}/${den} = ${num * m}/1000 = ${A}`;
  }
  return `${num} ÷ ${den} = ${A}`;
}

const genFraction: Gen = (rng, level) =>
  attempt(() => {
    const dens: Record<Level, number[]> = { 0: [4, 5, 20], 1: [8, 20, 25, 50], 2: [8, 16, 40, 125] };
    const den = rng.pick(dens[level]);
    const improper = level === 2 && rng.chance(0.35);
    const num = improper ? rng.int(den + 1, den * 3 - 1) : rng.int(1, den - 1);
    if (gcd(num, den) !== 1) return null;
    if (level > 0 && num === 1) return null;
    return { caption: 'As a decimal', prompt: `${num}/${den}`, answer: clean(num / den), trick: fractionTrick(num, den) };
  });

// ───────────────────────── multiplication & squares ─────────────────────────

const digitsOf = (n: number) => String(n).split('').map(Number);

function times11Trick(n: number): string {
  const ans = n * 11;
  const d = digitsOf(n);
  if (d.length === 2) {
    const s = d[0] + d[1];
    return s < 10
      ? `Split ${d[0]}_${d[1]} and drop ${d[0]} + ${d[1]} = ${s} in the middle → ${fmt(ans)}`
      : `Drop ${d[0]} + ${d[1]} = ${s} in the middle and carry the 1: ${d[0]}(${s})${d[1]} → ${fmt(ans)}`;
  }
  return `× 11 = × 10 + itself: ${fmt(n * 10)} + ${n} = ${fmt(ans)}. (Or keep the ends and add neighbors: ${d[0]} | ${d[0]}+${d[1]} | ${d[1]}+${d[2]} | ${d[2]}, carrying.)`;
}

function splitMulTrick(a: number, b: number): string {
  const ans = a * b;
  const bo = b % 10;
  const bt = b - bo;
  if (b >= 10 && bo >= 7) {
    const up = bt + 10;
    const back = up - b;
    return `${a} × ${up} = ${fmt(a * up)}, minus ${a} × ${back} = ${fmt(a * back)} → ${fmt(ans)}`;
  }
  if (b < 10) {
    const ao = a % 10;
    const at = a - ao;
    return `${at} × ${b} = ${fmt(at * b)}, ${ao} × ${b} = ${ao * b}; ${fmt(at * b)} + ${ao * b} = ${fmt(ans)}`;
  }
  return `${a} × ${bt} = ${fmt(a * bt)}, ${a} × ${bo} = ${a * bo}; ${fmt(a * bt)} + ${a * bo} = ${fmt(ans)}`;
}

function squareTrick(n: number): string {
  const ans = n * n;
  if (n % 10 === 5) {
    const t = (n - 5) / 10;
    return `Ends in 5: ${t} × ${t + 1} = ${t * (t + 1)}, then append 25 → ${fmt(ans)}`;
  }
  const r = Math.round(n / 10) * 10;
  const d = Math.abs(n - r);
  const other = n + (n - r);
  const lo = Math.min(r, other);
  const hi = Math.max(r, other);
  return `Go ±${d} to a round number: ${lo} × ${hi} = ${fmt(lo * hi)}, plus ${d}² = ${d * d} → ${fmt(ans)}`;
}

const genMultiply: Gen = (rng, level) =>
  attempt(() => {
    const kind0 = ['x11', 'x5', 'x25', 'x1d', 'x9'] as const;
    const kind1 = ['x11', 'x25', 'x15', 'x9', 'sq5', 'x1d', 'x50'] as const;
    const kind2 = ['sq', 'sq', 'diffsq', 'sametens', 'x2d', 'x2d', 'x99', 'x11'] as const;
    const kind = rng.pick<string>(level === 0 ? kind0 : level === 1 ? kind1 : kind2);
    const M = (prompt: string, answer: number, trick: string, caption = 'Multiply') => ({ caption, prompt, answer, trick });

    switch (kind) {
      case 'x11': {
        let n: number;
        if (level === 2) n = rng.int(102, 899);
        else n = rng.int(12, 98);
        const d = digitsOf(n);
        if (n % 10 === 0) return null;
        if (level === 0 && d[0] + d[1] >= 10) return null;
        if (level === 1 && d[0] + d[1] < 10) return null;
        return M(`${n} × 11`, n * 11, times11Trick(n));
      }
      case 'x5': {
        const n = rng.int(14, 398);
        if (n % 10 === 0) return null;
        return M(`${n} × 5`, n * 5, `× 5 = × 10 then halve: ${fmt(n * 10)} ÷ 2 = ${fmt(n * 5)}`);
      }
      case 'x25': {
        const n = level === 0 ? 4 * rng.int(3, 24) : rng.int(13, 99);
        if (n % 10 === 0 || n === 20) return null;
        return M(`${n} × 25`, n * 25, `× 25 = × 100 then ÷ 4: ${fmt(n * 100)} ÷ 4 = ${fmt(n * 25)}`);
      }
      case 'x50': {
        const n = rng.int(13, 199);
        if (n % 10 === 0) return null;
        return M(`${n} × 50`, n * 50, `× 50 = × 100 then halve: ${fmt(n * 100)} ÷ 2 = ${fmt(n * 50)}`);
      }
      case 'x15': {
        const n = 2 * rng.int(7, 49);
        if (n % 10 === 0) return null;
        return M(`${n} × 15`, n * 15, `× 10 = ${n * 10}, plus half of that (${n * 5}) → ${fmt(n * 15)}`);
      }
      case 'x9': {
        const n = rng.int(13, 99);
        if (n % 10 === 0) return null;
        return M(`${n} × 9`, n * 9, `× 9 = × 10 − itself: ${n * 10} − ${n} = ${n * 9}`);
      }
      case 'x99': {
        const n = rng.int(13, 99);
        if (n % 10 === 0) return null;
        return M(`${n} × 99`, n * 99, `× 99 = × 100 − itself: ${fmt(n * 100)} − ${n} = ${fmt(n * 99)}`);
      }
      case 'x1d': {
        const a = level === 0 ? rng.int(12, 49) : rng.int(23, 99);
        const b = rng.int(3, 9);
        if (a % 10 === 0) return null;
        return M(`${a} × ${b}`, a * b, splitMulTrick(a, b));
      }
      case 'x2d': {
        const a = rng.int(13, 79);
        const b = rng.int(13, 49);
        if (a % 10 === 0 || b % 10 === 0 || a === b || b === 25 || a === 25) return null;
        return M(`${a} × ${b}`, a * b, splitMulTrick(a, b));
      }
      case 'sq5': {
        const n = 10 * rng.int(1, 9) + 5;
        return M(`${n}²`, n * n, squareTrick(n), 'Square');
      }
      case 'sq': {
        const n = rng.int(21, 99);
        if (n % 10 === 0 || n % 10 === 5) return null;
        return M(`${n}²`, n * n, squareTrick(n), 'Square');
      }
      case 'diffsq': {
        const m = 10 * rng.int(2, 9);
        const k = rng.int(1, 4);
        const a = m - k;
        const b = m + k;
        return M(`${a} × ${b}`, a * b, `Both are ${k} from ${m}: ${m}² − ${k}² = ${fmt(m * m)} − ${k * k} = ${fmt(a * b)}`);
      }
      case 'sametens': {
        const t = rng.int(2, 9);
        const o = rng.int(1, 9);
        if (o === 5) return null;
        const a = 10 * t + o;
        const b = 10 * t + (10 - o);
        const tail = String(o * (10 - o)).padStart(2, '0');
        return M(
          `${a} × ${b}`,
          a * b,
          `Same tens, ones add to 10: ${t} × ${t + 1} = ${t * (t + 1)}, ${o} × ${10 - o} = ${tail} → join: ${fmt(a * b)}`,
        );
      }
    }
    return null;
  });

// ───────────────────────── addition & subtraction ─────────────────────────

function complementTrick(total: number, n: number): string {
  const ans = total - n;
  const width = String(total).length - 1;
  const s = String(n).padStart(width, '0');
  const lastNonZero = s.replace(/0+$/, '').length - 1;
  const parts = s.split('').map((ch, i) => {
    const d = Number(ch);
    if (i > lastNonZero) return '0';
    return i === lastNonZero ? `${10 - d}` : `${9 - d}`;
  });
  const lead = total / 10 ** width;
  const leadNote = lead > 1 ? ` (from ${fmt((lead - 1) * 10 ** width)} up, add ${fmt((lead - 1) * 10 ** width)})` : '';
  return `Each digit to 9, the last one to 10: ${s.split('').join(' ')} → ${parts.join(' ')}${leadNote} = ${fmt(ans)}`;
}

function addTrick(a: number, b: number): string {
  const ans = a + b;
  const unit = b >= 100 ? 100 : 10;
  const rem = b % unit;
  if (rem >= unit * 0.7) {
    const up = b - rem + unit;
    return `Round ${fmt(b)} up to ${fmt(up)}: ${fmt(a)} + ${fmt(up)} = ${fmt(a + up)}, then − ${up - b} → ${fmt(ans)}`;
  }
  const big = b - (b % 10);
  if (big === 0 || big === b) return `${fmt(a)} + ${fmt(b)} = ${fmt(ans)}`;
  return `Add the big part first: ${fmt(a)} + ${fmt(big)} = ${fmt(a + big)}, then + ${b % 10} → ${fmt(ans)}`;
}

function subTrick(a: number, b: number): string {
  const ans = a - b;
  const unit = b >= 100 ? 100 : 10;
  const rem = b % unit;
  if (rem >= unit * 0.6) {
    const up = b - rem + unit;
    return `Subtract ${fmt(up)} instead: ${fmt(a)} − ${fmt(up)} = ${fmt(a - up)}, then add back ${up - b} → ${fmt(ans)}`;
  }
  const next = Math.ceil(b / unit) * unit;
  if (next < a && next !== b) {
    return `Count up: ${fmt(b)} → ${fmt(next)} is ${next - b}, ${fmt(next)} → ${fmt(a)} is ${fmt(a - next)}; ${next - b} + ${fmt(a - next)} = ${fmt(ans)}`;
  }
  return `${fmt(a)} − ${fmt(b)} = ${fmt(ans)}`;
}

const genAddSub: Gen = (rng, level) =>
  attempt(() => {
    const kind = rng.pick<string>(
      level === 0 ? ['c100', 'c100', 'add', 'sub'] : level === 1 ? ['c1000', 'c1000', 'add', 'sub'] : ['c10000', 'change', 'add', 'sub'],
    );
    switch (kind) {
      case 'c100': {
        const n = rng.int(11, 89);
        if (n % 10 === 0) return null;
        return { caption: 'Make 100', prompt: `100 − ${n}`, answer: 100 - n, trick: complementTrick(100, n) };
      }
      case 'c1000': {
        const n = rng.int(101, 989);
        if (n % 10 === 0) return null;
        return { caption: 'Make 1,000', prompt: `1,000 − ${n}`, answer: 1000 - n, trick: complementTrick(1000, n) };
      }
      case 'c10000': {
        const total = rng.pick([1000, 10000, 5000]);
        const n = total === 1000 ? rng.int(101, 989) : rng.int(1001, total - 11);
        if (n % 10 === 0) return null;
        if (total === 5000) {
          const ans = total - n;
          const comp = 10000 - n;
          return {
            caption: 'Subtract',
            prompt: `5,000 − ${fmt(n)}`,
            answer: ans,
            trick: `10,000 − ${fmt(n)} = ${fmt(comp)} (each digit to 9, last to 10), then − 5,000 → ${fmt(ans)}`,
          };
        }
        return { caption: `Make ${fmt(total)}`, prompt: `${fmt(total)} − ${fmt(n)}`, answer: total - n, trick: complementTrick(total, n) };
      }
      case 'change': {
        const total = rng.pick([10, 20, 50, 100]);
        const cents = rng.int(101, total * 100 - 101);
        if (cents % 5 !== 0 || cents % 100 === 0) return null;
        const price = cents / 100;
        const ans = clean(total - price);
        const nextDollar = Math.ceil(price);
        const toDollar = clean(nextDollar - price);
        return {
          caption: 'Make change',
          prompt: `${total} − ${price.toFixed(2)}`,
          answer: ans,
          trick: `Count up: ${price.toFixed(2)} + ${toDollar.toFixed(2)} = ${nextDollar}, ${nextDollar} + ${total - nextDollar} = ${total} → ${ans.toFixed(2)}`,
        };
      }
      case 'add': {
        const [lo, hi] = level === 0 ? [23, 89] : level === 1 ? [123, 899] : [1234, 8999];
        const a = rng.int(lo, hi);
        const b = level === 2 ? rng.int(234, 989) : rng.int(lo, hi);
        if (a % 10 === 0 || b % 10 === 0 || (a % 10) + (b % 10) < 10) return null; // force a carry
        return { caption: 'Add', prompt: `${fmt(a)} + ${fmt(b)}`, answer: a + b, trick: addTrick(a, b) };
      }
      case 'sub': {
        const [lo, hi] = level === 0 ? [41, 99] : level === 1 ? [312, 999] : [2134, 9899];
        const a = rng.int(lo, hi);
        const b = rng.int(level === 0 ? 12 : level === 1 ? 108 : 1012, a - 11);
        if (b % 10 === 0 || a % 10 >= b % 10) return null; // force a borrow
        return { caption: 'Subtract', prompt: `${fmt(a)} − ${fmt(b)}`, answer: a - b, trick: subTrick(a, b) };
      }
    }
    return null;
  });

// ───────────────────────── public API ─────────────────────────

const REGISTRY: Record<Category, { gen: Gen; weight: number }[]> = {
  percent: [
    { gen: genPercentOf, weight: 3 },
    { gen: genPercentReverse, weight: 1 },
    { gen: genPercentChange, weight: 1 },
  ],
  division: [
    { gen: genQuickDivide, weight: 2 },
    { gen: genFraction, weight: 1 },
  ],
  multiply: [{ gen: genMultiply, weight: 1 }],
  addsub: [{ gen: genAddSub, weight: 1 }],
};

export const CATEGORIES = Object.keys(REGISTRY) as Category[];

export function generateProblem(rng: Rng, category: Category, level: Level): Problem {
  const options = REGISTRY[category];
  const total = options.reduce((s, o) => s + o.weight, 0);
  let roll = rng.next() * total;
  let chosen = options[0];
  for (const o of options) {
    roll -= o.weight;
    if (roll < 0) {
      chosen = o;
      break;
    }
  }
  const p = chosen.gen(rng, level)!;
  return { ...p, id: `${category}:${p.prompt}`, category, level, par: PAR[level] };
}

/** Generate one problem that isn't in `seen` (falls back after a few tries). */
export function generateFresh(rng: Rng, category: Category | 'mixed', level: Level, seen: Set<string>): Problem {
  let p: Problem | null = null;
  for (let i = 0; i < 30; i++) {
    const cat = category === 'mixed' ? rng.pick(CATEGORIES) : category;
    p = generateProblem(rng, cat, level);
    if (!seen.has(p.id)) break;
  }
  seen.add(p!.id);
  return p!;
}
