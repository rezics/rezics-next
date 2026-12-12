#!/usr/bin/env bun
/** Green means every transport specification executes red without implementation. */
import { fileURLToPath } from 'node:url';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite(
  [
    'specs/imports-transport.test.ts',
    'IMPORT_TRANSPORT_DRIVER',
    'IMPORT_TRANSPORT_DRIVER is required: bind the production importer public transport',
  ],
  fileURLToPath(new URL('../../', import.meta.url)),
);
