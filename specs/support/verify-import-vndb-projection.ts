#!/usr/bin/env bun
/** The projection cases belong to the normalized VNDB table suite. */
import { verifyVndbTables } from './verify-import-vndb-tables.ts';

process.exitCode = await verifyVndbTables();
