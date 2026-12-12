#!/usr/bin/env bun
/**
 * This command proves specification executability only. Product acceptance comes
 * from the separately dispatched frozen identity-outcomes wrapper with the actual
 * native driver.
 */
import { fileURLToPath } from 'node:url';
import { MISSING_IMPORT_IDENTITY } from '../../services/kernel/test/imports/identity-fixture.ts';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite([
  fileURLToPath(new URL('../imports-identity.test.ts', import.meta.url)),
  'IMPORT_IDENTITY_DRIVER',
  MISSING_IMPORT_IDENTITY,
]);
