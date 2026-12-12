#!/usr/bin/env bun
/** Green proves every archive outcome executes red without its production binding. */
import { fileURLToPath } from 'node:url';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite(
  [
    'specs/imports-archive.test.ts',
    'IMPORT_ARCHIVE_DRIVER',
    'IMPORT_ARCHIVE_DRIVER is required: bind the production streaming TAR reader',
  ],
  fileURLToPath(new URL('../../', import.meta.url)),
);
