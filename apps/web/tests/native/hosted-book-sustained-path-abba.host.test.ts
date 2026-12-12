import { describe } from 'bun:test';
import { registerSustainedVisit } from './hosted-book-sustained-trial.ts';

// Select on its own in place of the two single selectors. Each suite owns a fresh native stack.
for (const arm of ['A1', 'B1', 'B2', 'A2'] as const) {
  describe('J3 Part ranks ' + arm, () => registerSustainedVisit(arm));
}
