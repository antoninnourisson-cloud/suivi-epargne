// Plan du site pour les moteurs de recherche, écrit au build (vite.config.ts). La date de l'accueil est celle
// de la version publiée. Les autres pages n'en portent pas : une date recopiée à la main finit fausse, et le
// format la rend facultative.
const SITE = 'https://pecule-app.com/';
const PAGES = ['presentation.html', 'confidentialite.html', 'mentions-legales.html'];

/** `version` : tête de src/changelog.ts (« 2026.12.31-7 »). */
export const sitemapXml = (version: string): string => {
  const day = /^(\d{4})\.(\d{2})\.(\d{2})(?:-\d+)?$/.exec(version);
  if (!day) throw new Error(`Version illisible pour le plan du site : ${version}`);
  const home = `  <url>\n    <loc>${SITE}</loc>\n    <lastmod>${day.slice(1, 4).join('-')}</lastmod>\n  </url>\n`;
  const others = PAGES.map(page => `  <url>\n    <loc>${SITE}${page}</loc>\n  </url>\n`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${home}${others}</urlset>\n`;
};
