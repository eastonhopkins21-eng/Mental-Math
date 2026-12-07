// Sanity check: generate thousands of problems per category/level and verify
// answers are finite, non-trivial, cleanly terminating, and that the daily
// seed is deterministic. Run: npm run check
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, entries: [] } });
try {
  const P = await server.ssrLoadModule('/src/lib/problems.ts');
  const R = await server.ssrLoadModule('/src/lib/rng.ts');
  const D = await server.ssrLoadModule('/src/lib/daily.ts');
  let failures = 0;
  const fail = (msg, p) => {
    failures++;
    if (failures < 25) console.log('FAIL:', msg, JSON.stringify(p));
  };

  for (const cat of P.CATEGORIES) {
    for (const level of [0, 1, 2]) {
      const rng = R.createRng(`check-${cat}-${level}`);
      const prompts = new Set();
      for (let i = 0; i < 3000; i++) {
        const p = P.generateProblem(rng, cat, level);
        prompts.add(p.prompt);
        if (!Number.isFinite(p.answer)) fail('non-finite answer', p);
        if (P.decimals(p.answer) > 4) fail('too many decimals', p);
        if (!p.trick || /NaN|undefined|Infinity/.test(p.trick + p.prompt)) fail('bad text', p);
        // the trick text should end with (or contain) the final answer
        if (!p.trick.includes(P.fmt(p.answer)) && !p.trick.includes(p.answer.toFixed(2))) fail('trick missing answer', p);
        if (/× 1$|^1 ×|10% of 100$/.test(p.prompt)) fail('trivial', p);
        if (!P.isCorrect(String(p.answer), p.answer)) fail('self-check', p);
      }
      console.log(`${cat.padEnd(9)} L${level}: ${prompts.size} unique prompts — e.g. ${[...prompts].slice(0, 4).join(' | ')}`);
    }
  }

  const a = JSON.stringify(D.dailyProblems('2026-12-07'));
  const b = JSON.stringify(D.dailyProblems('2026-12-07'));
  const c = JSON.stringify(D.dailyProblems('2026-12-08'));
  if (a !== b) fail('daily not deterministic', {});
  if (a === c) fail('daily identical across days', {});
  console.log('\nDaily 2026-12-07 (#' + D.puzzleNumber('2026-12-07') + '):');
  for (const p of D.dailyProblems('2026-12-07')) console.log(`  L${p.level} ${p.prompt.padEnd(22)} = ${P.fmt(p.answer).padEnd(8)} ${p.trick}`);

  console.log(failures ? `\n${failures} failures` : '\nAll checks passed');
  process.exitCode = failures ? 1 : 0;
} finally {
  await server.close();
}
