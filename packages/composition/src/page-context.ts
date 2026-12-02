// SPDX-License-Identifier: Apache-2.0
export const PAGE_GLOBAL_CONTEXT = '00000000-0000-8000-8000-000000000000';
export const LITERARY_REVIEW_PREVIEW_LIMIT = 10;

const literaryTypes = new Set(['schema:Book', 'schema:BookSeries', 'bf:Instance']);

/** The subject identity or a base admitted by the current catalogue. */
export function literaryReaderType(type: string, bases: readonly string[] = []): boolean {
  return literaryTypes.has(type) || bases.some((base) => literaryTypes.has(base));
}
