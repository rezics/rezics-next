import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { completionChecker } from './completion.ts';
import { repository } from './test-support.ts';

test('a completion gated on an ancestor of main is accepted', async () => {
  const repo = repository();
  try {
    const check = completionChecker({
      mainCheckout: repo.main,
      stateDirectory: join(repo.path, 'state'),
      worktreeRoot: join(repo.path, 'trees'),
      condition: () => ({ taskIds: [], gate: ['true'] }),
      mergedTasks: async () => new Set(),
      runGate: async () => {
        repo.commit('later main commit');
        return { passed: true, timedOut: false, output: '' };
      },
    });
    expect((await check('refactor')).passed).toBe(true);
  } finally {
    repo.close();
  }
});
