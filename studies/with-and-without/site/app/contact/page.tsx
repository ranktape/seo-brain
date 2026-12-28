import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Contact', description: 'Write to hello@tallybird.example. Ines answers within a day.' };

export default function Contact() {
  return (
    <main>
      <h1>Contact</h1>
      <p>Write to hello@tallybird.example. I answer within a day.</p>
    </main>
  );
}
