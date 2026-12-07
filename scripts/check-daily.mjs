// Locks the daily puzzles: every date from launch through 2028 has a
// fingerprint of its 10 questions + answers in daily-lock.json. If a code
// change would alter any day's set (so players on different app versions
// would see different questions), this fails and the build stops.
//
//   npm run check:daily            verify (runs as part of npm run build)
//   npm run check:daily -- --update  re-lock on purpose after a deliberate change
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'vite';

const LOCK = new URL('./daily-lock.json', import.meta.url);
const FROM = '2026-01-01';
const TO = '2028-12-31';
const update = process.argv.includes('--update');

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
  optimizeDeps: { noDiscovery: true, entries: [] },
});
try {
  const D = await server.ssrLoadModule('/src/lib/daily.ts');
  const current = {};
  for (let key = FROM; key <= TO; key = D.shiftKey(key, 1)) {
    const set = D.dailyProblems(key).map((p) => `${p.prompt}=${p.answer}`).join('|');
    current[key] = createHash('sha256').update(set).digest('hex').slice(0, 12);
  }

  if (update || !existsSync(LOCK)) {
    writeFileSync(LOCK, JSON.stringify(current, null, 0).replace(/,"/g, ',\n"') + '\n');
    console.log(`Locked ${Object.keys(current).length} daily puzzles (${FROM} → ${TO}).`);
  } else {
    const locked = JSON.parse(readFileSync(LOCK, 'utf8'));
    const changed = Object.keys(locked).filter((k) => current[k] !== locked[k]);
    if (changed.length) {
      console.error(
        `\n✗ ${changed.length} daily puzzle(s) would change (first: ${changed.slice(0, 5).join(', ')}).\n` +
          `  Players on different versions would get different questions those days.\n` +
          `  If this is deliberate, re-lock with: npm run check:daily -- --update\n`,
      );
      process.exitCode = 1;
    } else {
      console.log(`✓ All ${Object.keys(locked).length} daily puzzles match the lock.`);
    }
  }
} finally {
  await server.close();
}
