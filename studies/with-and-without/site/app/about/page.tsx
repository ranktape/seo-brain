import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'About', description: 'Tallybird is made by Ines, a former freelance illustrator.' };

export default function About() {
  return (
    <main>
      <h1>About</h1>
      <p>I'm Ines. I drew for magazines for nine years and spent two evenings a month chasing invoices. Tallybird does the chasing.</p>
    </main>
  );
}
