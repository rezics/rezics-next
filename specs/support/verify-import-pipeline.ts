#!/usr/bin/env bun
/** Green proves importer pipeline outcomes are executable red behind a typed missing driver. */
import { MISSING_PIPELINE_DRIVER } from '../imports-pipeline-driver.ts';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite([
  'specs/imports-pipeline.test.ts',
  'IMPORT_PIPELINE_DRIVER',
  MISSING_PIPELINE_DRIVER,
]);
