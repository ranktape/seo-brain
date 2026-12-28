import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'How to number invoices', description: 'A simple system for invoice numbers that an accountant accepts.' };

export default function Post() {
  return (
    <main>
      <h1>How to number invoices</h1>
      <p>Year, dash, running number: 2026-001. Never skip one, never use one twice. If you cancel an invoice, keep its number and write a credit note.</p>
    </main>
  );
}
