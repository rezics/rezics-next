import { expect, test } from 'bun:test';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { git } from './merge.ts';
import { harness, integrationHarness, markdown } from './test-support.ts';

test('retry and direct store updates refuse a new transitive dependency cycle without changing task state', async () => {
  const h = harness();
  try {
    const dispatchAfter = (name: string, dependency: string) => {
      const file = join(h.root, '.temp/goal', `${name}.md`);
      writeFileSync(file, markdown.replace('waiting: []', `waiting: []\nafter: [${dependency}]`));
      return h.tasks.dispatch(file);
    };
    const first = h.tasks.dispatch(h.briefFile);
    const second = dispatchAfter('second', first.id);
    const third = dispatchAfter('third', second.id);
    const replacement = join(h.root, '.temp/goal/cyclic.md');
    writeFileSync(replacement, markdown.replace('waiting: []', `waiting: []\nafter: [${third.id}]`));
    const before = h.store.task(first.id);
    const cycle = `dependency cycle: ${first.id} -> ${third.id} -> ${second.id} -> ${first.id}`;

    await expect(h.tasks.retry(first.id, { brief: replacement })).rejects.toThrow(cycle);
    expect(() =>
      h.store.updateTask({ taskId: first.id, attempt: 0 }, (task) => {
        task.brief.after = [third.id];
      }),
    ).toThrow(cycle);
    expect(h.store.task(first.id)).toEqual(before);
    expect(h.store.task(second.id).state).toBe('held');
    expect(h.store.task(third.id).state).toBe('held');
  } finally {
    h.dispose();
  }
});

test('a dependent starts from dev when its dependency landed after dev-verified, and has the dependency code', async () => {
  const h = integrationHarness();
  try {
    h.ensureDev();
    const verifiedBefore = h.head();
    git(h.root, 'update-ref', 'refs/heads/dev-verified', verifiedBefore);
    const dependency = await h.seed('dependency-file');
    h.store.updateTask({ taskId: dependency.id, attempt: h.store.task(dependency.id).currentAttempt }, (current) => {
      current.integratedCommit = h.head();
    });
    const dependent = h.dispatch('dependent-file', [dependency.id], ['true']);
    await h.start(dependent);

    const started = h.store.task(dependent.id);
    expect(
      git(h.root, 'merge-base', '--is-ancestor', h.store.task(dependency.id).integratedCommit!, started.base),
    ).toBe('');
    expect(existsSync(join(started.worktree, 'dependency-file'))).toBe(true);
  } finally {
    h.dispose();
  }
});

test('a dependent whose dependencies are all verified still starts from the dev head', async () => {
  const h = integrationHarness();
  try {
    h.ensureDev();
    const dependency = await h.seed('dependency-file');
    h.store.updateTask({ taskId: dependency.id, attempt: h.store.task(dependency.id).currentAttempt }, (current) => {
      current.integratedCommit = h.head();
    });
    git(h.root, 'update-ref', 'refs/heads/dev-verified', h.head());
    const devHead = h.advanceDev('unverified-change');
    const dependent = h.dispatch('dependent-file', [dependency.id], ['true']);
    await h.start(dependent);

    expect(h.store.task(dependent.id).base).toBe(devHead);
  } finally {
    h.dispose();
  }
});
