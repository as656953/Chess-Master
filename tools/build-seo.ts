/**
 * Write the static guides to public/learn/ (and public/sitemap.xml + robots.txt when SITE_URL is set).
 *   SITE_URL=https://example.com node tools/build-seo.ts
 * Without SITE_URL the pages are written without canonical links and no sitemap is made.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { LEARN_CSS, PAGES, renderIndex, renderPage, renderSitemap } from './seo-pages.ts';

const raw = process.env.SITE_URL?.trim().replace(/\/+$/, '') || null;
if (raw && !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(raw)) throw new Error(`SITE_URL must be an https origin, got ${raw}`);
const site = raw;

mkdirSync('public/learn', { recursive: true });
writeFileSync('public/learn/learn.css', LEARN_CSS);
writeFileSync('public/learn/index.html', renderIndex(PAGES, site));
for (const p of PAGES) writeFileSync(`public/learn/${p.slug}.html`, renderPage(p, site));
if (site) {
  writeFileSync('public/sitemap.xml', renderSitemap(PAGES, site));
  writeFileSync('public/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);
}
console.warn(`${PAGES.length + 1} guide pages → public/learn/${site ? ', sitemap.xml and robots.txt' : ' (no SITE_URL: no canonical links or sitemap)'}`);
