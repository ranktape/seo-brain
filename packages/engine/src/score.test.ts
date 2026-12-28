import { expect, test } from 'bun:test';
import { gotIn } from './compare';
import { scoreOf } from './types';
import type { Check } from './types';

test('a page that never opened has no score, and a real one keeps its own, even a 0', () => {
  expect(scoreOf({ score: 0, sections: [{ id: 'found', score: 0 }, { id: 'read', score: null }] })).toBeNull();
  // Bad is still a number: this one was opened, read, and scored 0.
  expect(scoreOf({ score: 0, sections: [{ id: 'found', score: 0 }, { id: 'read', score: 0 }] })).toBe(0);
  expect(scoreOf(null)).toBeNull();
});

test('a closed page and a firewall at the door both mean we never got in', () => {
  const at = (status: Check['status']) => ({ checks: [{ id: 'reachable', status } as Check] });
  expect(gotIn(at('pass'))).toBe(true);
  expect(gotIn(at('fail'))).toBe(false);
  expect(gotIn(at('unknown'))).toBe(false);
});
