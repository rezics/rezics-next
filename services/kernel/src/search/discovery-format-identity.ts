import { hasDiscoveryDocumentFormat } from './discovery-documents.ts';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export const DISCOVERY_FORMAT_IDENTITY_QUERY = {
  filter_path:
    '*.settings.index.uuid,*.mappings._meta,*.mappings.properties.facts,*.mappings.properties.match_atoms,*.mappings.properties.credited_names,*.mappings.properties.credit_search_complete,error,status',
} as const;

/** The document format, physical UUID and allocation must belong to the same index response. */
export function matchesDiscoveryFormatIdentity(
  body: unknown,
  index: string,
  expected: Readonly<{ uuid: string; incarnation: string }>,
): boolean {
  const entry = record(body) ? body[index] : undefined;
  return (
    record(body) &&
    Object.keys(body).length === 1 &&
    record(entry) &&
    record(entry.mappings) &&
    record(entry.mappings._meta) &&
    hasDiscoveryDocumentFormat(entry.mappings) &&
    entry.mappings._meta.incarnation === expected.incarnation &&
    record(entry.settings) &&
    record(entry.settings.index) &&
    entry.settings.index.uuid === expected.uuid
  );
}
