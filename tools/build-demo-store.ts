/**
 * Precompute the example report's engine review, so #demo opens with nothing left to analyze.
 *   npm run build && node tools/build-demo-store.ts
 * Serves dist/ with `vite preview`, opens #demo in headless Chromium, waits for the deep review and the Train
 * deck (exactly what a visitor's browser would compute), then saves the example player's IndexedDB entries to
 * public/demo/store.json. Run `npm run build` again afterwards so dist/ carries the file.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { DEMO_NAME, DEMO_SITE } from '../src/demo/demo-ids.ts';

const PORT = 4179;
const BASE = `http://localhost:${PORT}`;
const PREFIX = `${DEMO_SITE}:${DEMO_NAME.toLowerCase()}:`;
const OUT = 'public/demo/store.json';
const TIMEOUT = 20 * 60_000;

async function waitFor(check: () => Promise<boolean>, what: string, timeout = TIMEOUT) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
try {
  await waitFor(async () => (await fetch(BASE).catch(() => null))?.ok === true, 'the preview server', 30_000);
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // nothing may reach a chess site while building the example
  await page.route(/https:\/\/(api\.chess\.com|lichess\.org)\//, (r) => r.fulfill({ status: 404, body: '' }));
  await page.addInitScript(() => localStorage.setItem('cc:tour', 'done'));
  await page.goto(`${BASE}/#demo`);

  // Never create or hold the app's database: an open from here before the app's first open would make an empty
  // version-1 DB (no stores) and block the app's own upgrade, so abort any upgrade and close every connection.
  const hasKey = (key: string) => Promise.race([
    page.evaluate((k) => new Promise<boolean>((resolve) => {
      const req = indexedDB.open('chess-coach');
      req.onupgradeneeded = () => req.transaction?.abort();
      req.onerror = () => resolve(false);
      req.onblocked = () => resolve(false);
      req.onsuccess = () => {
        const db = req.result;
        try {
          if (!db.objectStoreNames.contains('kv')) { db.close(); resolve(false); return; }
          const get = db.transaction('kv').objectStore('kv').get(k);
          get.onsuccess = () => { db.close(); resolve(get.result !== undefined); };
          get.onerror = () => { db.close(); resolve(false); };
        } catch {
          db.close();
          resolve(false);
        }
      };
    }), key),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 10_000)),
  ]);

  console.log('Waiting for the deep review (several minutes)…');
  await waitFor(() => hasKey(`${PREFIX}review:blitz`), 'the deep review');
  console.log('Waiting for the Train deck…');
  await waitFor(() => hasKey(`${PREFIX}deck:blitz`), 'the Train deck');

  const entries = await page.evaluate((prefix) => new Promise<[string, string, unknown][]>((resolve, reject) => {
    const req = indexedDB.open('chess-coach');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const out: [string, string, unknown][] = [];
      const db = req.result;
      const tx = db.transaction(['kv', 'reviews']);
      for (const store of ['kv', 'reviews']) {
        const cur = tx.objectStore(store).openCursor();
        cur.onsuccess = () => {
          const c = cur.result;
          if (!c) return;
          if (String(c.key).startsWith(prefix)) out.push([store, String(c.key), c.value]);
          c.continue();
        };
      }
      tx.oncomplete = () => { db.close(); resolve(out); };
      tx.onerror = () => reject(tx.error);
    };
  }), PREFIX);
  await browser.close();
  // training progress made while building would be someone else's head start: keep only the deck
  const clean = entries.map(([store, key, value]) => key === `${PREFIX}train` && value && typeof value === 'object'
    ? [store, key, { deck: (value as { deck?: unknown }).deck ?? [] }] : [store, key, value]);
  const text = JSON.stringify(clean);
  writeFileSync(OUT, text);
  console.log(`${clean.length} entries → ${OUT} (${(text.length / 1024).toFixed(0)} KB)`);
} finally {
  server.kill();
}
