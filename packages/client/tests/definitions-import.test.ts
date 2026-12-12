import { expect, expectTypeOf, test } from 'bun:test';
import { recordingClient } from './recording-client.ts';
import type { ImportedPreview, KernelClient } from '../src/index.ts';

type ImportPost = KernelClient['definitions'] extends { imports: { post: infer Post } } ? Post : never;
expectTypeOf<ImportPost>().not.toBeNever();
expectTypeOf<Parameters<ImportPost>[0]>().toMatchTypeOf<{
  document: unknown;
  context?: string;
  expected_head?: number | null;
}>();
expectTypeOf<NonNullable<Awaited<ReturnType<ImportPost>>['data']>>().toEqualTypeOf<ImportedPreview>();
expectTypeOf<ImportedPreview>().toMatchTypeOf<{
  kind: 'release' | 'sources' | 'extension' | 'invalid';
  identity: { digest: string; version: string | null; format: string } | null;
  diagnostics: { pointer: string; code: string; file: string | null }[];
  comparison:
    | {
        addedTypes: string[];
        removedTypes: string[];
        changedTypes: string[];
        addedProperties: string[];
        removedProperties: string[];
        changedProperties: string[];
      }
    | { addedTerms: string[]; removedTerms: string[]; changedTerms: string[] }
    | null;
  types: { id: string }[];
  current: { digest: string; head: number } | null;
  reconciliation: { intended: string; current: { digest: string; head: number } | null; stale: boolean } | null;
  operations: {
    grant: 'definition_publication';
    admitted: boolean;
    publish: boolean;
    activate: boolean;
    build: boolean;
  };
  document: { types?: unknown } | { terms?: unknown } | null;
}>();

const preview = {
  kind: 'invalid' as const,
  identity: null,
  diagnostics: [] as ImportedPreview['diagnostics'],
  comparison: null,
  types: [] as ImportedPreview['types'],
  current: null,
  reconciliation: null,
  operations: {
    grant: 'definition_publication' as const,
    admitted: true,
    publish: true,
    activate: true,
    build: true,
  },
  document: null,
};

test('the installed client posts definitions.import to /v1/definitions/imports', async () => {
  const { client, sent } = recordingClient([Response.json(preview)]);
  const result = await client.definitions.imports.post({ document: { types: {} } });
  expect(sent.map(({ method, url }) => [method, url])).toEqual([
    ['POST', 'https://kernel.test/v1/definitions/imports'],
  ]);
  expect(await sent[0]!.json()).toEqual({ document: { types: {} } });
  expect(result.status).toBe(200);
  expect(result.data).toEqual(preview);
});
