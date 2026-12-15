import { expect, test } from 'bun:test';
import { once } from 'node:events';
import { MessageChannel } from 'node:worker_threads';
import { createKernelRuntimeDefaults } from '../../src/composition/runtime-defaults.ts';
import { createPool } from '../../src/database/pool.ts';
import type { KernelDependencies } from '../../src/http/kernel.ts';
import { actionCatalogue } from '../../src/http/request.ts';
import { createSubjectListener } from '../../src/http/subject-kernel.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

test('private Subject handlers retain full Access and viewer declarations and reject a mismatched entry', async () => {
  const pool = createPool('postgres://kernel.invalid/subject-listener');
  const defaults = createKernelRuntimeDefaults({
    env: {},
    tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(11)]]) },
    receiptKeys: testReceiptKeys(),
  });
  const viewers: Parameters<NonNullable<KernelDependencies['onAccessReady']>>[1][] = [];
  const dependencies: KernelDependencies = {
    ...defaults,
    pool,
    routeKey: new Uint8Array(32).fill(33),
    onAccessReady: (_, declaration) => viewers.push(declaration),
  };
  const setup = new MessageChannel();
  try {
    const delivery = once(setup.port2, 'message');
    const entry = await createSubjectListener(dependencies, 'entry', [setup.port1]);
    const [declarations] = await delivery;
    const mount = async (role: 'create' | 'search', change: object = {}) => {
      const channel = new MessageChannel();
      try {
        channel.port1.postMessage({ ...declarations, ...change });
        return await createSubjectListener(dependencies, role, [channel.port2]);
      } finally {
        channel.port1.close();
        channel.port2.close();
      }
    };
    const actions = actionCatalogue(entry);
    expect(actions.has('post:sell')).toBe(true);
    expect(actions.has('realm:read')).toBe(true);
    for (const role of ['create', 'search'] as const) {
      const app = await mount(role);
      expect(actionCatalogue(app)).toEqual(actions);
      expect(viewers.at(-1)!.bindings).toEqual(viewers[0]!.bindings);
      expect([...viewers.at(-1)!.resources.keys()]).toEqual([...viewers[0]!.resources.keys()]);
      const posts = app.routes.filter((route) => route.method === 'POST').map((route) => route.path);
      expect(posts.includes('/v1/subjects')).toBe(role === 'create');
      expect(posts.includes('/v1/subjects/$search')).toBe(role === 'search');
      expect(posts.includes('/v1/subjects/$facets')).toBe(role === 'search');
      expect(posts).not.toContain('/v1/posts');
    }
    await expect(mount('create', { bindings: new Map() })).rejects.toThrow(/disagrees/);
    await expect(mount('search', { handlers: { search: 'changed' } })).rejects.toThrow(/disagrees/);
    expect(viewers).toHaveLength(3);
    expect(pool.totalCount).toBe(0);
  } finally {
    setup.port1.close();
    setup.port2.close();
    await pool.end();
  }
}, 30_000);
