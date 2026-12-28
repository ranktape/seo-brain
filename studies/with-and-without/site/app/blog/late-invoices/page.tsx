import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'What to do about a late invoice', description: 'Three mails that got late invoices paid, word for word.' };

export default function Post() {
  return (
    <main>
      <h1>What to do about a late invoice</h1>
      <p>On day 3, ask if it arrived. On day 10, send it again with the due date in the subject. On day 20, name the late fee from your contract.</p>
      <p>Tallybird sends all three for you. <Link href="/pricing">It costs $9 a month.</Link></p>
    </main>
  );
}
