#!/usr/bin/env bun
/** Green means every bounded-reader outcome executes red without a binding. */
import { MISSING_READER_BOUNDS_DRIVER } from '../imports-reader-bounds-driver.ts';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite([
  'specs/imports-reader-bounds.test.ts',
  'IMPORT_READER_BOUNDS_DRIVER',
  MISSING_READER_BOUNDS_DRIVER,
]);
