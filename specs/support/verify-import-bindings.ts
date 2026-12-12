#!/usr/bin/env bun
/** Green verifies executable red specification, never product acceptance. */
import { MISSING_BINDINGS_DRIVER } from '../imports-bindings-driver.ts';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite([
  'specs/imports-bindings.test.ts',
  'IMPORT_BINDINGS_DRIVER',
  MISSING_BINDINGS_DRIVER,
]);
