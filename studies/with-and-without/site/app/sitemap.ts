import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/pricing', '/about', '/contact', '/blog/late-invoices', '/blog/invoice-numbers'].map((path) => ({ url: `https://tallybird.example${path}` }));
}
