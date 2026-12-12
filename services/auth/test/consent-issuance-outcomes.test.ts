import { test } from 'bun:test';
import { beforeNativeKernelTests } from './support/native-kernel.ts';
import { createNativeDriver } from './consent-issuance-outcomes-driver.ts';
import { consentScenarios } from './consent-issuance-scenarios.ts';

beforeNativeKernelTests();

for (const { name, connections, run } of consentScenarios) {
  test(
    name,
    async () => {
      const driver = await createNativeDriver(connections);
      try {
        await run(driver);
      } finally {
        await driver.close();
      }
    },
    90_000,
  );
}
