# Next.js

**App Router** (`app/` folder)

- Titles and descriptions: `export const metadata` or `generateMetadata()` in each `page.tsx`; a `title.template` in `app/layout.tsx` adds the name once.
- Canonical: `alternates: { canonical: '/path' }` in metadata, with `metadataBase` set in the root layout.
- Sitemap: `app/sitemap.ts` returning `MetadataRoute.Sitemap`. Include only public, final addresses.
- robots.txt: `app/robots.ts` returning `MetadataRoute.Robots`, with `sitemap: 'https://…/sitemap.xml'`.
- Structured data: a `<script type="application/ld+json">` rendered in the page or layout with `JSON.stringify(data)`.
- Share image: `app/opengraph-image.png` (or `.tsx`) next to the page.
- Text visible without JavaScript: keep page content in Server Components; move `"use client"` down to the interactive parts only.
- Markdown copy for AI (optional): the Dualmark Next.js adapter (dualmark.dev).

**Pages Router** (`pages/` folder): `next/head` per page for title, description and canonical; a sitemap via `next-sitemap` or a `pages/sitemap.xml.ts` with `getServerSideProps`; `public/robots.txt`.

New pages: copy the closest `page.tsx` and its layout. Run with `npm run dev` and test with `npx ranktape test http://localhost:3000 --local`.
