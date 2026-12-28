import { describe, expect, spyOn, test } from 'bun:test';
import { printPay, type PayResult } from './commands/site-setup';

/** An AI reads these lines to decide whether it worked, so a stray ✗ after a success sends it hunting for a problem that isn't there. */
function lines(r: Partial<PayResult>): string {
  const out: string[] = [];
  const write = (s: unknown) => {
    out.push(String(s));
    return true;
  };
  const spies = [spyOn(process.stderr, 'write').mockImplementation(write as never), spyOn(process.stdout, 'write').mockImplementation(write as never), spyOn(console, 'error').mockImplementation(write as never), spyOn(console, 'log').mockImplementation(write as never)];
  try {
    printPay({ provider: 'dodo', name: 'Dodo Payments', status: 'connected', ...r });
  } finally {
    for (const s of spies) s.mockRestore();
  }
  return out.join('\n');
}

describe('what the pay command says', () => {
  test('success says only success', () => {
    for (const status of ['connected', 'already'] as const) {
      const said = lines({ status });
      expect(said).toContain('✓');
      expect(said).not.toContain('✗');
    }
    expect(lines({ status: 'connected', removed_old_webhooks: 2 })).not.toContain('✗');
  });

  test('a failure says what went wrong', () => {
    const said = lines({ status: 'failed', message: "The secret didn't save" });
    expect(said).toContain('✗');
    expect(said).toContain("The secret didn't save");
    expect(said).not.toContain('✓');
  });

  test('one step by hand and a missing key are warnings, not failures', () => {
    expect(lines({ status: 'by_hand', where: 'Settings', webhook_url: 'https://x/y' })).not.toContain('✗');
    expect(lines({ status: 'needs_key' })).not.toContain('✗');
  });

  test('by hand, it points the owner to the dashboard, where the secret is shown to them, never into this output', () => {
    // An AI reads this output and repeats it in a chat: the secret of a webhook added by hand stays in the dashboard.
    const said = lines({ provider: 'razorpay', name: 'Razorpay', status: 'by_hand', where: 'Razorpay → Accounts & Settings → Webhooks', webhook_url: 'https://app/api/webhooks/razorpay/abc', owner_step: 'https://app/?site=a.com&view=settings&tab=payments&pay=razorpay' });
    expect(said).toContain('https://app/?site=a.com&view=settings&tab=payments&pay=razorpay');
    expect(said).not.toMatch(/secret:\s+\S/i);
  });
});
