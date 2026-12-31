import { expect, test } from 'bun:test';
import { partitionImpact } from '../../scripts/partition-impact.ts';

function home() {
  return {
    home: 4095,
    observedAtUs: '1000000',
    node: '0'.repeat(64),
    epoch: 3,
    position: '9007199254740993',
    state: 'active',
    coLocated: true,
    coverage: crypto.randomUUID(),
    installation: crypto.randomUUID(),
    restore: crypto.randomUUID(),
    relay: '12',
    historyPaired: true,
    copyDomain: crypto.randomUUID(),
    copyMatches: true,
    copyInventory: true,
    erasureSource: true,
    databasePrepared: 0,
    pendingDelivery: false,
    pendingLifecycle: false,
    truncated: false,
    consumers: [{ name: 'effects', epoch: 3, position: '9007199254740992', missingNext: false }],
  };
}

test('a hot source can outrun a moving checkpoint and lose unrelated co-located reads on fencing', () => {
  const first = home();
  const later = {
    ...first,
    observedAtUs: '2000000',
    position: '9007199254741003',
    consumers: [{ ...first.consumers[0]!, position: '9007199254740995' }],
  };
  expect(partitionImpact(later, ['effects'], first)).toMatchObject({
    firstRoute: 65520,
    lastRoute: 65535,
    elapsedUs: '1000000',
    appended: '10',
    fullCoverage: 'lost-on-fence',
    consumers: [{ name: 'effects', remaining: '8', advanced: '3' }],
    issues: ['writer-active', 'consumer-behind'],
    handoffAuthorized: false,
  });
  const fenced = { ...later, coverage: crypto.randomUUID(), coLocated: false, state: 'fenced' };
  const changed = partitionImpact(fenced, ['effects'], first);
  expect(changed.appended).toBeNull();
  expect(changed.issues).toContain('changed-coverage');
  expect(changed.fullCoverage).toBe('unavailable');
});

test('missing inputs and invalidated histories never become zero work or a transfer decision', () => {
  const first = home();
  const current = {
    ...first,
    observedAtUs: '3000000',
    restore: crypto.randomUUID(),
    truncated: true,
    databasePrepared: 1,
    pendingDelivery: true,
    copyDomain: null,
    consumers: [],
  };
  const result = partitionImpact(current, ['effects'], first);
  expect(result.consumers).toEqual([{ name: 'effects', advanced: null, remaining: null }]);
  for (const reason of [
    'changed-restore',
    'consumer-unobserved',
    'consumer-inventory-truncated',
    'database-prepared',
    'pending-delivery',
    'copy-lineage-unconfirmed',
  ])
    expect(result.issues).toContain(reason);
  expect(result.appended).toBeNull();
  expect(() => partitionImpact({ ...current, home: 1 }, [], first)).toThrow();
  expect(() => partitionImpact({ ...first, position: 99 }, [])).toThrow();
  const quiet = { ...first, state: 'fenced', coLocated: false, position: first.consumers[0]!.position };
  expect(partitionImpact(quiet, ['effects'])).toMatchObject({ issues: [], handoffAuthorized: false });
});
