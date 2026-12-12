#!/usr/bin/env bun
/** Green means every executable outcome is red for the stable missing fixture. */
import { MISSING_MEDIA_BOUNDARY } from '../../services/kernel/test/imports/media-boundary.ts';
import { verifyOutcomeSuite } from './verify-outcome-suite.ts';

process.exitCode = await verifyOutcomeSuite([
  'specs/imports-media-boundary.test.ts',
  'IMPORT_MEDIA_BOUNDARY_DRIVER',
  MISSING_MEDIA_BOUNDARY,
]);
