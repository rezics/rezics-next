import { expect, test } from 'bun:test';
import type { QueryResult } from 'pg';
import { InvalidHostedStructureError } from '../../src/content/hosted-chapters-model.ts';
import {
  appendHostedLanguageNamespaceRows,
  pageHostedLanguageNamespaceBindings,
  readHostedLanguageNamespaceBinding,
} from '../../src/content/hosted-chapter-language-namespace.ts';
import {
  pageHostedLanguageBindings,
  readHostedLanguageBinding,
  writeHostedLanguageBinding,
} from '../../src/content/hosted-chapter-language-store.ts';
import type { AccessClient } from '../../src/request/access.ts';
import { newId } from '../../src/route/route.ts';

test('a same-route foreign manuscript cannot enter a binding or snapshot, even from stored JSON', async () => {
  const catalogueId = newId(7);
  const occurrenceId = newId(7);
  const namespaceId = newId(7);
  const selection = { draftStart: '1', version: '1', defaultLanguage: null };
  const target = { catalogueId: newId(7), documentId: newId(7), revisionId: newId(7), sha256: 'a'.repeat(64) };
  const row = { occurrenceId, language: 'fr', title: 'Private title', firstVersion: '1', target };
  let queries = 0;
  const client: AccessClient = {
    query: (async (sql: string, values: unknown[]): Promise<QueryResult<typeof row>> => {
      queries++;
      expect(sql).toMatch(/^(SELECT|WITH) /);
      expect(values.slice(0, 2)).toEqual([7, catalogueId]);
      return { command: 'SELECT', rowCount: 1, oid: 0, fields: [], rows: [row] };
    }) as AccessClient['query'],
  };
  await expect(
    writeHostedLanguageBinding(client, catalogueId, occurrenceId, row.language, row.title, target, undefined),
  ).rejects.toThrow(InvalidHostedStructureError);
  await expect(appendHostedLanguageNamespaceRows(client, catalogueId, namespaceId, [row])).rejects.toThrow(
    InvalidHostedStructureError,
  );
  expect(queries).toBe(0);

  await expect(readHostedLanguageBinding(client, catalogueId, occurrenceId, selection, row.language)).rejects.toThrow(
    InvalidHostedStructureError,
  );
  await expect(pageHostedLanguageBindings(client, catalogueId, occurrenceId, selection, null, 1)).rejects.toThrow(
    InvalidHostedStructureError,
  );
  for (const state of ['sealed', 'published'] as const) {
    await expect(
      readHostedLanguageNamespaceBinding(client, catalogueId, namespaceId, occurrenceId, row.language, state),
    ).rejects.toThrow(InvalidHostedStructureError);
    await expect(
      pageHostedLanguageNamespaceBindings(client, catalogueId, namespaceId, occurrenceId, null, 1, state),
    ).rejects.toThrow(InvalidHostedStructureError);
  }
});
