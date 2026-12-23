import { describe, expect, it } from 'vitest';
import { pageFor, renderPage } from '../src/pages';
import { LEGAL } from '../src/legal';

describe('footer pages', () => {
  it('routes the page hashes and nothing else', () => {
    expect(pageFor('#about')).toBe('about');
    expect(pageFor('#privacy')).toBe('privacy');
    expect(pageFor('#terms')).toBe('terms');
    expect(pageFor('#report')).toBeNull();
    expect(pageFor('')).toBeNull();
  });

  it('Terms name the seller and give a support contact', () => {
    const html = renderPage('terms');
    expect(html).toContain('Terms of use');
    expect(html).toContain(LEGAL.seller);
    expect(html).toContain(`mailto:${LEGAL.supportEmail}`);
  });

  it('every page offers the support contact', () => {
    for (const id of ['about', 'privacy', 'terms'] as const) expect(renderPage(id)).toContain(LEGAL.supportEmail);
  });
});
