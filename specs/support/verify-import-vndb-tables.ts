#!/usr/bin/env bun
/** Missing-driver evidence proves only the executable red specification. */
import { fileURLToPath } from 'node:url';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

export function verifyVndbTables() {
  return verifyOutcomeSuite([
    fileURLToPath(new URL('../imports-vndb-tables.test.ts', import.meta.url)),
    'IMPORT_VNDB_TABLES_DRIVER',
    'IMPORT_VNDB_TABLES_DRIVER is required: bind real VNDB table ingestion',
  ]);
}

if (import.meta.main) process.exitCode = await verifyVndbTables();
