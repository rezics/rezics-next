import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { openApiObserver } from './api-observer.ts';
import { openApiRuntime, type ApiRuntime } from './api-runtime.ts';
import { identitySupport } from './identity-fixture.ts';

export async function openCrossMediaRuntime() {
  const previous = process.env.TMPDIR;
  process.env.TMPDIR = tmpdir();
  try {
    return await openApiRuntime({ batchRecords: 8, maxFields: 64, maxRecordBytes: 65536 });
  } finally {
    if (previous === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previous;
  }
}

export async function openTrustedEditor(runtime: ApiRuntime) {
  const tier = await runtime.request(
    `/v1/accounts/${runtime.identity.governance.accountId}:setRateTier`,
    { key: randomUUID(), tier: 'trusted' },
    identitySupport(runtime.identity).managementBearer,
  );
  expect(tier.status).toBe(200);
  const editor = await openApiObserver(runtime);
  const grant = await editor.http('/v1/grants', {
    resource: { route: 0, id: GLOBAL_CONTEXT },
    subject: { kind: 'account', id: runtime.identity.governance.accountId },
    actions: ['context:accept', 'context:adopt'],
    valid: '(,)',
  });
  expect(grant.status).toBe(201);
  return editor;
}
