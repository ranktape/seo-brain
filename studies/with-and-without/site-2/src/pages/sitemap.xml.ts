const PAGES = ['', 'treatments', 'treatments/teeth-whitening-service', 'treatments/implants', 'prices', 'team', 'contact', 'blog', 'blog/how-often-to-see-a-dentist', 'blog/toothache-at-night'];

export const GET = () =>
  new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map((p) => `  <url><loc>https://fernhill.example/${p}</loc></url>`).join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml' } },
  );
