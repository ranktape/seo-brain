import Link from 'next/link';

export default function Home() {
  return (
    <main>
      <h1>Invoices that get paid</h1>
      <p>Tallybird is an invoicing app for freelancers. Write the invoice in a minute; it reminds the client on day 3, 10 and 20 so you don't have to.</p>
      <Link href="/pricing">See pricing</Link>
    </main>
  );
}
