#!/usr/bin/env bun
/** Executable RED proof only; no production binding is installed or simulated. */
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite([
  'specs/imports-cli.test.ts',
  'IMPORT_CLI_DRIVER',
  'IMPORT_CLI_DRIVER is required: bind production importer CLI and runner',
]);
