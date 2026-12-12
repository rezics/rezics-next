#!/usr/bin/env bun
/** Green proves a complete executable red specification, never product acceptance. */
import { fileURLToPath } from 'node:url';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite(
  [
    'specs/imports-http-bounds.test.ts',
    'IMPORT_HTTP_BOUNDS_DRIVER',
    'IMPORT_HTTP_BOUNDS_DRIVER is required: instrument real createImportFetch operations',
  ],
  fileURLToPath(new URL('../../', import.meta.url)),
);
