import { expect, test } from 'bun:test';
import { createReferenceDriver } from './consent-issuance-outcomes-driver.ts';
import { consentScenarios } from './consent-issuance-scenarios.ts';

// These synthetic controls verify assertion sensitivity. Only the companion suite exercises native Auth.
for (const { name, fault, reason, run } of consentScenarios) {
  test(`consent specification rejects ${fault} for ${name}`, async () => {
    await run(createReferenceDriver('correct'));
    await expect(run(createReferenceDriver(fault))).rejects.toThrow(reason);
  });
}
