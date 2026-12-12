#!/usr/bin/env bun
/** Executable RED proof only; no production binding is installed or simulated. */
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite([
  'specs/imports-cli-credentials.test.ts',
  'IMPORT_CLI_CREDENTIALS_DRIVER',
  'IMPORT_CLI_CREDENTIALS_DRIVER is required: bind production importer CLI with fake Auth and API',
]);
