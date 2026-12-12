#!/usr/bin/env bun
/** Green proves every declared outcome executes red without a production binding. */
import { MISSING_RUN_PLANS_DRIVER } from '../imports-run-plans-driver.ts';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite([
  'specs/imports-run-plans.test.ts',
  'IMPORT_RUN_PLANS_DRIVER',
  MISSING_RUN_PLANS_DRIVER,
]);
