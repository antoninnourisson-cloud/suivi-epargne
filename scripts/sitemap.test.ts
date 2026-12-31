// @vitest-environment node
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sitemapXml } from './sitemap';

describe('plan du site', () => {
  it('l’accueil porte la date de la version publiée, les autres pages aucune', () => {
    const xml = sitemapXml('2027.01.04-2');
    expect(xml.match(/<lastmod>[^<]+<\/lastmod>/g)).toEqual(['<lastmod>2027-01-04</lastmod>']);
    expect(xml).toContain('<loc>https://pecule-app.com/</loc>\n    <lastmod>');
  });

  it('chaque page citée existe', () => {
    const pages = [...sitemapXml('2027.01.04').matchAll(/<loc>https:\/\/pecule-app\.com\/([^<]*)<\/loc>/g)].map(
      m => m[1],
    );
    expect(pages).toHaveLength(4);
    for (const page of pages) expect(existsSync(page ? `public/${page}` : 'index.html'), page).toBe(true);
  });

  it('une version illisible arrête le build', () => {
    expect(() => sitemapXml('1.0.0')).toThrow('Version illisible');
  });
});
