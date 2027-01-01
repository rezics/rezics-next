// SPDX-License-Identifier: Apache-2.0
import type { Static } from 'typebox';
import * as t from './schema-builders.ts';
import { closed } from './benchmark-fields.ts';
import {
  benchmarkReportCommandSchema,
  benchmarkReportQuerySchema,
  benchmarkReportPageSchema,
} from './benchmark-reports.ts';
import { benchmarkTaskCommandSchema, benchmarkTaskPageSchema } from './benchmark-tasks.ts';

// Only the shared HTTP operations need both contracts.
export const benchmarkCommandSchema = t.Union([
  ...benchmarkReportCommandSchema.anyOf,
  ...benchmarkTaskCommandSchema.anyOf,
]);
export const benchmarkQuerySchema = t.Object(
  { view: t.Optional(t.Literal('reports')), ...benchmarkReportQuerySchema.properties },
  closed,
);
export const benchmarkPageSchema = t.Object(
  {
    reports: t.Optional(benchmarkReportPageSchema.properties.reports),
    receipts: benchmarkReportPageSchema.properties.receipts,
    comparison: benchmarkReportPageSchema.properties.comparison,
    ...benchmarkTaskPageSchema.properties,
  },
  closed,
);

export type BenchmarkCommand = Static<typeof benchmarkCommandSchema>;
export type BenchmarkQuery = Static<typeof benchmarkQuerySchema>;
export type BenchmarkPage = Static<typeof benchmarkPageSchema>;
