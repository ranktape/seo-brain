import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Pricing', description: 'Tallybird costs $9 a month. The first 5 invoices are free.' };

export default function Pricing() {
  return (
    <main>
      <h1>Pricing</h1>
      <p>$9 a month for as many invoices as you like. The first 5 invoices are free, no card needed.</p>
    </main>
  );
}
