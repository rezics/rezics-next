#!/usr/bin/env bun
/** Missing-driver execution proof only; real importer/API acceptance remains separate. */
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite([
  'specs/imports-ledger.test.ts',
  'IMPORT_LEDGER_DRIVER',
  'IMPORT_LEDGER_DRIVER is required: bind production import state reconciliation',
]);
