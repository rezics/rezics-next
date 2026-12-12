#!/usr/bin/env bun
/** Executable red specification only; a real production binding remains mandatory. */
import { fileURLToPath } from 'node:url';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite([
  fileURLToPath(new URL('../imports-growth.test.ts', import.meta.url)),
  'IMPORT_GROWTH_DRIVER',
  'IMPORT_GROWTH_DRIVER is required: bind real import path counters',
]);
