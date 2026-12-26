import { describe, expect, it } from 'vitest';
import { PAGES, renderIndex, renderPage, renderSitemap } from '../tools/seo-pages';

describe('static guides', () => {
  it('give every page a unique slug, a title under 70 and a description under 170 characters', () => {
    expect(new Set(PAGES.map((p) => p.slug)).size).toBe(PAGES.length);
    for (const p of PAGES) {
      expect(p.title.length, p.slug).toBeLessThanOrEqual(70);
      expect(p.description.length, p.slug).toBeLessThanOrEqual(170);
      expect(p.slug).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('render one h1, one primary button, no script, and a canonical only with a site', () => {
    for (const p of PAGES) {
      const html = renderPage(p, 'https://example.com');
      expect(html.match(/<h1>/g)).toHaveLength(1);
      expect(html.match(/class="btn"/g)).toHaveLength(1);
      expect(html).not.toContain('<script');
      expect(html).toContain(`<link rel="canonical" href="https://example.com/learn/${p.slug}.html">`);
      expect(renderPage(p, null)).not.toContain('canonical');
    }
  });

  it('use US spelling', () => {
    const all = PAGES.map((p) => renderPage(p, null)).join(' ') + renderIndex(PAGES, null);
    expect(all).not.toMatch(/\b(practise|colour|analyse|favourite|behaviour)\b/i);
  });

  it('list every page in the sitemap', () => {
    const xml = renderSitemap(PAGES, 'https://example.com');
    for (const p of PAGES) expect(xml).toContain(`https://example.com/learn/${p.slug}.html`);
  });
});
