#!/usr/bin/env bun
/** A green verifier proves every scenario is executable red, not product success. */
import { MISSING_RUN_STORE_DRIVER } from '../imports-run-store-driver.ts';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite([
  'specs/imports-run-store.test.ts',
  'IMPORT_RUN_STORE_DRIVER',
  MISSING_RUN_STORE_DRIVER,
]);
